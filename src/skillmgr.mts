#!/usr/bin/env node
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { isDeepStrictEqual, parseArgs, stripVTControlCharacters } from 'node:util';
import { createTwoFilesPatch } from 'diff';
import { parse as parseYaml } from 'yaml';
import { resolveSource, installSkills, getSupportedAgents, detectAgents, searchSkills } from 'skills';
import { targetRecord, userDirectory, verifyTarget, nestedPaths, resolvedDirectory } from './targets.mjs';
import { assertNotExternallyManaged } from './ownership.mjs';
import type { Manifest, SkillEntry, Snapshot, RegisterOptions, UpdateOptions, FetchSkill, VersionReader, StageResult, Log, Ask, TargetOptions, ChangeOptions, CliMapping } from './types.mjs';
import { comparePackageVersions, globalCliPackages, installArguments, sameInstallation, validatePackageBinding } from './cli-packages.mjs';
import {observeLarkCli} from './lark-cli.mjs';
import type {LarkCliInfo} from './lark-cli.mjs';
export {observeLarkCli} from './lark-cli.mjs';
import { captureLarkStateFile, larkStatePath, planLarkState, writeLarkStateFile, restoreLarkStateFile } from './lark-state.mjs';
import type { CliInstallation, CliRelease, CliPackageOps } from './cli-packages.mjs';
import { createBackup, listBackups, backupExists, exportBackup, removeBackup, garbageCollectBackups, stageVersionBackups, markVersionBackupComplete, planVersionBackups, protectedBackupTargets, versionBackupAssociations, migrateVerifiedBackups } from './backups.mjs';
import { belongsToPlatform, environmentIdentity, migrateEnvironmentManifest, migrateSystemEnvironments, expiredSharedVersions, readLocalEnvironment, writeLocalEnvironment, readLocalAvailability, writeLocalAvailability, observeSkillMaintenance, maintenanceReminders } from './environments.mjs';
import type { EnvironmentManifest } from './environments.mjs';
import {createPluginVersionReader} from './plugin-versions.mjs';
import type {PluginVersionStatus} from './plugin-versions.mjs';

export const agents = ['codex', 'claude', 'dsh', 'opencode'];

const uid = () => crypto.randomUUID();
const missing = (error: unknown) => error instanceof Error && 'code' in error && error.code === 'ENOENT';
const namePattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const badKeys = new Set(['constructor', 'prototype', '__proto__']);
const sha = (bytes: Uint8Array) => crypto.createHash('sha256').update(bytes).digest('hex');
const output: Log = text => console.log(text);
const errorMessage = (error: unknown): string => error instanceof Error ? error.message : String(error);

class DecisionRequired extends Error {
  constructor(readonly code:'LOCAL_CHANGES'|'SOURCE_REQUIRED',message:string){super(message);}
}

export function validateName(name: string) {
  if (typeof name !== 'string' || !namePattern.test(name) || badKeys.has(name)) throw Error('无效的 skill 名称');
  return name;
}
export function nativeOwner(name: string) {
  if (name.startsWith('lark-')) return 'lark-cli：请明确接管并核实 CLI 版本和上游来源';
  if (name === 'agent-browser') return 'agent-browser：skill 内容由已安装的 CLI 提供，请使用 agent-browser skills get';
  return null;
}
async function statSafe(p: string) { try { return await fs.lstat(p); } catch (err) { if (missing(err)) return null; throw err; } }
async function assertNoLink(p: string) {
  const s = await statSafe(p);
  if (s?.isSymbolicLink()) throw Error(`拒绝处理链接: ${p}`);
  return s;
}
export async function snapshot(dir: string) {
  const st = await assertNoLink(dir);
  if (!st) return null;
  if (!st.isDirectory()) throw Error(`不是目录: ${dir}`);
  const files: Snapshot = {};
  async function walk(base: string, rel = '') {
    for (const entry of await fs.readdir(base, { withFileTypes: true })) {
      const sub = rel ? `${rel}/${entry.name}` : entry.name;
      const full = path.join(base, entry.name);
      const info = await assertNoLink(full);
      if (!info) throw Error(`文件在扫描期间消失: ${full}`);
      if (info.isDirectory()) await walk(full, sub);
      else if (info.isFile()) files[sub] = sha(await fs.readFile(full));
      else throw Error(`不支持的文件类型: ${full}`);
    }
  }
  await walk(dir);
  return Object.fromEntries(Object.entries(files).sort(([a],[b]) => a.localeCompare(b)));
}
const same = (a: unknown,b: unknown) => isDeepStrictEqual(a,b);
function skillContent(snapshot: Snapshot | null | undefined): Snapshot | null {
  if (snapshot == null) return null;
  return Object.fromEntries(Object.entries(snapshot).filter(([name]) =>
    !name.split('/').includes('__pycache__') && !/\.(?:pyc|pyo)$/i.test(name)));
}
const sameSkillContent = (a: Snapshot | null, b: Snapshot | null) => same(skillContent(a),skillContent(b));
export async function agentDirectory(root: string, agent: string, data: Manifest | null = null) {
  data ??= await readManifest(root);
  if (data.targets && Object.hasOwn(data.targets, agent)) return verifyTarget(data.targets[agent]);
  if (!Object.keys(data.entries[agent] ?? {}).length) return (await targetRecord(agent,{})).resolved;
  if (!agents.includes(agent)) throw Error('未知 Agent：请先配置安装目录');
  const agentDir = path.join(root, agent), base = path.join(agentDir, 'skills');
  if (!(await assertNoLink(agentDir))?.isDirectory() || !(await assertNoLink(base))?.isDirectory()) throw Error(`Agent skills 目录不存在: ${base}`);
  return fs.realpath(base);
}
export async function targetPath(root: string, agent: string, name: string) {
  validateName(name);
  return path.join(await agentDirectory(root, agent), name);
}
const manifestPath = (root: string) => path.join(root, 'skill-manager', 'manifest.json');
function activeEnvironment() { return environmentIdentity({name:process.env.SKM_ENV}); }
async function rawManifest(root:string):Promise<{value:unknown;revision:string|null}> {
  const file=manifestPath(root);await assertNoLink(path.dirname(file));
  const stat=await assertNoLink(file);if(!stat)return {value:null,revision:null};
  const bytes=await fs.readFile(file);return {value:JSON.parse(bytes.toString('utf8')),revision:sha(bytes)};
}
function environmentDocument(value:unknown):EnvironmentManifest {
  if (!isRecord(value) || value.version!==2 || !isRecord(value.environments) || !isRecord(value.groups) || !isRecord(value.sources)) {
    if(isRecord(value) && value.version===1)throw Error('旧版清单需要先用 sm migrate 预览并迁移');
    throw Error('无法识别的环境清单格式');
  }
  return value as unknown as EnvironmentManifest;
}
function selectedEnvironment(doc:EnvironmentManifest) {
  const identity=activeEnvironment(), selected=doc.environments[identity.name];
  if(selected && selected.identity.platform!==identity.platform) throw Error(`环境名称已由其他系统使用: ${identity.name}；请指定不同的 --env`);
  return {identity,selected};
}
function foreignRevision(doc:EnvironmentManifest,name:string) {
  const others=Object.fromEntries(Object.entries(doc.environments).filter(([key])=>key!==name));
  return sha(Buffer.from(JSON.stringify({environments:others,unassigned:doc.unassigned??null,abandoned:doc.abandoned??null})));
}
export async function readManifest(root: string): Promise<Manifest> {
  const {value}=await rawManifest(root);
  const doc:EnvironmentManifest=value===null ? {version:2,sources:{},groups:{},environments:{}} : environmentDocument(value);
  const {identity,selected}=selectedEnvironment(doc), revision=foreignRevision(doc,identity.name);
  return {version:1,entries:structuredClone(selected?.entries??{}),targets:structuredClone(selected?.targets??{}),groups:structuredClone(doc.groups),...(selected?.cliMappings?{cliMappings:structuredClone(selected.cliMappings)}:{}),revision};
}
async function writeRawManifest(root:string,value:unknown,expected:string|null) {
  const file=manifestPath(root),tmp=path.join(path.dirname(file),`.manifest-${uid()}.tmp`);
  await assertNoLink(path.dirname(file));await fs.mkdir(path.dirname(file),{recursive:true});await assertNoLink(path.dirname(file));
  const bytes=Buffer.from(JSON.stringify(value,null,2)+'\n');
  try {
    await fs.writeFile(tmp,bytes,{flag:'wx'});
    if((await rawManifest(root)).revision!==expected)throw Error('清单在写入期间发生变化');
    await fs.rename(tmp,file);return sha(bytes);
  } finally {await fs.rm(tmp,{force:true});}
}
function refreshSources(doc:EnvironmentManifest) {
  const sources:Record<string,string[]>=Object.create(null);
  const all=[...Object.values(doc.environments).map(env=>env.entries),...(doc.unassigned?[doc.unassigned.entries]:[])];
  for(const agents of all)for(const entries of Object.values(agents))for(const [name,entry] of Object.entries(entries)){
    if(entry.source===null)continue;
    if(!Object.hasOwn(sources,name))sources[name]=[];if(!sources[name].includes(entry.source))sources[name].push(entry.source);
  }
  doc.sources=sources;
}
function prepareManifest(doc:EnvironmentManifest,data:Manifest) {
  const {identity}=selectedEnvironment(doc);
  if(data.revision!==undefined && data.revision!==foreignRevision(doc,identity.name))throw Error('其他环境的清单在操作期间发生变化');
  const previousEntries=Object.values(doc.environments).map(env=>env.entries);
  const maintenance=doc.environments[identity.name]?.maintenance;
  doc.environments[identity.name]={identity,targets:structuredClone(data.targets??{}),entries:structuredClone(data.entries),...(data.cliMappings?{cliMappings:structuredClone(data.cliMappings)}:{}),...(maintenance?{maintenance:structuredClone(maintenance)}:{})};
  const previousGroups=doc.groups;doc.groups=structuredClone(data.groups??{});
  let sequence=Math.max(0,...Object.values(doc.groups).map(group=>Number.isSafeInteger(group.sequence) && group.sequence!>0 ? group.sequence! : 0));
  const ambiguousGroups=new Set<string>();
  const allEntries=[...previousEntries,...Object.values(doc.environments).map(env=>env.entries),...(doc.unassigned?[doc.unassigned.entries]:[])];
  for(const agents of allEntries)for(const skills of Object.values(agents))for(const [name,entry] of Object.entries(skills)) {
    if(!entry.sharedKey || !doc.groups[entry.sharedKey])continue;
    const group=doc.groups[entry.sharedKey];
    if(ambiguousGroups.has(entry.sharedKey))continue;
    if(group.skill && group.skill!==name){delete group.skill;delete group.sequence;ambiguousGroups.add(entry.sharedKey);continue;}
    group.skill=name;
    if(group.sequence===undefined)group.sequence=++sequence;
  }
  for(const [other,env] of Object.entries(doc.environments))if(other!==identity.name)for(const skills of Object.values(env.entries))for(const entry of Object.values(skills))
    if(entry.sharedKey && previousGroups[entry.sharedKey] && !doc.groups[entry.sharedKey])throw Error('其他环境仍引用被移除的共享记录: '+other);
  for(const skills of Object.values(doc.unassigned?.entries??{}))for(const entry of Object.values(skills))
    if(entry.sharedKey && previousGroups[entry.sharedKey] && !doc.groups[entry.sharedKey])throw Error('待归属记录仍引用被移除的共享记录');
  refreshSources(doc);
  return doc;
}
async function synchronizePlatformBindings(root:string,previous:EnvironmentManifest,updated:EnvironmentManifest,data:Manifest) {
  const active=activeEnvironment(),prior=previous.environments[active.name];
  if(!prior)return;
  for(const [agent,entries] of Object.entries(prior.entries))for(const [name,old] of Object.entries(entries)) {
    const next=data.entries[agent]?.[name];
    if(!old.sharedKey || !next?.sharedKey || old.mode!=='shared' || next.mode!=='shared' || same(old,next))continue;
    const middle=path.join(root,'skill-manager','local',environmentIdentity().name,name);
    for(const [environment,env] of Object.entries(previous.environments)) {
      if(environment===active.name)continue;
      for(const [peer,skills] of Object.entries(env.entries)) {
        const entry=skills[name],record=env.targets[peer];
        if(!entry || entry.sharedKey!==old.sharedKey || !record || !belongsToPlatform(record,active.platform))continue;
        let state:PathState;
        try {const dest=path.join(await verifyTarget(record),name);state=await pathState(dest);if(state.kind!=='link' || !samePhysical(path.resolve(path.dirname(dest),state.target),middle))continue;}
        catch {continue;}
        if(entry.localChanges)throw Error('Shared peer has unresolved local changes: '+peer+'/'+name);
        const target=updated.environments[environment].entries[peer][name];
        target.source=next.source;target.ref=next.ref;target.cli=structuredClone(next.cli);target.baseline=structuredClone(next.baseline);
        target.commit=next.commit;target.sharedKey=next.sharedKey;target.sharedDir=next.sharedDir;
        if(next.sharedVariant)target.sharedVariant=next.sharedVariant;else delete target.sharedVariant;
        delete target.localChanges;delete target.upstreamBaseline;
      }
    }
  }
  refreshSources(updated);
}
export async function saveManifest(root: string, data: Manifest) {
  const current=await rawManifest(root);
  const previous:EnvironmentManifest=current.value===null ? {version:2,sources:{},groups:{},environments:{}} : environmentDocument(current.value);
  const doc=prepareManifest(structuredClone(previous),data);
  await synchronizePlatformBindings(root,previous,doc,data);
  data.groups=structuredClone(doc.groups);
  data.revision=foreignRevision(doc,activeEnvironment().name);
  await writeRawManifest(root,doc,current.revision);
}
export async function migrateManifest(root:string,opts:ChangeOptions={}) {
  const run=async()=>{
    const current=await rawManifest(root);
    if(current.value===null)throw Error('没有需要迁移的清单');
    if(isRecord(current.value) && current.value.version===2) {
      const old=environmentDocument(current.value),next=migrateSystemEnvironments(old);
      if(same(old,next))return {status:'already-migrated'};
      opts.review?.({previous:old,result:next,revision:current.revision});
      if(!opts.apply)return {environments:Object.keys(next.environments).sort()};
      const backup=await createBackup(root,old as unknown as Manifest,[],'migrate-environments');
      await writeRawManifest(root,next,current.revision);
      return {environments:Object.keys(next.environments).sort(),backup};
    }
    const legacy=current.value as Manifest, identity=activeEnvironment();
    const result=migrateEnvironmentManifest(legacy,identity);
    opts.log?.(`迁移到环境 ${identity.name}；保留未归属 Agent: ${result.unassignedAgents.join(', ') || '无'}`);
    opts.review?.({identity,legacy,revision:current.revision,result});
    if(!opts.apply)return {environment:identity.name,assignedAgents:result.assignedAgents,unassignedAgents:result.unassignedAgents};
    const backup=await createBackup(root,legacy,[],'migrate-manifest');
    if((await rawManifest(root)).revision!==current.revision)throw Error('清单在迁移期间变化，备份保留于: '+backup);
    await writeRawManifest(root,result.data,current.revision);
    opts.log?.('原清单备份: '+backup);
    return {environment:identity.name,assignedAgents:result.assignedAgents,unassignedAgents:result.unassignedAgents,backup};
  };
  return opts.apply ? withLock(root,run) : run();
}
export async function importEnvironmentAgent(root:string,agent:string,directory:string|undefined,opts:ChangeOptions={}) {
  if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(agent)||badKeys.has(agent))throw Error('无效的 Agent 名称');
  const run=async()=>{
    const current=await rawManifest(root),doc=environmentDocument(current.value),{identity,selected}=selectedEnvironment(doc);
    const pending=doc.unassigned?.entries[agent],old=doc.unassigned?.targets[agent];
    if(!pending && !old)throw Error('没有该 Agent 的待归属记录');
    for(const [name,entry] of Object.entries(pending??{})){validateName(name);if(entry.source!==null)safeSource(entry.source);}
    const record=directory ? await targetRecord(agent,{directory}) : old && belongsToPlatform(old,identity.platform) ? old : null;
    if(!record)throw Error('原目标不适用于当前系统，请用 --path 指定当前 Agent 目录');
    const physical=await verifyTarget(record);
    const stateDir=await resolvedDirectory(path.join(root,'skill-manager'));
    if(samePhysical(physical,stateDir)||nestedPaths(physical,stateDir))throw Error('安装目录不能与管理器状态目录重叠');
    for(const [peer,target] of Object.entries(selected?.targets??{}))if(peer!==agent){
      const peerDir=await verifyTarget(target);
      if(nestedPaths(physical,peerDir))throw Error(`安装目录不能与 ${peer} 的目录互相嵌套`);
      if(samePhysical(physical,peerDir))for(const [name,entry] of Object.entries(pending??{})){
        const other=selected?.entries[peer]?.[name];
        if(other && (entry.mode!=='shared'||other.mode!=='shared'||!entry.sharedKey||entry.sharedKey!==other.sharedKey))throw Error(`与 ${peer} 的 ${name} 登记冲突`);
      }
    }
    const oldTarget=selected?.targets[agent];
    if(oldTarget && !samePhysical(await verifyTarget(oldTarget),physical))throw Error('当前环境已配置不同目标，拒绝导入');
    const present=selected?.entries[agent]??{};
    for(const name of Object.keys(pending??{}))if(Object.hasOwn(present,name))throw Error('当前环境已有同名登记: '+name);
    const state=selected??{identity,targets:{},entries:{}};
    state.targets[agent]=record;state.entries[agent]={...present,...structuredClone(pending??{})};doc.environments[identity.name]=state;
    if(doc.unassigned){delete doc.unassigned.entries[agent];delete doc.unassigned.targets[agent];if(!Object.keys(doc.unassigned.entries).length&&!Object.keys(doc.unassigned.targets).length)delete doc.unassigned;}
    const names=Object.keys(pending??{}).sort();
    opts.log?.(`导入 ${agent} 到 ${identity.name}: ${record.directory}；不安装或修改 skill 文件`);
    opts.review?.({agent,identity,record,names,originalRevision:current.revision,doc});
    if(!opts.apply)return {agent,environment:identity.name,target:record.directory,names};
    const backup=await createBackup(root,current.value as Manifest,[],'import-environment');
    if(!samePhysical(await verifyTarget(record),physical))throw Error('导入期间目标目录发生变化，备份: '+backup);
    await writeRawManifest(root,doc,current.revision);
    return {agent,environment:identity.name,target:record.directory,names,backup};
  };
  return opts.apply?withLock(root,run):run();
}
export async function environmentInventory(root:string) {
  const {value}=await rawManifest(root),active=activeEnvironment(),local=await readLocalAvailability(root);
  if(value===null)return {active,local,environments:[],unassigned:[],abandoned:[],reminders:[]};
  const doc=environmentDocument(value);selectedEnvironment(doc);
  let reminders:ReturnType<typeof maintenanceReminders>=[],reminderWarning:string|undefined;
  try {reminders=maintenanceReminders(doc,new Date().toISOString());}catch(error){reminderWarning='无法检查维护提醒: '+errorMessage(error);}
  return {active,local,environments:Object.values(doc.environments).map(env=>({identity:env.identity,agents:Object.keys(env.entries).sort(),targets:Object.keys(env.targets).sort()})),unassigned:Object.keys(doc.unassigned?.entries??{}).sort(),abandoned:(doc.abandoned??[]).map(({environment,agent})=>({environment,agent})),reminders,...(reminderWarning?{reminderWarning}:{})};
}
async function recordSkillMaintenance(root:string,names:string[]) {
  const current=await rawManifest(root);if(current.value===null)throw Error('清单不存在');
  const doc=environmentDocument(current.value),before=JSON.stringify(doc);
  observeSkillMaintenance(doc,names,activeEnvironment().name,new Date().toISOString());
  if(JSON.stringify(doc)!==before)await writeRawManifest(root,doc,current.revision);
}
async function initializeMaintenanceObservations(root:string) {
  const needed=(doc:EnvironmentManifest)=>Object.values(doc.environments).some(state=>Object.values(state.entries).some(skills=>Object.keys(skills).some(name=>!Object.hasOwn(state.maintenance??{},name))));
  const first=await rawManifest(root);if(first.value===null || !needed(environmentDocument(first.value)))return false;
  return withLock(root,async()=>{
    const current=await rawManifest(root);if(current.value===null)return false;
    const doc=environmentDocument(current.value);if(!needed(doc))return false;
    const names=[...new Set(Object.values(doc.environments).flatMap(state=>Object.values(state.entries).flatMap(skills=>Object.keys(skills))))];
    observeSkillMaintenance(doc,names,'',new Date().toISOString());
    await writeRawManifest(root,doc,current.revision);return true;
  });
}
async function logMaintenanceReminders(root:string,names:string[],log:Log) {
  try {
    const current=await rawManifest(root);if(current.value===null)return;
    for(const item of maintenanceReminders(environmentDocument(current.value),new Date().toISOString()))
      if(names.includes(item.skill))log(`维护提醒: ${item.environment}/${item.skill} 已超过三个月未维护（${item.since}）；保留其版本和绑定。`);
  } catch(error) {log('无法检查维护提醒: '+errorMessage(error));}
}
async function finishSkillMaintenance(root:string,names:string[],log:Log) {
  try {await recordSkillMaintenance(root,names);return undefined;}
  catch(error) {const warning='操作已完成，但维护时间未记录: '+errorMessage(error);log(warning);return warning;}
}

// Stop managing one agent without deleting its installed skills. Accessible
// shared links become independent copies before their registration is archived.
export async function abandonAgent(root:string,agent:string,environment:string|undefined,opts:ChangeOptions={}) {
  validateName(agent);
  const run=async()=>{
    const current=await rawManifest(root),doc=environmentDocument(current.value),identity=activeEnvironment();
    if(environment && environment!=='unassigned')environmentIdentity({name:environment});
    const local=doc.environments[identity.name];
    const environmentName=environment ?? (local && (Object.hasOwn(local.entries,agent) || Object.hasOwn(local.targets,agent)) ? identity.name : 'unassigned');
    if(environmentName!=='unassigned' && !Object.hasOwn(doc.environments,environmentName))throw Error('找不到指定环境');
    const pending=environmentName==='unassigned',state=pending ? doc.unassigned : doc.environments[environmentName];
    if(!state || (!Object.hasOwn(state.entries,agent) && !Object.hasOwn(state.targets,agent)))throw Error('没有该环境的 Agent 登记');
    const entries=structuredClone(state.entries[agent]??{}),target=state.targets[agent];
    const otherEnv=pending ? undefined : doc.environments[environmentName];
    const sameHost=pending || Boolean(otherEnv && otherEnv.identity.platform===identity.platform);
    const warnings:string[]=[],moves:Array<{dest:string;canonical:string;link:string;content:Snapshot}>=[];
    let directory:string|undefined;
    if(target && sameHost && belongsToPlatform(target,identity.platform))try{
      const resolved=await verifyTarget(target),info=await statSafe(resolved);
      if(!info?.isDirectory())throw Error('目标目录不存在');directory=resolved;
    }catch{warnings.push('旧目标不可访问；旧链接可能看到共享内容的后续变化');}
    else warnings.push('旧目标不在当前环境或没有路径；旧链接可能看到共享内容的后续变化');
    if(directory){
      let overlap=false;
      for(const [name,env] of Object.entries(doc.environments))for(const [other,record] of Object.entries(env.targets)){
        if(name===environmentName && other===agent)continue;
        if(env.identity.platform!==identity.platform)continue;
        try{if(samePhysical(await verifyTarget(record),directory))overlap=true;}catch{overlap=true;}
      }
      if(overlap)warnings.push('旧目标与其他 Agent 共用或无法核实；保留旧链接，可能看到共享内容的后续变化');
      else for(const [name,entry] of Object.entries(entries)){
        validateName(name);if(entry.mode!=='shared')continue;
        const dest=path.join(directory,name),stat=await statSafe(dest);
        if(!stat){warnings.push(name+' 的旧链接不可访问，可能看到共享内容的后续变化');continue;}
        if(!stat?.isSymbolicLink())continue;
        try {
          const canonical=await sharedLocation(root,name,entry);
          if(!samePhysical(await fs.realpath(dest),await fs.realpath(canonical)))throw Error('链接目标不一致');
          const content=await snapshot(canonical);if(!content)throw Error('共享内容不存在');
          moves.push({dest,canonical,link:await fs.readlink(dest),content});
        } catch {warnings.push(name+' 的旧链接无法核实；保留原状，可能看到共享内容的后续变化');}
      }
    }
    const result={agent,environment:environmentName,independentCopies:moves.map(x=>x.dest),warnings};
    opts.log?.(`停止同步 ${environmentName}/${agent}；保留安装文件，${moves.length} 个共享链接转为独立副本`);
    for(const warning of warnings)opts.log?.('注意: '+warning);
    opts.review?.({action:'abandon',revision:current.revision,agent,environment:environmentName,entries,target,moves,result});
    if(!opts.apply)return result;
    const backup=await backupState(root,await readManifest(root),moves.flatMap(x=>[x.dest,x.canonical]),'abandon-'+agent);
    const changed:Array<{dest:string;held:string;installed:boolean;content:Snapshot;link:string}>=[];
    try {
      if((await rawManifest(root)).revision!==current.revision)throw Error('清单在操作期间发生变化');
      for(const item of moves){
        const next=path.join(path.dirname(item.dest),'.sm-abandon-new-'+uid()),held=path.join(path.dirname(item.dest),'.sm-abandon-old-'+uid());
        try {
          await fs.cp(item.canonical,next,{recursive:true,errorOnExist:true,force:false});
          if(!same(await snapshot(next),item.content) || !same(await snapshot(item.canonical),item.content) || await fs.readlink(item.dest)!==item.link)throw Error('旧链接或内容在操作期间发生变化');
          await fs.rename(item.dest,held);const change={dest:item.dest,held,installed:false,content:item.content,link:item.link};changed.push(change);
          await fs.rename(next,item.dest);change.installed=true;
        } finally {await fs.rm(next,{recursive:true,force:true});}
      }
      doc.abandoned ??= [];doc.abandoned.push({environment:environmentName,agent,...(target?{target}:{}),entries});
      delete state.entries[agent];delete state.targets[agent];
      if(pending && doc.unassigned && !Object.keys(doc.unassigned.entries).length && !Object.keys(doc.unassigned.targets).length)delete doc.unassigned;
      refreshSources(doc);
      await writeRawManifest(root,doc,current.revision);
    } catch(error) {
      const failures:string[]=[];
      for(const item of changed.reverse())try{
        if(item.installed){if(!same(await snapshot(item.dest),item.content))throw Error('独立副本已改变，保留当前文件');await fs.rm(item.dest,{recursive:true,force:true});}
        await fs.rename(item.held,item.dest);
      }catch(e){failures.push(errorMessage(e));}
      throw Error('停止同步失败；备份: '+backup+'；'+errorMessage(error)+(failures.length?'；恢复失败: '+failures.join('; '):''));
    }
    for(const item of changed)await discardHeld(item.held,'link',null,item.link,opts.log);
    opts.log?.('清单与旧链接备份: '+backup);return {...result,backup};
  };
  return opts.apply ? withLock(root,run) : run();
}
export async function withLock<T>(root: string, fn: () => Promise<T>): Promise<T> {
  const parent = path.dirname(manifestPath(root)), lock = path.join(parent, '.skillmgr-lock');
  await assertNoLink(parent);
  await fs.mkdir(parent, {recursive: true});
  await assertNoLink(parent);
  try { await fs.mkdir(lock); } catch (err) { if (err instanceof Error && 'code' in err && err.code === 'EEXIST') throw Error(`另一个操作正在运行或锁未清理: ${lock}`); throw err; }
  try { return await fn(); } finally { await fs.rmdir(lock); }
}
function safeSource(source: string) {
  if (!source || source.startsWith('-') || source.includes('\0')) throw Error('无效来源');
  try { const url = new URL(source); if (url.username || url.password || url.search) throw Error('来源地址不得包含凭据或查询参数'); }
  catch (err) { if (err instanceof Error && err.message.includes('不得')) throw err; }
  return source;
}
async function stageSkill(entry: SkillEntry, name: string, stage: string): Promise<StageResult> {
  if(entry.source===null)throw Error('本地 skill 没有远程来源，请先绑定来源');
  let source;
  try {
    source = await resolveSource(safeSource(entry.source), {cwd: stage, ...(entry.ref ? {ref: entry.ref} : {})});
    const warnings: string[] = [];
    const result = await installSkills(source, {cwd: stage, scope: 'project', skills: [name], agents: ['universal'], mode: 'copy', lockfile: false, telemetry: false, duplicates: 'error', symlinks: 'reject', onWarning: w => warnings.push(w.message)});
    if (warnings.length || result.failed.length) throw Error([...warnings, ...result.failed.map(e => e.message)].join('\n'));
    const dir = path.join(stage, '.agents', 'skills', name);
    if (!await snapshot(dir) || !(await statSafe(path.join(dir, 'SKILL.md')))?.isFile()) throw Error('来源中未找到预期 skill');
    return {dir, commit: source.source.commit ?? null};
  } finally { if (source) await source.dispose(); }
}
export async function inStage<T>(entry: SkillEntry, name: string, fn: (stage: StageResult) => Promise<T>, fetch: FetchSkill = stageSkill): Promise<T> {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), 'skillmgr-'));
  try { const resolved = await fetch(entry, name, stage); return await fn(resolved); }
  finally { await fs.rm(stage, {recursive: true, force: true}); }
}
function changeList(before: Snapshot | null, after: Snapshot | null) {
  before=skillContent(before); after=skillContent(after);
  const paths = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].sort();
  return paths.filter(p => before?.[p] !== after?.[p]).map(p => ({name: p, kind: !before?.[p] ? '新增' : !after?.[p] ? '删除' : '修改'}));
}
export async function showDiff(oldDir: string, newDir: string, before: Snapshot | null, after: Snapshot | null, details = true, log: Log = output) {
  const changes = changeList(before, after);
  if (!changes.length) { log('文件内容相同'); return; }
  for (const item of changes) {
    log(`${item.kind} ${item.name}`);
    if (!details) continue;
    const a = before?.[item.name] ? await fs.readFile(path.join(oldDir, item.name)) : Buffer.alloc(0);
    const b = after?.[item.name] ? await fs.readFile(path.join(newDir, item.name)) : Buffer.alloc(0);
    if (a.includes(0) || b.includes(0)) { log('  二进制文件'); continue; }
    log(createTwoFilesPatch('当前/' + item.name, '上游/' + item.name, a.toString('utf8'), b.toString('utf8')));
  }
}
async function protectExternal(root: string,data: Manifest,agent: string,name: string) {
  const record = data.targets?.[agent];
  const physical = await agentDirectory(root,agent,data);
  const paths = new Set([physical, ...(record?.directory ? [record.directory] : [])]);
  for (const dir of paths) await assertNotExternallyManaged(dir,name);
}
function getEntry(data: Manifest, agent: string, name: string): SkillEntry | null { return Object.hasOwn(data.entries, agent) && Object.hasOwn(data.entries[agent], name) ? data.entries[agent][name] : null; }
interface InventoryRow {
  agent: string;
  name?: string;
  directory?: string;
  source?: string;
  mode?: 'shared' | 'copy';
  owner?: string;
  status: 'installed' | 'unregistered' | 'missing' | 'external' | 'invalid-link' | 'local' | 'modified' | 'unknown-baseline' | 'unavailable';
  historicalSource?: string;
  detail?: string;
  ref?: string | null;
  commit?: string | null;
  cli?: SkillEntry['cli'];
  sharedPath?: string;
  localChanges?: boolean;
  pluginVersion?: PluginVersionStatus;
}
export async function list(root: string, data: Manifest, log: Log = output, collect?: (row: InventoryRow) => void) {
  const readPluginVersion=createPluginVersionReader();
  const knownAgents = [...new Set([...agents, ...Object.keys(data.targets ?? {})])];
  for (const agent of knownAgents) {
    let dir;
    try { dir = await agentDirectory(root, agent, data); } catch (error) { if (!data.targets?.[agent] && !Object.keys(data.entries[agent] ?? {}).length) continue; log(`${agent}: ${errorMessage(error)}`); collect?.({agent,status:'unavailable',detail:errorMessage(error)});continue; }
    const exists = await statSafe(dir);
    if (!exists && !data.targets?.[agent] && !Object.keys(data.entries[agent] ?? {}).length) continue;
    if (!exists) {log(`${agent}: 目录不存在`);collect?.({agent,directory:dir,status:'unavailable',detail:'目录不存在'});}
    const seen = new Set<string>();
    for (const ent of (exists ? await fs.readdir(dir, {withFileTypes: true}) : []).sort((a,b) => a.name.localeCompare(b.name))) {
      if (ent.name.startsWith('.') || (!ent.isDirectory() && !ent.isSymbolicLink())) continue;
      seen.add(process.platform === 'win32' ? ent.name.toLowerCase() : ent.name);
      const entry = getEntry(data, agent, ent.name), owner = entry?.cliTakeover ? null : nativeOwner(ent.name);
      let label = owner ? 'CLI 管理: ' + owner : entry ? entry.source ?? '本地 skill' : '未登记';
      let status: InventoryRow['status'] = owner ? 'external' : entry ? 'installed' : 'unregistered';
      let detail: string | undefined = entry?.localChanges ? '保留的本地差异尚未解决' : undefined;
      let historicalSource: string | undefined;
      const markContent = (actual: Snapshot | null, baseline: Snapshot | null | undefined) => {
        if (entry?.source===null || entry?.localChanges) {
          status='local'; historicalSource=entry.historicalSource ?? entry.source ?? undefined; detail='用户声明的本地 skill';
          label='本地 skill'+(historicalSource ? ' [历史来源: '+historicalSource+']' : '');
        } else if (baseline != null && !sameSkillContent(actual,baseline)) {
          status='modified'; detail='内容与远程基线不同，需要选择同步远程或声明本地'; label+=' [需要选择]';
        } else if (baseline == null) {
          status='unknown-baseline'; detail='远程内容基线未知'; label += ' [基线未知]';
        }
      };
      if (entry?.localChanges) label += ' [保留本地差异]';
      let sharedPath: string | undefined;
      if (ent.isSymbolicLink()) {
        if (entry?.mode === 'shared') {
          try {
            const state=await inspectTarget(root,ent.name,entry,path.join(dir,ent.name));
            sharedPath = await fs.realpath(path.join(dir,ent.name));
            label += ' [共享]';
            const baseline=entry.sharedKey ? data.groups?.[entry.sharedKey]?.baseline : null;
            markContent(state.content,baseline);
          }
          catch (error) { detail=errorMessage(error);status='invalid-link';label += ' [链接异常: ' + detail + ']'; }
        } else {
          let related = null;
          if (!entry) {
            for (const peer of await sameDestinationPeers(root,data,agent,ent.name)) {
              const other = getEntry(data,peer,ent.name);
              if (other?.mode !== 'shared') continue;
              try { await inspectTarget(root,ent.name,other,path.join(dir,ent.name)); related=peer; break; } catch {}
            }
          }
          detail=related ? `与 ${related} 共用目录` : '外部链接';
          status='external';
          label += ' ['+detail+']';
        }
      } else if (entry?.mode === 'shared') {
        status='invalid-link'; detail='共享链接被替换为目录'; label += ' ['+detail+']';
      } else if (entry?.mode === 'copy') {
        label += ' [独立]';
        markContent(await snapshot(path.join(dir,ent.name)),entry.baseline);
      }
      const pluginVersion:PluginVersionStatus|undefined=entry ? status==='installed' ? await readPluginVersion(agent,ent.name,entry) : {status:'unknown'} : undefined;
      if(pluginVersion)label+=' [\u63d2\u4ef6\u7248\u672c: '+(pluginVersion.status==='match'?'\u4e00\u81f4':pluginVersion.status==='mismatch'?'\u4e0d\u4e00\u81f4':'\u672a\u77e5')+']';
      log(`${agent.padEnd(9)} ${ent.name.padEnd(35)} ${label}`);
      const group = entry?.sharedKey ? data.groups?.[entry.sharedKey] : undefined;
      collect?.({agent,name:ent.name,directory:path.join(dir,ent.name),source:entry?.localChanges ? undefined : entry?.source ?? undefined,historicalSource,mode:entry?.mode,owner:owner??undefined,status,detail,
        ref:entry?.ref,commit:group?.commit ?? entry?.commit,cli:entry?.cli,sharedPath,pluginVersion,localChanges:Boolean(entry?.source===null || entry?.localChanges)});
    }
    for (const [name, entry] of Object.entries(data.entries[agent] ?? {})) {
      if (!seen.has(process.platform === 'win32' ? name.toLowerCase() : name)) {
        log(`${agent.padEnd(9)} ${name.padEnd(35)} ${entry.source} [已登记，未安装或缺失]`);
        const group = entry.sharedKey ? data.groups?.[entry.sharedKey] : undefined;
        collect?.({agent,name,directory:path.join(dir,name),source:entry.source ?? undefined,mode:entry.mode,status:'missing',
          ref:entry.ref,commit:group?.commit ?? entry.commit,cli:entry.cli});
      }
    }
  }
}
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function readDeclaredBins(value: unknown): unknown {
  if (!isRecord(value) || !isRecord(value.metadata) || !isRecord(value.metadata.requires)) return undefined;
  return value.metadata.requires.bins;
}
export async function declaredBins(dir: string): Promise<string[]> {
  const file = path.join(dir, 'SKILL.md');
  const info = await statSafe(file);
  if (!info) return [];
  const text = (await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, '');
  const match = text.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|\s*$)/);
  if (!match) return [];
  const header: unknown = parseYaml(match[1]);
  const bins = readDeclaredBins(header);
  if (bins === undefined) return [];
  if (!Array.isArray(bins) || bins.some(x => typeof x !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(x))) throw Error('skill CLI 依赖声明无效');
  return [...new Set(bins)];
}
export async function verifyDeclaredCli(entry: SkillEntry, dirs: string[]) {
  const found = new Set();
  for (const dir of dirs) for (const bin of await declaredBins(dir)) found.add(bin);
  if (found.size && (!entry.cli || found.size !== 1 || !found.has(entry.cli.name) || !entry.ref))
    throw Error('skill 声明依赖 CLI: ' + [...found].join(', ') + '；需要已验证的 CLI 版本与来源 ref，无法确定时禁止通用更新');
}
function readCliVersion(cli: string): Promise<string> {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(cli)) throw Error('CLI 名称无效');
  return new Promise<string>((resolve, reject) => {
    const win = process.platform === 'win32';
    const command = win ? 'powershell.exe' : cli;
    const args = win ? ['-NoLogo','-NoProfile','-NonInteractive','-Command', `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $cmd = Get-Command -Name '${cli}' -CommandType Application -ErrorAction Stop | Select-Object -First 1 -ExpandProperty Source; & $cmd --version`] : ['--version'];
    const child = spawn(command, args, {shell: false, windowsHide: true, stdio: ['ignore','pipe','pipe']});
    let out = '', errout = '';
    child.stdout.on('data', c => { out += c; if (out.length > 16384) child.kill(); });
    child.stderr.on('data', c => { errout += c; if (errout.length > 16384) child.kill(); });
    const timer = setTimeout(() => child.kill(), 10000);
    child.on('error', err => { clearTimeout(timer); reject(err); });
    child.on('close', code => { clearTimeout(timer); if (code !== 0) reject(Error(`无法读取 ${cli} 版本: ${errout.trim()}`)); else resolve(out.trim()); });
  });
}
export async function verifyCli(entry: SkillEntry, getVersion?: VersionReader) {
  if (!entry.cli) return;
  const read=getVersion ?? (entry.cli.name==='lark-cli' ? async()=> (await observeLarkCli()).version : readCliVersion);
  const text = await read(entry.cli.name);
  const match = text.match(/\b\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?\b/);
  if (!match || match[0] !== entry.cli.version) throw Error(`${entry.cli.name} 版本不匹配：要求 ${entry.cli.version}，实际 ${text || '未知'}`);
}
const samePhysical = (a: string,b: string) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
function groupKey(name: string, entry: SkillEntry) {
  const source=entry.source ?? entry.historicalSource ?? null;
  const ref=entry.source===null ? entry.historicalRef ?? null : entry.ref;
  return sha(Buffer.from(JSON.stringify(entry.sharedVariant ? [name, source, ref, entry.cli, entry.sharedVariant] : [name, source, ref, entry.cli])));
}
function safeSharedName(name: string) {
  const trimmed = name.replace(/\.+$/, '');
  const base = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(trimmed) ? `skill-${trimmed}` : trimmed;
  return base || 'skill';
}
function validSharedDirectory(name: unknown): name is string {
  return typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name) && !name.endsWith('.') && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
}
function requireGroupDirectory(group:{directory:string}|undefined,directory:string|undefined) {
  if(!group || !validSharedDirectory(group.directory) || !validSharedDirectory(directory) || !samePhysical(group.directory,directory))throw Error('共享组与目录登记不一致');
}
async function allocateSharedDirectory(root: string, data: Manifest, name: string, ref?:string|null, commit?:string|null, versioned=false, identity?:string) {
  const store = path.join(root, 'skill-manager', 'store');
  for (const p of [path.dirname(store), store]) {
    const info = await assertNoLink(p);
    if (info && !info.isDirectory()) throw Error(`共享目录不是目录: ${p}`);
  }
  const used = new Set(Object.values(data.groups ?? {}).map(group => {
    if (!validSharedDirectory(group.directory)) throw Error('共享目录记录无效，请先迁移旧数据');
    return group.directory.toLowerCase();
  }));
  try { for (const item of await fs.readdir(store)) used.add(item.toLowerCase()); }
  catch (error) { if (!missing(error)) throw error; }
  const base = safeSharedName(name), version=ref && /^v?\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(ref) ? ref.replace('+','-') : versioned ? commit?.slice(0,12) : undefined;
  let candidate = version ? `${base}-${version}` : base;
  if (used.has(candidate.toLowerCase()) && commit && version!==commit.slice(0,12)) candidate=`${candidate}-${commit.slice(0,12)}`;
  if (used.has(candidate.toLowerCase()) && identity) candidate=`${candidate}-${identity.slice(0,8)}`;
  if (used.has(candidate.toLowerCase())) throw Error('共享版本目录已存在，不能覆盖: '+candidate);
  return candidate;
}
async function sharedLocation(root: string, name: string, entry: SkillEntry) {
  if (entry.sharedKey !== groupKey(name, entry) || !validSharedDirectory(entry.sharedDir)) throw Error('共享记录无效，请先迁移旧数据');
  const manager = path.join(root, 'skill-manager'), store = path.join(manager, 'store'), canonical = path.join(store, entry.sharedDir);
  for (const p of [manager, store, canonical]) {
    const info = await assertNoLink(p);
    if (info && !info.isDirectory()) throw Error(`共享目录不是目录: ${p}`);
  }
  return canonical;
}
type RetentionPlan={versions:Array<{name:string;key:string;group:NonNullable<Manifest['groups']>[string]}>;backups:Array<{name:string;fingerprint:string}>;currentBackupExpires:boolean;warning?:string};
// shortcut: empty directory edits are indistinguishable, upgrade when snapshots record directories.
async function hasEmptyDirectories(directory:string):Promise<boolean> {
  if(!(await assertNoLink(directory))?.isDirectory())throw Error('版本目录不存在或类型无效: '+directory);
  const entries=await fs.readdir(directory,{withFileTypes:true});
  if(!entries.length)return true;
  for(const entry of entries)if(entry.isDirectory() && await hasEmptyDirectories(path.join(directory,entry.name)))return true;
  return false;
}
async function planRetention(root:string,next:Manifest,names:string[],backupKeys:string[],ignoreBackup?:string):Promise<RetentionPlan> {
  const {value}=await rawManifest(root);
  const previous:EnvironmentManifest=value===null ? {version:2,sources:{},groups:{},environments:{}} : environmentDocument(value);
  const doc=prepareManifest(structuredClone(previous),next);
  await synchronizePlatformBindings(root,previous,doc,next);
  const store=path.join(root,'skill-manager','store'),versions:RetentionPlan['versions']=[];
  await assertNoLink(path.dirname(store));await assertNoLink(store);
  let protectedTargets:Set<string>;
  try {protectedTargets=new Set(await protectedBackupTargets(root,ignoreBackup));}
  catch(error) {return {versions:[],backups:[],currentBackupExpires:false,warning:'无法核实备份，跳过本次版本和备份清理: '+errorMessage(error)};}
  for(const name of names)for(const key of expiredSharedVersions(doc,name)) {
    const group=doc.groups[key];
    if(!group || !validSharedDirectory(group.directory) || !group.baseline)continue;
    if(protectedTargets.has(group.directory.toLowerCase()))continue;
    if(Object.entries(doc.groups).some(([other,item])=>other!==key && item.directory.toLowerCase()===group.directory.toLowerCase()))continue;
    try {
      const directory=path.join(store,group.directory);
      if(same(await snapshot(directory),group.baseline) && !await hasEmptyDirectories(directory))versions.push({name,key,group:structuredClone(group)});
    } catch { /* Unverifiable content is retained. */ }
  }
  const live=new Set(Object.keys(doc.groups));for(const item of versions)live.delete(item.key);
  try {
    const associations=await versionBackupAssociations(root),links=[backupKeys,...associations.map(item=>item.keys)];
    for(const item of associations)if(!item.cleanable)for(const key of item.keys)if(doc.groups[key])live.add(key);
    let changed=true;
    while(changed) {
      changed=false;
      for(const keys of links)if(keys.some(key=>live.has(key)))for(const key of keys)if(doc.groups[key] && !live.has(key)){live.add(key);changed=true;}
    }
    const retainedVersions=versions.filter(item=>!live.has(item.key));
    const backups=associations.filter(item=>item.cleanable && item.keys.every(key=>!live.has(key))).map(({name,fingerprint})=>({name,fingerprint}));
    return {versions:retainedVersions,backups,currentBackupExpires:backupKeys.length>0 && backupKeys.every(key=>!live.has(key))};
  }
  catch(error) {return {versions:[],backups:[],currentBackupExpires:false,warning:'无法核实备份，跳过本次版本和备份清理: '+errorMessage(error)};}
}
async function pruneAfterUpdate(root:string,_names:string[],backup:string,plan:RetentionPlan,log:Log) {
  try {await markVersionBackupComplete(root,backup);} catch(error) {log('保留无法标记的备份: '+errorMessage(error));return;}
  if(plan.warning)return;
  if(!plan.versions.length && !plan.backups.length && !plan.currentBackupExpires)return;
  const held:Array<{original:string;path:string;content:Snapshot}>=[];
  let staged:Awaited<ReturnType<typeof stageVersionBackups>>|undefined,committed=false;
  try {
    const current=await rawManifest(root);if(current.value===null)throw Error('清单缺失');
    const doc=environmentDocument(current.value),store=path.join(root,'skill-manager','store');
    await assertNoLink(path.dirname(store));await assertNoLink(store);
    const pinned=new Set(await protectedBackupTargets(root)),keys=new Set(plan.versions.map(item=>item.key));
    for(const item of plan.versions) {
      const group=doc.groups[item.key];
      if(!group || !same(group,item.group) || !expiredSharedVersions(doc,item.name).includes(item.key) || pinned.has(group.directory.toLowerCase()))throw Error('过期版本引用已变化');
      if(!validSharedDirectory(group.directory) || !group.baseline || Object.entries(doc.groups).some(([other,value])=>other!==item.key && value.directory.toLowerCase()===group.directory.toLowerCase()))throw Error('过期版本目录无法核实');
      const directory=path.join(store,group.directory);
      if(!same(await snapshot(directory),group.baseline) || await hasEmptyDirectories(directory))throw Error('过期版本内容已变化');
    }
    const live=new Set(Object.keys(doc.groups));for(const key of keys)live.delete(key);
    const eligible=await planVersionBackups(root,live),allowed=[...plan.backups];
    if(plan.currentBackupExpires) {
      const currentBackup=eligible.find(item=>item.name===path.basename(backup));
      if(!currentBackup)throw Error('本次备份仍被保留版本引用');
      allowed.push(currentBackup);
    }
    const approved=new Map(allowed.map(item=>[item.name,item.fingerprint]));
    for(const item of await versionBackupAssociations(root))if(item.keys.some(key=>keys.has(key)) && approved.get(item.name)!==item.fingerprint)throw Error('存在未预览的版本备份引用: '+item.name);
    staged=await stageVersionBackups(root,live,allowed);
    for(const item of plan.versions) {
      const original=path.join(store,item.group.directory),target=path.join(store,'.sm-expired-'+uid());
      if(!same(await snapshot(original),item.group.baseline) || await hasEmptyDirectories(original))throw Error('清理期间版本内容发生变化');
      await fs.rename(original,target);held.push({original,path:target,content:item.group.baseline!});
      if(!same(await snapshot(target),item.group.baseline) || await hasEmptyDirectories(target))throw Error('清理期间版本内容发生变化');
    }
    const latest=await rawManifest(root);
    if(latest.revision!==current.revision)throw Error('清理期间清单发生变化');
    const next=structuredClone(doc);for(const key of keys)delete next.groups[key];
    if(keys.size)await writeRawManifest(root,next,current.revision);
    committed=true;
    for(const item of held) {
      if(!same(await snapshot(item.path),item.content) || await hasEmptyDirectories(item.path))throw Error('待清理暂存版本已变化: '+item.path);
      await fs.rm(item.path,{recursive:true});
    }
    await staged.commit();
    for(const item of plan.versions)log('已清理过期版本: '+item.group.directory);
    for(const item of allowed)log('已清理过期备份: '+item.name);
  } catch(error) {
    if(!committed) {
      const failures:string[]=[];
      for(const item of [...held].reverse())try {await fs.rename(item.path,item.original);} catch(e) {failures.push(errorMessage(e));}
      if(staged)try {await staged.rollback();} catch(e) {failures.push(errorMessage(e));}
      log('跳过过期清理: '+errorMessage(error)+(failures.length?'；恢复失败: '+failures.join('；'):''));
    } else {
      let recovery='';
      if(staged)try {await staged.rollback();} catch(e) {recovery='；备份恢复失败: '+errorMessage(e);}
      log('过期清理中断，请检查暂存目录和备份引用: '+errorMessage(error)+recovery);
    }
  }
}
function versionKeys(data:Manifest,names:string[],agents:string[]):string[] {
  const keys:string[]=[];
  for(const agent of agents)for(const name of names)if(data.entries[agent]?.[name]?.sharedKey)keys.push(data.entries[agent][name].sharedKey!);
  return keys;
}
async function inspectTarget(root: string, name: string, entry: SkillEntry, dest: string, allowMissingStore=false): Promise<{kind:'missing' | 'directory' | 'link'; content: Snapshot | null}> {
  const info = await statSafe(dest);
  if (!info) return {kind:'missing', content:null};
  if (!info.isSymbolicLink()) return {kind:'directory', content:await snapshot(dest)};
  if (entry.mode !== 'shared') throw Error(`拒绝操作未管理链接: ${dest}`);
  const shared = await sharedLocation(root, name, entry);
  let actual, expected;
  try { actual = await fs.realpath(dest); expected = await fs.realpath(shared); }
  catch (error) {
    if (!allowMissingStore) throw Error(`\u5171\u4eab\u94fe\u63a5\u635f\u574f: ${dest}`);
    if (!missing(error) || await statSafe(shared)) throw error;
    const storeParent=await assertNoLink(path.dirname(shared));if(!storeParent?.isDirectory())throw Error('Shared store parent is unavailable');
    const middle=path.join(root,'skill-manager','local',environmentIdentity().name,name);
    const target=path.resolve(path.dirname(dest),await fs.readlink(dest));
    if (samePhysical(target,middle)) {
      for(const parent of [path.join(root,'skill-manager'),path.join(root,'skill-manager','local'),path.dirname(middle)]) {
        const stat=await assertNoLink(parent);if(!stat?.isDirectory())throw Error('Invalid platform link parent: '+parent);
      }
      const stat=await statSafe(middle);
      if(!stat?.isSymbolicLink() || !samePhysical(path.resolve(path.dirname(middle),await fs.readlink(middle)),shared))throw Error('Invalid platform link: '+middle);
    } else if (!samePhysical(target,shared)) throw Error('Invalid shared link: '+dest);
    return {kind:'link',content:null};
  }
  if (!samePhysical(actual, expected)) throw Error(`共享链接目标已改变: ${dest}`);
  return {kind:'link', content:await snapshot(shared)};
}
export async function sameDestinationPeers(root: string, data: Manifest, agent: string, name: string) {
  const dest = await targetPath(root,agent,name), peers=[];
  for (const other of new Set([...agents,...Object.keys(data.targets ?? {})])) {
    if (other === agent) continue;
    let candidate;
    try { candidate=await targetPath(root,other,name); }
    catch (error) { if (getEntry(data,other,name)) throw error; continue; }
    if (samePhysical(candidate,dest)) peers.push(other);
  }
  return peers.sort();
}
async function reportDestinationPeers(root: string,data: Manifest,agent: string,name: string, log: Log = output) {
  const peers=await sameDestinationPeers(root,data,agent,name);
  if (peers.length) log(`注意：${peers.join(', ')} 也配置为同一目录，可能同时读取该 skill。`);
  return peers;
}
async function ensureNoCollision(root: string, data: Manifest, agent: string, name: string, entry: SkillEntry) {
  const dest = await targetPath(root, agent, name), conflicts = [];
  for (const [other, entries] of Object.entries(data.entries)) {
    if (other === agent || !Object.hasOwn(entries,name)) continue;
    const otherDest = await targetPath(root, other, name);
    if (!samePhysical(dest, otherDest)) continue;
    const candidate = entries[name];
    if (entry.mode !== 'shared' || candidate.mode !== 'shared' || candidate.sharedKey !== entry.sharedKey) conflicts.push(other);
  }
  if (conflicts.length) throw Error(`目标目录与 ${conflicts.join(', ')} 相同，不能保持独立或不同来源版本`);
}
async function foreignSharedRefs(root:string,key:string|undefined) {
  if(!key)return [] as Array<{environment:string;host:string|null;agent:string}>;
  const {value}=await rawManifest(root);if(value===null)return [];
  const doc=environmentDocument(value),identity=activeEnvironment(),refs:Array<{environment:string;host:string|null;agent:string}>=[];
  for(const [name,env] of Object.entries(doc.environments))if(name!==identity.name)for(const [agent,skills] of Object.entries(env.entries))
    if(Object.values(skills).some(entry=>entry.sharedKey===key))refs.push({environment:name,host:env.identity.host??null,agent});
  for(const [agent,skills] of Object.entries(doc.unassigned?.entries??{}))if(Object.values(skills).some(entry=>entry.sharedKey===key))refs.push({environment:'待归属',host:null,agent});
  return refs;
}
async function protectForeignSharedWrite(root:string,key:string|undefined,log:Log) {
  const refs=await foreignSharedRefs(root,key);
  if(refs.length)log('其他环境的共享登记: '+refs.map(r=>r.environment+'/'+r.agent).join(', '));
  if(refs.some(r=>r.environment==='待归属'))log('待归属的旧引用仍指向共享内容，必须保留旧版本。');
  if(refs.length)throw Error('其他环境仍引用共享内容；必须为更新创建独立版本');
}
async function linkedRefs(root: string, data: Manifest, name: string, key: string | undefined, canonical: string) {
  const refs: Array<{agent:string;dest:string}> = [];
  for (const [agent, entries] of Object.entries(data.entries)) {
    const entry = entries[name];
    if (!entry || entry.mode !== 'shared' || entry.sharedKey !== key) continue;
    if (entry.sharedDir !== path.basename(canonical)) throw Error('共享目录记录不一致，拒绝操作');
    const dest = await targetPath(root, agent, name), info = await statSafe(dest);
    if (!info?.isSymbolicLink()) continue;
    const item = await inspectTarget(root, name, entry, dest, true);
    if (item.kind !== 'link') throw Error(`无效共享引用: ${dest}`);
    refs.push({agent, dest});
  }
  return refs.sort((a,b) => a.agent.localeCompare(b.agent));
}
async function updateShared(root: string, data: Manifest, agent: string, name: string, entry: SkillEntry, dest: string, opts: UpdateOptions) {
  const log = opts.log ?? output;
  await ensureNoCollision(root, data, agent, name, entry);
  const canonical = await sharedLocation(root, name, entry);
  const sharedKey = entry.sharedKey;
  if (!sharedKey) throw Error('共享记录缺失');
  const group = data.groups?.[sharedKey];
  if (!group || group.directory !== entry.sharedDir) throw Error('共享目录记录不一致，拒绝操作');
  if (Object.entries(data.groups ?? {}).some(([key, other]) => key !== sharedKey && validSharedDirectory(other.directory) && other.directory.toLowerCase() === group.directory.toLowerCase())) throw Error('共享目录被多个来源占用，拒绝操作');
  const stored = await snapshot(canonical), before = await inspectTarget(root, name, entry, dest, true);
  const middle=path.join(root,'skill-manager','local',environmentIdentity().name,name);
  const platformLink=before.kind==='link' && samePhysical(path.resolve(path.dirname(dest),await fs.readlink(dest)),middle);
  const storeConflict = stored === null ? before.kind !== 'link' && group.baseline !== null : group.baseline === null || !sameSkillContent(stored, group.baseline);
  const targetConflict = before.kind === 'directory' && (entry.baseline === null || !sameSkillContent(before.content, entry.baseline));
  const refs = await linkedRefs(root, data, name, sharedKey, canonical);
  return inStage(entry, name, async ({dir, commit}) => {
    const remote = await snapshot(dir);
    await verifyDeclaredCli(entry, [dir, ...(before.content ? [dest] : [])]);
    log(`${agent}/${name}：共享模式，实际共享目录 ${canonical}`);
    const affected = [...new Set([agent, ...refs.map(x=>x.agent)])];
    log(`更新影响的已登记 Agent: ${affected.join(', ')}`);
    const peers = await reportDestinationPeers(root,data,agent,name,log);
    await showDiff(dest, dir, before.content, remote, opts.details !== false, log);
    if(!sameSkillContent(stored,remote) && !(stored===null && sameSkillContent(remote,group.baseline))) await protectForeignSharedWrite(root,sharedKey,log);
    if (entry.localChanges && !opts.replaceLocal) throw Error('保留的本地差异尚未解决，拒绝覆盖；如要用上游内容替换，请预览 --replace-local');
    if (storeConflict || targetConflict) {
      const baseline = storeConflict ? group.baseline : entry.baseline;
      const current = storeConflict ? stored : before.content;
      const changed = changeList(baseline, current);
      log(baseline === null ? '基线未知，无法确认本地修改。' : `相对登记基线的变化: ${changed.map(x => x.name).join(', ') || '内容缺失'}`);
      if (!opts.replaceLocal) {
        if (opts.apply || opts.review) throw Error(storeConflict ? '共享内容缺失或有本地修改，拒绝覆盖；使用 --replace-local 重新跟踪' : '基线未知或本地有修改，拒绝覆盖；使用 --replace-local 重新跟踪');
        log('仅预览；本地修改或未知基线将阻止应用。');
        return;
      }
      log('将备份本地内容并恢复远程跟踪。');
    }
    if (before.kind !== 'link') log(`将创建共享链接: ${dest}`);
    if (platformLink && sameSkillContent(stored, remote) && !entry.localChanges && !storeConflict && !targetConflict) { log('无需更新。'); return; }
    if (entry.localChanges) log('将用已预览的上游内容替换保留的本地差异；受影响内容会备份。');
    opts.review?.({dest, canonical, affected, peers, refs, before, stored, remote, commit, entry, manifest: data});
    if (!opts.apply) { log('仅预览；使用 --apply 并确认后应用。'); return; }
    if (!opts.review && !await (opts.confirm ?? confirmation)()) throw Error('已取消更新');
    const original=structuredClone(data),next=structuredClone(data),effects=new Map<string,PathChange>();
    const {observe,schedule,verify}=platformLinkChanges(effects);
    if(!remote)throw Error('Missing remote content');
    await schedule(canonical,{kind:'directory',content:remote,stage:dir});
    if(!platformLink)await scheduleNewPlatformLink(root,name,agent,dest,canonical,observe,schedule);
    const nextGroup=next.groups?.[sharedKey],nextEntry=getEntry(next,agent,name);
    if(!nextGroup || !nextEntry)throw Error('Missing shared registration');
    nextGroup.baseline=remote;nextGroup.commit=commit;
    nextEntry.baseline=remote;nextEntry.commit=commit;delete nextEntry.localChanges;delete nextEntry.upstreamBaseline;
    for(const ref of refs){const current=next.entries[ref.agent][name];current.baseline=remote;current.commit=commit;delete current.localChanges;delete current.upstreamBaseline;}
    const operations=[...effects.values()];
    const backup=await backupState(root,original,operations.map(item=>item.dest),'update-'+name,[],[sharedKey]);
    const now=await inspectTarget(root,name,entry,dest,true),nowRefs=await linkedRefs(root,data,name,sharedKey,canonical);
    if(!same(await snapshot(dir),remote) || !same(await snapshot(canonical),stored) || now.kind!==before.kind || !same(now.content,before.content) || !same(nowRefs,refs))throw Error('Files changed during preview');
    await ensureNoCollision(root,data,agent,name,entry);
    for(const ref of refs)await protectExternal(root,data,ref.agent,name);
    await protectExternal(root,data,agent,name);await verify();
    await applyPathChanges(root,original,next,operations,backup,opts);
    try {await markVersionBackupComplete(root,backup);} catch(error) {log('Unable to mark backup complete: '+errorMessage(error));}
    log('共享更新完成。');
  }, opts.fetch);
}

export async function register(root: string, agent: string, name: string, source: string, options: RegisterOptions = {}, fetch?: FetchSkill) {
  const log = options.log ?? output;
  const owner = nativeOwner(name);
  if (owner) throw Error(`该 skill 由 CLI 维护，禁止通过通用来源覆盖。${owner}`);
  safeSource(source);
  if (Boolean(options.cli) !== Boolean(options.cliVersion) || (options.cli && !options.ref)) throw Error('CLI 绑定必须同时指定 --cli、--cli-version 和已验证的 --ref');
  if (options.cliVersion && !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(options.cliVersion)) throw Error('CLI 版本必须是完整版本号');
  const run = async () => {
    const data = await readManifest(root), dest = await targetPath(root, agent, name);
    const manifest = JSON.stringify(data);
    if (!data.targets?.[agent] && !Object.keys(data.entries[agent] ?? {}).length) { data.targets ??= {}; data.targets[agent] = await targetRecord(agent,{}); }
    if (getEntry(data, agent, name)) throw Error('已登记；不会覆盖原登记信息');
    await protectExternal(root,data,agent,name);
    const mode = options.mode ?? 'shared';
    if (!['shared','copy'].includes(mode)) throw Error('模式必须为 shared 或 copy');
    const entry: SkillEntry = {source, ref: options.ref ?? null, cli: options.cli && options.cliVersion ? {name: options.cli, version: options.cliVersion} : null, baseline: null, mode};
    if (mode === 'shared') {
      entry.sharedKey = groupKey(name,entry);
      data.groups ??= {};
    }
    await ensureNoCollision(root,data,agent,name,entry);
    if (entry.cli) await verifyCli(entry, options.getVersion);
    await inStage(entry, name, async ({dir, commit}) => {
      if(entry.sharedKey && data.groups) {
        const identity=commit ?? sha(Buffer.from(JSON.stringify(await snapshot(dir))));
        const group=data.groups[entry.sharedKey] ?? {baseline:null,commit:null,directory:await allocateSharedDirectory(root,data,name,entry.ref,identity,false,entry.sharedKey)};
        if(!validSharedDirectory(group.directory))throw Error('共享目录记录无效，请先迁移旧数据');
        data.groups[entry.sharedKey]=group;entry.sharedDir=group.directory;
      }
      const before = await inspectTarget(root,name,entry,dest), local = before.content, remote = await snapshot(dir);
      await verifyDeclaredCli(entry, [dir, ...(local ? [dest] : [])]);
      entry.baseline = local !== null && sameSkillContent(local, remote) ? local : null;
      entry.commit = commit;
      data.entries[agent] ??= {};
      data.entries[agent][name] = entry;
      log(`${agent}/${name}：${source} → ${dest}（${mode}）`);
      const peers = await reportDestinationPeers(root,data,agent,name,log);
      const canonical = mode === 'shared' ? await sharedLocation(root,name,entry) : null;
      if (canonical) log(`实际共享目录 ${canonical}`);
      options.review?.({dest, canonical, manifest, entry, before, remote, peers});
      if (local === null) log('目标不存在；登记后可预览并安装。');
      else if (entry.baseline === null) { log('基线未知，不允许覆盖；请核对差异。'); await showDiff(dest, dir, local, remote, false, log); }
      else log('内容一致，可建立基线。');
      if (options.apply === false) return;
      await protectExternal(root,data,agent,name);
      const current = await inspectTarget(root,name,entry,dest);
      if (!same(before,current) || JSON.stringify(await readManifest(root)) !== manifest || !samePhysical(await targetPath(root,agent,name),dest)) throw Error('登记期间配置或文件已变化');
      await saveManifest(root, data);
      log('已登记来源。');
    }, fetch);
  };
  return options.apply === false ? run() : withLock(root,run);
}
export interface ManagementOptions extends ChangeOptions {
  preserveLocal?: boolean;
  confirm?: () => Promise<boolean>;
  confirmShared?: () => Promise<boolean>;
  save?: (root: string, data: Manifest) => Promise<void>;
  fetch?: FetchSkill;
}

async function backupState(root: string, data: Manifest, paths: string[], label: string, extras:Array<{name:string;bytes:Buffer}>=[], versionKeys:string[]=[], excludedStoreDirectories:string[]=[]) {
  const raw=await rawManifest(root);
  const metadata=versionKeys.length?[{name:'skill-versions.json',bytes:Buffer.from(JSON.stringify([...new Set(versionKeys)]))}]:[];
  return createBackup(root,(raw.value??data) as Manifest,paths,label,[...extras,...metadata],excludedStoreDirectories);
}

async function assertNoBackupReferences(root:string,directory:string,ignore?:string) {
  if((await protectedBackupTargets(root,ignore,true)).includes(directory.toLowerCase()))throw Error('备份仍引用该共享目录，不能清理: '+directory);
}

async function discardHeld(held: string, kind: 'link'|'directory', content: Snapshot | null, linkTarget: string | null, log: Log = output) {
  try {
    const info=await statSafe(held);
    if (!info) return;
    const matches=kind === 'link' ? info.isSymbolicLink() && await fs.readlink(held) === linkTarget : !info.isSymbolicLink() && same(await snapshot(held),content);
    if (!matches) {log(`待清理对象已变化，保留供检查: ${held}`);return;}
    await fs.rm(held,{recursive:true,force:true});
  } catch(error) {log(`清理未完成，保留 ${held}: ${errorMessage(error)}`);}
}

type BatchOptions = Pick<UpdateOptions, 'apply' | 'review' | 'details' | 'log' | 'fetch' | 'save' | 'getVersion'>;
type AdoptOptions = BatchOptions & Pick<RegisterOptions, 'ref' | 'cli' | 'cliVersion'> & {baselineRef?: string; takeover?: boolean; preserveLocal?: boolean};
interface BatchTarget {
  agent: string;
  dest: string;
  entry: SkillEntry | null;
  before: Awaited<ReturnType<typeof inspectTarget>>;
}
interface BatchResult {
  targets: Array<{
    agent: string;
    path: string;
    mode: 'copy' | 'shared';
    source: string | null;
    ref: string | null;
    commit: string | null;
    cli: SkillEntry['cli'];
    shared?: string;
    previousSource?: string | null;
    localChanges?: boolean;
  }>;
  backup?: string;
}

function batchAgents(input: string[]) {
  const selected = [...new Set(input.map(agent => agent.trim()))].sort();
  if (!selected.length || selected.some(agent => !namePattern.test(agent) || badKeys.has(agent))) throw Error('需要明确指定有效的 Agent');
  return selected;
}

export async function declareLocal(root:string,name:string,input:string[],opts:ChangeOptions={}) {
  validateName(name);const selected=batchAgents(input),log=opts.log ?? output;
  const run=async()=>{
    const current=await rawManifest(root);
    const previous=structuredClone(current.value);
    const doc:EnvironmentManifest=current.value===null ? {version:2,sources:{},groups:{},environments:{}} : environmentDocument(current.value);
    const {identity,selected:active}=selectedEnvironment(doc),view=await readManifest(root);
    await includePlatformPeers(root,view,name,selected);
    const state=active ?? {identity,targets:{},entries:{}};
    const targets:Array<{agent:string;dest:string;content:Snapshot;sharedKey?:string}>=[],keys=new Set<string>();
    for(const agent of selected){
      const entry=getEntry(view,agent,name),owner=nativeOwner(name);
      if(owner && !entry?.cliTakeover)throw Error('该 skill 由其他 CLI 管理，请先明确接管：'+owner);
      await protectExternal(root,view,agent,name);
      const dest=path.join(await agentDirectory(root,agent,view),name);
      const peers=await sameDestinationPeers(root,view,agent,name);
      for(const peer of peers){
        const other=getEntry(view,peer,name);
        if(other && !selected.includes(peer) && (!entry?.sharedKey || other.sharedKey!==entry.sharedKey))throw Error('同一物理目录还由 '+peer+' 管理；请同时选择该 Agent');
      }
      const before=await inspectTarget(root,name,entry ?? {source:null,ref:null,cli:null,baseline:null,mode:'copy'},dest);
      if(before.kind==='missing' || !before.content)throw Error(agent+' 没有可声明的已安装 skill');
      if(!(await statSafe(path.join(dest,'SKILL.md')))?.isFile())throw Error(agent+' 的 skill 缺少 SKILL.md');
      if(entry?.mode==='shared'){
        if(!entry.sharedKey || !doc.groups[entry.sharedKey])throw Error('共享记录缺失');
        requireGroupDirectory(doc.groups[entry.sharedKey],entry.sharedDir);
        keys.add(entry.sharedKey);
      }
      targets.push({agent,dest,content:before.content,...(entry?.sharedKey?{sharedKey:entry.sharedKey}:{})});
    }
    doc.environments[identity.name]=state;
    for(const target of targets){
      state.entries[target.agent] ??= {};
      if(!state.entries[target.agent][name])state.entries[target.agent][name]={source:null,ref:null,cli:null,mode:'copy',baseline:target.content};
    }
    const affected:Array<{environment:string;agent:string}>=[];
    let changed=false;
    const convert=(environment:string,agent:string,entry:SkillEntry)=>{
      affected.push({environment,agent});
      if(entry.source===null)return;
      entry.historicalSource=entry.source;entry.historicalRef=entry.ref;entry.source=null;entry.ref=null;
      delete entry.localChanges;delete entry.upstreamBaseline;changed=true;
    };
    for(const agent of selected){
      const entry=state.entries[agent]?.[name];if(!entry)continue;
      if(entry.sharedKey && groupKey(name,entry)!==entry.sharedKey)throw Error('共享引用的来源记录不一致');
      convert(identity.name,agent,entry);
    }
    if(targets.some(target=>!getEntry(view,target.agent,name)))changed=true;
    affected.sort((a,b)=>a.environment.localeCompare(b.environment)||a.agent.localeCompare(b.agent));
    const result={name,affected,targets:targets.map(({agent,dest})=>({agent,path:dest}))};
    for(const item of affected)log('声明本地: '+item.environment+'/'+item.agent+'/'+name);
    const outside=Object.entries(doc.environments).some(([environment,env])=>Object.entries(env.entries).some(([agent,entries])=>{
      const entry=entries[name];return Boolean(entry?.sharedKey && keys.has(entry.sharedKey) && (environment!==identity.name || !selected.includes(agent)));
    })) || Object.values(doc.unassigned?.entries??{}).some(entries=>Boolean(entries[name]?.sharedKey && keys.has(entries[name].sharedKey!)));
    if(!changed&&!outside){log('已声明为本地 skill。');return result;}
    if(outside){
      const next=structuredClone(view),effects=new Map<string,PathChange>(),forks=new Map<string,{key:string;directory:string}>();next.groups??={};
      const {observe,schedule,verify}=platformLinkChanges(effects);
      for(const target of targets){
        const entry=structuredClone(state.entries[target.agent][name]),old=entry.sharedKey;
        if(old){
          for(const peer of await sameDestinationPeers(root,view,target.agent,name))if(getEntry(view,peer,name) && !selected.includes(peer))throw Error('同一目标还由未选中的 Agent 使用: '+peer);
          let fork=forks.get(old);entry.sharedVariant=sha(Buffer.from(JSON.stringify(['local',old,target.content])));
          if(fork && !same(next.groups[fork.key]?.baseline,target.content))throw Error('共享组中的内容不一致');
          if(!fork){
            const group=next.groups[old];if(!group)throw Error('共享记录缺失');
            const key=groupKey(name,entry),existing=next.groups[key];
            if(existing){
              const location=path.join(root,'skill-manager','store',existing.directory);
              if(!same(existing.baseline,target.content) || !same(await snapshot(location),target.content))throw Error('现有本地版本内容不一致');
              existing.preserve=true;fork={key,directory:existing.directory};
            }else{
              const directory=await allocateSharedDirectory(root,next,name,entry.historicalRef,entry.commit??sha(Buffer.from(JSON.stringify(target.content))),true,key);
              const location=path.join(root,'skill-manager','store',directory),before=await pathState(location);
              if(before.kind!=='missing')throw Error('本地版本目录已存在');
              const source=await sharedLocation(root,name,getEntry(view,target.agent,name)!);
              effects.set(physicalKey(location),{dest:location,before,after:{kind:'directory',content:target.content,stage:source}});
              next.groups[key]={...group,directory,baseline:target.content,preserve:true,sequence:undefined};fork={key,directory};
            }
            forks.set(old,fork);
          }
          entry.sharedKey=fork.key;entry.sharedDir=fork.directory;entry.baseline=target.content;
          await schedulePlatformSharedLink(root,view,selected,name,target.agent,target.dest,path.join(root,'skill-manager','store',fork.directory),observe,schedule);
        }
        next.entries[target.agent]??={};next.entries[target.agent][name]=entry;
      }
      const operations=[...effects.values()];
      const forkResult={...result,changes:operations.map(item=>item.dest)};
      for(const fork of forks.values())log('所选 Agent 的独立本地版本: '+path.join(root,'skill-manager','store',fork.directory));
      opts.review?.({action:'local',name,revision:current.revision,targets,affected,operations:operations.map(item=>({dest:item.dest,before:item.before,after:pathFingerprint(item.after)}))});
      if(!opts.apply)return forkResult;
      const backup=await backupState(root,view,targets.flatMap(target=>[target.dest,...(target.sharedKey?[path.join(root,'skill-manager','store',doc.groups[target.sharedKey].directory)]:[])]),'local-'+name,[],[...keys]);
      if((await rawManifest(root)).revision!==current.revision)throw Error('声明期间清单发生变化；备份: '+backup);
      for(const target of targets){
        if(!samePhysical(path.join(await agentDirectory(root,target.agent,view),name),target.dest))throw Error('声明期间 Agent 目录发生变化；备份: '+backup);
        for(const peer of await sameDestinationPeers(root,view,target.agent,name))if(getEntry(view,peer,name) && !selected.includes(peer))throw Error('同一目标还由未选中的 Agent 使用: '+peer);
        const actual=await inspectTarget(root,name,getEntry(view,target.agent,name)??{source:null,ref:null,cli:null,baseline:null,mode:'copy'},target.dest);
        if(actual.kind==='missing' || !same(actual.content,target.content))throw Error('声明期间内容发生变化；备份: '+backup);
      }
      await verify();
      await applyPathChanges(root,view,next,operations,backup,opts);
      if(keys.size)try {await markVersionBackupComplete(root,backup);}catch(error){log('保留无法标记的备份: '+errorMessage(error));}
      const maintenanceWarning=await finishSkillMaintenance(root,[name],log);
      log('清单备份: '+backup);return {...forkResult,backup,...(maintenanceWarning?{maintenanceWarning}:{})};
    }
    refreshSources(doc);
    opts.review?.({action:'local',name,revision:current.revision,targets,affected,doc});
    if(!opts.apply)return result;
    const associatedVersions=[...keys];
    const backup=await backupState(root,(previous??view) as Manifest,[],'local-'+name,[],associatedVersions);
    for(const target of targets){
      if(!samePhysical(path.join(await agentDirectory(root,target.agent,view),name),target.dest))throw Error('声明期间 Agent 目录发生变化；备份: '+backup);
      const entry=getEntry(view,target.agent,name);
      const after=await inspectTarget(root,name,entry ?? {source:null,ref:null,cli:null,baseline:null,mode:'copy'},target.dest);
      if(after.kind==='missing' || !same(after.content,target.content))throw Error('声明期间内容发生变化；备份: '+backup);
    }
    await writeRawManifest(root,doc,current.revision);
    if(associatedVersions.length)try {await markVersionBackupComplete(root,backup);} catch(error) {log('保留无法标记的备份: '+errorMessage(error));}
    const maintenanceWarning=await finishSkillMaintenance(root,[name],log);
    log('清单备份: '+backup);return {...result,backup,...(maintenanceWarning?{maintenanceWarning}:{})};
  };
  return opts.apply ? withLock(root,run) : run();
}

type BindOptions=ChangeOptions & {ref?:string;cli?:string;cliVersion?:string;replaceLocal?:boolean;fetch?:FetchSkill;getVersion?:VersionReader;save?:typeof writeRawManifest};
export async function bindRemote(root:string,name:string,source:string,input:string[],opts:BindOptions={}) {
  validateName(name);safeSource(source);const selected=batchAgents(input),log=opts.log ?? output;
  if(Boolean(opts.cli)!==Boolean(opts.cliVersion) || (opts.cli && !opts.ref))throw Error('CLI 绑定需要 --cli、--cli-version 和已验证的 --ref');
  if(opts.cli)validateName(opts.cli);
  if(opts.cliVersion && !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(opts.cliVersion))throw Error('CLI 版本必须是完整版本号');
  root=await fs.realpath(root);
  const run=async()=>{
    const current=await rawManifest(root);
    const previous=structuredClone(current.value);
    const doc:EnvironmentManifest=current.value===null ? {version:2,sources:{},groups:{},environments:{}} : environmentDocument(current.value);
    const {identity,selected:active}=selectedEnvironment(doc),view=await readManifest(root);
    await includePlatformPeers(root,view,name,selected);
    const state=active ?? {identity,targets:{},entries:{}};
    const targets:Array<{agent:string;dest:string;entry:SkillEntry;content:Snapshot;canonical?:string}>=[],keys=new Set<string>();
    for(const agent of selected){
      const existing=getEntry(view,agent,name),owner=nativeOwner(name);
      if(owner && !existing?.cliTakeover)throw Error('该 skill 由其他 CLI 管理，请先明确接管：'+owner);
      if(existing && existing.source!==null && !existing.localChanges)throw Error(agent+' 的 skill 仍在跟踪远程来源');
      await protectExternal(root,view,agent,name);
      const dest=path.join(await agentDirectory(root,agent,view),name);
      const entry=existing ?? {source:null,ref:null,cli:null,baseline:null,mode:'copy' as const};
      const before=await inspectTarget(root,name,entry,dest);
      if(before.kind==='missing' || !before.content || !(await statSafe(path.join(dest,'SKILL.md')))?.isFile())throw Error(agent+' 没有可绑定的已安装 skill');
      const peers=await sameDestinationPeers(root,view,agent,name);
      for(const peer of peers){const other=getEntry(view,peer,name);if(other && !selected.includes(peer) && (!entry.sharedKey || other.sharedKey!==entry.sharedKey))throw Error('同一物理目录还由 '+peer+' 管理；请同时选择该 Agent');}
      let canonical:string|undefined;
      if(entry.mode==='shared'){
        if(!entry.sharedKey || !doc.groups[entry.sharedKey])throw Error('共享记录缺失');
        requireGroupDirectory(doc.groups[entry.sharedKey],entry.sharedDir);
        canonical=await sharedLocation(root,name,entry);keys.add(entry.sharedKey);
      }
      targets.push({agent,dest,entry,content:before.content,canonical});
    }
    const first=targets[0].entry;
    const cli=opts.cli && opts.cliVersion ? {name:opts.cli,version:opts.cliVersion} : first.cli;
    const priorSource=first.source ?? first.historicalSource;
    const ref=opts.ref ?? (priorSource===source ? first.ref ?? first.historicalRef ?? undefined : undefined);
    if(cli && !ref)throw Error('绑定 CLI skill 需要已核实的 --ref');
    if(cli && ref)validateMappingRef(ref);
    const stagedEntry:SkillEntry={...first,source,ref:ref??null,cli};
    return inStage(stagedEntry,name,async ({dir,commit})=>{
      const remote=await snapshot(dir);if(!remote)throw Error('来源中未找到预期 skill');
      await verifyDeclaredCli(stagedEntry,[dir,...targets.map(x=>x.dest)]);
      for(const target of targets){
        if(target.entry.cli && !same(target.entry.cli,cli))throw Error('所选 skill 的 CLI 绑定不一致');
        await verifyCli({...target.entry,source,ref:ref??null,cli},opts.getVersion);
      }
      const changedTargets=targets.filter(target=>!sameSkillContent(target.content,remote));
      for(const target of changedTargets){log(target.agent+'/'+name+': '+target.dest);await showDiff(target.dest,dir,target.content,remote,opts.details!==false,log);}
      if(changedTargets.length && !opts.replaceLocal)throw new DecisionRequired('LOCAL_CHANGES','本地内容与远程不同，请选择同步远程或继续保留本地');
      const outside=Object.entries(doc.environments).some(([environment,env])=>Object.entries(env.entries).some(([agent,entries])=>{
        const entry=entries[name];return Boolean(entry?.sharedKey && keys.has(entry.sharedKey) && (environment!==identity.name || !selected.includes(agent)));
      })) || Object.values(doc.unassigned?.entries??{}).some(entries=>Boolean(entries[name]?.sharedKey && keys.has(entries[name].sharedKey!)));
      if(outside) {
        const next=structuredClone(view),effects=new Map<string,PathChange>(),forks=new Map<string,{key:string;directory:string}>();
        const {observe,schedule,verify}=platformLinkChanges(effects);
        next.groups??={};
        for(const target of targets){
          for(const peer of await sameDestinationPeers(root,view,target.agent,name))if(getEntry(view,peer,name) && !selected.includes(peer))throw Error('同一目标还由未选中的 Agent 使用: '+peer);
          const entry=structuredClone(target.entry),old=entry.sharedKey;
          if(old && groupKey(name,entry)!==old)throw Error('共享引用的来源记录不一致');
          entry.source=source;entry.ref=ref??null;entry.cli=cli;entry.baseline=remote;entry.commit=commit;
          delete entry.localChanges;delete entry.upstreamBaseline;
          if(old){
            let fork=forks.get(old);
            if(!fork){
              const group=next.groups[old];if(!group)throw Error('共享记录缺失');
              entry.sharedVariant=sha(Buffer.from(JSON.stringify(['bind',old,source,ref??null,cli,commit,remote])));
              const key=groupKey(name,entry),existing=next.groups[key];
              if(existing){
                const location=path.join(root,'skill-manager','store',existing.directory);
                if(!sameSkillContent(existing.baseline,remote) || !same(await snapshot(location),remote))throw Error('现有共享版本与绑定内容不一致');
                fork={key,directory:existing.directory};
              }else{
                const directory=await allocateSharedDirectory(root,next,name,ref,commit??sha(Buffer.from(JSON.stringify(remote))),true,key);
                const location=path.join(root,'skill-manager','store',directory),before=await pathState(location);
                if(before.kind!=='missing')throw Error('绑定版本目录已存在');
                effects.set(physicalKey(location),{dest:location,before,after:{kind:'directory',content:remote,stage:dir}});
                next.groups[key]={...group,directory,baseline:remote,commit,sequence:undefined};fork={key,directory};
              }
              forks.set(old,fork);
            }else entry.sharedVariant=sha(Buffer.from(JSON.stringify(['bind',old,source,ref??null,cli,commit,remote])));
            entry.sharedKey=fork.key;entry.sharedDir=fork.directory;
            await schedulePlatformSharedLink(root,view,selected,name,target.agent,target.dest,path.join(root,'skill-manager','store',fork.directory),observe,schedule);
          }else if(!sameSkillContent(target.content,remote)){
            const before=await pathState(target.dest);effects.set(physicalKey(target.dest),{dest:target.dest,before,after:{kind:'directory',content:remote,stage:dir}});
          }
          next.entries[target.agent]??={};next.entries[target.agent][name]=entry;
        }
        const operations=[...effects.values()],affected=selected.map(agent=>({environment:identity.name,agent}));
        const result={name,source,ref:ref??null,affected,changes:operations.map(item=>item.dest)};
        opts.review?.({action:'bind',name,source,revision:current.revision,targets,affected,remote,commit,operations:operations.map(item=>({dest:item.dest,before:item.before,after:pathFingerprint(item.after)})),result});
        if(!opts.apply)return result;
        const backup=await backupState(root,view,targets.flatMap(target=>[target.dest,...(target.canonical?[target.canonical]:[])]),'bind-'+name,[],[...keys]);
        if((await rawManifest(root)).revision!==current.revision || !same(await snapshot(dir),remote))throw Error('绑定期间清单或来源发生变化；备份: '+backup);
        for(const target of targets){
          if(!samePhysical(path.join(await agentDirectory(root,target.agent,view),name),target.dest))throw Error('Agent 目录发生变化');
          for(const peer of await sameDestinationPeers(root,view,target.agent,name))if(getEntry(view,peer,name) && !selected.includes(peer))throw Error('同一目标还由未选中的 Agent 使用: '+peer);
          const actual=await inspectTarget(root,name,target.entry,target.dest);if(actual.kind==='missing' || !same(actual.content,target.content))throw Error('绑定期间内容发生变化');
        }
        const save=opts.save??writeRawManifest;
        await verify();
        await applyPathChanges(root,view,next,operations,backup,{...opts,save:async(r,data)=>{
          const latest=await rawManifest(r);if(latest.revision!==current.revision || latest.value===null)throw Error('绑定期间清单发生变化');
          const previous=environmentDocument(latest.value),prepared=prepareManifest(structuredClone(previous),data);
          await synchronizePlatformBindings(r,previous,prepared,data);
          data.groups=structuredClone(prepared.groups);data.revision=foreignRevision(prepared,activeEnvironment().name);
          await save(r,prepared,latest.revision);
        }});
        if(keys.size)try {await markVersionBackupComplete(root,backup);}catch(error){log('保留无法标记的备份: '+errorMessage(error));}
        const maintenanceWarning=await finishSkillMaintenance(root,[name],log);
        log('备份: '+backup);return {...result,backup,...(maintenanceWarning?{maintenanceWarning}:{})};
      }
      doc.environments[identity.name]=state;
      for(const target of targets){state.entries[target.agent] ??= {};if(!state.entries[target.agent][name])state.entries[target.agent][name]=target.entry;}
      const affected:Array<{environment:string;agent:string}>=[],remap=new Map<string,string>();
      const convert=(environment:string,agent:string,entry:SkillEntry)=>{
        if(entry.source!==null && !entry.localChanges)throw Error('共享组中仍有未声明本地的引用');
        const old=entry.sharedKey;
        if(old && groupKey(name,entry)!==old)throw Error('共享引用的来源记录不一致');
        entry.source=source;entry.ref=ref??null;entry.cli=cli;entry.baseline=remote;entry.commit=commit;
        delete entry.localChanges;delete entry.upstreamBaseline;
        if(old){const next=groupKey(name,entry),previous=remap.get(old);if(previous && previous!==next)throw Error('共享组绑定不一致');remap.set(old,next);entry.sharedKey=next;}
        affected.push({environment,agent});
      };
      for(const [environment,env] of Object.entries(doc.environments))for(const [agent,entries] of Object.entries(env.entries)){
        const entry=entries[name];if(!entry)continue;
        if((environment===identity.name && selected.includes(agent)) || (entry.sharedKey && keys.has(entry.sharedKey)))convert(environment,agent,entry);
      }
      for(const [agent,entries] of Object.entries(doc.unassigned?.entries??{})){
        const entry=entries[name];if(entry?.sharedKey && keys.has(entry.sharedKey))convert('unassigned',agent,entry);
      }
      const oldGroups=new Map([...remap].map(([old,next])=>({old,next,group:doc.groups[old]})).map(item=>[item.old,item]));
      for(const {old,next,group} of oldGroups.values()){
        if(!group)throw Error('共享记录缺失');
        const occupied=doc.groups[next];
        if(occupied && !oldGroups.has(next) && occupied.directory!==group.directory)throw Error('远程来源已使用其他共享目录，请先核对');
        for(const other of oldGroups.values())if(other.old!==old && other.next===next && other.group?.directory!==group.directory)throw Error('不同共享目录不能隐式合并');
      }
      for(const old of oldGroups.keys())delete doc.groups[old];
      for(const {next,group} of oldGroups.values())doc.groups[next]={...group,baseline:remote,commit};
      refreshSources(doc);affected.sort((a,b)=>a.environment.localeCompare(b.environment)||a.agent.localeCompare(b.agent));
      const changes=new Map<string,{path:string;before:Snapshot}>();
      for(const target of changedTargets){const dest=target.canonical ?? target.dest,key=physicalKey(dest);if(!changes.has(key))changes.set(key,{path:dest,before:target.content});}
      const operations=[...changes.values()];
      for(const op of operations)if(operations.some(other=>nestedPaths(op.path,other.path)))throw Error('绑定目标路径相互嵌套');
      const result={name,source,ref:ref??null,affected,changes:operations.map(x=>x.path)};
      for(const item of affected)log('绑定远程: '+item.environment+'/'+item.agent+'/'+name);
      if(operations.length)log('将备份并替换已选择的本地内容。');
      opts.review?.({action:'bind',name,source,ref:ref??null,revision:current.revision,targets,affected,remote,commit,operations,doc});
      if(!opts.apply)return result;
      const backup=await createBackup(root,(previous??view) as Manifest,operations.map(x=>x.path),'bind-'+name);
      const changed:Array<{path:string;held:string;installed:boolean;before:Snapshot}>=[];
      let saving=false;
      try{
        if((await rawManifest(root)).revision!==current.revision)throw Error('清单在绑定期间发生变化');
        for(const target of targets){
          if(!samePhysical(path.join(await agentDirectory(root,target.agent,view),name),target.dest))throw Error('Agent 目录发生变化');
          const now=await inspectTarget(root,name,target.entry,target.dest);if(now.kind==='missing' || !same(now.content,target.content))throw Error('绑定期间内容发生变化');
        }
        for(const op of operations){
          const next=path.join(path.dirname(op.path),'.sm-bind-new-'+uid()),held=path.join(path.dirname(op.path),'.sm-bind-old-'+uid());
          try{
            await fs.cp(dir,next,{recursive:true,errorOnExist:true,force:false});
            if(!same(await snapshot(next),remote) || !same(await snapshot(op.path),op.before))throw Error('绑定期间内容发生变化');
            await fs.rename(op.path,held);const item={path:op.path,held,installed:false,before:op.before};changed.push(item);
            await fs.rename(next,op.path);item.installed=true;
          } finally {const pending=await statSafe(next);if(pending && same(await snapshot(next),remote))await fs.rm(next,{recursive:true,force:true});}
        }
        saving=true;await (opts.save ?? writeRawManifest)(root,doc,current.revision);
      }catch(error){
        const failures:string[]=[];
        for(const item of changed.reverse())try{
          if(item.installed){if(!same(await snapshot(item.path),remote))throw Error('新内容已改变，保留供检查');await fs.rm(item.path,{recursive:true,force:true});}
          await fs.rename(item.held,item.path);
        }catch(e){failures.push(errorMessage(e));}
        if(saving)try{
          const now=await rawManifest(root);
          if(now.revision!==current.revision){
            if(!same(now.value,JSON.parse(JSON.stringify(doc))))throw Error('清单被其他操作修改，保留供检查');
            if(previous===null){
              if((await rawManifest(root)).revision!==now.revision)throw Error('清单在恢复期间发生变化');
              await fs.unlink(manifestPath(root));
            }else await writeRawManifest(root,previous,now.revision);
          }
        }catch(e){failures.push(errorMessage(e));}
        throw Error('绑定失败；备份: '+backup+'；'+errorMessage(error)+(failures.length?'；恢复失败: '+failures.join('; '):''));
      }
      for(const item of changed)await discardHeld(item.held,'directory',item.before,null,log);
      const maintenanceWarning=await finishSkillMaintenance(root,[name],log);
      log('备份: '+backup);return {...result,backup,...(maintenanceWarning?{maintenanceWarning}:{})};
    },opts.fetch);
  };
  return opts.apply ? withLock(root,run) : run();
}

async function batchTargets(root: string, data: Manifest, name: string, selected: string[], allowSharedPaths: boolean, takeover = false): Promise<BatchTarget[]> {
  const owner = nativeOwner(name);
  const targets: BatchTarget[] = [];
  for (const agent of selected) {
    const entry = getEntry(data,agent,name);
    if (owner && !takeover && !entry?.cliTakeover) throw Error('该 skill 由其他 CLI 管理：' + owner);
    const dest = await targetPath(root,agent,name);
    await protectExternal(root,data,agent,name);
    const peers = await sameDestinationPeers(root,data,agent,name);
    if (peers.some(peer => !allowSharedPaths || !selected.includes(peer))) {
      throw Error('发现同目录的其他 Agent：' + peers.join(', ') + '；请先核对目标配置');
    }
    const before = await inspectTarget(root,name,entry ?? {source:'',ref:null,cli:null,baseline:null},dest);
    if (before.kind === 'missing' || !before.content) throw Error(agent + ' 没有可接管或共享的已安装目录');
    targets.push({agent,dest,entry,before});
  }
  return targets;
}

function batchResult(targets: BatchTarget[], entries: SkillEntry[], canonical?: string): BatchResult {
  return {
    targets: targets.map(({agent,dest,entry:previous},index) => {
      const entry = entries[index];
      return {agent,path:dest,mode:entry.mode ?? 'copy',source:entry.source,ref:entry.ref,commit:entry.commit ?? null,cli:entry.cli,shared:canonical,previousSource:previous?.source,localChanges:entry.localChanges ?? false};
    }),
  };
}

async function verifyBatchTargets(root: string, data: Manifest, name: string, selected: string[], targets: BatchTarget[], allowSharedPaths: boolean, takeover = false) {
  const current = await readManifest(root);
  if (!same(current,data)) throw Error('操作期间清单发生变化');
  const now = await batchTargets(root,current,name,selected,allowSharedPaths,takeover);
  if (!same(now,targets)) throw Error('操作期间目录或文件发生变化');
}

async function saveBatchManifest(root: string, previous: Manifest, next: Manifest, save: typeof saveManifest) {
  const file=manifestPath(root);
  const existed=await assertNoLink(file),beforeRaw=await rawManifest(root);
  try { await save(root,next); }
  catch (error) {
    const current = await readManifest(root);
    if (!same(current,previous)) {
      if (!same(current,next)) throw Error('清单已变化，保留供检查',{cause:error});
      if (existed) {const afterRaw=await rawManifest(root);await writeRawManifest(root,beforeRaw.value,afterRaw.revision);}
      else await fs.unlink(file);
    }
    throw error;
  }
}

export async function adopt(root: string, name: string, inputAgents: string[], source: string, opts: AdoptOptions = {}): Promise<BatchResult> {
  validateName(name);
  safeSource(source);
  const selected = batchAgents(inputAgents);
  if (opts.baselineRef && !/^[a-f\d]{7,64}$/i.test(opts.baselineRef)) throw Error('历史基线需要 Git 提交哈希');
  if (Boolean(opts.cli) !== Boolean(opts.cliVersion) || (opts.cli && !opts.ref)) throw Error('CLI 绑定需要 --cli、--cli-version 和已验证的 --ref');
  if (opts.cliVersion && !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(opts.cliVersion)) throw Error('CLI 版本必须是完整版本号');
  const log = opts.log ?? output;
  const run = async () => {
    const data = await readManifest(root);
    const targets = await batchTargets(root,data,name,selected,false,opts.takeover);
    if (targets.some(({entry,before}) => entry?.mode === 'shared' || before.kind !== 'directory')) throw Error('请为接管选择独立目录');
    if (opts.takeover && !nativeOwner(name)) throw Error('--takeover 仅适用于已识别的 CLI 管理 skill');
    const expectedCli = name.startsWith('lark-') ? 'lark-cli' : name === 'agent-browser' ? 'agent-browser' : null;
    if (opts.takeover && (!opts.ref || !opts.cliVersion || opts.cli !== expectedCli)) throw Error('接管需要指定匹配的 CLI、确切版本及已核实的 ref');
    if (targets.some(({entry}) => entry && !entry.cliTakeover) && opts.takeover) throw Error('已登记的来源不能被接管覆盖');
    const requested: SkillEntry[] = targets.map(({entry}) => ({
      source,ref:opts.ref ?? null,mode:'copy',baseline:null,...(opts.takeover || entry?.cliTakeover ? {cliTakeover:true} : {}),
      cli: opts.cli && opts.cliVersion ? {name:opts.cli,version:opts.cliVersion} : entry?.cli ?? null,
    }));
    const stagedEntry = {...requested[0],ref:opts.baselineRef ?? requested[0].ref};
    return inStage(stagedEntry,name,async ({dir,commit}) => {
      if ((opts.baselineRef || opts.takeover) && !commit) throw Error('无法核实上游历史提交');
      const remote = await snapshot(dir);
      if (!remote) throw Error('上游 skill 不存在');
      const nextEntries = requested.map((entry,index) => {
        const local=targets[index].before.content!;
        const localChanges=!sameSkillContent(local,remote);
        return {...entry,commit,baseline:localChanges && opts.preserveLocal ? local : remote,
          ...(localChanges && opts.preserveLocal ? {upstreamBaseline:remote,localChanges:true} : {})};
      });
      let matches = true;
      for (const [index,target] of targets.entries()) {
        log(target.agent + ': ' + target.dest + ' \u2192 ' + source);
        if (!same(target.before.content,remote)) {
          await showDiff(target.dest,dir,target.before.content,remote,opts.details,log);
          matches = false;
        }
        const entry = nextEntries[index];
        if (entry.cli && !entry.ref) throw Error('为保留 CLI 绑定，请指定已验证的跟踪 ref');
        await verifyDeclaredCli(entry,[dir,target.dest]);
        await verifyCli(entry,opts.getVersion);
      }
      if (!matches && !opts.preserveLocal) throw Error('本地内容与已验证的上游基线不一致');
      if (!matches) log('保留现有内容并记录上游基线；本地差异解决前禁止更新或删除。');
      const result = batchResult(targets,nextEntries);
      if (targets.every(({entry},index) => same(entry,nextEntries[index]))) return result;
      const next = structuredClone(data);
      for (const [index,{agent}] of targets.entries()) {
        next.entries[agent] ??= {};
        next.entries[agent][name] = nextEntries[index];
      }
      log('接管会保留现有文件。');
      log('清单备份目录: ' + path.join(root,'skill-manager','backups'));
      opts.review?.({action:'adopt',name,source,ref:opts.ref ?? null,baselineRef:opts.baselineRef ?? null,takeover:opts.takeover ?? false,preserveLocal:opts.preserveLocal ?? false,remote,nextEntries,manifest:data,targets,result});
      if (opts.apply === false) return result;
      await verifyBatchTargets(root,data,name,selected,targets,false,opts.takeover);
      const backup = await backupState(root,data,[],'adopt-'+name);
      await verifyBatchTargets(root,data,name,selected,targets,false,opts.takeover);
      await saveBatchManifest(root,data,next,opts.save ?? saveManifest);
      log('备份: ' + backup);
      return {...result,backup};
    },opts.fetch);
  };
  return opts.apply === false ? run() : withLock(root,run);
}

export async function share(root: string, name: string, inputAgents: string[], opts: BatchOptions = {}): Promise<BatchResult> {
  root=await fs.realpath(root);
  validateName(name);
  const selected = batchAgents(inputAgents);
  const log = opts.log ?? output;
  const run = async () => {
    const data = await readManifest(root);
    const targets = await batchTargets(root,data,name,selected,true);
    const first = targets[0].entry, content = targets[0].before.content;
    if (!first || !content) throw Error('请先接管该 skill');
    const key = groupKey(name,first);
    const group = data.groups?.[key];
    const directory = group?.directory ?? await allocateSharedDirectory(root,data,name,first.ref,first.commit);
    const nextEntry: SkillEntry = {...first,mode:'shared',sharedKey:key,sharedDir:directory,baseline:content};
    const canonical = await sharedLocation(root,name,nextEntry);
    const stored = await snapshot(canonical);
    if (group && ((first.source!==null && !sameSkillContent(stored,group.baseline)) || (stored !== null && (group.commit ?? null) !== (first.commit ?? null)))) {
      throw Error('已有共享内容、基线或提交不一致');
    }
    if (stored !== null && (!group || !same(stored,content))) throw Error('已有共享内容与选定副本不一致');

    for (const target of targets) {
      const {entry,before,agent,dest} = target;
      if (!entry || groupKey(name,entry) !== key || (entry.commit ?? null) !== (first.commit ?? null) ||
          Boolean(entry.cliTakeover) !== Boolean(first.cliTakeover) || Boolean(entry.localChanges) !== Boolean(first.localChanges) ||
          !same(entry.upstreamBaseline ?? null,first.upstreamBaseline ?? null)) {
        throw Error(agent + ' 的来源、版本或 CLI 绑定与其他 Agent 不一致');
      }
      const baseline = entry.mode === 'shared' ? group?.baseline : entry.baseline;
      if ((entry.source!==null && (!baseline || !sameSkillContent(before.content,baseline))) || !sameSkillContent(before.content,content)) throw Error(agent + ' 的基线或本地内容不一致');
      if (entry.mode === 'shared' && (before.kind !== 'link' || entry.sharedKey !== key || entry.sharedDir !== directory)) {
        throw Error(agent + ' 的现有共享链接不一致');
      }
      if (nestedPaths(canonical,dest)) throw Error('共享路径与目标目录重叠');
      log(agent + ': ' + dest + ' \u2192 ' + canonical);
    }
    await verifyDeclaredCli(nextEntry,targets.map(target => target.dest));
    await verifyCli(nextEntry,opts.getVersion);
    const entries = targets.map(() => nextEntry);
    const result = batchResult(targets,entries,canonical);
    const changes = targets.filter(target => target.before.kind === 'directory');
    if (!changes.length) return result;
    const unique = changes.flatMap((target,index) => target.entry && changes.findIndex(other => samePhysical(target.dest,other.dest)) === index
      ? [{...target,entry:target.entry}] : []);
    const next = structuredClone(data);
    next.groups ??= {};
    next.groups[key] = {...group,directory,commit:first.commit ?? null,baseline:content};
    for (const {agent} of targets) next.entries[agent][name] = nextEntry;

    const effects=new Map<string,PathChange>(),{observe,schedule,verify}=platformLinkChanges(effects);
    if(stored===null)await schedule(canonical,{kind:'directory',content,stage:unique[0].dest});
    for(const target of unique)await scheduleNewPlatformLink(root,name,target.agent,target.dest,canonical,observe,schedule);
    const operations=[...effects.values()];
    opts.review?.({action:'share',name,manifest:data,targets,shared:canonical,stored,result,operations:operations.map(item=>({dest:item.dest,before:item.before,after:pathFingerprint(item.after)}))});
    if (opts.apply === false) return result;
    await verifyBatchTargets(root,data,name,selected,targets,true);
    const backup = await backupState(root,data,unique.map(target => target.dest),'share-'+name,[],[key]);
    await verifyBatchTargets(root,data,name,selected,targets,true);
    if (!same(await snapshot(canonical),stored)) throw Error('Shared content changed during operation');
    await verify();
    await applyPathChanges(root,data,next,operations,backup,opts);
    try {await markVersionBackupComplete(root,backup);} catch(error) {log('保留无法标记的备份: '+errorMessage(error));}
    log('备份: ' + backup);
    return {...result,backup};
  };
  return opts.apply === false ? run() : withLock(root,run);
}

type MappingRequest = Omit<CliMapping,'name'|'commit'>;

function validCliMapping(value:CliMapping) {
  validateName(value.name);
  safeSource(value.source);
  validatePackageBinding(value.packageName,value.bin,value.version);
  validateMappingRef(value.ref);
  if (!value.version || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(value.commit)) {
    throw Error('CLI 映射必须使用已核实的 Git ref 和完整提交');
  }
  return {name:value.name,source:value.source,packageName:value.packageName,bin:value.bin,version:value.version,ref:value.ref,commit:value.commit.toLowerCase()};
}

function validateMappingRef(ref:string) {
  if (!ref || ref.startsWith('-') || /[\x00-\x20\x7f]/.test(ref)) throw Error('CLI 映射的 Git ref 无效');
}

export async function mapCli(root:string,name:string,request:MappingRequest,opts:ManagementOptions={}) {
  validateName(name);
  safeSource(request.source);
  validatePackageBinding(request.packageName,request.bin,request.version);
  validateMappingRef(request.ref);
  const run=async ()=>{
    const data=await readManifest(root);
    if (!Object.values(data.entries).some(entries=>entries[name]?.source === request.source && entries[name]?.cli?.name === request.bin && (!nativeOwner(name) || entries[name]?.cliTakeover))) {
      throw Error('没有与来源和 CLI 匹配的已登记 skill');
    }
    return inStage({source:request.source,ref:request.ref,baseline:null,cli:{name:request.bin,version:request.version}},name,async ({dir,commit})=>{
      const mapping=validCliMapping({...request,name,commit:commit ?? ''});
      await verifyDeclaredCli({source:request.source,ref:request.ref,baseline:null,cli:{name:request.bin,version:request.version}},[dir]);
      const prior=data.cliMappings?.find(item=>item.name === name && item.source === request.source && item.bin === request.bin && item.version === request.version);
      if (prior) {
        if (same(validCliMapping(prior),mapping)) return {mapping};
        opts.log?.('替换已登记的 CLI 映射: '+prior.ref+' ('+prior.commit+') → '+mapping.ref+' ('+mapping.commit+')');
      }
      opts.log?.('登记 CLI 版本映射: '+mapping.packageName+'@'+mapping.version+' → '+mapping.ref+' ('+mapping.commit+')');
      opts.review?.({manifest:data,mapping});
      if (opts.apply) await saveBatchManifest(root,data,{...data,cliMappings:[...(data.cliMappings ?? []).filter(item=>item!==prior),mapping]},opts.save ?? saveManifest);
      return {mapping};
    },opts.fetch);
  };
  return opts.apply ? withLock(root,run) : run();
}

async function upstreamCliMappings(name:string,entry:SkillEntry,fetch:FetchSkill) {
  if(entry.source===null)return [];
  const source=entry.source;
  return inStage({...entry,ref:null},name,async ({dir})=>{
    const file=path.join(dir,'sm-cli-versions.json');
    const stat=await assertNoLink(file);
    if (!stat) return [];
    if (!stat.isFile() || stat.size > 65536) throw Error('上游 CLI 映射文件无效');
    const value:unknown=JSON.parse(await fs.readFile(file,'utf8'));
    if (!isRecord(value) || value.version !== 1 || typeof value.package !== 'string' || typeof value.bin !== 'string' || !Array.isArray(value.versions)) throw Error('上游 CLI 映射结构无效');
    const packageName=value.package, bin=value.bin;
    return value.versions.map((item:unknown)=>{
      if (!isRecord(item) || typeof item.version !== 'string' || typeof item.ref !== 'string' || typeof item.commit !== 'string') throw Error('上游 CLI 版本记录无效');
      return validCliMapping({name,source,packageName,bin,version:item.version,ref:item.ref,commit:item.commit});
    });
  },fetch);
}

interface LinkedUpgrade {
  mapping:CliMapping;
  installation:CliInstallation;
  release:CliRelease;
  rollback:CliRelease;
}

export async function linkedCliVersion(ops:CliPackageOps,installation:CliInstallation) {
  if(ops===globalCliPackages && installation.bin==='lark-cli' && installation.packageName==='@larksuite/cli') {
    const observed=await observeLarkCli();
    if(!samePhysical(observed.path,path.resolve(installation.binPath)))throw Error('Lark CLI 入口与包管理器归属不一致');
    return observed.version;
  }
  return ops.version(installation);
}

async function prepareLinkedUpgrade(data:Manifest,name:string,agents:string[],requested:string|undefined,fetch:FetchSkill,ops:CliPackageOps):Promise<LinkedUpgrade|undefined> {
  const first=getEntry(data,agents[0],name);
  if (!first?.cli || (nativeOwner(name) && !first.cliTakeover)) return;
  const candidates=[...(data.cliMappings ?? []).filter(item=>item.name === name && item.source === first.source),...await upstreamCliMappings(name,first,fetch)];
  const versions=new Map<string,CliMapping>();
  for (const item of candidates) {
    if (item.bin !== first.cli.name) continue;
    const mapping=validCliMapping(item);
    const existing=versions.get(mapping.version);
    if (existing && !same(existing,mapping)) throw Error('手工和上游的 CLI 版本映射不一致: '+mapping.version);
    versions.set(mapping.version,mapping);
  }
  const available=[...versions.values()];
  if (!available.length) return;
  if (available.some(item=>item.packageName!==available[0].packageName)) throw Error('CLI 映射包名不一致');
  const installation=await ops.locate(available[0].packageName,available[0].bin);
  if (await linkedCliVersion(ops,installation)!==installation.version) throw Error('无法确认当前 CLI 实际版本');
  const mapping=available
    .filter(candidate=>candidate.packageName===installation.packageName && (!requested || candidate.version === requested) && comparePackageVersions(candidate.version,installation.version)>0)
    .sort((left,right)=>comparePackageVersions(right.version,left.version))[0];
  if (!mapping) return;
  for (const [agent,entries] of Object.entries(data.entries)) for (const [skill,entry] of Object.entries(entries)) {
    if (entry.cli?.name !== mapping.bin) continue;
    if (skill === name && agents.includes(agent) && entry.source === mapping.source) continue;
    if (entry.cli.version !== mapping.version) throw Error('仍有不兼容的旧 CLI 绑定: '+agent+'/'+skill);
  }
  for (const agent of agents) {
    const entry=getEntry(data,agent,name);
    if (!entry || entry.source !== mapping.source || entry.cli?.name !== mapping.bin) throw Error(agent+' 的 CLI 或来源与所选映射不一致');
  }
  const [release,rollback]=await Promise.all([ops.release(installation,mapping.version),ops.release(installation,installation.version)]);
  const entry:SkillEntry={...first,ref:mapping.ref,cli:{name:mapping.bin,version:mapping.version}};
  await inStage(entry,name,async ({dir,commit})=>{
    if (commit !== mapping.commit || !await snapshot(dir)) throw Error('CLI 映射的上游提交已变化或不存在');
    await verifyDeclaredCli(entry,[dir]);
  },fetch);
  return {mapping,installation,release,rollback};
}

function bindLinkedVersion(data:Manifest,name:string,agents:string[],mapping:CliMapping,forkDirectory?:string) {
  const groups=new Map<string,string>();
  for (const agent of agents) {
    const entry=data.entries[agent][name];
    const previous=entry.sharedKey;
    if (previous && previous !== groupKey(name,entry)) throw Error('原共享记录不一致');
    entry.ref=mapping.ref;
    entry.cli={name:mapping.bin,version:mapping.version};
    entry.commit=mapping.commit;
    if (!previous) continue;
    let next=groupKey(name,entry);
    if (forkDirectory && next===previous) {
      entry.sharedVariant=sha(Buffer.from(mapping.commit));
      next=groupKey(name,entry);
    }
    entry.sharedKey=next;
    if (forkDirectory) entry.sharedDir=forkDirectory;
    if (next===previous && !forkDirectory) continue;
    if (groups.has(previous)) continue;
    const group=data.groups?.[previous];
    if (!data.groups || !group || data.groups[next]) throw Error('CLI 绑定变更与现有共享组冲突');
    data.groups[next]={...group,...(forkDirectory?{directory:forkDirectory,sequence:undefined}:{}),commit:mapping.commit};
    if(!forkDirectory)delete data.groups[previous];
    groups.set(previous,next);
  }
}

class LinkedApplyError extends Error {
  constructor(message:string,readonly details:Record<string,unknown>,cause:unknown) { super(message,{cause}); }
}

async function applyLinkedVersion(plan:LinkedUpgrade,ops:CliPackageOps,runSkill:(verify:()=>Promise<void>)=>Promise<void>,verifySkillRestored:()=>Promise<void>) {
  const {installation,release,rollback}=plan;
  const locate=()=>ops.locate(installation.packageName,installation.bin);
  const verify=async (expected:string) => {
    const installed=await locate();
    if (!sameInstallation(installed,installation) || installed.version !== expected || await linkedCliVersion(ops,installed) !== expected) {
      throw Error('CLI 的实际安装或版本发生变化');
    }
  };
  if (!same(await locate(),installation) || !same(await ops.release(installation,release.version),release) ||
      !same(await ops.release(installation,rollback.version),rollback)) throw Error('已批准的包归属或确切版本已变化');
  await verify(installation.version);
  try {
    await ops.install(installation,release);
    await verify(release.version);
    await runSkill(()=>verify(release.version));
  } catch (error) {
    let currentVersion:string|null=null, rollbackError:string|undefined, skillRestored=false;
    try {
      const current=await locate();
      if (!sameInstallation(current,installation)) throw Error('安装归属已变化，未执行覆盖式恢复');
      currentVersion=current.version;
      if (current.version === release.version) await ops.install(installation,rollback);
      await verify(rollback.version);
      currentVersion=rollback.version;
    } catch (failure) {
      rollbackError=errorMessage(failure);
      try { currentVersion=(await locate()).version; } catch { currentVersion=null; }
    }
    try { await verifySkillRestored(); skillRestored=true; } catch { /* Report the state below. */ }
    const message=errorMessage(error)+(rollbackError ? '；CLI 恢复失败: '+rollbackError : '；已核实 CLI 保留或恢复到 '+rollback.version);
    throw new LinkedApplyError(message,{cliVersion:currentVersion,cliRestored:!rollbackError,skillRestored},error);
  }
}

type ManagedBatchAction = 'install' | 'update' | 'remove';
type BatchManagementOptions = ManagementOptions & Pick<RegisterOptions, 'mode' | 'ref' | 'cli' | 'cliVersion' | 'getVersion'> & {replaceLocal?: boolean; source?: string; withCli?:boolean; upgradeVersion?:string; cliOps?:CliPackageOps; lark?:LarkSyncOptions; takeover?:boolean};
type PathState = {kind:'missing'} | {kind:'link'; target:string} | {kind:'directory'; content:Snapshot};
type PlannedPath = PathState & {stage?:string};
interface PathChange {dest:string; before:PathState; after:PlannedPath}
const physicalKey = (directory: string) => process.platform === 'win32' ? directory.toLowerCase() : directory;

async function pathState(directory: string): Promise<PathState> {
  const stat = await statSafe(directory);
  if (!stat) return {kind:'missing'};
  if (stat.isSymbolicLink()) return {kind:'link',target:await fs.readlink(directory)};
  const content = await snapshot(directory);
  if (!content) throw Error('无法核对目录: '+directory);
  return {kind:'directory',content};
}

function platformLinkChanges(effects:Map<string,PathChange>) {
  const observed=new Map<string,{dest:string;state:PathState}>();
  const observe=async(dest:string)=>{const key=physicalKey(dest),found=observed.get(key);if(found)return found.state;const state=await pathState(dest);observed.set(key,{dest,state});return state;};
  const schedule=async(dest:string,after:PlannedPath)=>{const before=await observe(dest),key=physicalKey(dest),prior=effects.get(key);if(matchingPathState(before,pathFingerprint(after)))return;if(prior && !same(pathFingerprint(prior.after),pathFingerprint(after)))throw Error('Conflicting shared link: '+dest);if(!prior)effects.set(key,{dest,before,after});};
  const verify=async()=>{for(const {dest,state} of observed.values())if(!matchingPathState(await pathState(dest),state))throw Error('Local platform link changed: '+dest);};
  return {observe,schedule,verify};
}

async function includePlatformPeers(root:string,data:Manifest,name:string,selected:string[]) {
  const first=getEntry(data,selected[0],name),middle=path.join(root,'skill-manager','local',environmentIdentity().name,name);
  if(first?.mode!=='shared' || !first.sharedKey)return;
  for(const [agent,items] of Object.entries(data.entries)) {
    if(selected.includes(agent) || items[name]?.sharedKey!==first.sharedKey)continue;
    try {
      const dest=await targetPath(root,agent,name),state=await pathState(dest);
      if(state.kind==='link' && samePhysical(path.resolve(path.dirname(dest),state.target),middle))selected.push(agent);
    } catch { /* Unavailable registrations are not local installations. */ }
  }
}

async function scheduleNewPlatformLink(root:string,name:string,_agent:string,dest:string,canonical:string,observe:(dest:string)=>Promise<PathState>,schedule:(dest:string,after:PlannedPath)=>Promise<void>) {
  const platformDir=path.join(root,'skill-manager','local',environmentIdentity().name),middle=path.join(platformDir,name);
  for(const parent of [path.join(root,'skill-manager'),path.join(root,'skill-manager','local'),platformDir])await assertNoLink(parent);
  const current=await observe(middle);
  if(current.kind==='directory')throw Error('Platform skill path is not a link: '+middle);
  if(current.kind==='link' && !samePhysical(path.resolve(path.dirname(middle),current.target),canonical))throw Error('Platform skill already has a different source or version: '+name);
  await schedule(middle,{kind:'link',target:canonical});
  await schedule(dest,{kind:'link',target:middle});
}

async function schedulePlatformSharedLink(root:string,original:Manifest,_selected:string[],name:string,agent:string,dest:string,canonical:string,observe:(dest:string)=>Promise<PathState>,schedule:(dest:string,after:PlannedPath)=>Promise<void>) {
  const before=await observe(dest),platformDir=path.join(root,'skill-manager','local',environmentIdentity().name),middle=path.join(platformDir,name);
  if(before.kind==='missing' || (before.kind==='link' && !samePhysical(path.resolve(path.dirname(dest),before.target),middle))) {
    const previous=getEntry(original,agent,name),existing=await observe(middle);
    if(previous && existing.kind==='link' && samePhysical(await fs.realpath(middle),await fs.realpath(await sharedLocation(root,name,previous))) && (before.kind==='missing' || samePhysical(await fs.realpath(dest),await fs.realpath(middle)))) {
      for(const parent of [path.join(root,'skill-manager'),path.join(root,'skill-manager','local'),platformDir])await assertNoLink(parent);
      await schedule(middle,{kind:'link',target:canonical});await schedule(dest,{kind:'link',target:middle});return;
    }
    await scheduleNewPlatformLink(root,name,agent,dest,canonical,observe,schedule);return;
  }
  if(before.kind!=='link' || !samePhysical(path.resolve(path.dirname(dest),before.target),middle)) {
    await scheduleNewPlatformLink(root,name,agent,dest,canonical,observe,schedule);return;
  }
  for(const parent of [path.join(root,'skill-manager'),path.join(root,'skill-manager','local'),platformDir]) {
    const stat=await assertNoLink(parent);if(!stat?.isDirectory())throw Error('Local platform directory is unavailable: '+parent);
  }
  const existing=await observe(middle),previous=getEntry(original,agent,name);
  if(existing.kind!=='link' || !previous)throw Error('Local platform link changed: '+middle);
  const oldStore=await sharedLocation(root,name,previous);
  if(await statSafe(oldStore)) {
    if(!samePhysical(await fs.realpath(middle),await fs.realpath(oldStore)))throw Error('Local platform link changed: '+middle);
  } else {
    await inspectTarget(root,name,previous,dest,true);
    if(!samePhysical(path.resolve(path.dirname(middle),existing.target),oldStore))throw Error('Local platform link changed: '+middle);
  }
  await schedule(middle,{kind:'link',target:canonical});
}

function pathFingerprint({stage: _stage,...state}: PlannedPath): PathState { return state; }

function matchingPathState(actual: PathState, expected: PathState) {
  if (actual.kind === 'link' && expected.kind === 'link') {
    return samePhysical(path.toNamespacedPath(actual.target),path.toNamespacedPath(expected.target));
  }
  return same(actual,expected);
}

interface TransactionEffect {apply:()=>Promise<()=>Promise<void>>}
async function applyPathChanges(root: string, original: Manifest, next: Manifest, changes: PathChange[], backup: string, opts: BatchManagementOptions, beforeCommit?:()=>Promise<void>, effect?:TransactionEffect) {
  const log = opts.log ?? output;
  let undoEffect:(()=>Promise<void>)|undefined;
  const moved: Array<{effect:PathChange; old?:string; installed:boolean}> = [];
  try {
    for (const effect of changes) {
      const {dest,before,after} = effect;
      const parent = path.dirname(dest);
      if (!samePhysical(await resolvedDirectory(parent),parent)) throw Error('操作期间目标父目录变化: '+parent);
      await fs.mkdir(parent,{recursive:true});
      if (!samePhysical(await resolvedDirectory(parent),parent) || !matchingPathState(await pathState(dest),before)) throw Error('操作期间目标发生变化: '+dest);
      const held = {effect,old:before.kind === 'missing' ? undefined : path.join(parent,'.sm-batch-old-'+uid()),installed:false};
      if (held.old) await fs.rename(dest,held.old);
      moved.push(held);
      if (after.kind === 'directory') {
        if (!after.stage) throw Error('缺少已验证的暂存目录');
        const pending=path.join(parent,'.sm-batch-new-'+uid());
        try {
          await fs.cp(after.stage,pending,{recursive:true,errorOnExist:true,force:false});
          if (!same(await snapshot(pending),after.content)) throw Error('暂存内容发生变化');
          await fs.rename(pending,dest);
          held.installed=true;
        } finally { await fs.rm(pending,{recursive:true,force:true}); }
      } else if (after.kind === 'link') {
        await fs.symlink(after.target,dest,process.platform === 'win32' ? 'junction' : 'dir');
        held.installed=true;
      }
      if (!matchingPathState(await pathState(dest),pathFingerprint(after))) throw Error('写入后的目标校验失败: '+dest);
    }
    for (const effect of changes) if (!matchingPathState(await pathState(effect.dest),pathFingerprint(effect.after))) throw Error('提交前目标发生变化: '+effect.dest);
    if (!same(await readManifest(root),original)) throw Error('提交前清单发生变化');
    await beforeCommit?.();
    if(effect)undoEffect=await effect.apply();
    await saveBatchManifest(root,original,next,opts.save ?? saveManifest);
  } catch (error) {
    const failures: string[] = [];
    if(undoEffect)try {await undoEffect();} catch(failure) {failures.push('Lark 状态恢复失败: '+errorMessage(failure));}
    for (const {effect,old,installed} of moved.reverse()) {
      const expected:PathState = installed ? pathFingerprint(effect.after) : {kind:'missing'};
      try {
        const actual=await pathState(effect.dest);
        if (!matchingPathState(actual,expected)) throw Error('恢复时目标已改变: '+effect.dest);
        if (actual.kind === 'link') await fs.unlink(effect.dest);
        if (actual.kind === 'directory') await fs.rm(effect.dest,{recursive:true});
        if (old) await fs.rename(old,effect.dest);
      } catch (failure) { failures.push(errorMessage(failure)); }
    }
    const failuresText = failures.length ? '；恢复失败: '+failures.join('；') : '';
    throw Error(errorMessage(error)+'；备份: '+backup+failuresText,{cause:error});
  }
  for (const {effect,old} of moved) {
    const before=effect.before;
    if (old && before.kind !== 'missing') await discardHeld(old,before.kind,before.kind === 'directory' ? before.content : null,before.kind === 'link' ? before.target : null,log);
  }
}

type GroupLoad = (entry:SkillEntry,names:string[],stage:string)=>Promise<{directory:string;commit:string;official?:string[]}>;
type SyncGroupOptions = ManagementOptions & {source:string; packageName:string; ref:string; version:string; replaceLocal?:boolean; cliOps?:CliPackageOps; loadGroup?:GroupLoad; lark?:LarkSyncOptions};

async function loadSkillGroup(entry:SkillEntry,names:string[],stage:string) {
  if(entry.source===null)throw Error('本地 skill 没有远程来源，请先绑定来源');
  const source=await resolveSource(safeSource(entry.source),{cwd:stage,ref:entry.ref!});
  try {
    const warnings:string[]=[];
    const result=await installSkills(source,{cwd:stage,scope:'project',skills:names,agents:['universal'],mode:'copy',lockfile:false,telemetry:false,duplicates:'error',symlinks:'reject',onWarning:w=>warnings.push(w.message)});
    if (warnings.length || result.failed.length) throw Error([...warnings,...result.failed.map(e=>e.message)].join('\n'));
    const commit=source.source.commit;
    if (!commit || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(commit)) throw Error('无法核实上游提交');
    return {directory:path.join(stage,'.agents','skills'),commit,official:source.skills.map(skill=>skill.name).filter(name=>name.startsWith('lark-')).sort()};
  } finally { await source.dispose(); }
}

type LarkSyncOptions = ChangeOptions & {stateFile?:string;cliInfo?:()=>Promise<LarkCliInfo>;loadGroup?:GroupLoad;afterStateWrite?:()=>Promise<void>};
type IgnoredLark = {agent:string;name:string;reason:'unavailable'|'missing';dest?:string};
async function verifyIgnoredLark(root:string,ignored:IgnoredLark[]) {
  for(const item of ignored) {
    let current:string;
    try {current=await targetPath(root,item.agent,item.name);}catch(error) {
      if(item.reason==='unavailable')continue;
      throw Error('Lark Agent 状态发生变化: '+item.agent+'/'+item.name,{cause:error});
    }
    if(item.reason==='unavailable' || !item.dest || !samePhysical(current,item.dest) || await statSafe(current))throw Error('先前未核验的 Lark skill 已出现或状态发生变化: '+item.agent+'/'+item.name);
  }
}

export async function syncLarkState(root:string,opts:LarkSyncOptions={}) {
  root=await fs.realpath(root);
  const log=opts.log ?? output, observe=opts.cliInfo ?? observeLarkCli, file=opts.stateFile ?? larkStatePath();
  const run=async()=>{
    const manifest=await readManifest(root), cli=await observe();
    const candidates:Array<{agent:string;name:string;entry:SkillEntry}>=[];
    for(const [agent,entries] of Object.entries(manifest.entries))for(const [name,entry] of Object.entries(entries))
      if(entry.cli?.name==='lark-cli') candidates.push({agent,name,entry});
    if(!candidates.length)throw Error('当前环境没有由 sm 管理的 Lark skill');
    if (!cli.official.length || new Set(cli.official).size!==cli.official.length || cli.official.some(name=>!/^lark-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name))) throw Error('lark-cli 官方 skill 列表无效');
    const stateBefore=await captureLarkStateFile(file);
    let prior:unknown=null;
    if(stateBefore.bytes)try {prior=JSON.parse(stateBefore.bytes.toString('utf8'));}catch {throw Error('Lark 状态文件不是有效 JSON');}
    const stage=await fs.mkdtemp(path.join(os.tmpdir(),'sm-lark-'));
    try {
      const sourceEntry:SkillEntry={source:'larksuite/cli',ref:'v'+cli.version,cli:{name:'lark-cli',version:cli.version},baseline:null};
      const loaded=await (opts.loadGroup ?? loadSkillGroup)(sourceEntry,cli.official,stage);
      if(!loaded.official || !same([...loaded.official].sort(),[...cli.official].sort()))throw Error('Lark CLI 与上游官方 skill 列表不一致');
      const officialSet=new Set(cli.official);
      for(const name of officialSet){validateName(name);if(!await snapshot(path.join(loaded.directory,name)))throw Error('上游缺少官方 skill: '+name);}
      const verified:Array<{agent:string;name:string;entry:SkillEntry;dest:string;content:Snapshot;remote:Snapshot}>=[],ignored:IgnoredLark[]=[];
      for(const {agent,name,entry} of candidates){
        let dest:string;
        try {dest=await targetPath(root,agent,name);}catch(error){ignored.push({agent,name,reason:'unavailable'});log('跳过不可访问 Agent: '+agent+' ('+errorMessage(error)+')');continue;}
        const actual=await inspectTarget(root,name,entry,dest);
        if(actual.kind==='missing'){ignored.push({agent,name,reason:'missing',dest});continue;}
        if(entry.source!=='larksuite/cli' || entry.ref!=='v'+cli.version || entry.commit!==loaded.commit || entry.cli?.version!==cli.version || !entry.cliTakeover || entry.localChanges)throw Error('Lark skill 来源或版本不一致: '+agent+'/'+name);
        const remote=await snapshot(path.join(loaded.directory,name));
        if(!actual.content || !remote || !sameSkillContent(actual.content,remote))throw Error('Lark skill 内容不一致: '+agent+'/'+name);
        verified.push({agent,name,entry,dest,content:actual.content,remote});
      }
      if(!verified.length)throw Error('没有可核实的已安装 Lark skill');
      const evidence={version:cli.version,official:cli.official,commit:loaded.commit,managed:verified.map(item=>({name:item.name,source:item.entry.source!,ref:item.entry.ref!,commit:item.entry.commit!,actual:sha(Buffer.from(JSON.stringify(skillContent(item.content)))),upstream:sha(Buffer.from(JSON.stringify(skillContent(item.remote))))}))};
      const state=planLarkState({before:prior,evidence,updated:[],now:'1970-01-01T00:00:00Z'});
      const skills=[...new Set(verified.map(item=>item.name))].sort(),agents=[...new Set(verified.map(item=>item.agent))].sort();
      const previousVersion=isRecord(prior) && typeof prior.version==='string' ? prior.version : null;
      const review={file,parent:stateBefore.parent,missingDirectories:stateBefore.missingDirs,before:stateBefore.bytes?sha(stateBefore.bytes):null,mode:stateBefore.mode,manifest,cli,commit:loaded.commit,skills,agents,verified,ignored,state:{...state,updated_at:null}};
      const {updated_at: _timestamp,...plannedState}=state;
      const result={file,previousVersion,version:state.version,skills,agents,ignored,state:plannedState};
      if (isRecord(prior) && prior.version===state.version && (!prior.source_identity || prior.source_identity==='official') && prior.official_skills_unknown!==true && same([...prior.official_skills as string[]].sort(),state.official_skills)) {log('Lark 状态已经同步');return result;}
      log('Lark 状态: '+file+' '+(previousVersion??'缺失')+' → '+state.version+'；核实 '+skills.length+' 个 skill');
      opts.review?.(review);
      if(!opts.apply)return result;
      const check=async()=>{
        if(!same(await readManifest(root),manifest) || !same(await observe(),cli))throw Error('Lark CLI 或清单在操作期间发生变化');
        await verifyIgnoredLark(root,ignored);
        for(const item of verified){
          if(!samePhysical(await targetPath(root,item.agent,item.name),item.dest))throw Error('Lark skill 目标发生变化');
          const actual=await inspectTarget(root,item.name,item.entry,item.dest);
          if(!sameSkillContent(actual.content,item.content))throw Error('Lark skill 内容发生变化: '+item.agent+'/'+item.name);
        }
      };
      await check();
      const associatedVersions=verified.map(item=>item.entry.sharedKey).filter((key):key is string=>Boolean(key));
      const backup=await backupState(root,manifest,[],'sync-lark',[
        ...(stateBefore.bytes?[{name:'lark-state.json',bytes:stateBefore.bytes}]:[]),
        {name:'lark-state-info.json',bytes:Buffer.from(JSON.stringify({file,existed:stateBefore.bytes!==null,mode:stateBefore.mode},null,2)+'\n')},
      ],associatedVersions);
      await check();
      state.updated_at=new Date().toISOString();
      const written=await writeLarkStateFile(stateBefore,Buffer.from(JSON.stringify(state,null,2)+'\n'));
      try {await opts.afterStateWrite?.();await check();} catch(error) {
        try {await restoreLarkStateFile(written);}catch(rollback){throw Error(errorMessage(error)+'；Lark 状态恢复失败: '+errorMessage(rollback)+'；备份: '+backup,{cause:error});}
        throw Error(errorMessage(error)+'；Lark 状态已恢复；备份: '+backup,{cause:error});
      }
      if(associatedVersions.length)try {await markVersionBackupComplete(root,backup);} catch(error) {log('保留无法标记的备份: '+errorMessage(error));}
      log('备份: '+backup);
      return {...result,state,backup};
    } finally {await fs.rm(stage,{recursive:true,force:true});}
  };
  return opts.apply ? withLock(root,run) : run();
}

async function prepareLinkedLark(root:string,manifest:Manifest,loaded:{directory:string;commit:string;official?:string[]},names:string[],next:Manifest,installation:Pick<CliInstallation,'bin'|'version'>,opts:Pick<SyncGroupOptions,'source'|'ref'|'version'|'lark'>,stage:string,updated=names,allowed?:Set<string>,ignored:IgnoredLark[]=[]) {
  if(installation.bin!=='lark-cli' || opts.source!=='larksuite/cli')return undefined;
  const config=opts.lark ?? {}, observe=config.cliInfo ?? observeLarkCli;
  const sourceEntry:SkillEntry={source:opts.source,ref:opts.ref,cli:{name:installation.bin,version:opts.version},baseline:null};
  const source=config.loadGroup ? await config.loadGroup(sourceEntry,names,stage) : loaded;
  const official=source.official;
  if(!official || !official.length || new Set(official).size!==official.length || official.some(name=>!/^lark-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) || source.commit!==loaded.commit)throw Error('无法核实目标 Lark 官方列表或提交');
  const cli=await observe();
  if(cli.version!==installation.version)throw Error('当前 Lark CLI 版本与登记不一致');
  const file=config.stateFile ?? larkStatePath(),before=await captureLarkStateFile(file);
  let prior:unknown=null;
  if(before.bytes)try{prior=JSON.parse(before.bytes.toString('utf8'));}catch{throw Error('Lark 状态文件不是有效 JSON');}
  const managed=[],verified:Array<{agent:string;name:string;entry:SkillEntry;dest:string;content:Snapshot}>=[];
  for(const name of names) {
    const content=await snapshot(path.join(loaded.directory,name));
    if(!content)throw Error('无法核实目标 Lark skill: '+name);
    const fingerprint=sha(Buffer.from(JSON.stringify(skillContent(content))));
    for(const [agent,entries] of Object.entries(next.entries)){
      const entry=entries[name];if(!entry || entry.cli?.name!==installation.bin || (allowed && !allowed.has(agent+'\0'+name)))continue;
      managed.push({name,source:entry.source??'',ref:entry.ref??'',commit:entry.commit??'',actual:fingerprint,upstream:fingerprint});
      verified.push({agent,name,entry,dest:await targetPath(root,agent,name),content});
    }
  }
  const state=planLarkState({before:prior,evidence:{version:opts.version,commit:loaded.commit,official,managed},updated,now:'1970-01-01T00:00:00Z'});
  if(!updated.length && isRecord(prior) && prior.version===state.version && (!prior.source_identity || prior.source_identity==='official') && prior.official_skills_unknown!==true && same([...prior.official_skills as string[]].sort(),state.official_skills))return undefined;
  const {updated_at:_timestamp,...planned}=state;
  const summary={file,parent:before.parent,missingDirectories:before.missingDirs,previous:before.bytes?sha(before.bytes):null,mode:before.mode,cli,commit:loaded.commit,verified:verified.map(item=>({agent:item.agent,name:item.name,dest:item.dest,content:sha(Buffer.from(JSON.stringify(skillContent(item.content))))})),ignored,state:planned};
  const extras=[...(before.bytes?[{name:'lark-state.json',bytes:before.bytes}]:[]),{name:'lark-state-info.json',bytes:Buffer.from(JSON.stringify({file,existed:before.bytes!==null,mode:before.mode},null,2)+'\n')}];
  const effect:TransactionEffect={apply:async()=>{
    const current=await observe();
    if(current.version!==opts.version || current.path!==cli.path || !same([...current.official].sort(),[...official].sort()))throw Error('升级后的 Lark CLI 与目标 skill 列表不一致');
    const verifyContents=async()=>{
      await verifyIgnoredLark(root,ignored);
      for(const item of verified){
        if(!samePhysical(await targetPath(root,item.agent,item.name),item.dest))throw Error('Lark skill 目标发生变化: '+item.agent+'/'+item.name);
        const actual=await inspectTarget(root,item.name,item.entry,item.dest);
        if(!sameSkillContent(actual.content,item.content))throw Error('Lark skill 内容发生变化: '+item.agent+'/'+item.name);
      }
    };
    await verifyContents();
    state.updated_at=new Date().toISOString();
    const written=await writeLarkStateFile(before,Buffer.from(JSON.stringify(state,null,2)+'\n'));
    try {await config.afterStateWrite?.();await verifyContents();if(!same(await observe(),current))throw Error('Lark CLI 在状态写入期间发生变化');}
    catch(error){try{await restoreLarkStateFile(written);}catch(rollback){throw Error(errorMessage(error)+'；Lark 状态恢复失败: '+errorMessage(rollback),{cause:error});}throw error;}
    return ()=>restoreLarkStateFile(written);
  }};
  return {summary,extras,effect};
}

export async function syncCliGroup(root:string,bin:string,input:string[],opts:SyncGroupOptions) {
  validateName(bin); safeSource(opts.source); validatePackageBinding(opts.packageName,bin,opts.version); validateMappingRef(opts.ref);
  const selected=batchAgents(input), log=opts.log ?? output, ops=opts.cliOps ?? globalCliPackages;
  root=await fs.realpath(root);
  const run=async()=>{
    const original=await readManifest(root), entries=new Map<string,Array<{agent:string;entry:SkillEntry}>>();
    for(const agent of selected)for(const [skill,entry] of Object.entries(original.entries[agent]??{}))if(entry.cli?.name===bin)await includePlatformPeers(root,original,skill,selected);
    const installation=await ops.locate(opts.packageName,bin);
    if (await linkedCliVersion(ops,installation)!==installation.version) throw Error('CLI 实际版本不一致');
    const alreadyInstalled=opts.version===installation.version;
    if (comparePackageVersions(opts.version,installation.version)<0) throw Error('目标 CLI 版本低于当前版本');
    for (const [agent,skills] of Object.entries(original.entries)) for (const [name,entry] of Object.entries(skills)) {
      if (entry.cli?.name !== bin) continue;
      validateName(name);
      if (!selected.includes(agent)) {
        if (alreadyInstalled) continue;
        throw Error('仍有未选中的 CLI 绑定: '+agent+'/'+name);
      }
      if (entry.source !== opts.source || (nativeOwner(name) && !entry.cliTakeover) || entry.mode !== 'shared') throw Error('CLI 绑定的来源或管理模式不一致: '+agent+'/'+name);
      if (entry.localChanges && !opts.replaceLocal) throw Error('存在保留的本地差异，请先预览 --replace-local: '+agent+'/'+name);
      const group=entries.get(name) ?? []; group.push({agent,entry}); entries.set(name,group);
    }
    if (!entries.size) throw Error('没有匹配的已接管 skill');
    if (selected.some(agent=>![...entries.values()].some(items=>items.some(item=>item.agent===agent)))) throw Error('所选 Agent 没有匹配的 CLI 绑定');
    const [release,rollback]=alreadyInstalled ? [undefined,undefined] : await Promise.all([ops.release(installation,opts.version),ops.release(installation,installation.version)]);
    const temp=await fs.mkdtemp(path.join(os.tmpdir(),'sm-sync-'));
    try {
      const names=[...entries.keys()].sort();
      const sourceEntry:SkillEntry={source:opts.source,ref:opts.ref,cli:{name:bin,version:opts.version},baseline:null};
      const loaded=await (opts.loadGroup ?? loadSkillGroup)(sourceEntry,names,temp);
      if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(loaded.commit)) throw Error('无法核实上游提交');
      const next=structuredClone(original), operations:PathChange[]=[], observed:Array<{dest:string;state:PathState}>=[], mappings:CliMapping[]=[];
      const observePlatform=async(dest:string) => {
        const found=observed.find(item=>physicalKey(item.dest)===physicalKey(dest));if(found)return found.state;
        const state=await pathState(dest);observed.push({dest,state});return state;
      };
      const schedulePlatform=async(dest:string,after:PlannedPath) => {
        const before=await observePlatform(dest),prior=operations.find(item=>physicalKey(item.dest)===physicalKey(dest));
        if(matchingPathState(before,pathFingerprint(after)))return;
        if(prior && !same(pathFingerprint(prior.after),pathFingerprint(after)))throw Error('Conflicting shared link: '+dest);
        if(!prior)operations.push({dest,before,after});
      };
      for (const name of names) {
        const items=entries.get(name)!; const first=items[0].entry;
        if (!first.sharedKey) throw Error('共享记录缺失: '+name);
        const canonical=await sharedLocation(root,name,first), group=original.groups?.[first.sharedKey];
        const foreign=await foreignSharedRefs(root,first.sharedKey);
        const localUnselected=Object.entries(original.entries).some(([agent,skills])=>skills[name]?.sharedKey===first.sharedKey && !items.some(item=>item.agent===agent));
        if (group && Object.entries(original.groups ?? {}).some(([key,other]) => key !== first.sharedKey &&
          validSharedDirectory(other.directory) && other.directory.toLowerCase() === group.directory.toLowerCase())) {
          throw Error('共享目录被多个来源占用: '+name);
        }
        for (const [otherAgent,skills] of Object.entries(original.entries)) for (const [otherName,otherEntry] of Object.entries(skills)) {
          if (otherEntry.sharedKey === first.sharedKey && (otherName !== name || !items.some(item => item.agent === otherAgent))) {
            if(!alreadyInstalled || otherName!==name)throw Error('共享内容仍被未选中的登记引用: '+otherAgent+'/'+otherName);
          }
        }
        const stored=await pathState(canonical);
        if (!group || (stored.kind!=='missing' && (stored.kind!=='directory' || !sameSkillContent(stored.content,group.baseline)))) throw Error('\u5171\u4eab\u5185\u5bb9\u7f3a\u5931\u6216\u5df2\u88ab\u6539\u52a8: '+name);
        const oldContent=stored.kind==='directory'?stored.content:null;
        const remoteDir=path.join(loaded.directory,name), remote=await snapshot(remoteDir);
        if (!remote || !(await statSafe(path.join(remoteDir,'SKILL.md')))?.isFile()) throw Error('上游未包含 skill: '+name);
        await verifyDeclaredCli(sourceEntry,[remoteDir,canonical]);
        const agentsForName:string[]=[];
        for (const {agent,entry} of items) {
          if (entry.sharedKey!==first.sharedKey || entry.sharedDir!==first.sharedDir || !sameSkillContent(entry.baseline,stored.kind==='missing'?group.baseline:oldContent)) throw Error('共享引用基线不一致: '+agent+'/'+name);
          await protectExternal(root,original,agent,name);
          const peers=await sameDestinationPeers(root,original,agent,name);
          if(peers.some(peer=>getEntry(original,peer,name) && !selected.includes(peer)))throw Error('未选中的 Agent 使用相同目标目录，不能独立更新');
          const dest=await targetPath(root,agent,name), state=await pathState(dest);
          const middle=path.join(root,'skill-manager','local',environmentIdentity().name,name);
          if(state.kind==='link' && samePhysical(path.resolve(path.dirname(dest),state.target),middle))await observePlatform(middle);
          if (state.kind !== 'link' || (await inspectTarget(root,name,entry,dest,true)).kind!=='link') throw Error('共享链接异常: '+dest);
          observed.push({dest,state}); agentsForName.push(agent);
        }
        const mapping=validCliMapping({name,source:opts.source,packageName:opts.packageName,bin,version:opts.version,ref:opts.ref,commit:loaded.commit});
        const prior=original.cliMappings?.find(m=>m.name===name && m.source===opts.source && m.bin===bin && m.version===opts.version);
        if (prior && !same(validCliMapping(prior),mapping)) throw Error('CLI 版本映射冲突: '+name);
        if (!prior) mappings.push(mapping);
        const matching=Object.values(original.entries).map(skills=>skills[name]).find(entry=>entry?.mode==='shared' && entry.sharedKey!==first.sharedKey && entry.source===mapping.source && entry.ref===mapping.ref && entry.cli?.name===bin && entry.cli.version===mapping.version && entry.commit===mapping.commit && entry.sharedKey && sameSkillContent(original.groups?.[entry.sharedKey]?.baseline ?? null,remote));
        let reuseCanonical:string|undefined, forkDirectory:string|undefined;
        if (matching?.sharedKey && matching.sharedDir) {
          reuseCanonical=await sharedLocation(root,name,matching);
          const existing=await pathState(reuseCanonical);
          if(existing.kind!=='directory' || !sameSkillContent(existing.content,remote))throw Error('目标共享内容与已核实版本不一致: '+name);
          observed.push({dest:reuseCanonical,state:existing});
          for(const agent of agentsForName){const entry=next.entries[agent][name];entry.ref=mapping.ref;entry.cli={name:bin,version:mapping.version};entry.commit=mapping.commit;entry.sharedKey=matching.sharedKey;entry.sharedDir=matching.sharedDir;if(matching.sharedVariant)entry.sharedVariant=matching.sharedVariant;else delete entry.sharedVariant;}
        } else {
          forkDirectory=foreign.length || localUnselected || first.commit!==loaded.commit ? await allocateSharedDirectory(root,next,name,opts.ref,loaded.commit,true) : undefined;
          bindLinkedVersion(next,name,agentsForName,mapping,forkDirectory);
        }
        const newEntry=next.entries[agentsForName[0]][name], updatedGroup=next.groups?.[newEntry.sharedKey!];
        if (!updatedGroup) throw Error('更新后的共享记录缺失: '+name);
        updatedGroup.baseline=remote; updatedGroup.commit=loaded.commit;
        for (const agent of agentsForName) { const e=next.entries[agent][name]; e.baseline=remote;e.commit=loaded.commit;delete e.localChanges;delete e.upstreamBaseline; }
        observed.push({dest:canonical,state:stored});
        if(reuseCanonical){
          const linkedTargets=new Set<string>();
          for(const {agent} of items){const dest=await targetPath(root,agent,name),key=physicalKey(dest);if(linkedTargets.has(key))continue;linkedTargets.add(key);await schedulePlatformSharedLink(root,original,agentsForName,name,agent,dest,reuseCanonical,observePlatform,schedulePlatform);}
        }else if(forkDirectory){
          const newCanonical=await sharedLocation(root,name,newEntry),beforeNew=await pathState(newCanonical);
          if(beforeNew.kind!=='missing')throw Error('新共享目录已存在: '+newCanonical);
          observed.push({dest:newCanonical,state:beforeNew});
          operations.push({dest:newCanonical,before:beforeNew,after:{kind:'directory',content:remote,stage:remoteDir}});
          const linkedTargets=new Set<string>();
          for(const {agent} of items){
            const dest=await targetPath(root,agent,name),key=physicalKey(dest);
            if(linkedTargets.has(key))continue;linkedTargets.add(key);
            await schedulePlatformSharedLink(root,original,agentsForName,name,agent,dest,newCanonical,observePlatform,schedulePlatform);
          }
          log(name+': 保留其他引用的旧版本，所选 Agent 使用 '+newCanonical);
        }else operations.push({dest:canonical,before:stored,after:{kind:'directory',content:remote,stage:remoteDir}});
        log(name+': '+changeList(oldContent,remote).map(c=>c.kind+' '+c.name).join(', '));
      }
      next.cliMappings=[...next.cliMappings ?? [],...mappings];
      let retention:RetentionPlan|undefined;
      let pendingBackup:string|undefined;
      const associatedVersions=versionKeys(original,names,selected);
      const verify=async()=>{
        if (!same(await readManifest(root),original)) throw Error('操作期间清单发生变化');
        for (const item of observed) if (!matchingPathState(await pathState(item.dest),item.state)) throw Error('操作期间目标发生变化: '+item.dest);
        for (const [name,items] of entries) for (const {agent} of items) await protectExternal(root,original,agent,name);
        if(retention && !same(await planRetention(root,next,names,associatedVersions,pendingBackup),retention))throw Error('过期版本或备份在预览后发生变化');
      };
      await verify();
      const lark=await prepareLinkedLark(root,original,loaded,names,next,installation,opts,temp);
      retention=await planRetention(root,next,names,associatedVersions);
      await logMaintenanceReminders(root,names,log);
      if(retention.warning)log(retention.warning);
      for(const item of retention.versions)log('更新成功后清理过期版本: '+item.group.directory);
      for(const item of retention.backups)log('更新成功后清理过期备份: '+item.name);
      if(retention.currentBackupExpires)log('更新成功后本次旧版本备份也将过期清理');
      const readPluginVersion=createPluginVersionReader();
      const pluginVersions=await Promise.all([...entries].flatMap(([name,items])=>items.map(async ({agent})=>({agent,name,...await readPluginVersion(agent,name,getEntry(next,agent,name)??{source:null,ref:null})}))));
      for(const item of pluginVersions)log(item.agent+'/'+item.name+' plugin version: '+item.status);
      const result={bin,packageName:opts.packageName,previous:installation.version,version:opts.version,ref:opts.ref,commit:loaded.commit,agents:selected,names,pluginVersions,retention:{versions:retention.versions.map(item=>item.group.directory),backups:retention.backups.map(item=>item.name),currentBackupExpires:retention.currentBackupExpires,...(retention.warning?{warning:retention.warning}:{})},...(lark?{lark:lark.summary}:{}),changes:operations.map(x=>({path:x.dest,files:changeList((x.before as Extract<PathState,{kind:'directory'}>).content,(x.after as Extract<PlannedPath,{kind:'directory'}>).content)}))};
      opts.review?.({action:'sync-cli',root,manifest:original,selected,installation,release,rollback,result,retention,replaceLocal:opts.replaceLocal ?? false,effects:operations.map(x=>({dest:x.dest,before:x.before,after:pathFingerprint(x.after)}))});
      if (!opts.apply) return result;
      const backup=await backupState(root,original,operations.map(x=>x.dest),'sync-cli-'+bin,lark?.extras,associatedVersions);
      pendingBackup=path.basename(backup);
      if (alreadyInstalled) {
        const verifyCurrent=async()=>{
          const current=await ops.locate(opts.packageName,bin);
          if (!sameInstallation(current,installation) || current.version!==opts.version || await linkedCliVersion(ops,current)!==opts.version) throw Error('CLI 的实际安装或版本发生变化');
        };
        await verify();
        await applyPathChanges(root,original,next,operations,backup,opts,verifyCurrent,lark?.effect);
      } else {
        if (!release || !rollback) throw Error('缺少 CLI 升级包信息');
        const linked:LinkedUpgrade={mapping:validCliMapping({name:names[0],source:opts.source,packageName:opts.packageName,bin,version:opts.version,ref:opts.ref,commit:loaded.commit}),installation,release,rollback};
        await applyLinkedVersion(linked,ops,async verifyCliVersion=>{await verify();await applyPathChanges(root,original,next,operations,backup,opts,verifyCliVersion,lark?.effect);},verify);
      }
      await pruneAfterUpdate(root,names,backup,retention,log);
      const maintenanceWarning=await finishSkillMaintenance(root,names,log);
      const keptBackup=await backupExists(root,path.basename(backup));log(keptBackup?'备份: '+backup:'本次过期版本备份已清理');
      return {...result,backup,...(maintenanceWarning?{maintenanceWarning}:{}),...(!keptBackup?{backupExpired:true}:{})};
    } finally { await fs.rm(temp,{recursive:true,force:true}); }
  };
  return opts.apply ? withLock(root,run) : run();
}

async function prepareManagedLark(root:string,original:Manifest,next:Manifest,operations:PathChange[],action:ManagedBatchAction,name:string,opts:BatchManagementOptions,stage:string,linked:LinkedUpgrade|undefined) {
  if(action==='remove' || !Object.values(next.entries).some(entries=>entries[name]?.cli?.name==='lark-cli' && entries[name].source==='larksuite/cli'))return undefined;
  const log=opts.log ?? output,items:Array<{agent:string;name:string;entry:SkillEntry}>=[];
  for(const [agent,entries] of Object.entries(next.entries))for(const [skill,entry] of Object.entries(entries))if(entry.cli?.name==='lark-cli')items.push({agent,name:skill,entry});
  try {
    const present:Array<{agent:string;name:string;entry:SkillEntry;dest:string;planned:PathState}>=[],ignored:IgnoredLark[]=[];
    for(const item of items) {
      let dest:string;try{dest=await targetPath(root,item.agent,item.name);}catch(error){ignored.push({agent:item.agent,name:item.name,reason:'unavailable'});log('跳过不可访问 Agent: '+item.agent+' ('+errorMessage(error)+')');continue;}
      const change=operations.find(effect=>samePhysical(effect.dest,dest)),planned=change?.after ?? await pathState(dest);
      if(planned.kind!=='missing')present.push({...item,dest,planned});
      else ignored.push({agent:item.agent,name:item.name,reason:'missing',dest});
    }
    if(!present.length)throw Error('没有可核实的已安装 Lark skill');
    const first=present[0].entry,version=first.cli!.version,ref=first.ref;
    if(!ref || present.some(item=>item.entry.source!=='larksuite/cli' || item.entry.ref!==ref || item.entry.cli?.version!==version || !item.entry.cliTakeover || item.entry.localChanges)) throw Error('当前已安装 skill 的来源或版本不一致');
    const names=[...new Set(present.map(item=>item.name))].sort();
    const loaded=await (opts.lark?.loadGroup ?? loadSkillGroup)(first,names,stage);
    const allowed=new Set<string>();
    for(const item of present){
      if(item.entry.commit!==loaded.commit)throw Error('来源提交不一致: '+item.agent+'/'+item.name);
      let content:Snapshot|null;
      if(item.planned.kind==='link'){
        const canonical=await sharedLocation(root,item.name,item.entry);
        let link=path.resolve(path.dirname(item.dest),item.planned.target);
        if(!samePhysical(link,canonical)){
          const platformDir=path.join(root,'skill-manager','local',environmentIdentity().name);
          const common=path.join(platformDir,item.name);
          if(!samePhysical(link,common))throw Error('Unexpected platform link: '+item.agent+'/'+item.name);
          for(const parent of [path.join(root,'skill-manager'),path.join(root,'skill-manager','local'),platformDir])await assertNoLink(parent);
          const middle=operations.find(effect=>samePhysical(effect.dest,link))?.after ?? await pathState(link);
          if(middle.kind!=='link')throw Error('Missing platform link: '+item.agent+'/'+item.name);
          link=path.resolve(path.dirname(link),middle.target);
        }
        if(!samePhysical(link,canonical))throw Error('Shared link changed: '+item.agent+'/'+item.name);
        const storeChange=operations.find(effect=>samePhysical(effect.dest,canonical));
        content=storeChange ? storeChange.after.kind==='directory' ? storeChange.after.content : null : await snapshot(canonical);
      }else if(item.planned.kind==='directory')content=item.planned.content;
      else throw Error('Lark skill 在规划期间消失');
      const remote=await snapshot(path.join(loaded.directory,item.name));
      if(!content || !remote || !sameSkillContent(content,remote))throw Error('内容不一致: '+item.agent+'/'+item.name);
      allowed.add(item.agent+'\0'+item.name);
    }
    const observe=opts.lark?.cliInfo ?? observeLarkCli,cli=await observe();
    const installation=linked?.installation ?? {bin:'lark-cli',version:cli.version};
    const effective={source:'larksuite/cli',ref,version,lark:opts.lark};
    const updated=operations.length && [...allowed].some(value=>value.endsWith('\0'+name)) ? [name] : [];
    return await prepareLinkedLark(root,original,loaded,names,next,installation,effective,stage,updated,allowed,ignored);
  }catch(error){log('Lark 状态未同步: '+errorMessage(error));return undefined;}
}

export async function manageBatch(root: string, action: ManagedBatchAction, name: string, input: string[], opts: BatchManagementOptions = {}) {
  validateName(name);
  const selected=batchAgents(input);
  root=await fs.realpath(root);
  const log=opts.log ?? output;
  if (opts.source) safeSource(opts.source);
  if(opts.takeover && (action!=='install' || !nativeOwner(name) || !opts.source || !opts.ref || !opts.cli || !opts.cliVersion))throw Error('首次接管安装需要来源、ref、CLI 和确切版本');
  if(opts.takeover && ((name.startsWith('lark-') && opts.cli!=='lark-cli') || (name==='agent-browser' && opts.cli!=='agent-browser')))throw Error('接管的 CLI 与 skill 不匹配');
  if (Boolean(opts.cli) !== Boolean(opts.cliVersion) || (opts.cli && !opts.ref)) throw Error('CLI 绑定需要 --cli、--cli-version 和已验证的 --ref');
  if (opts.cliVersion && !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(opts.cliVersion)) throw Error('CLI 版本必须是完整版本号');
  const run = async () => {
    const original=await readManifest(root);
    if(action==='update')await includePlatformPeers(root,original,name,selected);
    const planning=structuredClone(original);
    if(action==='update')for(const agent of selected){
      const entry=getEntry(original,agent,name),dest=path.join(await agentDirectory(root,agent,original),name);
      if(!entry){
        const stat=await statSafe(dest);
        if(stat?.isDirectory() && (await statSafe(path.join(dest,'SKILL.md')))?.isFile())throw new DecisionRequired('SOURCE_REQUIRED',agent+'/'+name+' 未登记来源，请选择声明本地或指定远程来源');
        throw Error(agent+' 尚未登记来源');
      }
      if(entry.source===null)throw new DecisionRequired('SOURCE_REQUIRED',agent+'/'+name+' 是本地 skill，请选择保留本地或绑定远程来源');
      if(!opts.replaceLocal){
        const before=await inspectTarget(root,name,entry,dest,true);
        let baseline=entry.baseline,actual=before.content;
        if(entry.mode==='shared'){
          if(!entry.sharedKey || !original.groups?.[entry.sharedKey])throw Error('共享记录缺失');
          baseline=original.groups[entry.sharedKey].baseline;actual=await snapshot(await sharedLocation(root,name,entry));
        }
        if(entry.localChanges || (actual!==null && (baseline===null || !sameSkillContent(actual,baseline)))){
          log(agent+'/'+name+': '+(baseline===null?'基线未知':`相对基线变化: ${changeList(baseline,actual).map(item=>item.name).join(', ')}`));
          throw new DecisionRequired('LOCAL_CHANGES','检测到本地修改或基线未知，请选择同步远程或保留本地');
        }
      }
    }
    let effectiveSource=opts.source, effectiveRef=opts.ref, effectiveCli=opts.cli, effectiveCliVersion=opts.cliVersion, effectiveVariant:string|undefined;
    if(action==='install' && !effectiveSource && selected.some(agent=>!getEntry(original,agent,name))) {
      const {value}=await rawManifest(root), doc=value===null?null:environmentDocument(value);
      const candidates=new Map<string,SkillEntry>();
      if(doc)for(const env of Object.values(doc.environments))for(const entries of Object.values(env.entries)){
        const entry=entries[name];if(entry?.source)candidates.set(JSON.stringify([entry.source,entry.ref,entry.cli,entry.sharedVariant]),entry);
      }
      if(doc?.unassigned)for(const entries of Object.values(doc.unassigned.entries)){
        const entry=entries[name];if(entry?.source)candidates.set(JSON.stringify([entry.source,entry.ref,entry.cli,entry.sharedVariant]),entry);
      }
      if(candidates.size>1){
        const values=[...candidates.values()],first=values[0];
        if(values.every(entry=>entry.source===first.source && entry.ref===first.ref && same(entry.cli,first.cli))){
          const matching=await inStage(first,name,async({dir,commit})=>{
            const remote=await snapshot(dir);
            return values.filter(entry=>entry.commit===commit && sameSkillContent(entry.sharedKey ? original.groups?.[entry.sharedKey]?.baseline ?? null : entry.baseline,remote));
          },opts.fetch);
          if(matching.length===1){candidates.clear();candidates.set('verified-target',matching[0]);}
        }
      }
      if(candidates.size!==1){
        if(!candidates.size){
          const installed=await Promise.all(selected.map(async agent=>{
            const dest=path.join(await agentDirectory(root,agent,original),name);
            return Boolean((await statSafe(dest))?.isDirectory() && (await statSafe(path.join(dest,'SKILL.md')))?.isFile());
          }));
          if(installed.every(Boolean))throw new DecisionRequired('SOURCE_REQUIRED','已安装的 skill 未找到来源，请选择声明本地或指定远程来源');
        }
        throw Error(candidates.size?'共享来源存在多个版本，请显式指定 --source 和 --ref':'未找到共享来源，请指定 --source');
      }
      const entry=[...candidates.values()][0];
      if(!entry.source)throw Error('本地 skill 没有远程来源，请先绑定来源');
      if(entry.cliTakeover || nativeOwner(name))throw Error('CLI 管理的 skill 需在当前环境明确接管或指定来源和版本');
      effectiveSource=entry.source;effectiveRef=entry.ref??undefined;effectiveCli=entry.cli?.name;effectiveCliVersion=entry.cli?.version;effectiveVariant=entry.sharedVariant;
      log('使用共享来源: '+effectiveSource+(effectiveRef?' @ '+effectiveRef:''));
    }
    if (action === 'install' && effectiveSource) {
      for (const agent of selected) {
        if (!planning.targets?.[agent] && !Object.keys(original.entries[agent] ?? {}).length) { planning.targets ??= {}; planning.targets[agent] = await targetRecord(agent,{}); }
        const registered=getEntry(planning,agent,name);
        const entry:SkillEntry={source:effectiveSource,ref:effectiveRef ?? null,cli:effectiveCli && effectiveCliVersion ? {name:effectiveCli,version:effectiveCliVersion} : null,...(effectiveVariant?{sharedVariant:effectiveVariant}:{}),
          mode:opts.mode ?? 'shared',baseline:null,...(opts.takeover?{cliTakeover:true}:{})};
        if (registered) {
          if(opts.takeover && !registered.cliTakeover)throw Error('已有登记不能通过首次接管覆盖');
          if (groupKey(name,registered) !== groupKey(name,entry) || (registered.mode ?? 'copy') !== entry.mode) throw Error(agent+' 已登记其他来源、跟踪策略或模式');
          continue;
        }
        if (entry.mode === 'shared') {
          const middle=path.join(root,'skill-manager','local',environmentIdentity().name,name);
          for(const [other,items] of Object.entries(original.entries)) {
            const peer=items[name];
            if(!peer?.sharedKey || !peer.sharedDir || peer.mode!=='shared' || peer.source!==entry.source || peer.ref!==entry.ref || !same(peer.cli,entry.cli))continue;
            try {
              const dest=await targetPath(root,other,name),state=await pathState(dest);
              if(state.kind!=='link' || !samePhysical(path.resolve(path.dirname(dest),state.target),middle))continue;
              await inspectTarget(root,name,peer,dest);
              entry.sharedKey=peer.sharedKey;entry.sharedDir=peer.sharedDir;
              if(peer.sharedVariant)entry.sharedVariant=peer.sharedVariant;
              break;
            } catch { /* An unavailable peer cannot establish the local platform binding. */ }
          }
          entry.sharedKey??=groupKey(name,entry);
          planning.groups ??= {};
          let group=planning.groups[entry.sharedKey];
          if(!group) {
            const identity=await inStage(entry,name,async({dir,commit})=>commit ?? sha(Buffer.from(JSON.stringify(await snapshot(dir)))),opts.fetch);
            group={baseline:null,commit:null,directory:await allocateSharedDirectory(root,planning,name,entry.ref,identity,false,entry.sharedKey)};
          }
          planning.groups[entry.sharedKey]=group;
          entry.sharedDir=group.directory;
        }
        (planning.entries[agent] ??= {})[name]=entry;
      }
    }
    const seen=new Map<string,{dest:string; state:PathState}>();
    const changes=new Map<string,PathChange>();
    const stageDirectory=await fs.mkdtemp(path.join(os.tmpdir(),'sm-batch-'));
    const sources=new Map<string,StageResult>();
    const fetch:FetchSkill=async entry => {
      const key=JSON.stringify([entry.source,entry.ref]);
      const existing=sources.get(key);
      if (existing) return existing;
      const stage=await fs.mkdtemp(path.join(stageDirectory,'source-'));
      const loaded=await (opts.fetch ?? stageSkill)(entry,name,stage);
      sources.set(key,loaded);
      return loaded;
    };
    const cliOps=opts.cliOps ?? globalCliPackages;
    let candidate:LinkedUpgrade|undefined;
    const observe=async (dest:string) => {
      const key=physicalKey(dest), found=seen.get(key);
      if (found) return found.state;
      const state=await pathState(dest);
      seen.set(key,{dest,state});
      return state;
    };
    const schedule=async (dest:string, after:PlannedPath) => {
      const key=physicalKey(dest);
      const before=await observe(dest);
      if (matchingPathState(before,pathFingerprint(after))) return;
      const prior=changes.get(key);
      if (prior && !same(pathFingerprint(prior.after),pathFingerprint(after))) throw Error('多个 Agent 对同一物理路径的操作冲突: '+dest);
      if (!prior) changes.set(key,{dest,before,after});
    };
    const scheduleSharedLink=(agent:string,dest:string,canonical:string) => schedulePlatformSharedLink(root,original,selected,name,agent,dest,canonical,observe,schedule);
    const targets: Array<{agent:string; path:string; source:string|null; ref:string|null; commit:string|null; cli:SkillEntry['cli']; mode:SkillEntry['mode']; shared?:string}>=[];
    const affected=new Set(selected);
    const cleanup=new Map<string,string>();
    const retainedShared=new Set<string>();
    const copyHistoryKeys:string[]=[];
    try {
      let currentMapping:CliMapping|undefined;
      const first=action==='update' ? getEntry(original,selected[0],name) : undefined;
      if (first?.cli && !opts.withCli) {
        const reader=opts.getVersion ?? (first.cli.name==='lark-cli' ? async()=> (await observeLarkCli()).version : readCliVersion);
        const text=await reader(first.cli.name);
        const actual=text.match(/\b\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?\b/)?.[0];
        if (!actual) throw Error('无法读取当前 CLI 版本: '+first.cli.name);
        const revised=(original.cliMappings ?? []).find(item=>item.name===name && item.source===first.source && item.bin===first.cli!.name && item.version===actual && selected.some(agent=>{const entry=getEntry(original,agent,name);return entry && (item.ref!==entry.ref || item.commit!==entry.commit);}));
        if (selected.some(agent=>getEntry(original,agent,name)?.cli?.version!==actual) || revised) {
          const all=[...(original.cliMappings ?? []).filter(item=>item.name===name && item.source===first.source),...await upstreamCliMappings(name,first,fetch)];
          const matches=all.filter(item=>item.bin===first.cli!.name && item.version===actual).map(validCliMapping);
          if (!matches.length) throw Error('当前 CLI '+actual+' 没有已核实的 skill 映射');
          if (matches.some(item=>!same(item,matches[0]))) throw Error('当前 CLI 的 skill 映射存在冲突');
          currentMapping=matches[0];
          const staged=await fetch({...first,ref:currentMapping.ref},name,stageDirectory);
          if (staged.commit!==currentMapping.commit || !await snapshot(staged.dir)) throw Error('CLI 映射的上游提交已变化或不存在');
          for (const agent of selected) {
            const entry=getEntry(original,agent,name);
            if (!entry || entry.source!==first.source || entry.cli?.name!==first.cli.name) throw Error('所选 skill 的来源或 CLI 不一致');
          }
          log('当前 CLI '+actual+'；同步 skill 到 '+currentMapping.ref+' ('+currentMapping.commit+')');
        }
      }
      if (action === 'update' && (opts.details !== false || opts.withCli)) {
        try { candidate=await prepareLinkedUpgrade(original,name,selected,opts.upgradeVersion,fetch,cliOps); }
        catch (error) { if (opts.withCli) throw error; log('CLI 联动暂不可用: '+errorMessage(error)); }
        if (opts.withCli && !candidate) throw Error('没有经过验证的 CLI 升级映射');
      }
      const linked=opts.withCli ? candidate : undefined;
      const cliUpgrade=candidate ? {version:candidate.mapping.version,previous:candidate.installation.version,packageName:candidate.mapping.packageName,
        bin:candidate.mapping.bin,manager:candidate.installation.manager,binPath:candidate.installation.binPath,packageDirectory:candidate.installation.packageDirectory,
        ref:candidate.mapping.ref,commit:candidate.mapping.commit,included:!!linked,
        commands:{apply:[candidate.installation.command,...installArguments(candidate.installation,candidate.mapping.version)],
          rollback:[candidate.installation.command,...installArguments(candidate.installation,candidate.installation.version)]}} : undefined;
      if (cliUpgrade) {
        log((linked ? '联动升级 ' : '可用 CLI 联动升级 (--with-cli): ')+cliUpgrade.packageName+' '+cliUpgrade.previous+' → '+cliUpgrade.version);
        if (linked) {
          log('执行: '+JSON.stringify(cliUpgrade.commands.apply));
          log('失败时尝试: '+JSON.stringify(cliUpgrade.commands.rollback));
        }
      }
      let forkDirectory:string|undefined;
      let reuseShared=false;
      const targetMapping=linked?.mapping ?? currentMapping;
      const originalFirst=getEntry(original,selected[0],name);
      const localUnselected=action==='update' && originalFirst?.sharedKey && Object.entries(original.entries).some(([agent,items])=>items[name]?.sharedKey===originalFirst.sharedKey && !selected.includes(agent));
      let splitShared=Boolean(action==='update' && originalFirst?.sharedKey && original.groups?.[originalFirst.sharedKey]?.baseline && !targetMapping);
      if (originalFirst?.sharedKey && action==='update') {
        const desired={...originalFirst,...(targetMapping ? {ref:targetMapping.ref,cli:{name:targetMapping.bin,version:targetMapping.version}} : {})};
        const candidates=Object.values(original.entries).map(items=>items[name]).filter(item=>item?.mode==='shared' && (targetMapping || item.sharedKey!==originalFirst.sharedKey) && item.source===desired.source && item.ref===desired.ref && same(item.cli,desired.cli));
        if (candidates.length) {
          const staged=await fetch(desired,name,stageDirectory),remote=await snapshot(staged.dir);
          const matching=candidates.find(item=>item?.sharedKey && item.commit===staged.commit && sameSkillContent(original.groups?.[item.sharedKey]?.baseline ?? null,remote));
          if (matching?.sharedKey && matching.sharedDir && remote) {
            for(const agent of selected) {
              const entry=getEntry(planning,agent,name);
              if(!entry || !entry.sharedKey || entry.source!==desired.source || entry.cli?.name!==desired.cli?.name)throw Error('所选共享记录不一致');
              entry.ref=desired.ref;entry.cli=desired.cli;entry.commit=staged.commit;entry.sharedKey=matching.sharedKey;entry.sharedDir=matching.sharedDir;
              if(matching.sharedVariant)entry.sharedVariant=matching.sharedVariant;else delete entry.sharedVariant;
            }
            reuseShared=true;splitShared=false;
          }
        }
      }
      if (targetMapping) {
        const first=getEntry(original,selected[0],name);
        const unselected=first?.sharedKey && Object.entries(original.entries).some(([agent,items])=>items[name]?.sharedKey===first.sharedKey && !selected.includes(agent));
        const foreign=(await foreignSharedRefs(root,first?.sharedKey)).length>0;
        const targetEntry=first && {...first,ref:targetMapping.ref,cli:{name:targetMapping.bin,version:targetMapping.version}};
        const existingKey=targetEntry && groupKey(name,targetEntry);
        const existing=existingKey && existingKey!==first?.sharedKey ? planning.groups?.[existingKey] : undefined;
        if (!reuseShared && existing && existingKey) {
          for(const agent of selected) {
            const entry=getEntry(planning,agent,name);
            if (!entry || entry.sharedKey!==first?.sharedKey) throw Error('所选共享记录不一致');
            entry.ref=targetMapping.ref;entry.cli={name:targetMapping.bin,version:targetMapping.version};entry.commit=targetMapping.commit;
            entry.sharedKey=existingKey;entry.sharedDir=existing.directory;
          }
          reuseShared=true;
        }
        if (!reuseShared && first?.sharedKey && (unselected || foreign || first.commit!==targetMapping.commit)) {
          const updated={...first,ref:targetMapping.ref,cli:{name:targetMapping.bin,version:targetMapping.version}};
          splitShared=groupKey(name,updated)===first.sharedKey;
          if (!splitShared) forkDirectory=await allocateSharedDirectory(root,planning,name,targetMapping.ref,targetMapping.commit,true);
        }
        if (!splitShared && !reuseShared) bindLinkedVersion(planning,name,selected,targetMapping,forkDirectory);
      }
      if (splitShared) {
        if (!originalFirst?.sharedKey) throw Error('原共享记录缺失');
        const oldGroup=planning.groups?.[originalFirst.sharedKey];
        if (!oldGroup || !planning.groups) throw Error('共享记录缺失');
        const staged=await fetch({...originalFirst,...(targetMapping?{ref:targetMapping.ref}: {})},name,stageDirectory);
        const remote=await snapshot(staged.dir);
        if (!remote || (targetMapping && staged.commit!==targetMapping.commit)) throw Error('目标 skill 提交已变化或不存在');
        if (sameSkillContent(remote,oldGroup.baseline) && staged.commit===oldGroup.commit) splitShared=false;
        if (splitShared) {
          const variant=sha(Buffer.from(JSON.stringify([staged.commit,remote])));
          forkDirectory=await allocateSharedDirectory(root,planning,name,targetMapping?.ref ?? originalFirst.ref,staged.commit ?? sha(Buffer.from(JSON.stringify(remote))),true,variant);
          let nextKey:string|undefined;
          for (const agent of selected) {
            const entry=getEntry(planning,agent,name);
            if (!entry || entry.sharedKey!==originalFirst?.sharedKey) throw Error('所选共享记录不一致');
            if (targetMapping) {entry.ref=targetMapping.ref; entry.cli={name:targetMapping.bin,version:targetMapping.version}; entry.commit=targetMapping.commit;}
            entry.sharedVariant=variant; entry.sharedKey=groupKey(name,entry); entry.sharedDir=forkDirectory;
            if (nextKey && nextKey!==entry.sharedKey) throw Error('所选共享记录不一致');
            nextKey=entry.sharedKey;
          }
          if (!nextKey || planning.groups[nextKey]) throw Error('目标共享版本已存在，请先核对其内容');
          planning.groups[nextKey]={...oldGroup,directory:forkDirectory,sequence:undefined};
        }
      }
      const getVersion=linked ? async (bin:string)=>{
        if (bin !== linked.mapping.bin) throw Error('CLI 命令与已核实包不同');
        return linked.release.version;
      } : opts.getVersion;
      const next=structuredClone(planning);
      const keepCopyVersion=async(entry:SkillEntry,content:Snapshot,stage:string,commit:string|null|undefined,preserve=false,backedUp=false)=>{
        next.groups??={};
        const key=sha(Buffer.from(JSON.stringify(['copy-version',name,entry.source,entry.ref,commit,content])));
        let group=next.groups[key];
        if(!group) {
          const identity=commit ?? sha(Buffer.from(JSON.stringify(content)));
          const directory=await allocateSharedDirectory(root,next,name,entry.ref,identity,true,key);
          const sequence=Math.max(0,...Object.values(next.groups).map(item=>Number.isSafeInteger(item.sequence)?item.sequence!:0))+1;
          group={directory,baseline:content,commit:commit??null,skill:name,sequence,...(preserve?{preserve:true}:{})};next.groups[key]=group;
        }
        if(preserve)group.preserve=true;
        const location=path.join(root,'skill-manager','store',group.directory),existing=await observe(location);
        if(existing.kind==='missing')await schedule(location,{kind:'directory',content,stage});
        else if(existing.kind!=='directory' || !same(existing.content,content))throw Error('独立副本版本内容不一致: '+location);
        if(backedUp)copyHistoryKeys.push(key);
      };
      for (const agent of selected) {
        const entry=getEntry(planning,agent,name);
        if (!entry) throw Error(agent+' 尚未登记来源');
        const dest=await targetPath(root,agent,name);
        const before=await observe(dest);
        const middle=path.join(root,'skill-manager','local',environmentIdentity().name,name);
        if(before.kind==='link' && samePhysical(path.resolve(path.dirname(dest),before.target),middle))await observe(middle);
        const canonical=entry.mode === 'shared' ? await sharedLocation(root,name,entry) : undefined;
        if (canonical) await observe(canonical);
        const target={agent,path:dest,source:entry.source,ref:entry.ref,commit:entry.commit ?? null,cli:entry.cli,mode:entry.mode ?? 'copy' as const,shared:canonical};
        targets.push(target);
        if (reuseShared) {
          const previous=getEntry(original,agent,name);
          if (!previous?.sharedKey || !canonical || !entry.sharedKey) throw Error('原共享记录缺失');
          const peers=await sameDestinationPeers(root,original,agent,name);
          if(peers.some(peer=>getEntry(original,peer,name) && !selected.includes(peer)))throw Error('未选中的 Agent 使用相同目标目录，不能独立更新');
          const oldCanonical=await sharedLocation(root,name,previous),oldGroup=original.groups?.[previous.sharedKey];
          const oldStore=await observe(oldCanonical),oldTarget=await inspectTarget(root,name,previous,dest,true),newStore=await observe(canonical);
          const group=next.groups?.[entry.sharedKey],staged=await fetch(entry,name,stageDirectory),remote=await snapshot(staged.dir);
          if(!oldGroup || (oldStore.kind!=='missing' && (oldStore.kind!=='directory' || !sameSkillContent(oldStore.content,oldGroup.baseline))) || oldTarget.kind!=='link')throw Error('原共享内容缺失或有本地修改');
          if(!group || !remote || (targetMapping && staged.commit!==targetMapping.commit) || newStore.kind!=='directory' || !sameSkillContent(newStore.content,remote) || !sameSkillContent(group.baseline,remote))throw Error('目标共享内容与已核实版本不一致');
          await showDiff(dest,staged.dir,oldTarget.content,remote,opts.details!==false,log);
          await verifyDeclaredCli(entry,[staged.dir,...(oldTarget.content?[dest]:[])]);await verifyCli(entry,getVersion);
          await scheduleSharedLink(agent,dest,canonical);
          const newEntry=next.entries[agent][name];newEntry.baseline=remote;newEntry.commit=staged.commit;delete newEntry.localChanges;delete newEntry.upstreamBaseline;
          continue;
        }
        if(forkDirectory){
          const previous=getEntry(original,agent,name);
          if(!previous || previous.mode!=='shared' || !previous.sharedKey || !canonical || !entry.sharedKey)throw Error('原共享记录缺失，无法拆分 CLI 版本');
          if(previous.localChanges && !opts.replaceLocal)throw Error('保留的本地差异尚未解决，拒绝覆盖');
          await ensureNoCollision(root,original,agent,name,previous);
          const oldCanonical=await sharedLocation(root,name,previous),oldGroup=original.groups?.[previous.sharedKey];
          const oldStore=await observe(oldCanonical),oldTarget=await inspectTarget(root,name,previous,dest,true);
          if(!oldGroup || (oldStore.kind!=='missing' && (oldStore.kind!=='directory' || (!sameSkillContent(oldStore.content,oldGroup.baseline) && !opts.replaceLocal))))throw Error('共享内容缺失或有本地修改，拒绝覆盖');
          const peers=await sameDestinationPeers(root,original,agent,name);
          if(peers.some(peer=>getEntry(original,peer,name) && !selected.includes(peer)))throw Error('未选中的 Agent 使用相同目标目录，不能独立更新');
          const staged=await fetch(entry,name,stageDirectory),remote=await snapshot(staged.dir);
          if(!remote || (targetMapping && staged.commit!==targetMapping.commit))throw Error('CLI 映射的上游提交已变化或不存在');
          await showDiff(dest,staged.dir,oldTarget.content,remote,opts.details!==false,log);
          await verifyDeclaredCli(entry,[staged.dir,...(oldTarget.content?[dest]:[])]);
          await verifyCli(entry,getVersion);
          const currentNew=await observe(canonical);if(currentNew.kind!=='missing')throw Error('新共享目录已存在: '+canonical);
          await schedule(canonical,{kind:'directory',content:remote,stage:staged.dir});
          await scheduleSharedLink(agent,dest,canonical);
          const newEntry=next.entries[agent][name],group=next.groups?.[entry.sharedKey];
          if(!group)throw Error('新共享组缺失');
          newEntry.commit=staged.commit;newEntry.baseline=remote;delete newEntry.localChanges;delete newEntry.upstreamBaseline;
          group.commit=staged.commit;group.baseline=remote;target.commit=staged.commit;
          log(agent+'/'+name+': 保留其他引用的旧版本，所选 Agent 使用 '+canonical);
          continue;
        }
        let audit:Record<string,unknown>|undefined;
        log(agent+'/'+name+': '+dest);
        if (action === 'remove') {
          const notes:string[]=[];
          try { await remove(root,agent,name,{apply:false,log:line=>notes.push(line),fetch,review:state=>{audit=state;}}); }
          catch (error) { for (const note of notes) log(note); throw error; }
          const peers=Array.isArray(audit?.peers) ? audit.peers as string[] : [];
          const keep=peers.some(peer=>!selected.includes(peer));
          if (!keep) await schedule(dest,{kind:'missing'});
          log(keep ? '保留其他 Agent 使用的目标目录: '+dest : '移除所选登记及对应安装: '+dest);
          delete next.entries[agent][name];
          if (canonical && entry.sharedKey) {
            cleanup.set(entry.sharedKey,canonical);
            if (keep) retainedShared.add(entry.sharedKey);
          }
          continue;
        }
        if (action === 'install' && before.kind !== 'missing') throw Error(agent+' 的目标已存在；使用 update 或 adopt 核对现有副本');
        await update(root,agent,name,{apply:false,log,fetch,getVersion,replaceLocal:opts.replaceLocal,details:opts.details,review:state=>{audit=state;}},planning);
        if (!audit) {
          if (targetMapping && entry.sharedKey) {
            const group=next.groups?.[entry.sharedKey];
            if (!group) throw Error('共享记录缺失');
            group.commit=targetMapping.commit;
          }
          continue;
        }
        const staged=sources.get(JSON.stringify([entry.source,entry.ref]));
        if (!staged || !isRecord(audit.remote)) throw Error('缺少已验证的上游快照');
        if (targetMapping && staged.commit!==targetMapping.commit) throw Error('CLI 映射的上游提交已变化或不存在');
        const remote=audit.remote as Snapshot;
        const installed={kind:'directory' as const,content:remote,stage:staged.dir};
        const newEntry=next.entries[agent][name];
        newEntry.commit=staged.commit;
        newEntry.baseline=remote;
        delete newEntry.localChanges; delete newEntry.upstreamBaseline;
        target.commit=staged.commit;
        if (canonical && entry.sharedKey) {
          const group=next.groups?.[entry.sharedKey];
          if (!group) throw Error('共享记录缺失');
          group.commit=staged.commit;
          group.baseline=remote;
          const refs=Array.isArray(audit.refs) ? audit.refs as Array<{agent:string;dest:string}> : [];
          for (const ref of refs) {
            affected.add(ref.agent);
            await observe(ref.dest);
            next.entries[ref.agent][name].commit=staged.commit;
            next.entries[ref.agent][name].baseline=remote;
            delete next.entries[ref.agent][name].localChanges; delete next.entries[ref.agent][name].upstreamBaseline;
          }
          await schedule(canonical,installed);
          if (before.kind !== 'link' || !samePhysical(path.resolve(path.dirname(dest),before.target),path.join(root,'skill-manager','local',environmentIdentity().name,name))) await scheduleNewPlatformLink(root,name,agent,dest,canonical,observe,schedule);
        } else {
          if(action==='update' && before.kind==='directory') {
            const previous=getEntry(original,agent,name);
            if(previous)await keepCopyVersion(previous,before.content,dest,previous.commit,Boolean(previous.localChanges || !same(before.content,previous.baseline)),true);
            await keepCopyVersion(entry,remote,staged.dir,staged.commit);
          }
          await schedule(dest,installed);
        }
      }
      let retention:RetentionPlan|undefined;
      let pendingBackup:string|undefined;
      const associatedVersions=[...versionKeys(original,[name],selected),...copyHistoryKeys];
      if(action==='install' && !associatedVersions.length)associatedVersions.push(...versionKeys(next,[name],selected));
      const verifyObserved=async () => {
        if(currentMapping) await verifyCli({source:currentMapping.source,ref:currentMapping.ref,cli:{name:currentMapping.bin,version:currentMapping.version},baseline:null},opts.getVersion);
        for (const {dest,state} of seen.values()) if (!matchingPathState(await pathState(dest),state)) throw Error('操作期间目标发生变化: '+dest);
        for (const target of targets) {
          if (!samePhysical(await targetPath(root,target.agent,name),target.path)) throw Error('Agent 目标目录已变化: '+target.agent);
          await protectExternal(root,original,target.agent,name);
        }
        for (const agent of affected) if (!selected.includes(agent)) await protectExternal(root,original,agent,name);
        if (!same(await readManifest(root),original)) throw Error('操作期间清单发生变化');
        if(retention && action==='update' && !same(await planRetention(root,next,[name],associatedVersions,pendingBackup),retention))throw Error('过期版本或备份在预览后发生变化');
      };
      await verifyObserved();
      for(const key of cleanup.keys())if((await foreignSharedRefs(root,key)).length)retainedShared.add(key);
      const cleanupCandidates=[...cleanup].filter(([key])=>!retainedShared.has(key) && !Object.values(next.entries).some(entries=>entries[name]?.sharedKey===key))
        .map(([,directory])=>directory).filter(directory=>[...seen.values()].some(item=>samePhysical(item.dest,directory) && item.state.kind==='directory'));
      const operations=[...changes.values()];
      const lark=await prepareManagedLark(root,original,next,operations,action,name,opts,stageDirectory,linked);
      retention=action==='update' ? await planRetention(root,next,[name],associatedVersions) : {versions:[],backups:[],currentBackupExpires:false};
      if(action==='update')await logMaintenanceReminders(root,[name],log);
      if(retention.warning)log(retention.warning);
      for(const item of retention.versions)log('更新成功后清理过期版本: '+item.group.directory);
      for(const item of retention.backups)log('更新成功后清理过期备份: '+item.name);
      if(retention.currentBackupExpires)log('更新成功后本次旧版本备份也将过期清理');
      const readPluginVersion=createPluginVersionReader();
      const pluginVersions=action==='remove' ? [] : await Promise.all(targets.map(async target=>({agent:target.agent,...await readPluginVersion(target.agent,name,getEntry(next,target.agent,name)??{source:null,ref:null})})));
      for(const item of pluginVersions)log(item.agent+'/'+name+' plugin version: '+item.status);
      const result={targets,pluginVersions,affected:[...affected].sort(),cleanupCandidates,cliUpgrade,retention:{versions:retention.versions.map(item=>item.group.directory),backups:retention.backups.map(item=>item.name),currentBackupExpires:retention.currentBackupExpires,...(retention.warning?{warning:retention.warning}:{})},...(lark?{lark:lark.summary}:{}),
        changes:operations.map(({dest,before,after})=>({path:dest,from:before.kind,to:after.kind}))};
      if (!linked && !changes.size && same(next,original) && !lark) return result;
      for (const effect of operations) if (operations.some(other=>nestedPaths(other.dest,effect.dest))) throw Error('批次目标目录有嵌套关系');
      log('受影响 Agent: '+result.affected.join(', '));
      for (const directory of cleanupCandidates) log('共享内容将保留。单独使用 sm purge '+path.basename(directory)+' 预览清理。');
      opts.review?.({name,selected,manifest:original,next,states:[...seen.values()],linked,retention,
        replaceLocal:opts.replaceLocal ?? false, effects:operations.map(effect=>({dest:effect.dest,before:effect.before,after:pathFingerprint(effect.after)})),result});
      if (!opts.apply) return result;
      const localBackups:string[]=[];
      if(forkDirectory && opts.replaceLocal)for(const agent of selected) {
        const prior=getEntry(original,agent,name);
        if(prior?.sharedKey) {
          const previous=await sharedLocation(root,name,prior),group=original.groups?.[prior.sharedKey];
          if(prior.localChanges || !group || !sameSkillContent(await snapshot(previous),group.baseline))localBackups.push(previous);
        }
      }
      const backup=await backupState(root,original,[...operations.map(effect=>effect.dest),...localBackups],action+'-'+name,lark?.extras,associatedVersions);
      pendingBackup=path.basename(backup);
      await verifyObserved();
      if (linked) {
        await applyLinkedVersion(linked,cliOps,async verify=>{
          await verifyObserved();
          await applyPathChanges(root,original,next,operations,backup,opts,verify,lark?.effect);
        },verifyObserved);
      } else if (!operations.length && same(next,original) && lark) {await lark.effect.apply();}
      else await applyPathChanges(root,original,next,operations,backup,opts,currentMapping ? async()=>verifyCli({source:currentMapping.source,ref:currentMapping.ref,cli:{name:currentMapping.bin,version:currentMapping.version},baseline:null},opts.getVersion) : undefined,lark?.effect);
      if(action==='update')await pruneAfterUpdate(root,[name],backup,retention,log);
      else if(associatedVersions.length)try {await markVersionBackupComplete(root,backup);} catch(error) {log('保留无法标记的备份: '+errorMessage(error));}
      const maintenanceWarning=(action==='update'||action==='install')?await finishSkillMaintenance(root,[name],log):undefined;
      const keptBackup=await backupExists(root,path.basename(backup));log(keptBackup?'备份: '+backup:'本次过期版本备份已清理');
      return {...result,backup,...(maintenanceWarning?{maintenanceWarning}:{}),...(!keptBackup?{backupExpired:true}:{})};
    } finally { await fs.rm(stageDirectory,{recursive:true,force:true}).catch(error=>log('暂存目录清理失败: '+errorMessage(error))); }
  };
  return opts.apply ? withLock(root,run) : run();
}

async function reportModified(entry: SkillEntry, name: string, dir: string, baseline: Snapshot | null, actual: Snapshot | null, fetch?: FetchSkill, log: Log = output) {
  if (baseline === null) log('基线未知，不能确定已修改文件。');
  else log(`相对登记基线的变化: ${changeList(baseline,actual).map(x=>x.name).join(', ') || '内容缺失'}`);
  if (actual !== null) {
    try { await inStage(entry,name,async ({dir:upstream})=>showDiff(dir,upstream,actual,await snapshot(upstream),true,log),fetch); }
    catch (error) { log(`无法获取上游差异: ${errorMessage(error)}`); }
  }
}

export async function remove(root: string, agent: string, name: string, opts: ManagementOptions = {}) {
  const log = opts.log ?? output;
  validateName(name);
  const run = async () => {
    const data = await readManifest(root), entry = getEntry(data,agent,name);
    if (!entry) throw Error('请先为该 Agent 登记来源');
    const priorManifest=JSON.stringify(data);
    if (nativeOwner(name) && !entry.cliTakeover) throw Error('该 skill 由其他 CLI 管理，拒绝删除');
    if (entry.localChanges) throw Error('保留的本地差异尚未解决，拒绝删除');
    await protectExternal(root,data,agent,name);
    const dest = await targetPath(root,agent,name), before = await inspectTarget(root,name,entry,dest);
    const oldLink = before.kind === 'link' ? await fs.readlink(dest) : null;
    const shared = entry.mode === 'shared' ? await sharedLocation(root,name,entry) : null;
    const group = entry.sharedKey ? data.groups?.[entry.sharedKey] : undefined;
    if (shared && (!group || group.directory !== entry.sharedDir)) throw Error('共享目录记录不一致，拒绝操作');
    if (shared && group && Object.entries(data.groups ?? {}).some(([key,other]) => key !== entry.sharedKey && validSharedDirectory(other.directory) && other.directory.toLowerCase() === group.directory.toLowerCase())) throw Error('共享目录被多个来源占用，拒绝操作');
    const stored = shared ? await snapshot(shared) : null;
    const conflict = entry.source!==null && shared && group ? (stored === null ? group.baseline !== null : group.baseline === null || !sameSkillContent(stored,group.baseline)) : false;
    const localConflict = entry.source!==null && before.kind === 'directory' && (entry.baseline === null || !sameSkillContent(before.content,entry.baseline));
    if (conflict || localConflict) {
      await reportModified(entry,name,conflict ? shared! : dest,conflict ? group!.baseline : entry.baseline,conflict ? stored : before.content,opts.fetch,log);
      throw Error('基线未知或本地有修改，拒绝删除');
    }
    const peers = await sameDestinationPeers(root,data,agent,name);
    const registered = Object.entries(data.entries).flatMap(([other,entries]) => other !== agent && entries[name]?.sharedKey === entry.sharedKey && entry.sharedKey ? [other] : []);
    const keepTarget = peers.length > 0;
    const foreign = await foreignSharedRefs(root,entry.sharedKey);
    const lastShared = Boolean(shared && stored !== null && registered.length === 0 && foreign.length === 0 && !keepTarget);
    log(`删除预览: ${agent}/${name}，目标 ${dest}`);
    log(`备份目录: ${path.join(root, 'skill-manager', 'backups')}`);
    if (peers.length) log(`共用同一目标的 Agent: ${peers.join(', ')}；将保留目标文件。`);
    if (registered.length) log(`共享引用保留: ${registered.join(', ')}`);
    if (foreign.length) log('其他环境仍登记共享引用: '+foreign.map(x=>x.environment+'/'+x.agent).join(', '));
    if (lastShared) log(`这是最后一个已登记共享引用；共享内容 ${shared} 是否删除将另行确认，外部引用无法完全枚举。`);
    opts.review?.({dest, shared, before, oldLink, stored, peers, registered, lastShared, manifest: data});
    if (!opts.apply) {log('仅预览；使用 --apply 并确认后执行。'); return;}
    if (!opts.review && !await (opts.confirm ?? (()=>confirmation('确认删除该 Agent 的登记和目标？输入 yes 继续: ')))()) throw Error('已取消删除');
    const deleteShared = !opts.review && lastShared && await (opts.confirmShared ?? (()=>confirmation('同时删除最后的共享内容？输入 yes 删除，其他输入保留: ')))();
    if(deleteShared && group)await assertNoBackupReferences(root,group.directory);
    const backup = await backupState(root,data,[dest,...(shared ? [shared] : [])],`remove-${name}`,[],[],deleteShared && group?[group.directory]:[]);
    log(`备份: ${backup}`);
    await protectExternal(root,data,agent,name);
    if (JSON.stringify(await readManifest(root)) !== JSON.stringify(data) || !samePhysical(await targetPath(root,agent,name),dest)) throw Error('确认期间配置或目标变化，取消删除');
    const after = await inspectTarget(root,name,entry,dest);
    if (after.kind !== before.kind || !same(after.content,before.content) || (shared && !same(await snapshot(shared),stored)) || !same(await sameDestinationPeers(root,data,agent,name),peers)) throw Error('确认期间内容或引用变化，取消删除');
    if(deleteShared && group)await assertNoBackupReferences(root,group.directory,backup);
    const hold = path.join(path.dirname(dest),`.sm-rm-${uid()}`), storeHold = shared ? path.join(path.dirname(shared),`.sm-rm-${uid()}`) : null;
    let targetMoved=false, storeMoved=false;
    try {
      if (!keepTarget && before.kind !== 'missing') {await fs.rename(dest,hold); targetMoved=true;}
      if (deleteShared && shared && storeHold) {await fs.rename(shared,storeHold);storeMoved=true;}
      if (JSON.stringify(await readManifest(root)) !== priorManifest) throw Error('操作期间清单发生变化');
      delete data.entries[agent][name];
      if (deleteShared && entry.sharedKey && data.groups) delete data.groups[entry.sharedKey];
      await (opts.save ?? saveManifest)(root,data);
    } catch (error) {
      const failures:string[]=[];
      if (storeMoved && storeHold && shared) try {if(await statSafe(shared)) throw Error(`恢复目标已存在: ${shared}`);await fs.rename(storeHold,shared);} catch(e) {failures.push(errorMessage(e));}
      if (targetMoved) try {if(await statSafe(dest)) throw Error(`恢复目标已存在: ${dest}`);await fs.rename(hold,dest);} catch(e) {failures.push(errorMessage(e));}
      try {const current=JSON.stringify(await readManifest(root));if(current !== priorManifest) {if(current !== JSON.stringify(data) || failures.length) throw Error('清单已变化或文件恢复失败，请根据备份检查');await saveManifest(root,JSON.parse(priorManifest));}} catch(e) {failures.push(errorMessage(e));}
      throw Error(`删除失败，已尝试恢复；备份: ${backup}；${errorMessage(error)}${failures.length ? `；恢复失败: ${failures.join('; ')}` : ''}`);
    }
    if (targetMoved) await discardHeld(hold,before.kind === 'link' ? 'link' : 'directory',before.content,oldLink,log);
    if (storeMoved && storeHold) await discardHeld(storeHold,'directory',stored,null,log);
    log(deleteShared ? '删除完成；共享内容已删除。' : shared ? '删除完成；其他引用和共享内容已保留。' : '删除完成。');
  };
  return opts.apply ? withLock(root,run) : run();
}


export async function purgeShared(root: string, directory: string, opts: ChangeOptions) {
  if (!validSharedDirectory(directory)) throw Error('无效的共享目录名称');
  const log = opts.log ?? output;
  const run = async () => {
    const data = await readManifest(root);
    const manifest = JSON.stringify(data);
    const matches = Object.entries(data.groups ?? {}).filter(([, group]) =>
      validSharedDirectory(group.directory) && group.directory.toLowerCase() === directory.toLowerCase());
    if (matches.length !== 1) throw Error('找不到唯一的共享目录记录');
    const [key, group] = matches[0];
    if((await foreignSharedRefs(root,key)).length)throw Error('其他环境或待归属记录仍引用共享目录，不能清理');
    if (Object.values(data.entries).some(entries => Object.values(entries).some(entry =>
      entry.sharedKey === key || entry.sharedDir?.toLowerCase() === directory.toLowerCase()))) {
      throw Error('仍有登记引用，不能清理共享目录');
    }
    const store = path.join(root, 'skill-manager', 'store'), canonical = path.join(store, group.directory);
    await assertNoLink(path.dirname(store));
    await assertNoLink(store);
    const stored = await snapshot(canonical);
    if (stored === null || group.baseline === null || !sameSkillContent(stored, group.baseline)) {
      throw Error('共享内容缺失、基线未知或有本地修改，拒绝清理');
    }
    const assertNoReferences = async () => {
      const physical = await fs.realpath(canonical);
      const agentNames = new Set([...agents, ...Object.keys(data.targets ?? {})]);
      for (const agent of agentNames) {
        let target: string;
        try { target = await agentDirectory(root, agent, data); }
        catch (error) { if (data.targets?.[agent]) throw error; continue; }
        const dir = await statSafe(target);
        if (!dir) continue;
        for (const item of await fs.readdir(target, {withFileTypes:true})) {
          if (!item.isSymbolicLink()) continue;
          const link = path.join(target, item.name);
          let resolved: string;
          try { resolved = await fs.realpath(link); }
          catch (error) { if (missing(error)) continue; throw error; }
          const relative = path.relative(physical, resolved);
          if (samePhysical(physical, resolved) || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep))) {
            throw Error('共享目录仍有引用: ' + link);
          }
        }
      }
    };
    await assertNoReferences();
    await assertNoBackupReferences(root,group.directory);
    log('清理共享目录: ' + canonical);
    log('备份目录: ' + path.join(root, 'skill-manager', 'backups'));
    log('已检查已登记和已配置的 Agent 目录；其他目录中的外部引用需自行核对。');
    opts.review?.({canonical, stored, manifest: data});
    if (!opts.apply) return;
    const backup = await backupState(root, data, [canonical], 'purge-' + group.directory,[],[],[group.directory]);
    log('备份: ' + backup);
    await assertNoReferences();
    await assertNoBackupReferences(root,group.directory,backup);
    if (JSON.stringify(await readManifest(root)) !== manifest || !same(await snapshot(canonical),stored)) {
      throw Error('共享内容或登记在清理期间变化');
    }
    const held = path.join(store, '.sm-rm-' + uid());
    await fs.rename(canonical,held);
    try {
      delete data.groups![key];
      await saveManifest(root,data);
    } catch (error) {
      if (!await statSafe(canonical)) await fs.rename(held,canonical);
      throw Error('清理失败，备份: ' + backup + '；' + errorMessage(error), {cause:error});
    }
    await discardHeld(held,'directory',stored,null,log);
    log('共享目录已清理。');
  };
  return opts.apply ? withLock(root,run) : run();
}

async function confirmation(prompt = '确认按以上差异更新？输入 yes 继续: ') {
  if (!process.stdin.isTTY) throw Error('应用更新需要交互式终端确认');
  const rl = createInterface({input: process.stdin, output: process.stdout});
  try { return (await rl.question(prompt)).trim().toLowerCase() === 'yes'; }
  finally { rl.close(); }
}
export async function update(root: string, agent: string, name: string, opts: UpdateOptions = {}, planned?: Manifest) {
  root=await fs.realpath(root);
  const log = opts.log ?? output;
  const action = async () => {
    const data = planned ?? await readManifest(root), dest = await targetPath(root, agent, name), entry = getEntry(data, agent, name);
    if (!entry) throw Error('请先为该 Agent 登记来源');
    if (entry.source===null) throw Error('本地 skill 没有远程来源，请先绑定来源');
    if (nativeOwner(name) && !entry.cliTakeover) throw Error(`该 skill 由 CLI 维护，禁止通用更新：${nativeOwner(name)}`);
    await protectExternal(root,data,agent,name);
    await verifyCli(entry, opts.getVersion);
    if (entry.mode === 'shared') return updateShared(root,data,agent,name,entry,dest,opts);
    await ensureNoCollision(root,data,agent,name,entry);
    const before = await snapshot(dest);
    await inStage(entry, name, async ({dir, commit}) => {
      const remote = await snapshot(dir);
      await verifyDeclaredCli(entry, [dir, ...(before ? [dest] : [])]);
      log(`${agent}/${name}：`);
      const peers = await reportDestinationPeers(root,data,agent,name,log);
      await showDiff(dest, dir, before, remote, opts.details !== false, log);
      if (entry.localChanges && !opts.replaceLocal) throw Error('保留的本地差异尚未解决，拒绝覆盖；如要用上游内容替换，请预览 --replace-local');
      const localConflict=before !== null && (entry.baseline === null || !sameSkillContent(before, entry.baseline));
      if (localConflict && !opts.replaceLocal) throw Error('基线未知或本地有修改，拒绝覆盖；使用 --replace-local 重新跟踪');
      if (localConflict) log('将备份本地内容并恢复远程跟踪。');
      if (sameSkillContent(before, remote) && !entry.localChanges && !localConflict) { log('无需更新。'); return; }
      if (entry.localChanges) log('将用已预览的上游内容替换保留的本地差异；受影响内容会备份。');
      opts.review?.({dest, peers, before, remote, commit, entry, manifest: data});
      if (!opts.apply) { log('仅预览；使用 --apply 并确认后应用。'); return; }
      if (!opts.review && !await (opts.confirm ?? confirmation)()) throw Error('已取消更新');
      const parent = path.dirname(dest);
      await fs.mkdir(parent, {recursive:true});
      const next = path.join(parent, `.skillmgr-new-${uid()}`), old = path.join(parent, `.skillmgr-old-${uid()}`);
      let moved = false, installed = false;
      try {
        await fs.cp(dir, next, {recursive: true, errorOnExist: true, force: false});
        if (!same(await snapshot(next), remote) || !same(await snapshot(dest), before)) throw Error('文件在预览期间改变，取消更新');
        await protectExternal(root,data,agent,name);
        if (before !== null) { await fs.rename(dest, old); moved = true; }
        await fs.rename(next, dest); installed = true;
        entry.baseline = remote; entry.commit = commit; delete entry.localChanges; delete entry.upstreamBaseline;
        await (opts.save ?? saveManifest)(root, data);
      } catch (err) {
        if (installed) await fs.rm(dest, {recursive: true, force: true});
        if (moved) await fs.rename(old, dest);
        throw err;
      } finally { await fs.rm(next, {recursive: true, force: true}); }
      if (moved) await fs.rm(old, {recursive: true});
      log('更新完成。');
    }, opts.fetch);
  };
  return opts.apply ? withLock(root, async()=>{await action();await finishSkillMaintenance(root,[name],log);}) : action();
}
export async function effectiveOverlaps(root: string,data: Manifest): Promise<string[][]> {
  const items=[];
  for (const agent of new Set([...agents,...Object.keys(data.targets ?? {})])) {
    try { items.push({agent,dir:await agentDirectory(root,agent,data)}); }
    catch { /* Report unavailable targets separately. */ }
  }
  const result=[];
  for(let i=0;i<items.length;i++) for(let j=i+1;j<items.length;j++)
    if(samePhysical(items[i].dir,items[j].dir)) result.push([items[i].agent,items[j].agent,items[i].dir]);
  return result;
}
export async function configureTarget(root: string, agent: string, options: TargetOptions, opts: ManagementOptions = {}) {
  const log = opts.log ?? output;
  const run = async () => {
    const record = await targetRecord(agent, options);
    const data = await readManifest(root);
    const stateDir = await resolvedDirectory(path.join(root, 'skill-manager'));
    if (samePhysical(record.resolved,stateDir) || nestedPaths(record.resolved,stateDir)) throw Error('安装目录不能与管理器状态目录重叠');
    for (const other of new Set([...agents,...Object.keys(data.targets ?? {})])) {
      if (other === agent) continue;
      let dir;
      try { dir = await agentDirectory(root,other,data); } catch { continue; }
      if (nestedPaths(record.resolved,dir)) throw Error(`安装目录不能与 ${other} 的目录互相嵌套`);
    }
    const entries = Object.entries(data.entries[agent] ?? {});
    if (!entries.length) {
      if (same(data.targets?.[agent],record)) {log('目标目录未变化。');return;}
      const nextData = {...data, targets:{...data.targets, [agent]:record}};
      const overlaps = await effectiveOverlaps(root,nextData);
      log(`将配置 ${agent}: ${record.directory}`); log(`实际目录: ${record.resolved}`);
      for (const [a,b,dir] of overlaps) log(`注意：${a} 和 ${b} 共用目录 ${dir}，不能在此目录保持独立版本。`);
      opts.review?.({record, overlaps, manifest: data});
      if (opts.apply === false) return;
      await verifyTarget(record);
      if (!same(await readManifest(root),data)) throw Error('配置期间清单发生变化');
      await (opts.save ?? saveManifest)(root,nextData);
      log(`已配置 ${agent}: ${record.directory}`);
      return;
    }
    const oldDir = await agentDirectory(root,agent,data);
    if (samePhysical(oldDir,record.resolved)) {log('目标目录未变化。'); return;}
    const priorManifest=JSON.stringify(data);
    const newPeers:string[]=[];
    for (const other of new Set([...agents,...Object.keys(data.targets ?? {})])) {
      if (other === agent) continue;
      try {if (samePhysical(await agentDirectory(root,other,data),record.resolved)) newPeers.push(other);}
      catch { /* Unavailable unrelated targets cannot be peers. */ }
    }
    if (newPeers.length) log(`注意：新目标与 ${newPeers.join(', ')} 共用目录，技能可能同时可见。`);
    const items: Array<{name:string;entry:SkillEntry;old:string;next:string;before:{kind:'missing'|'directory'|'link';content:Snapshot|null};shared:string|null;stored:Snapshot|null;peers:string[]}> = [];
    log(`迁移预览: ${agent} ${oldDir} → ${record.resolved}`);
    log(`备份目录: ${path.join(root, 'skill-manager', 'backups')}`);
    for (const [name,entry] of entries) {
      validateName(name);
      if (nativeOwner(name) && !entry.cliTakeover) throw Error(`${name} 由其他 CLI 管理，拒绝迁移`);
      await protectExternal(root,data,agent,name);
      for (const dir of new Set([record.directory,record.resolved])) await assertNotExternallyManaged(dir,name);
      const old=path.join(oldDir,name),next=path.join(record.resolved,name);
      for (const other of newPeers) {
        const peer=getEntry(data,other,name);
        if (peer && (entry.mode !== 'shared' || peer.mode !== 'shared' || peer.sharedKey !== entry.sharedKey)) throw Error(`新目标与 ${other} 的 ${name} 登记冲突，不能保持独立版本`);
      }
      const before=await inspectTarget(root,name,entry,old);
      if (await statSafe(next)) throw Error(`新目标已存在，拒绝覆盖: ${next}`);
      const shared=entry.mode === 'shared' ? await sharedLocation(root,name,entry) : null;
      const group=entry.sharedKey ? data.groups?.[entry.sharedKey] : undefined;
      if (shared && (!group || group.directory !== entry.sharedDir)) throw Error('共享目录记录不一致，拒绝迁移');
      if (shared && group && Object.entries(data.groups ?? {}).some(([key,other]) => key !== entry.sharedKey && validSharedDirectory(other.directory) && other.directory.toLowerCase() === group.directory.toLowerCase())) throw Error('共享目录被多个来源占用，拒绝迁移');
      const stored=shared ? await snapshot(shared) : null;
      const storeConflict=shared && group ? (stored === null ? group.baseline !== null : group.baseline === null || !sameSkillContent(stored,group.baseline)) : false;
      const localConflict=before.kind === 'directory' && (entry.baseline === null || !sameSkillContent(before.content,entry.baseline));
      if (storeConflict || localConflict) {
        if (!opts.preserveLocal) {
          await reportModified(entry,name,storeConflict ? shared! : old,storeConflict ? group!.baseline : entry.baseline,storeConflict ? stored : before.content,opts.fetch,log);
          throw Error(`${name} 基线未知或本地有修改，拒绝迁移`);
        }
        if (storeConflict && stored === null) throw Error(`${name} 的共享内容缺失，拒绝迁移`);
        log(`  ${name}: 基线未知或内容已修改，迁移时保留原样并保留原基线。`);
      }
      const peers=await sameDestinationPeers(root,data,agent,name);
      log(`  ${name}: ${old} → ${next}${before.kind === 'missing' ? '（未安装）' : ''}${peers.length ? `；旧路径由 ${peers.join(', ')} 共用，将保留` : ''}`);
      items.push({name,entry,old,next,before,shared,stored,peers});
    }
    opts.review?.({oldDir, record, items, newPeers, manifest: data, preserveLocal: opts.preserveLocal ?? false});
    if (!opts.apply) {log('仅预览；使用 --apply 并确认后迁移。');return;}
    if (!opts.review && !await (opts.confirm ?? (()=>confirmation('确认备份并迁移该 Agent 的受管理 skill？输入 yes 继续: ')))()) throw Error('已取消迁移');
    const backup=await backupState(root,data,items.flatMap(item=>[item.old,...(item.shared ? [item.shared] : [])]),`move-${agent}`);
    log(`备份: ${backup}`);
    if (JSON.stringify(await readManifest(root)) !== priorManifest || !samePhysical(await verifyTarget(record),record.resolved) || !samePhysical(await agentDirectory(root,agent,data),oldDir)) throw Error('确认期间配置或目标变化，取消迁移');
    for (const item of items) {
      await protectExternal(root,data,agent,item.name);
      for (const dir of new Set([record.directory,record.resolved])) await assertNotExternallyManaged(dir,item.name);
      const now=await inspectTarget(root,item.name,item.entry,item.old);
      if (now.kind !== item.before.kind || !same(now.content,item.before.content) || (item.shared && !same(await snapshot(item.shared),item.stored)) || !same(await sameDestinationPeers(root,data,agent,item.name),item.peers) || await statSafe(item.next)) throw Error(`${item.name} 在确认期间发生变化，取消迁移`);
    }
    const created:Array<{path:string;kind:'link'|'directory';shared:string|null;content:Snapshot|null}>=[], moved:Array<{old:string;hold:string;kind:'link'|'directory';content:Snapshot|null;linkTarget:string|null}>=[];
    try {
      await fs.mkdir(record.resolved,{recursive:true});
      for (const item of items) {
        if (item.before.kind === 'missing') continue;
        if (item.before.kind === 'link' && item.shared) { const link=path.resolve(path.dirname(item.old),await fs.readlink(item.old));await fs.symlink(link,item.next,process.platform === 'win32' ? 'junction' : 'dir'); created.push({path:item.next,kind:'link',shared:item.shared,content:item.before.content}); }
        else {await fs.mkdir(item.next);created.push({path:item.next,kind:'directory',shared:null,content:item.before.content});for (const part of await fs.readdir(item.old)) await fs.cp(path.join(item.old,part),path.join(item.next,part),{recursive:true,errorOnExist:true,force:false});if(!same(await snapshot(item.next),item.before.content))throw Error(`${item.name} 复制验证失败`);}
      }
      for (const item of items) {
        const now=await inspectTarget(root,item.name,item.entry,item.old);
        if (now.kind !== item.before.kind || !same(now.content,item.before.content) || (item.shared && !same(await snapshot(item.shared),item.stored))) throw Error(`${item.name} 在迁移期间发生变化`);
        if (item.before.kind !== 'missing' && !item.peers.length) {const hold=path.join(path.dirname(item.old),`.sm-move-${uid()}`), linkTarget=item.before.kind === 'link' ? await fs.readlink(item.old) : null;await fs.rename(item.old,hold);moved.push({old:item.old,hold,kind:item.before.kind,content:item.before.content,linkTarget});}
      }
      if (JSON.stringify(await readManifest(root)) !== priorManifest) throw Error('操作期间清单发生变化');
      data.targets ??= {}; data.targets[agent]=record;
      await (opts.save ?? saveManifest)(root,data);
    } catch(error) {
      const failures:string[]=[];
      for (const item of moved.reverse()) try {if(await statSafe(item.old)) throw Error(`恢复目标已存在: ${item.old}`);await fs.rename(item.hold,item.old);} catch(e) {failures.push(errorMessage(e));}
      for (const item of created.reverse()) try {
        const info=await statSafe(item.path);
        if (!info) continue;
        const matches=item.kind === 'link' ? info.isSymbolicLink() && item.shared !== null && samePhysical(await fs.realpath(item.path),await fs.realpath(item.shared)) : !info.isSymbolicLink() && same(await snapshot(item.path),item.content);
        if (!matches) {failures.push(`新目标已变化，保留供检查: ${item.path}`);continue;}
        await fs.rm(item.path,{recursive:true,force:true});
      } catch(e) {failures.push(`${item.path}: ${errorMessage(e)}`);}
      try {const current=JSON.stringify(await readManifest(root));if(current !== priorManifest) {if(current !== JSON.stringify(data) || failures.length) throw Error('清单已变化或文件恢复失败，请根据备份检查');await saveManifest(root,JSON.parse(priorManifest));}} catch(e) {failures.push(errorMessage(e));}
      throw Error(`迁移失败，备份: ${backup}；${errorMessage(error)}${failures.length ? `；恢复失败: ${failures.join('; ')}` : ''}`);
    }
    for (const item of moved) await discardHeld(item.hold,item.kind,item.content,item.linkTarget,log);
    log(`迁移完成: ${agent} → ${record.resolved}`);
  };
  return opts.apply === false ? run() : withLock(root,run);
}
export async function showTargets(root: string, log: Log = output) {
  const data = await readManifest(root);
  const names = [...new Set([...agents, ...Object.keys(data.targets ?? {})])];
  for (const agent of names) {
    try {
      const dir = await agentDirectory(root, agent, data);
      log(`${agent}: ${dir} (${data.targets?.[agent]?.kind ?? '用户默认'})`);
    } catch (error) { log(`${agent}: ${errorMessage(error)}`); }
  }
  for (const [a,b,dir] of await effectiveOverlaps(root,data)) log(`注意：${a} 和 ${b} 共用目录 ${dir}，不能保持独立版本。`);
}
export function configFile(env: NodeJS.ProcessEnv = process.env) {
  const base = env.SKILLMGR_CONFIG_HOME || (process.platform === 'win32' ? env.APPDATA : env.XDG_CONFIG_HOME) || path.join(os.homedir(), '.config');
  return path.join(base, 'skillmgr', 'config.json');
}
export async function configuredRoot(env: NodeJS.ProcessEnv = process.env) {
  if (env.SKILLMGR_ROOT) return path.resolve(env.SKILLMGR_ROOT);
  const file = configFile(env);
  const st = await assertNoLink(file);
  if (!st) throw Error('尚未设置 LLMConfig 目录，请运行 skillmgr init --root <目录>');
  const config = JSON.parse(await fs.readFile(file, 'utf8'));
  if (config.version !== 1 || typeof config.root !== 'string' || !path.isAbsolute(config.root)) throw Error('配置无效，请检查 ' + file);
  return config.root;
}
export async function init(rootArg: string | undefined, env: NodeJS.ProcessEnv = process.env, opts: ChangeOptions = {}) {
  const log = opts.log ?? output;
  if (!rootArg) throw Error('初始化需要 --root <LLMConfig 目录>');
  const root = path.resolve(rootArg);
  const rootStat = await statSafe(root);
  if (!rootStat?.isDirectory()) throw Error('目标目录不存在或不是目录');
  const file = path.resolve(configFile(env));
  const parent = await resolvedDirectory(path.dirname(file));
  const existing = await assertNoLink(file);
  if (existing) {
    const config = JSON.parse(await fs.readFile(file, 'utf8'));
    if (config.version === 1 && config.root === root) { log('已配置目录: ' + root); return; }
    throw Error('配置已存在，请先检查 ' + file + '；不会自动覆盖');
  }
  log(`初始化配置: ${path.join(parent,path.basename(file))} → ${await fs.realpath(root)}`);
  opts.review?.({file, parent, root, physicalRoot: await fs.realpath(root)});
  if (opts.apply === false) return;
  if (parent !== await resolvedDirectory(path.dirname(file))) throw Error('配置目录在初始化期间变化');
  await fs.mkdir(parent, {recursive: true});
  await fs.writeFile(path.join(parent,path.basename(file)), JSON.stringify({version:1,root}, null, 2) + '\n', {flag:'wx'});
  log('已配置目录: ' + root);
}
const cliOptions = {
  root:{type:'string'}, agent:{type:'string'}, apply:{type:'boolean'}, ref:{type:'string'},
  source:{type:'string'}, 'baseline-ref':{type:'string'}, expect:{type:'string'},
  package:{type:'string'}, bin:{type:'string'}, 'with-cli':{type:'boolean'}, 'preserve-local':{type:'boolean'}, 'replace-local':{type:'boolean'}, takeover:{type:'boolean'},
  cli:{type:'string'}, 'cli-version':{type:'string'}, path:{type:'string'}, scope:{type:'string'},
  project:{type:'string'}, mode:{type:'string'}, env:{type:'string'}, in:{type:'string'}, help:{type:'boolean',short:'h'}, json:{type:'boolean'},
  version:{type:'boolean',short:'v'},
} as const;
const parseCommand = (args: string[]) => parseArgs({args, allowPositionals:true, strict:true, options:cliOptions});
type Arguments = ReturnType<typeof parseCommand>;
const aliases: Record<string,string> = {ls:'list', add:'add-source', c:'check', up:'update', rm:'remove'};
const cliAction = (action = '') => Object.hasOwn(aliases, action) ? aliases[action] : action;
type ChangeRun = (options: ChangeOptions) => Promise<unknown>;
const changeActions = new Set(['sync','init','target','add-source','install','update','remove','purge','adopt','share','local','bind','map-cli','sync-cli','backup-export','backup-rm','backup-gc','backup-migrate','migrate','env-import','abandon','env-use','env-local','env-confirm']);
type PlanStatus = 'preview' | 'no-change' | 'blocked';
interface Approval {
  digest: string;
  expiresAt: number;
}
interface Preview {
  schema: 1;
  status: PlanStatus;
  action: string;
  lines: string[];
  reason?: string;
  details?: Record<string,unknown>;
  code?: string;
  choices?: Array<{id:string;label:string;args:string[];requiredInputs?:string[]}>;
}
const planLifetime = 15 * 60 * 1000;

function decisionChoices(command:Arguments,code:DecisionRequired['code']) {
  const {values,positionals}=command,name=positionals[1],agent=values.agent;
  if(!name || !agent)return [];
  const common=['--agent',agent,...(values.root?['--root',values.root]:[]),...(values.env?['--env',values.env]:[])];
  const local={id:'local',label:'保留内容并声明为本地',args:['local',name,...common]};
  if(code==='SOURCE_REQUIRED')return [local,{id:'bind',label:'指定远程来源',args:['bind',name,...common],requiredInputs:['source']}];
  const action=cliAction(positionals[0]);
  const sync=action==='bind'
    ? ['bind',name,'--source',values.source!,...(values.ref?['--ref',values.ref]:[]),...(values.cli?['--cli',values.cli]:[]),...(values['cli-version']?['--cli-version',values['cli-version']]:[]),...common,'--replace-local']
    : ['update',name,...common,'--replace-local',...(values['with-cli']?['--with-cli']:[]),...(values['cli-version']?['--cli-version',values['cli-version']]:[])];
  return [{id:'sync',label:'备份本地内容并同步远程',args:sync},local];
}

async function mutation({values, positionals}: Arguments): Promise<ChangeRun> {
  const [raw, name, source] = positionals;
  const action = cliAction(raw);
  if (!changeActions.has(action) || values.apply || values.json || values.help || values.version || values.expect !== undefined) throw Error('预览需要明确的管理操作和参数');
  if (action !== 'abandon' && values.in !== undefined) throw Error('--in 仅用于 abandon');
  if (action !== 'adopt' && values['baseline-ref'] !== undefined) throw Error('历史基线仅用于 adopt');
  if (!['adopt','install','bind','map-cli','sync-cli'].includes(action) && values.source !== undefined) throw Error('--source 不适用于此动作');
  if (!['map-cli','sync-cli'].includes(action) && (values.package !== undefined || values.bin !== undefined)) throw Error('包名和 bin 用于 map-cli');
  if (action !== 'update' && values['with-cli'] !== undefined) throw Error('--with-cli 仅用于 update');
  if (!['update','bind','sync-cli'].includes(action) && values['replace-local'] !== undefined) throw Error('--replace-local 仅用于 update 或 bind');
  if (!['target','adopt'].includes(action) && values['preserve-local'] !== undefined) throw Error('--preserve-local 仅用于 target 或 adopt');
  if (!['adopt','install'].includes(action) && values.takeover !== undefined) throw Error('--takeover 仅用于 adopt 或首次 install');
  if (action === 'init' && positionals.length === 1 && values.root) {
    return opts => init(values.root,process.env,{...opts,review:opts.review && (state => opts.review!({...state,action}))});
  }
  const root = values.root ? path.resolve(values.root) : await configuredRoot();
  if(action==='env-local' && name && positionals.length===2) {
    if(values.agent || values.path || values.scope || values.project || values.ref || values.mode || values.source || values.cli || values['cli-version'] || values.package || values.bin || values['with-cli'] || values['replace-local'] || values['preserve-local'] || values.takeover || values['baseline-ref'] || values.in || values.env)throw Error('env-local 包含不适用的参数');
    const names=name.split(',');if(names.some(item=>!item))throw Error('本机环境名称无效');
    for(const item of names)environmentIdentity({name:item});if(new Set(names).size!==names.length)throw Error('本机环境不能重复');
    return async opts=>{
      if(!values.root && !samePhysical(await configuredRoot(),root))throw Error('配置根路径变化，请重新预览');
      const physicalRoot=await fs.realpath(root),previous=await readLocalAvailability(root);
      if(same(previous,names))return {local:names,previous};
      opts.review?.({action,root,physicalRoot,previous,local:names});
      if(opts.apply){if(await fs.realpath(root)!==physicalRoot)throw Error('本机环境配置路径发生变化，请重新预览');await writeLocalAvailability(root,names,previous,path.dirname(configFile()));}
      return {local:names,previous};
    };
  }
  if(action==='env-use' && name && positionals.length===2) {
    if(values.agent || values.path || values.scope || values.project || values.ref || values.mode || values.source || values.cli || values['cli-version'] || values.package || values.bin || values['with-cli'] || values['replace-local'] || values['preserve-local'] || values.takeover || values['baseline-ref'] || values.in || values.env)throw Error('env-use 包含不适用的参数');
    environmentIdentity({name});
    const configDir=path.dirname(configFile());
    return async opts=>{
      if(!values.root && !samePhysical(await configuredRoot(),root))throw Error('配置根路径变化，请重新预览');
      const physicalRoot=await fs.realpath(root);
      const configPath=await resolvedDirectory(path.resolve(configDir));
      const available=await readLocalAvailability(root);
      const platform=environmentIdentity().name;
      if(available && !available.includes(platform))throw Error(`当前平台 ${platform} 未标记为本机使用，请先调整 env-local`);
      const identityOf=(value:unknown)=>value===null || (isRecord(value)&&value.version===1)?null:environmentDocument(value).environments[name]?.identity??null;
      const manifest=await rawManifest(root),registered=identityOf(manifest.value);
      if(registered && registered.platform!==process.platform)throw Error('所选环境属于其他系统，不能作为当前平台的默认环境');
      const previous=await readLocalEnvironment(configDir,root,false);
      if(previous===name)return {name,previous};
      const state={action,root,physicalRoot,configPath,name,available,registered,previous:previous??null};opts.review?.(state);
      if(opts.apply){
        const latest=await rawManifest(root),currentRegistered=identityOf(latest.value);
        if(await resolvedDirectory(path.resolve(configDir))!==configPath || await fs.realpath(root)!==physicalRoot || !same(await readLocalAvailability(root),available) || !same(currentRegistered,registered))throw Error('本机环境配置发生变化，请重新预览');
        await writeLocalEnvironment(configDir,root,name,{previous,available});
      }
      return {name,previous:previous??null};
    };
  }
  if(['target','add-source','install','update','remove','adopt','share','local','bind','map-cli','sync-cli','env-import','env-confirm'].includes(action)) {
    const available=await readLocalAvailability(root),platform=environmentIdentity().name;
    if(available && !available.includes(platform))throw Error(`当前平台 ${platform} 未标记为本机使用，请先调整 env-local`);
  }
  if(action==='env-confirm' && name && positionals.length===2) {
    validateName(name);
    if(values.agent || values.path || values.scope || values.project || values.ref || values.mode || values.source || values.cli || values['cli-version'] || values.package || values.bin || values['with-cli'] || values['replace-local'] || values['preserve-local'] || values.takeover || values['baseline-ref'] || values.in)throw Error('env-confirm 包含不适用的参数');
    return opts=>{
      const run=async()=>{
        if(!values.root && !samePhysical(await configuredRoot(),root))throw Error('配置根路径变化，请重新预览');
        const physicalRoot=await fs.realpath(root),current=await rawManifest(root);if(current.value===null)throw Error('清单不存在');
        const doc=environmentDocument(current.value),{identity,selected}=selectedEnvironment(doc);
        if(!selected || !Object.values(selected.entries).some(skills=>Object.hasOwn(skills,name)))throw Error('当前环境没有登记该 skill');
        const available=await readLocalAvailability(root);
        if(available && !available.includes(environmentIdentity().name))throw Error('当前平台未标记为本机使用');
        const result={environment:identity.name,skill:name};opts.review?.({action,root,physicalRoot,revision:current.revision,available,result});
        if(!opts.apply)return result;
        if((await rawManifest(root)).revision!==current.revision || !same(await readLocalAvailability(root),available) || await fs.realpath(root)!==physicalRoot)throw Error('确认期间配置发生变化');
        await recordSkillMaintenance(root,[name]);return result;
      };
      return opts.apply?withLock(root,run):run();
    };
  }
  const bindRoot = (run: ChangeRun): ChangeRun => async opts => {
    if (!opts.review) return run(opts);
    if (!values.root && !samePhysical(await configuredRoot(),root)) throw Error('配置根路径变化，请重新预览');
    const physicalRoot = await fs.realpath(root);
    return run({...opts,review: state => opts.review!({...state,action,root,physicalRoot})});
  };
  if (action === 'sync' && name === 'lark' && positionals.length === 2) {
    if(values.agent || values.path || values.scope || values.project || values.ref || values.mode || values.cli || values['cli-version']) throw Error('sync lark 不需要其他参数');
    return bindRoot(opts=>syncLarkState(root,opts));
  }
  if (action === 'abandon' && name && positionals.length === 2) {
    if(values.agent || values.path || values.scope || values.project || values.ref || values.mode || values.cli || values['cli-version'])throw Error('停止同步命令包含不适用的参数');
    return bindRoot(opts=>abandonAgent(root,name,values.in,opts));
  }
  if (action === 'local' && name && values.agent && positionals.length===2) {
    if(values.path || values.scope || values.project || values.ref || values.mode || values.cli || values['cli-version'])throw Error('本地声明命令包含不适用的参数');
    return bindRoot(opts=>declareLocal(root,name,values.agent!.split(','),opts));
  }
  if (action === 'bind' && name && values.agent && values.source && positionals.length===2) {
    if(values.path || values.scope || values.project || values.mode)throw Error('远程绑定命令包含不适用的参数');
    return bindRoot(opts=>bindRemote(root,name,values.source!,values.agent!.split(','),{...opts,ref:values.ref,cli:values.cli,cliVersion:values['cli-version'],replaceLocal:values['replace-local']}));
  }
  if (action === 'env-import' && name && positionals.length === 2) {
    if(values.agent || values.scope || values.project || values.ref || values.mode || values.cli || values['cli-version'])throw Error('环境导入命令包含不适用的参数');
    return bindRoot(opts=>importEnvironmentAgent(root,name,values.path,opts));
  }
  if (action === 'migrate' && positionals.length === 1) {
    if(values.agent || values.path || values.scope || values.project || values.ref || values.mode || values.cli || values['cli-version']) throw Error('迁移命令包含不适用的参数');
    return bindRoot(opts=>migrateManifest(root,opts));
  }
  if (['backup-gc','backup-rm','backup-export','backup-migrate'].includes(action)) {
    if (values.agent || values.ref || values.source || values.package || values.bin || values.cli || values['cli-version'] || values.scope || values.project || values.mode || values['preserve-local'] || values['replace-local'] || values.takeover || values['with-cli'] || values['baseline-ref']) throw Error('备份命令包含不适用的参数');
    if (action !== 'backup-export' && values.path !== undefined) throw Error('--path 仅用于备份导出');
    if (action === 'backup-gc' && positionals.length === 1) return bindRoot(opts => opts.apply ? withLock(root,()=>garbageCollectBackups(root,opts)) : garbageCollectBackups(root,opts));
    if (action === 'backup-migrate' && positionals.length === 1) return bindRoot(opts => opts.apply ? withLock(root,()=>migrateVerifiedBackups(root,opts)) : migrateVerifiedBackups(root,opts));
    if (action === 'backup-rm' && name && positionals.length === 2) return bindRoot(opts => opts.apply ? withLock(root,()=>removeBackup(root,name,opts)) : removeBackup(root,name,opts));
    if (action === 'backup-export' && name && positionals.length === 2 && values.path) return bindRoot(opts => opts.apply ? withLock(root,()=>exportBackup(root,name,values.path!,opts)) : exportBackup(root,name,values.path!,opts));
    throw Error('备份命令参数错误');
  }
  if ((action === 'adopt' || action === 'share') && name && positionals.length === 2 && values.agent) {
    if (values.path !== undefined || values.scope !== undefined || values.project !== undefined || values.mode !== undefined) throw Error('参数不适用于此动作');
    const selected = values.agent.split(',');
    if (action === 'share') {
      if (values.ref !== undefined || values.cli !== undefined || values['cli-version'] !== undefined) throw Error('share 使用已登记的版本和 CLI 绑定');
      return bindRoot(opts => share(root,name,selected,opts));
    }
    if (!values.source) throw Error('adopt 需要 --source');
    const {source,ref,cli} = values;
    return bindRoot(opts => adopt(root,name,selected,source,{...opts,ref,cli,cliVersion:values['cli-version'],baselineRef:values['baseline-ref'],takeover:values.takeover,preserveLocal:values['preserve-local']}));
  }
  if (action === 'sync-cli' && name && positionals.length === 2 && values.source && values.package && values.agent && values['cli-version'] && values.ref) {
    if (values.bin || values.cli || values.mode || values.path || values.scope || values.project) throw Error('sync-cli 参数不适用');
    return bindRoot(opts=>syncCliGroup(root,name,values.agent!.split(','),{...opts,source:values.source!,packageName:values.package!,version:values['cli-version']!,ref:values.ref!,replaceLocal:values['replace-local']}));
  }
  if (action === 'map-cli' && name && positionals.length === 2 && values.source && values.package && values.bin && values['cli-version'] && values.ref) {
    if (values.agent || values.cli || values.mode || values.path || values.scope || values.project) throw Error('map-cli 使用来源、包、bin、版本和 ref');
    return bindRoot(opts=>mapCli(root,name,{source:values.source!,packageName:values.package!,bin:values.bin!,version:values['cli-version']!,ref:values.ref!},opts));
  }
  if (action === 'target' && name && positionals.length === 2) {
    return bindRoot(opts => configureTarget(root,name,{directory:values.path,scope:values.scope,project:values.project},{...opts,preserveLocal:values['preserve-local']}));
  }
  if (action === 'add-source' && name && source && positionals.length === 3 && values.agent) {
    const {agent, mode, ref, cli} = values;
    if (mode !== undefined && mode !== 'shared' && mode !== 'copy') throw Error('模式必须为 shared 或 copy');
    return bindRoot(opts => register(root,agent,validateName(name),source,{...opts,mode,ref,cli,cliVersion:values['cli-version']}));
  }
  if (action === 'purge' && name && positionals.length === 2) return bindRoot(opts => purgeShared(root,name,opts));
  if (name && values.agent && positionals.length === 2) {
    if (action === 'remove' || action === 'update' || action === 'install') {
      const {agent,source,mode,ref,cli,path:target,scope,project} = values;
      if (target !== undefined || scope !== undefined || project !== undefined) throw Error('该操作使用已登记的 Agent 目录');
      const withCli=values['with-cli'];
      if ((!source || action !== 'install') && (mode !== undefined || ref !== undefined || cli !== undefined || (values['cli-version'] !== undefined && !withCli))) {
        throw Error('来源设置只适用于 install --source');
      }
      if (mode !== undefined && mode !== 'shared' && mode !== 'copy') throw Error('模式必须为 shared 或 copy');
      return bindRoot(opts => manageBatch(root,action,name,agent.split(','),{...opts,source,mode,ref,cli,withCli,takeover:values.takeover,replaceLocal:values['replace-local'],
        cliVersion:withCli ? undefined : values['cli-version'],upgradeVersion:withCli ? values['cli-version'] : undefined}));
    }
  }
  throw Error('参数错误，使用 --help 查看用法');
}

function digestState(state: Record<string,unknown>) {
  return sha(Buffer.from(JSON.stringify(state)));
}

async function preview(args: string[], run?: ChangeRun, details = true): Promise<{ result: Preview; approval?: Approval }> {
  const command = parseCommand(args);
  const lines: string[] = [];
  const action = cliAction(command.positionals[0]);
  let approval: Approval | undefined;
  let summary: Record<string,unknown> | undefined;
  try {
    run ??= await mutation(command);
    const reviewed = await run({
      apply:false, details, log:line => lines.push(line),
      review(state) {
        if (typeof state.dest === 'string') lines.unshift('实际目标: ' + state.dest);
        if (typeof state.physicalRoot === 'string') lines.unshift('配置根目录: ' + state.physicalRoot);
        const entry = isRecord(state.entry) ? state.entry : undefined;
        if (typeof entry?.source === 'string') lines.push('来源: ' + entry.source + (entry.ref ? ' @ ' + entry.ref : '') + ' (' + (entry.mode ?? 'copy') + ')');
        if (isRecord(entry?.cli)) lines.push('关联 CLI: ' + entry.cli.name + ' ' + entry.cli.version);
        const revision = state.commit ?? entry?.commit;
        if (typeof revision === 'string') lines.push('上游提交: ' + revision);
        approval = {digest:digestState(state),expiresAt:Date.now()+planLifetime};
        summary = Object.fromEntries(Object.entries(state).filter(([key]) =>
          ['root','physicalRoot','file','parent','dest','canonical','shared','peers','affected','registered','lastShared','record','oldDir','newPeers','commit'].includes(key)));
      },
    });
    if (isRecord(reviewed)) summary = {...summary,...reviewed};
  } catch (error) {
    return {result:{schema:1,action,status:'blocked',lines:details ? lines : lines.filter(line=>!line.includes('\n')),reason:errorMessage(error),
      ...(error instanceof DecisionRequired ? {code:error.code,choices:decisionChoices(command,error.code)} : {})}};
  }
  const result: Preview = {schema:1,action,status:approval ? 'preview' : 'no-change',lines:details ? lines : lines.filter(line=>!line.includes('\n')),details:summary};
  return {result,approval};
}

function commandArgument(value: string) {
  const safe = cleanReviewLine(value);
  if (/^--[a-z-]+$/.test(safe) || /^[a-zA-Z0-9_./][a-zA-Z0-9_./:@=,+-]*$/.test(safe)) return safe;
  if (process.platform === 'win32') return '\'' + safe.replace(/'/g, "''") + '\'';
  return '\'' + safe.replace(/'/g, "'\\''") + '\'';
}

function printPreview(result: Preview, log: Log = output) {
  for (const line of result.lines) log(cleanReviewLine(line));
  if (result.reason) log(cleanReviewLine(result.reason));
  for (const choice of result.choices ?? []) {
    const args = choice.requiredInputs?.includes('source') ? [...choice.args,'--source','SOURCE'] : choice.args;
    log(cleanReviewLine(choice.label) + ': sm ' + args.map(commandArgument).join(' '));
    if (choice.requiredInputs?.includes('source')) log('请将 SOURCE 替换为已核实的来源。');
  }
  if (result.choices?.length) log('先运行所需命令预览；确认后加 --apply 并在终端确认。');
}
function cleanReviewLine(line: string) {
  return stripVTControlCharacters(line).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'?');
}

async function applyConfirmed(approval: Approval, run: ChangeRun, log: Log) {
  let validated = false;
  const notes: string[] = [];
  try {
    if (approval.expiresAt <= Date.now()) throw Error('变更计划已过期，请重新预览');
    const result = await run({
      apply:true, log:line=>notes.push(line),
      review(state) {
        if (validated || approval.expiresAt <= Date.now() || approval.digest !== digestState(state)) {
          throw Error('计划状态已变化，请重新预览');
        }
        validated = true;
        notes.length = 0;
      },
    });
    if (!validated) throw Error('该计划已应用或状态已变化，请重新预览');
    return result;
  } finally {
    if (validated) for (const line of notes) log(cleanReviewLine(line));
  }
}

async function applyFromTerminal(args: string[]) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error('需要真实交互式终端确认；非交互调用请用原命令加 --json 预览');
  const rl = createInterface({input:process.stdin,output:process.stdout});
  try { await applyInteractive(args,q=>rl.question(q)); }
  finally {rl.close();}
}

export async function applyInteractive(args: string[], ask: Ask, log: Log = output) {
  const run = await mutation(parseCommand(args));
  const {result:plan,approval} = await preview(args,run);
  printPreview(plan,log);
  if (plan.status === 'blocked') throw Error(plan.reason);
  if (!approval) return;
  if ((await ask('确认以上变更？输入 yes 继续: ')).trim().toLowerCase() !== 'yes') throw Error('已取消操作');
  await applyConfirmed(approval,run,log);
}


async function runDirect(command: Arguments, args: string[]) {
  const {values} = command;
  const expected = values.expect;
  if (values.apply && !values.json) {
    if (expected !== undefined) throw Error('--expect 用于经宿主批准的 JSON 应用');
    return applyFromTerminal(args.filter(arg => arg !== '--apply'));
  }
  if (values.apply && (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected))) {
    throw Error('JSON 应用需要 --expect 和经宿主批准的预览摘要');
  }
  if (!values.apply && expected !== undefined) throw Error('--expect 必须与 --apply 搭配');
  const exact = {...command,values:{...values,apply:undefined,json:undefined,expect:undefined}};
  const run = await mutation(exact);
  const {result,approval} = await preview(args,run);
  if (!values.apply || !approval) {
    if (values.json) output(JSON.stringify({...result,planId:approval?.digest}));
    else printPreview(result);
    if (result.status === 'blocked') process.exitCode = 1;
    return;
  }
  if (approval.digest !== expected) {
    process.exitCode = 1;
    output(JSON.stringify({...result,status:'blocked',code:'STALE_PLAN',reason:'计划状态已变化，请重新预览'}));
    return;
  }
  const lines: string[] = [];
  try {
    const applied = await applyConfirmed(approval,run,line=>lines.push(line));
    const details = isRecord(applied) ? {...result.details,...applied} : result.details;
    output(JSON.stringify({schema:1,action:result.action,status:'applied',details,lines}));
  } catch (error) {
    process.exitCode = 1;
    const reason = errorMessage(error);
    output(JSON.stringify({schema:1,action:result.action,status:'blocked',code:reason.includes('计划状态已变化')?'STALE_PLAN':'APPLY_FAILED',reason,lines,
      details:error instanceof LinkedApplyError ? error.details : undefined}));
  }
}

const usage = [
  'sm | sm help | sm -h | sm --help | sm --version (-v)',
  'sm list',
  'sm check [NAME] [--agent AGENT]',
  'sm diff NAME --agent AGENT',
  'sm find QUERY',
  'sm agents | sm detect | sm targets',
  'sm init --root PATH',
  'sm target AGENT [--path PATH | --scope user|global | --scope project --project PATH] [--preserve-local]',
  'sm add-source NAME SOURCE --agent AGENT [--mode shared|copy] [--ref REF] [--cli CLI --cli-version VERSION]',
  'sm install NAME --agent AGENTS [--source SOURCE [--mode shared|copy] [--ref REF] [--cli CLI --cli-version VERSION]] [--takeover]',
  'sm update NAME --agent AGENTS [--replace-local] [--with-cli [--cli-version VERSION]]',
  'sm remove NAME --agent AGENTS',
  'sm purge SHARED_DIRECTORY',
  'sm adopt NAME --source SOURCE --agent AGENTS [--ref REF] [--baseline-ref COMMIT] [--cli CLI --cli-version VERSION] [--takeover] [--preserve-local]',
  'sm share NAME --agent AGENTS',
  'sm local NAME --agent AGENTS',
  'sm bind NAME --source SOURCE --agent AGENTS [--ref REF] [--cli CLI --cli-version VERSION] [--replace-local]',
  'sm sync lark',
  'sm map-cli NAME --source SOURCE --package PACKAGE --bin BIN --cli-version VERSION --ref REF',
  'sm sync-cli BIN --source SOURCE --package PACKAGE --agent AGENTS --cli-version VERSION --ref REF [--replace-local]',
  'sm envs | sm env-use NAME | sm env-local PLATFORMS | sm env-confirm SKILL | sm migrate',
  'sm env-import AGENT [--path PATH]',
  'sm abandon AGENT [--in ENVIRONMENT|unassigned]',
  'sm backups | sm backup-migrate',
  'sm backup-export NAME --path DIRECTORY',
  'sm backup-rm NAME | sm backup-gc',
  '别名：ls = list，add = add-source，c = check，up = update，rm = remove',
  '直接运行 sm 查看常用命令；AGENTS 为逗号分隔的 Agent 列表。',
  '通用选项：--root PATH 指定状态根目录；--env NAME 选择环境；--json 输出结构化结果。',
  'CLI 绑定需要同时指定 --ref、--cli 和 --cli-version；install --takeover 还需要 --source。',
  '写入命令默认预览；--apply 在终端确认；--apply --expect PLAN_ID --json 在宿主批准后执行。',
].join('\n');

const commandHelp: Record<string,{description:string;example:string}> = {
  'list': {description: '列出 skill 和管理状态', example: 'sm list --json'},
  'check': {description: '检查已登记 skill 的更新', example: 'sm check demo --agent codex --json'},
  'diff': {description: '预览指定 skill 的更新差异', example: 'sm diff demo --agent codex --json'},
  'find': {description: '搜索 skills.sh', example: 'sm find browser --json'},
  'agents': {description: '列出支持的 Agent 和默认目录', example: 'sm agents --json'},
  'detect': {description: '检测当前环境已安装的 Agent', example: 'sm detect --json'},
  'targets': {description: '显示已配置目标目录及重合情况', example: 'sm targets --json'},
  'init': {description: '预览初始化状态根目录', example: 'sm init --root /absolute/path --json'},
  'target': {description: '配置或迁移 Agent 的目标目录', example: 'sm target codex --scope global --json'},
  'add-source': {description: '仅登记 skill 来源和存储模式', example: 'sm add-source demo owner/repo --agent codex --json'},
  'install': {description: '安装已登记 skill，或登记来源后安装', example: 'sm install demo --source owner/repo --agent codex --json'},
  'update': {description: '预览或应用已登记 skill 的更新', example: 'sm update demo --agent codex --json'},
  'remove': {description: '从指定 Agent 移除已登记的 skill', example: 'sm remove demo --agent codex --json'},
  'purge': {description: '清理无引用的共享目录', example: 'sm purge demo --json'},
  'adopt': {description: '核实已有安装并登记来源和基线', example: 'sm adopt demo --source owner/repo --agent codex --json'},
  'share': {description: '将兼容的已有安装转为共享链接', example: 'sm share demo --agent codex --json'},
  'local': {description: '将已有内容显式声明为本地 skill', example: 'sm local demo --agent codex --json'},
  'bind': {description: '为本地 skill 核实并绑定远程来源', example: 'sm bind demo --source owner/repo --agent codex --json'},
  'sync': {description: '核实已管理的 Lark skills 并同步状态', example: 'sm sync lark --json'},
  'map-cli': {description: '登记已核实的 CLI 与 skill 版本映射', example: 'sm map-cli demo --source owner/repo --package demo-cli --bin demo --cli-version 1.0.0 --ref v1.0.0 --json'},
  'sync-cli': {description: '联动同步 CLI 与已登记的共享 skills', example: 'sm sync-cli demo --source owner/repo --package demo-cli --agent codex --cli-version 1.0.0 --ref v1.0.0 --json'},
  'envs': {description: '查看当前及已登记环境', example: 'sm envs --json'},
  'env-use': {description: '持久设置本机使用的环境', example: 'sm env-use office --json'},
  'env-local': {description: '设置本机实际使用的平台列表', example: 'sm env-local windows,wsl --json'},
  'env-confirm': {description: '确认当前环境的 skill 已维护', example: 'sm env-confirm demo --json'},
  'migrate': {description: '预览旧版清单迁移', example: 'sm migrate --json'},
  'env-import': {description: '将未归属的旧 Agent 导入当前环境', example: 'sm env-import codex --path /absolute/path --json'},
  'abandon': {description: '停止管理 Agent 并尽可能保留安装内容', example: 'sm abandon codex --json'},
  'backups': {description: '列出备份记录', example: 'sm backups --json'},
  'backup-migrate': {description: '预览可安全迁移的旧备份', example: 'sm backup-migrate --json'},
  'backup-export': {description: '将一份备份导出到新目录', example: 'sm backup-export BACKUP_NAME --path /absolute/new-directory --json'},
  'backup-rm': {description: '删除指定备份记录', example: 'sm backup-rm BACKUP_NAME --json'},
  'backup-gc': {description: '清理无引用的备份对象', example: 'sm backup-gc --json'},
};

const optionHelp: Record<string,string> = {
  '--root': '指定状态根目录',
  '--env': '选择环境名称',
  '--json': '输出结构化结果',
  '--apply': '执行变更；在终端中需要确认',
  '--expect': '提供已批准预览的 planId（与 --apply --json 一起使用）',
  '--agent': '指定 Agent；批量命令使用逗号分隔列表',
  '--source': '指定 skill 来源',
  '--ref': '指定要跟踪的 Git 引用',
  '--baseline-ref': '指定用于核实已有安装的历史提交',
  '--cli': '指定关联 CLI；需同时指定 --cli-version 和已核实的 --ref',
  '--cli-version': '指定 CLI 的确切版本',
  '--mode': '选择 shared 共享链接或 copy 独立副本',
  '--takeover': '显式接管已识别的 CLI 管理的 skill',
  '--preserve-local': '保留本地修改或未知基线',
  '--replace-local': '备份后用远程内容替换本地修改',
  '--with-cli': '将已验证的 CLI 升级纳入更新',
  '--path': '指定目录路径；target 和 env-import 需要绝对路径',
  '--scope': '选择 user、global 或 project 目标目录',
  '--project': '指定 project 范围的绝对项目路径',
  '--in': '指定另一个环境或 unassigned',
  '--package': '指定 CLI 包名',
  '--bin': '指定 CLI 命令名',
};

function commandSyntax(action: string) {
  const lines = usage.split('\n').flatMap(line => line.split(/ \| (?=sm )/));
  const syntax = lines.find(line => line === 'sm ' + action || line.startsWith('sm ' + action + ' '));
  if (!syntax) throw Error('命令帮助不可用: ' + action);
  return syntax;
}

const commandSummary = [
  '用法: sm <command> [options]',
  '',
  '查看和查找:',
  '  list       列出 skill 和管理状态',
  '  find       搜索 skills.sh',
  '  check      检查已登记 skill 的更新',
  '  diff       预览 skill 更新差异',
  '',
  '管理 skills:',
  '  add        登记 skill 来源',
  '  install    安装 skill',
  '  update     更新 skill',
  '  remove     从 Agent 移除 skill',
  '  adopt      接管已有安装',
  '  share      共享兼容的 skill',
  '',
  '配置和维护:',
  '  init       配置状态根目录',
  '  target     配置 Agent 安装目录',
  '  targets    查看已配置的目录',
  '  envs       查看环境',
  '  backups    查看备份',
  '',
  '运行 sm help 查看全部命令；运行 sm <command> -h 查看命令用法。',
].join('\n');

function showCommandHelp(action: string) {
  if (!Object.hasOwn(commandHelp,action)) throw Error('未知命令: ' + action);
  const details = commandHelp[action];
  const syntax = commandSyntax(action);
  const flags = new Set([...syntax.matchAll(/--[a-z-]+/g)].map(match => match[0]));
  flags.add('--json');
  if (!['find','agents','detect'].includes(action)) flags.add('--root');
  if (!['find','agents','detect','env-use','env-local'].includes(action)) flags.add('--env');
  if (changeActions.has(action)) { flags.add('--apply'); flags.add('--expect'); }
  const options = [...flags].map(flag => '  ' + flag + ': ' + optionHelp[flag]);
  output(['用法: ' + syntax, '说明: ' + details.description, '选项:', ...options,
    '示例: ' + details.example, ...(changeActions.has(action) ? ['写入命令默认预览。'] : [])].join('\n'));
}

export async function main(args: string[] = process.argv.slice(2)) {
  const command = parseCommand(args);
  const {values,positionals} = command;
  const [raw,name] = positionals;
  const action = cliAction(raw);
  if (raw === 'help') {
    if (positionals.length !== 1) throw Error('help 不接受命令参数；请使用 COMMAND --help');
    output(usage); return;
  }
  if (values.help) {
    if (!raw) output(usage);
    else {
      if (action === 'sync' && name && name !== 'lark') throw Error('未知命令: sync ' + name);
      showCommandHelp(action);
    }
    return;
  }
  if(values.env!==undefined) { environmentIdentity({name:values.env}); process.env.SKM_ENV=values.env; }
  if (values.version) {
    const pkg = JSON.parse(await fs.readFile(new URL('../package.json',import.meta.url),'utf8'));
    if (values.json) output(JSON.stringify({schema:1,version:pkg.version}));
    else output(pkg.version);
    return;
  }
  if (!action) { output(commandSummary); return; }
  if (['add-source','diff','update','remove'].includes(action)) {
    const missing: string[] = [];
    if (!name) missing.push('NAME');
    if (action === 'add-source' && !positionals[2]) missing.push('SOURCE');
    if (!values.agent) missing.push('--agent');
    if (missing.length) {
      const reason = '缺少必要参数: ' + missing.join(', ');
      const syntax = commandSyntax(action);
      if (values.json) output(JSON.stringify({schema:1,action,status:'blocked',reason,usage:syntax}));
      else console.error('错误: ' + reason + '\n用法: ' + syntax);
      process.exitCode = 1;
      return;
    }
  }
  if(values.env===undefined && process.env.SKM_ENV===undefined && Object.hasOwn(commandHelp,action) && !['init','find','agents','detect'].includes(action)) {
    const root=values.root?path.resolve(values.root):await configuredRoot();
    const local=await readLocalEnvironment(path.dirname(configFile()),root,!changeActions.has(action) && action!=='diff');
    if(local!==undefined)process.env.SKM_ENV=local;
  }
  if (changeActions.has(action) && (name || ['init','backup-gc','backup-migrate','migrate'].includes(action) || values.json || values.apply)) return runDirect(command,args);
  if (values.source !== undefined || values['baseline-ref'] !== undefined || values.expect !== undefined) throw Error('参数仅用于相应的写入命令');
  const emit = (data: unknown) => output(JSON.stringify({schema:1,action,data}));
  if (action === 'find' && name) {
    const result = await searchSkills(positionals.slice(1).join(' '));
    if (values.json) {emit(result.skills);return;}
    for (const skill of result.skills) output(skill.name + '  ' + skill.source + (skill.installs === undefined ? '' : ' ('+skill.installs+')'));
    if (!result.skills.length) output('没有找到匹配的 skill。');
    return;
  }
  if (action === 'detect' && positionals.length === 1) {
    const result = await detectAgents();
    if (values.json) {emit(result.agents);return;}
    for (const agent of result.agents) output(agent.id + ': ' + agent.name);
    if (!result.agents.length) output('未检测到受支持的 Agent。');
    return;
  }
  if (action === 'agents' && positionals.length === 1) {
    const definitions=getSupportedAgents();
    const all = definitions.map(item => {
      let defaultSkillsDir:string|null=null;
      try { defaultSkillsDir=userDirectory(item.id,process.platform,process.env,os.homedir(),definitions); } catch { /* An explicit path is required. */ }
      return {...item,defaultScope:defaultSkillsDir ? 'user' : null,defaultSkillsDir};
    });
    if (values.json) emit(all);
    else for (const item of all) output(item.id + ': ' + item.name + (item.defaultSkillsDir ? ' — ' + item.defaultSkillsDir : ' — 需要指定目录'));
    return;
  }
  if (action === 'diff' && name && positionals.length === 2) {
    const request = ['update',name];
    if (values.agent) request.push('--agent',values.agent);
    if (values.root) request.push('--root',values.root);
    const {result} = await preview(request);
    if (values.json) output(JSON.stringify(result));
    else printPreview(result);
    if (result.status === 'blocked') process.exitCode = 1;
    return;
  }
  const root = values.root ? path.resolve(values.root) : await configuredRoot();
  if (action === 'envs' && positionals.length === 1) {
    let inventory=await environmentInventory(root);
    let initialized=false,observationWarning:string|undefined;
    try {initialized=await initializeMaintenanceObservations(root);}catch(error){observationWarning='无法记录首次观察时间: '+errorMessage(error);}
    if(initialized)inventory=await environmentInventory(root);
    const info={...inventory,initialized,...(observationWarning?{observationWarning}:{})};
    if(values.json)emit(info);else {output('当前环境: '+info.active.name);output('本机使用: '+(info.local?.join(', ')??'尚未设置'));if(initialized)output('已记录首次观察时间（同步的维护信息已更新）。');if(observationWarning)output(observationWarning);if('reminderWarning' in info && info.reminderWarning)output(info.reminderWarning);for(const item of info.environments)output(item.identity.name+': '+item.agents.join(', '));for(const item of info.reminders)output(`维护提醒: ${item.environment}/${item.skill} 已超过三个月未维护（${item.since}）；保留其版本和绑定。`);if(info.unassigned.length)output('待归属: '+info.unassigned.join(', '));if(info.abandoned.length)output('已停止: '+info.abandoned.map(item=>item.environment+'/'+item.agent).join(', '));}
    return;
  }
  if (action === 'backups' && positionals.length === 1) {
    const items=await listBackups(root);
    if (values.json) emit(items);
    else for (const item of items) output(item.name+'  '+item.format);
    return;
  }
  if (action === 'targets' && positionals.length === 1) {
    if (values.json) {
      const data = await readManifest(root);
      const unavailable:Array<{agent:string;reason:string}>=[];
      for(const agent of Object.keys(data.targets??{}))try{await agentDirectory(root,agent,data);}catch(error){unavailable.push({agent,reason:errorMessage(error)});}
      emit({targets:data.targets ?? {}, overlaps:await effectiveOverlaps(root,data),unavailable});
      if(unavailable.length)process.exitCode=2;
    } else await showTargets(root);
    return;
  }
  if (action === 'list' && positionals.length === 1) {
    const data = await readManifest(root);
    if (!values.json) return list(root,data);
    const rows: InventoryRow[] = [];
    await list(root,data,()=>{},row=>rows.push(row));
    emit(rows);
    if (rows.some(row=>row.status === 'unavailable')) process.exitCode = 2;
    return;
  }
  if (action === 'check' && positionals.length <= 2) {
    const data = await readManifest(root), results: Array<{agent:string;name:string;result:Preview}> = [];
    for (const [agent,items] of Object.entries(data.entries)) for (const skill of Object.keys(items)) {
      if (values.agent && agent !== values.agent || name && skill !== name) continue;
      if (items[skill].source === null) {
        results.push({agent,name:skill,result:{schema:1,action:'check',status:'no-change',lines:['本地 skill，跳过远程检查。']}});
        continue;
      }
      if (items[skill].localChanges) {
        results.push({agent,name:skill,result:{schema:1,action:'check',status:'blocked',lines:['远程 skill 保留了本地修改；请先检查差异。']}});
        continue;
      }
      const key=items[skill].sharedKey;
      const agents=key ? Object.entries(data.entries).filter(([,entries])=>entries[skill]?.sharedKey===key).map(([peer])=>peer) : [agent];
      const request = ['update',skill,'--agent',agents.join(','),'--root',root];
      const {result} = await preview(request,undefined,false);
      results.push({agent,name:skill,result});
    }
    if (values.json) emit(results);
    else for (const row of results) printPreview(row.result);
    if (!results.length && !values.json) throw Error('没有匹配的已登记 skill');
    if (results.some(row=>row.result.status === 'blocked')) process.exitCode = 1;
    return;
  }
  throw Error('参数错误，使用 --help 查看用法');
}

export async function isEntrypoint(argvPath: string | undefined, moduleUrl = import.meta.url) {
  if (!argvPath) return false;
  try { return (await fs.realpath(argvPath)) === (await fs.realpath(fileURLToPath(moduleUrl))); }
  catch { return false; }
}
if (await isEntrypoint(process.argv[1])) {
  main().catch(error => {
    if (process.argv.slice(2).includes('--json')) output(JSON.stringify({schema:1,status:'blocked',reason:errorMessage(error)}));
    else console.error(`错误: ${errorMessage(error)}`);
    process.exitCode = 1;
  });
}

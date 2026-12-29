import path from 'node:path';
import * as fs from 'node:fs/promises';
import crypto from 'node:crypto';
import {resolvedDirectory} from './targets.mjs';
import type {Manifest, TargetRecord, SkillEntry, SharedGroup, CliMapping} from './types.mjs';

export interface EnvironmentIdentity {name:string; host?:string; platform:NodeJS.Platform; distro?:string}
export interface EnvironmentState {identity:EnvironmentIdentity; targets:Record<string,TargetRecord>; entries:Record<string,Record<string,SkillEntry>>; cliMappings?:CliMapping[]; maintenance?:Record<string,{observed:string;maintained?:string}>}
export interface EnvironmentManifest {
  version:2;
  sources:Record<string,string[]>;
  groups:Record<string,SharedGroup>;
  environments:Record<string,EnvironmentState>;
  // Unassigned legacy entries remain available for explicit recovery/import.
  unassigned?:{entries:Record<string,Record<string,SkillEntry>>;targets:Record<string,TargetRecord>};
  abandoned?:Array<{environment:string;agent:string;target?:TargetRecord;entries:Record<string,SkillEntry>}>;
}
export function observeSkillMaintenance(doc:EnvironmentManifest,names:string[],active:string,now:string) {
  if(!Number.isFinite(Date.parse(now)))throw Error('维护时间无效');
  for(const name of names)if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name)||badName.has(name.toLowerCase()))throw Error('维护记录 skill 名称无效');
  for(const [environment,state] of Object.entries(doc.environments))for(const name of names) {
    if(!Object.values(state.entries).some(skills=>Object.hasOwn(skills,name)))continue;
    state.maintenance??={};
    const record=state.maintenance[name]??={observed:now};
    if(environment===active)record.maintained=now;
  }
}
export function maintenanceReminders(doc:EnvironmentManifest,now:string) {
  const current=Date.parse(now);if(!Number.isFinite(current))throw Error('维护时间无效');
  const result:Array<{environment:string;skill:string;since:string}>=[];
  for(const [environment,state] of Object.entries(doc.environments))for(const [skill,record] of Object.entries(state.maintenance??{})) {
    if(!Object.values(state.entries).some(skills=>Object.hasOwn(skills,skill)))continue;
    if(!record || typeof record!=='object')throw Error(`维护记录无效: ${environment}/${skill}`);
    const since=record.maintained??record.observed;if(typeof since!=='string')throw Error(`维护记录无效: ${environment}/${skill}`);
    const date=new Date(since);
    if(!Number.isFinite(date.valueOf()))throw Error(`维护记录无效: ${environment}/${skill}`);
    const month=date.getUTCMonth()+3,year=date.getUTCFullYear()+Math.floor(month/12),targetMonth=month%12;
    const lastDay=new Date(Date.UTC(year,targetMonth+1,0)).getUTCDate();
    const due=Date.UTC(year,targetMonth,Math.min(date.getUTCDate(),lastDay),date.getUTCHours(),date.getUTCMinutes(),date.getUTCSeconds(),date.getUTCMilliseconds());
    if(current>=due)result.push({environment,skill,since});
  }
  return result;
}
export function expiredSharedVersions(doc:EnvironmentManifest,skill:string):string[] {
  const referenced=new Set<string>();
  const directories=new Set<string>();
  const entries=[...Object.values(doc.environments).map(env=>env.entries),...(doc.unassigned?[doc.unassigned.entries]:[])];
  for(const agents of entries)for(const skills of Object.values(agents))for(const entry of Object.values(skills)){
    if(entry.sharedKey)referenced.add(entry.sharedKey);
    if(entry.sharedDir)directories.add(entry.sharedDir.toLowerCase());
  }
  const versions=Object.entries(doc.groups).filter(([,group])=>group.skill===skill && Number.isSafeInteger(group.sequence));
  for(const agents of entries)for(const skills of Object.values(agents)) {
    const entry=skills[skill];
    if(entry && entry.mode!=='shared' && entry.baseline)for(const [key,group] of versions)
      if(JSON.stringify(group.baseline)===JSON.stringify(entry.baseline))referenced.add(key);
  }
  if(new Set(versions.map(([,group])=>group.sequence)).size!==versions.length)return [];
  versions.sort((a,b)=>b[1].sequence!-a[1].sequence!);
  let oldestBinding=-1;
  for(const agents of entries)for(const skills of Object.values(agents)) {
    const entry=skills[skill];if(!entry || (entry.source===null && !entry.sharedKey))continue;
    let indices:number[]=[];
    if(entry.sharedKey)indices=versions.flatMap(([key],index)=>key===entry.sharedKey?[index]:[]);
    else if(entry.sharedDir)indices=versions.flatMap(([,group],index)=>group.directory.toLowerCase()===entry.sharedDir!.toLowerCase()?[index]:[]);
    else if(entry.baseline)indices=versions.flatMap(([,group],index)=>JSON.stringify(group.baseline)===JSON.stringify(entry.baseline)?[index]:[]);
    if(!indices.length)return [];
    oldestBinding=Math.max(oldestBinding,...indices);
  }
  return versions.slice(Math.max(2,oldestBinding+2)).filter(([key,group])=>!group.preserve && !referenced.has(key) && !directories.has(group.directory.toLowerCase())).map(([key])=>key);
}
const validName=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const badName=new Set(['constructor','prototype','__proto__']);
const slug=(v:string)=>v.trim().toLowerCase().replace(/[^a-z0-9._-]+/g,'-').replace(/^[^a-z0-9]+|[^a-z0-9]+$/g,'');
export function environmentIdentity(options:{name?:string;host?:string;platform?:NodeJS.Platform;distro?:string}={}):EnvironmentIdentity {
  const platform=options.platform??process.platform;
  const distro=options.distro??(platform==='linux'?process.env.WSL_DISTRO_NAME:undefined);
  const name=options.name??(distro?'wsl':platform==='win32'?'windows':slug(platform));
  if(!validName.test(name)||badName.has(name.toLowerCase()))throw Error('无效的环境名称');
  return {name,platform};
}
async function legacyEnvironmentPath(configDir:string,root:string,readOnly=false):Promise<string|undefined> {
  const config=await resolvedDirectory(path.resolve(configDir)),shared=await resolvedDirectory(path.resolve(root)),rel=path.relative(shared,config);
  if(!rel || (!rel.startsWith('..'+path.sep) && rel!=='..' && !path.isAbsolute(rel))) {
    if(readOnly)return undefined;
    throw Error('本机环境配置不能位于共享根目录内');
  }
  try {const stat=await fs.lstat(path.join(config,'environments'));if(stat.isSymbolicLink()||!stat.isDirectory())throw Error('本机环境配置目录不安全');}
  catch(error) {if(!(error instanceof Error && 'code' in error && error.code==='ENOENT'))throw error;}
  const key=crypto.createHash('sha256').update(process.platform==='win32'?shared.toLowerCase():shared).digest('hex');
  return path.join(config,'environments',key+'.json');
}
async function readLegacyEnvironment(configDir:string,root:string):Promise<string|undefined> {
  const file=await legacyEnvironmentPath(configDir,root,true);if(!file)return undefined;
  try {
    const stat=await fs.lstat(file);if(stat.isSymbolicLink()||!stat.isFile())throw Error('本机环境配置不是普通文件');
    const value:unknown=JSON.parse(await fs.readFile(file,'utf8'));
    if(!value || typeof value!=='object' || !('name' in value) || typeof value.name!=='string')throw Error('本机环境配置无效');
    return environmentIdentity({name:value.name}).name;
  } catch(error) {if(error instanceof Error && 'code' in error && error.code==='ENOENT')return undefined;throw error;}
}
interface LocalMarker {version:1;selections:Record<string,string>;migrated:string[];enabled?:string[]}
const missing=(error:unknown)=>error instanceof Error && 'code' in error && error.code==='ENOENT';
const markerDirectory=(root:string)=>path.join(root,'skill-manager','local');
async function checkDirectory(dir:string) {
  try {const stat=await fs.lstat(dir);if(stat.isSymbolicLink()||!stat.isDirectory())throw Error('本机环境配置目录不安全');}
  catch(error) {if(!missing(error))throw error;}
}
async function readMarker(root:string):Promise<LocalMarker|undefined> {
  const dir=markerDirectory(root);await checkDirectory(path.dirname(dir));await checkDirectory(dir);
  const file=path.join(dir,'environments.json');
  try {
    const stat=await fs.lstat(file);if(stat.isSymbolicLink()||!stat.isFile())throw Error('本机环境配置不是普通文件');
    const value:unknown=JSON.parse(await fs.readFile(file,'utf8'));
    if(!value||typeof value!=='object'||Array.isArray(value))throw Error('本机环境配置无效');
    const data=value as LocalMarker;
    if(data.version!==1||!data.selections||typeof data.selections!=='object'||Array.isArray(data.selections)||!Array.isArray(data.migrated)||data.migrated.some(x=>typeof x!=='string')||(data.enabled!==undefined&&(!Array.isArray(data.enabled)||data.enabled.some(x=>typeof x!=='string'))))throw Error('本机环境配置无效');
    for(const [platform,name] of Object.entries(data.selections)){environmentIdentity({name:platform});if(typeof name!=='string')throw Error('本机环境配置无效');environmentIdentity({name});}
    for(const name of [...data.migrated,...(data.enabled??[])])environmentIdentity({name});
    return data;
  } catch(error) {if(missing(error))return undefined;throw error;}
}
async function updateMarker(root:string,change:(data:LocalMarker)=>void) {
  const dir=markerDirectory(root),manager=path.dirname(dir);await checkDirectory(manager);await fs.mkdir(manager,{recursive:true});await checkDirectory(manager);
  await checkDirectory(dir);await fs.mkdir(dir,{recursive:true});await checkDirectory(dir);
  const lock=path.join(dir,'.lock');
  try {await fs.mkdir(lock);}catch(error){if(error instanceof Error&&'code' in error&&error.code==='EEXIST')throw Error('本机环境配置正被其他操作使用');throw error;}
  try {
    const ignore=path.join(dir,'.gitignore');
    try {const stat=await fs.lstat(ignore);if(stat.isSymbolicLink()||!stat.isFile())throw Error('Git 忽略文件不安全');}
    catch(error) {if(!missing(error))throw error;}
    const existing=await fs.readFile(ignore,'utf8').catch(error=>{if(missing(error))return '';throw error;});
    const rules=['/environments.json','/.env-*','/.lock/','/.gitignore'].join('\n')+'\n';
    if(!existing.endsWith(rules))await fs.appendFile(ignore,(existing&&!existing.endsWith('\n')?'\n':'')+rules);
    const data=await readMarker(root)??{version:1,selections:{},migrated:[]};change(data);
    const file=path.join(dir,'environments.json'),temp=path.join(dir,'.env-'+crypto.randomUUID());
    try {await fs.writeFile(temp,JSON.stringify(data)+'\n',{flag:'wx',mode:0o600});await fs.rename(temp,file);}
    finally {await fs.rm(temp,{force:true});}
  } finally {await fs.rmdir(lock);}
}
export async function readLocalEnvironment(configDir:string,root:string,migrate=true):Promise<string|undefined> {
  const platform=environmentIdentity().name,data=await readMarker(root);
  if(data?.migrated.includes(platform))return data.selections[platform];
  const old=await readLegacyEnvironment(configDir,root);
  if(old===undefined)return data?.selections[platform];
  if(!migrate)return data?.selections[platform]??old;
  await updateMarker(root,current=>{if(!current.migrated.includes(platform)){current.selections[platform]=old;current.migrated.push(platform);}});
  return (await readMarker(root))?.selections[platform];
}
export async function writeLocalEnvironment(configDir:string,root:string,name:string,expected?:{previous:string|undefined;available:string[]|null}) {
  environmentIdentity({name});const platform=environmentIdentity().name;
  const legacy=expected?await readLegacyEnvironment(configDir,root):undefined;
  await updateMarker(root,data=>{
    const previous=data.selections[platform]??(!data.migrated.includes(platform)?legacy:undefined);
    if(expected && (previous!==expected.previous || JSON.stringify(data.enabled??null)!==JSON.stringify(expected.available)))throw Error('本机环境配置已变化，请重新预览');
    data.selections[platform]=name;if(!data.migrated.includes(platform))data.migrated.push(platform);
  });
}
export async function readLocalAvailability(root:string):Promise<string[]|null> {
  return (await readMarker(root))?.enabled??null;
}
export async function writeLocalAvailability(root:string,names:string[],expected:string[]|null,configDir?:string) {
  if(!names.length)throw Error('至少指定一个本机环境');
  for(const name of names)environmentIdentity({name});
  if(new Set(names).size!==names.length)throw Error('本机环境不能重复');
  const platform=environmentIdentity().name,legacy=configDir?await readLegacyEnvironment(configDir,root):undefined;
  await updateMarker(root,data=>{
    if(JSON.stringify(data.enabled??null)!==JSON.stringify(expected))throw Error('本机环境标记已变化，请重新预览');
    if(legacy!==undefined && !data.migrated.includes(platform)){data.selections[platform]??=legacy;data.migrated.push(platform);}
    data.enabled=[...names];
  });
}
export function migrateSystemEnvironments(old:EnvironmentManifest):EnvironmentManifest {
  const result=structuredClone(old), environments:Record<string,EnvironmentState>={};
  for(const state of Object.values(old.environments)) {
    const name=state.identity.platform==='win32'?'windows':state.identity.distro||state.identity.name==='wsl'?'wsl':state.identity.platform==='linux'?'linux':slug(state.identity.platform);
    const dest=environments[name]??={identity:{name,platform:state.identity.platform},targets:{},entries:{},cliMappings:[]};
    for(const [agent,target] of Object.entries(state.targets)) {
      if(dest.targets[agent] && JSON.stringify(dest.targets[agent])!==JSON.stringify(target))throw Error(`环境迁移冲突: ${name}/${agent} 的目标不同`);
      dest.targets[agent]=structuredClone(target);
    }
    for(const [agent,skills] of Object.entries(state.entries))for(const [skill,entry] of Object.entries(skills)) {
      const entries=dest.entries[agent]??={};
      if(entries[skill] && JSON.stringify(entries[skill])!==JSON.stringify(entry))throw Error(`环境迁移冲突: ${name}/${agent}/${skill}`);
      entries[skill]=structuredClone(entry);
    }
    for(const mapping of state.cliMappings??[])if(!dest.cliMappings!.some(item=>JSON.stringify(item)===JSON.stringify(mapping)))dest.cliMappings!.push(structuredClone(mapping));
    for(const [skill,record] of Object.entries(state.maintenance??{})) {
      if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(skill)||badName.has(skill.toLowerCase()))throw Error('维护记录 skill 名称无效');
      dest.maintenance??={};
      if(dest.maintenance[skill] && JSON.stringify(dest.maintenance[skill])!==JSON.stringify(record))throw Error(`环境维护记录迁移冲突: ${name}/${skill}`);
      dest.maintenance[skill]=structuredClone(record);
    }
  }
  result.environments=environments;return result;
}
export function belongsToPlatform(record:TargetRecord,platform:NodeJS.Platform) {
  const values=[record.directory,record.resolved];
  if(platform==='win32')return values.every(v=>/^(?:[a-zA-Z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+)/.test(v));
  return values.every(v=>path.posix.isAbsolute(v) && !v.startsWith('//'));
}
export function migrateEnvironmentManifest(legacy:Manifest,identity:EnvironmentIdentity) {
  if(legacy.version!==1||!legacy.entries||typeof legacy.entries!=='object'||Array.isArray(legacy.entries))throw Error('无法识别旧清单');
  const sources:Record<string,string[]>={},entries:Record<string,Record<string,SkillEntry>>={},unassigned:Record<string,Record<string,SkillEntry>>={},targets:Record<string,TargetRecord>={};
  for(const [agent,skills] of Object.entries(legacy.entries)) {
    const target=legacy.targets?.[agent], belongs=Boolean(target&&belongsToPlatform(target,identity.platform));
    (belongs?entries:unassigned)[agent]=structuredClone(skills);
    if(belongs)targets[agent]=structuredClone(target!);
    for(const [name,entry] of Object.entries(skills)) {
      if(entry.source===null)continue;
      if(!sources[name])sources[name]=[];
      if(!sources[name].includes(entry.source))sources[name].push(entry.source);
    }
  }
  for(const [agent,target] of Object.entries(legacy.targets??{}))if(belongsToPlatform(target,identity.platform))targets[agent]=structuredClone(target);
  const data:EnvironmentManifest={version:2,sources,groups:structuredClone(legacy.groups??{}),environments:{[identity.name]:{identity,targets,entries,...(legacy.cliMappings?{cliMappings:structuredClone(legacy.cliMappings)}:{})}}};
  const foreignTargets=Object.fromEntries(Object.entries(legacy.targets??{}).filter(([,target])=>!belongsToPlatform(target,identity.platform)));
  if(Object.keys(unassigned).length || Object.keys(foreignTargets).length)data.unassigned={entries:unassigned,targets:structuredClone(foreignTargets)};
  return {data,assignedAgents:Object.keys(entries).sort(),unassignedAgents:Object.keys(unassigned).sort()};
}

import path from 'node:path';
import * as fs from 'node:fs/promises';
import crypto from 'node:crypto';
import {resolvedDirectory} from './targets.mjs';
import type {Manifest, TargetRecord, SkillEntry, SharedGroup, CliMapping} from './types.mjs';

export interface EnvironmentIdentity {name:string; host?:string; platform:NodeJS.Platform; distro?:string}
export interface EnvironmentState {identity:EnvironmentIdentity; targets:Record<string,TargetRecord>; entries:Record<string,Record<string,SkillEntry>>; cliMappings?:CliMapping[]}
export interface EnvironmentManifest {
  version:2;
  sources:Record<string,string[]>;
  groups:Record<string,SharedGroup>;
  environments:Record<string,EnvironmentState>;
  // Unassigned legacy entries remain available for explicit recovery/import.
  unassigned?:{entries:Record<string,Record<string,SkillEntry>>;targets:Record<string,TargetRecord>};
  abandoned?:Array<{environment:string;agent:string;target?:TargetRecord;entries:Record<string,SkillEntry>}>;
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
  return versions.slice(2).filter(([key,group])=>!group.preserve && !referenced.has(key) && !directories.has(group.directory.toLowerCase())).map(([key])=>key);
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
async function localEnvironmentPath(configDir:string,root:string,readOnly=false):Promise<string|undefined> {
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
export async function readLocalEnvironment(configDir:string,root:string):Promise<string|undefined> {
  const file=await localEnvironmentPath(configDir,root,true);if(!file)return undefined;
  try {
    const stat=await fs.lstat(file);if(stat.isSymbolicLink()||!stat.isFile())throw Error('本机环境配置不是普通文件');
    const value:unknown=JSON.parse(await fs.readFile(file,'utf8'));
    if(!value || typeof value!=='object' || !('name' in value) || typeof value.name!=='string')throw Error('本机环境配置无效');
    return environmentIdentity({name:value.name}).name;
  } catch(error) {if(error instanceof Error && 'code' in error && error.code==='ENOENT')return undefined;throw error;}
}
export async function writeLocalEnvironment(configDir:string,root:string,name:string) {
  environmentIdentity({name});const file=await localEnvironmentPath(configDir,root);if(!file)throw Error('本机环境配置路径无效');const dir=path.dirname(file);
  await fs.mkdir(dir,{recursive:true});
  if(await localEnvironmentPath(configDir,root)!==file || (await fs.lstat(dir)).isSymbolicLink())throw Error('本机环境配置目录不安全');
  try {const stat=await fs.lstat(file);if(stat.isSymbolicLink()||!stat.isFile())throw Error('本机环境配置不是普通文件');}
  catch(error) {if(!(error instanceof Error && 'code' in error && error.code==='ENOENT'))throw error;}
  const temp=path.join(dir,'.env-'+crypto.randomUUID());
  try {await fs.writeFile(temp,JSON.stringify({name})+'\n',{flag:'wx',mode:0o600});await fs.rename(temp,file);}
  finally {await fs.rm(temp,{force:true});}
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

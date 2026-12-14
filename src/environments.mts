import os from 'node:os';
import path from 'node:path';
import type {Manifest, TargetRecord, SkillEntry, SharedGroup, CliMapping} from './types.mjs';

export interface EnvironmentIdentity {name:string; host:string; platform:NodeJS.Platform; distro?:string}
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
const validName=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const badName=new Set(['constructor','prototype','__proto__']);
const slug=(v:string)=>v.trim().toLowerCase().replace(/[^a-z0-9._-]+/g,'-').replace(/^[^a-z0-9]+|[^a-z0-9]+$/g,'');
export function environmentIdentity(options:{name?:string;host?:string;platform?:NodeJS.Platform;distro?:string}={}):EnvironmentIdentity {
  const platform=options.platform??process.platform,host=(options.host??os.hostname()).trim();
  const distro=options.distro??(platform==='linux'?process.env.WSL_DISTRO_NAME:undefined);
  if(!host)throw Error('无法确定主机名，请显式指定环境名称');
  const prefix=slug(host),suffix=distro?'wsl-'+slug(distro):platform==='win32'?'windows':slug(platform);
  const name=options.name??`${prefix}-${suffix}`;
  if(!validName.test(name)||badName.has(name.toLowerCase()))throw Error('无效的环境名称');
  return {name,host,platform,...(distro?{distro}:{})};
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

import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

export interface PluginVersionStatus {
  status:'match'|'mismatch'|'unknown';
  plugin?:string;
  pluginVersion?:string;
  skillVersion?:string;
  basis?:'tracking-ref';
  enabled?:boolean;
}

type SkillSource = {source:string|null;ref:string|null};
function object(value:unknown):value is Record<string,unknown> {return typeof value==='object' && value!==null && !Array.isArray(value);}
function repository(value:unknown):string|null {
  if(object(value))value=value.url;
  if(typeof value!=='string')return null;
  const match=value.trim().match(/^(?:https?:\/\/github\.com\/|git@github\.com:)?([a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+?)(?:\.git)?\/?$/i);
  return match ? match[1].toLowerCase() : null;
}
function version(value:unknown):string|null {
  if(typeof value!=='string')return null;
  const match=value.match(/^v?(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)$/);
  return match?.[1]??null;
}
async function codexInstalledPlugins():Promise<unknown> {
  const exec=promisify(execFile),windows=process.platform==='win32';
  const command=windows ? (process.env.ComSpec??'cmd.exe') : 'codex';
  const args=windows ? ['/d','/s','/c','codex.cmd plugin list --json'] : ['plugin','list','--json'];
  const result=await exec(command,args,{timeout:5000,maxBuffer:1024*1024,windowsHide:true});
  return JSON.parse(result.stdout);
}
async function skillInPlugin(base:string,name:string):Promise<boolean> {
  const realBase=await fs.realpath(base),skill=await fs.realpath(path.join(realBase,'skills',name,'SKILL.md'));
  const relative=path.relative(realBase,skill);
  return Boolean(relative && relative!=='..' && !relative.startsWith('..'+path.sep) && !path.isAbsolute(relative) && (await fs.stat(skill)).isFile());
}
export function createPluginVersionReader(home=os.homedir()) {
  let cached:Promise<unknown>|undefined;
  return (agent:string,name:string,entry:SkillSource)=>pluginVersionStatus(agent,name,entry,home,()=>cached??=codexInstalledPlugins());
}
export async function pluginVersionStatus(agent:string,name:string,entry:SkillSource,home=os.homedir(),loadCodex:()=>Promise<unknown>=codexInstalledPlugins):Promise<PluginVersionStatus> {
  const unknown:PluginVersionStatus={status:'unknown'},source=repository(entry.source),skillVersion=version(entry.ref);
  if(!['claude','codex'].includes(agent) || !source || !skillVersion || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name))return unknown;
  if(agent==='codex')try {
    const doc=await loadCodex();if(!object(doc) || !Array.isArray(doc.installed))return unknown;
    const matches:Array<{plugin:string;pluginVersion:string;enabled?:boolean}>=[];
    for(const item of doc.installed) {
      if(!object(item) || item.installed!==true || typeof item.name!=='string' || typeof item.marketplaceName!=='string' || typeof item.version!=='string' || !object(item.source))continue;
      if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(item.name) || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(item.marketplaceName) || !/^[a-zA-Z0-9][a-zA-Z0-9.+_-]*$/.test(item.version))continue;
      const pluginVersion=version(item.version);if(!pluginVersion || repository(item.source.url)!==source)continue;
      try {
        const codexHome=home===os.homedir() && process.env.CODEX_HOME ? path.resolve(process.env.CODEX_HOME) : path.join(home,'.codex');
        const base=path.join(codexHome,'plugins','cache',item.marketplaceName,item.name,item.version);
        if(!await skillInPlugin(base,name))continue;
        matches.push({plugin:item.name+'@'+item.marketplaceName,pluginVersion,...(typeof item.enabled==='boolean'?{enabled:item.enabled}:{})});
      } catch { /* An inaccessible or unidentifiable plugin is unknown. */ }
    }
    if(matches.length!==1)return unknown;
    const result=matches[0];return {...result,skillVersion,basis:'tracking-ref',status:result.pluginVersion===skillVersion?'match':'mismatch'};
  } catch {return unknown;}
  try {
    const claudeHome=home===os.homedir() && process.env.CLAUDE_CONFIG_DIR ? path.resolve(process.env.CLAUDE_CONFIG_DIR) : path.join(home,'.claude');
    const doc:unknown=JSON.parse(await fs.readFile(path.join(claudeHome,'plugins','installed_plugins.json'),'utf8'));
    if(!object(doc) || !object(doc.plugins))return unknown;
    const matches:Array<{plugin:string;pluginVersion:string}>=[];
    for(const [plugin,records] of Object.entries(doc.plugins)) {
      if(!Array.isArray(records))continue;
      for(const item of records) {
        if(!object(item) || typeof item.installPath!=='string' || !path.isAbsolute(item.installPath))continue;
        const pluginVersion=version(item.version);if(!pluginVersion)continue;
        try {
          const metadata:unknown=JSON.parse(await fs.readFile(path.join(item.installPath,'.claude-plugin','plugin.json'),'utf8'));
          if(!object(metadata) || repository(metadata.repository)!==source)continue;
          if(!await skillInPlugin(item.installPath,name))continue;
          matches.push({plugin,pluginVersion});
        } catch { /* An inaccessible or unidentifiable plugin is unknown. */ }
      }
    }
    if(matches.length!==1)return unknown;
    const result=matches[0];return {...result,skillVersion,basis:'tracking-ref',status:result.pluginVersion===skillVersion?'match':'mismatch'};
  } catch {return unknown;}
}

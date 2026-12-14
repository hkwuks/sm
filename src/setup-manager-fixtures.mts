import * as fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const exec=promisify(execFile);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const temp=path.join(root,'.tmp');
const npmCli=process.env.npm_execpath;
if(!npmCli)throw Error('Run with npm run setup:manager-tests');
if(!['win32','linux'].includes(process.platform) || process.arch!=='x64')throw Error('Manager fixture setup supports the CI Windows/Linux x64 runners');
await fs.mkdir(temp,{recursive:true});
const tempStat=await fs.lstat(temp);
if(tempStat.isSymbolicLink() || await fs.realpath(temp)!==temp)throw Error('Unsafe project temporary directory');
const inside=(base:string,value:string)=>{const rel=path.relative(base,path.resolve(value));if(!rel || path.isAbsolute(rel) || rel==='..' || rel.startsWith('..'+path.sep))throw Error('Refusing manager fixture outside project temporary directory');};
async function guarded(base:string,target:string) {
  inside(base,target);
  const physicalBase=await fs.realpath(base);
  let cursor=path.resolve(target);
  while(true) {
    try {
      const physical=await fs.realpath(cursor),projected=path.resolve(physical,path.relative(cursor,path.resolve(target)));
      inside(physicalBase,projected);return;
    } catch(error) {
      if(!(error && typeof error==='object' && 'code' in error && ['ENOENT','ENOTDIR'].includes(String(error.code))))throw error;
      const parent=path.dirname(cursor);if(parent===cursor)throw Error('Cannot verify fixture path');cursor=parent;
    }
  }
}
const run=async(command:string,args:string[],env:NodeJS.ProcessEnv)=>{
  const result=await exec(command,args,{cwd:root,env,windowsHide:true,timeout:180000,maxBuffer:4*1024*1024});return result.stdout.trim();
};
function childEnv(extra:NodeJS.ProcessEnv,bin?:string) {
  const env:NodeJS.ProcessEnv={...process.env,...extra,TEMP:temp,TMP:temp};
  for(const key of Object.keys(env))if(key.toLowerCase()==='path')delete env[key];
  env.PATH=[...(bin?[bin]:[]),process.env.PATH??''].join(path.delimiter);
  return env;
}
const tools=path.join(temp,'manager-tools');await fs.mkdir(tools,{recursive:true});inside(temp,await fs.realpath(tools));
const npm=(args:string[],env:NodeJS.ProcessEnv)=>run(process.execPath,[npmCli,...args],env);
const setupEnv=childEnv({npm_config_cache:path.join(temp,'manager-tools-cache'),npm_config_userconfig:path.join(temp,'manager-empty-npmrc')});
const bunPackage='@oven/bun-'+(process.platform==='win32'?'windows':'linux')+'-x64@1.4.5';
await npm(['install','--prefix',tools,'--no-global','--no-save','--ignore-scripts','--no-audit','--no-fund','yarn@1.22.22','pnpm@12.16.1',bunPackage],setupEnv);
const yarn=path.join(tools,'node_modules','yarn','bin','yarn.js');
const pnpmDir=path.join(tools,'node_modules','pnpm');
await run(process.execPath,[path.join(pnpmDir,'install.js')],setupEnv);
const pnpm=path.join(pnpmDir,process.platform==='win32'?'pnpm.exe':'pnpm');
const bun=path.join(tools,'node_modules','@oven',bunPackage.slice(6,bunPackage.lastIndexOf('@')),'bin',process.platform==='win32'?'bun.exe':'bun');
const result:Record<string,string>={SM_TEST_YARN_TOOLS:path.join(tools,'node_modules','.bin'),SM_TEST_BUN_TOOLS:path.dirname(bun),SM_TEST_PNPM_TOOLS:pnpmDir};
for(const [manager,kind,packageSpec] of [
  ['yarn','normal','cowsay@1.5.0'],['yarn','scoped','@hkwuks/sm@0.0.7'],
  ['bun','normal','cowsay@1.5.0'],['bun','scoped','@hkwuks/sm@0.0.7'],
  ['npm','scoped','@hkwuks/sm@0.0.7'],['pnpm','scoped','@hkwuks/sm@0.0.7'],
] as const) {
  const base=path.join(temp,manager+(kind==='scoped'?'-scoped':'')+'-fixture');
  await fs.mkdir(base,{recursive:true});inside(temp,await fs.realpath(base));
  const userconfig=path.join(base,'empty-npmrc'),cache=path.join(base,'cache');
  let env:NodeJS.ProcessEnv;
  if(manager==='yarn') {
    const prefix=path.join(base,'prefix'),global=path.join(base,'global');
    env=childEnv({npm_config_prefix:prefix,npm_config_global_folder:global,npm_config_userconfig:userconfig,npm_config_registry:'https://registry.npmjs.org/',YARN_CACHE_FOLDER:cache});
    await guarded(base,await run(process.execPath,[yarn,'global','bin'],env));
    await guarded(base,await run(process.execPath,[yarn,'global','dir'],env));
    await run(process.execPath,[yarn,'global','add',packageSpec,'--non-interactive','--ignore-scripts'],env);
    result[kind==='scoped'?'SM_TEST_YARN_SCOPED_ROOT':'SM_TEST_YARN_ROOT']=base;
  } else if(manager==='bun') {
    const bin=path.join(base,'bin'),global=path.join(base,'global');
    env=childEnv({BUN_INSTALL_GLOBAL_DIR:global,BUN_INSTALL_BIN:bin,BUN_INSTALL_CACHE_DIR:cache,BUN_CONFIG_REGISTRY:'https://registry.npmjs.org/',NPM_CONFIG_USERCONFIG:userconfig,XDG_CONFIG_HOME:base},bin);
    await guarded(base,await run(bun,['pm','bin','--global'],env));
    const line=(await run(bun,['pm','ls','--global'],env)).split(/\r?\n/)[0];
    const actual=line.match(/^(.*) node_modules \(\d+ installed\)$/)?.[1];if(!actual)throw Error('Cannot verify Bun global directory');await guarded(base,actual);
    await run(bun,['add','--global',packageSpec,'--ignore-scripts'],env);
    result[kind==='scoped'?'SM_TEST_BUN_SCOPED_ROOT':'SM_TEST_BUN_ROOT']=base;
  } else if(manager==='npm') {
    const prefix=path.join(base,'prefix');
    env=childEnv({npm_config_prefix:prefix,npm_config_cache:cache,npm_config_userconfig:userconfig,npm_config_registry:'https://registry.npmjs.org/'});
    await guarded(base,await npm(['prefix','--global'],env));await guarded(base,await npm(['root','--global'],env));
    await npm(['install','--global',packageSpec,'--ignore-scripts','--no-audit','--no-fund'],env);
    result.SM_TEST_NPM_SCOPED_ROOT=base;
  } else {
    const bin=path.join(base,'bin'),global=path.join(base,'global');await fs.mkdir(bin,{recursive:true});
    env=childEnv({PNPM_HOME:bin,PNPM_CONFIG_GLOBAL_DIR:global,PNPM_CONFIG_GLOBAL_BIN_DIR:bin,PNPM_CONFIG_STORE_DIR:path.join(base,'store'),npm_config_userconfig:userconfig,npm_config_registry:'https://registry.npmjs.org/'},bin);
    await guarded(base,await run(pnpm,['bin','--global'],env));await guarded(base,await run(pnpm,['config','get','global-dir'],env));
    await run(pnpm,['add','--global',packageSpec,'--ignore-scripts'],env);
    result.SM_TEST_PNPM_SCOPED_ROOT=base;
  }
  console.log('Prepared isolated '+manager+' '+kind+' fixture');
}
await fs.writeFile(path.join(temp,'manager-env.json'),JSON.stringify(result,null,2)+'\n');

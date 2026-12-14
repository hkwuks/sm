import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { constants } from 'node:fs';
import { promisify } from 'node:util';

export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun';
export interface CliInstallation {
  manager: PackageManager;
  command: string;
  packageName: string;
  bin: string;
  version: string;
  binPath: string;
  binDirectory: string;
  packageDirectory: string;
  registry: string;
}
export interface CliRelease {version:string; integrity:string; binPath:string}
export interface CliPackageOps {
  locate(packageName:string,bin:string):Promise<CliInstallation>;
  release(installation:CliInstallation,version:string):Promise<CliRelease>;
  version(installation:CliInstallation):Promise<string>;
  install(installation:CliInstallation,release:CliRelease):Promise<void>;
}

const execute = promisify(execFile);
const windows = process.platform === 'win32';
const executableName = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const packageNamePattern = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const exactVersion = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

export function validatePackageBinding(packageName:string,bin:string,version?:string) {
  if (!packageNamePattern.test(packageName) || !executableName.test(bin) || (version !== undefined && !exactVersion.test(version))) {
    throw Error('npm 包名、bin 或确切版本无效');
  }
}

export function comparePackageVersions(a:string,b:string) {
  const left=a.match(exactVersion), right=b.match(exactVersion);
  if (!left || !right) throw Error('无法比较非确切 npm 版本');
  for (let index=1;index<=3;index++) {
    if (BigInt(left[index]) !== BigInt(right[index])) return BigInt(left[index]) > BigInt(right[index]) ? 1 : -1;
  }
  if (!left[4] || !right[4]) return Number(!left[4])-Number(!right[4]);
  const lhs=left[4].split('.'), rhs=right[4].split('.');
  for (let index=0;index<Math.min(lhs.length,rhs.length);index++) {
    if (lhs[index] === rhs[index]) continue;
    const lNumeric=/^\d+$/.test(lhs[index]), rNumeric=/^\d+$/.test(rhs[index]);
    if (lNumeric && rNumeric) return BigInt(lhs[index]) > BigInt(rhs[index]) ? 1 : -1;
    if (lNumeric !== rNumeric) return lNumeric ? -1 : 1;
    return lhs[index] > rhs[index] ? 1 : -1;
  }
  return lhs.length-rhs.length;
}

function record(value:unknown):Record<string,unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('包管理器返回的数据格式无效');
  return value as Record<string,unknown>;
}

function declaredBin(metadata:Record<string,unknown>,packageName:string,bin:string) {
  const value=metadata.bin;
  const declared=typeof value === 'string' && packageName.split('/').at(-1) === bin ? value : record(value)[bin];
  if (typeof declared !== 'string' || !declared || path.isAbsolute(declared) || declared.includes('\\')) throw Error('包未声明可验证的 bin: '+bin);
  const relative=path.posix.normalize(declared);
  if (relative === '.' || relative === '..' || relative.startsWith('../')) throw Error('包的 bin 路径超出包目录');
  return relative;
}

function comparable(input:string) {
  return windows ? path.toNamespacedPath(path.resolve(input)).toLowerCase() : path.resolve(input);
}
export const sameInstallation = (a:CliInstallation,b:CliInstallation) => a.manager === b.manager &&
  a.packageName === b.packageName && a.bin === b.bin && a.registry === b.registry &&
  comparable(a.command) === comparable(b.command) && comparable(a.binPath) === comparable(b.binPath) &&
  comparable(a.binDirectory) === comparable(b.binDirectory);

export async function run(command:string,args:string[],timeout=20000) {
  if (windows && /\.(cmd|bat)$/i.test(command)) {
    // Pass argument data to a fixed script. Never interpolate into PowerShell source.
    const script="[Console]::OutputEncoding=[Text.Encoding]::UTF8; $request=ConvertFrom-Json $env:SM_PACKAGE_COMMAND; $params=@($request.args | ForEach-Object { [string]$_ }); & $request.command @params; exit $LASTEXITCODE";
    const result=await execute('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',script],{
      env:{...process.env,SM_PACKAGE_COMMAND:JSON.stringify({command,args})},windowsHide:true,timeout,maxBuffer:4*1024*1024,
    });
    return result.stdout.trim();
  }
  return (await execute(command,args,{windowsHide:true,timeout,maxBuffer:4*1024*1024})).stdout.trim();
}

export async function findExecutable(name:string) {
  const names=windows ? (process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';')
    .filter(ext=>/^\.(com|exe|bat|cmd)$/i.test(ext)).map(ext=>name+ext) : [name];
  for (const entry of (process.env.PATH ?? '').split(path.delimiter)) {
    const directory=entry.replace(/^"|"$/g,'');
    if (!path.isAbsolute(directory)) continue;
    for (const variant of names) {
      const file=path.join(directory,variant);
      try {
        const stat=await fs.stat(file);
        if (!stat.isFile()) continue;
        if (!windows) await fs.access(file,constants.X_OK);
        return file;
      } catch (error) {
        if (error && typeof error === 'object' && 'code' in error && ['ENOENT','ENOTDIR','EACCES'].includes(String(error.code))) continue;
        throw error;
      }
    }
  }
  return null;
}

async function pointsTo(executable:string,expected:string,visited=new Set<string>()) {
  const key=comparable(executable);
  if (visited.has(key) || visited.size >= 4) return false;
  visited.add(key);
  const canonical=await fs.realpath(expected);
  if (comparable(await fs.realpath(executable)) === comparable(canonical)) return true;
  if (windows && !/\.(cmd|bat)$/i.test(executable)) return false;
  if ((await fs.stat(executable)).size > 32768) return false;
  const basedir=path.dirname(executable);
  const shim=await fs.readFile(executable,'utf8');
  for (const [,token] of shim.matchAll(/"([^"\r\n]+)"/g)) {
    const candidate=windows ? token.replace(/%~dp0|%dp0%/ig,basedir+path.sep) : token.replace(/\$\{basedir(?:_abs)?\}|\$basedir(?:_abs)?(?![\w])/g,basedir);
    if (!path.isAbsolute(candidate)) continue;
    try {
      if (comparable(await fs.realpath(candidate)) === comparable(canonical)) return true;
      if (windows && /\.(?:cmd|bat)$/i.test(candidate) && path.basename(candidate).toLowerCase()===path.basename(executable).toLowerCase() && /^\s*@?\"%~dp0[^\"\r\n]+\"\s+%\*\s*$/i.test(shim) && await pointsTo(candidate,expected,visited)) return true;
    }
    catch (error) {
      if (!error || typeof error !== 'object' || !('code' in error) || !['ENOENT','ENOTDIR'].includes(String(error.code))) throw error;
    }
  }
  return false;
}

export async function bunShimTarget(executable:string):Promise<string|null> {
  if (!windows || !/\.exe$/i.test(executable)) return null;
  const metadata=executable.replace(/\.exe$/i,'.bunx');
  const info=await fs.lstat(metadata);
  if (info.isSymbolicLink() || !info.isFile() || info.size<6 || info.size>32768) return null;
  const bytes=await fs.readFile(metadata), flags=bytes.readUInt16LE(bytes.length-2);
  if ((flags >>> 3)!==5478) return null;
  const hasShebang=(flags&4)!==0;
  const length=hasShebang && bytes.length>=14 ? bytes.readUInt32LE(bytes.length-10) : bytes.length-6;
  const argsLength=hasShebang && bytes.length>=14 ? bytes.readUInt32LE(bytes.length-6) : 0;
  if(length%2 || length+argsLength+(hasShebang?14:6)!==bytes.length || bytes.readUInt16LE(length)!==0x22 || bytes.readUInt16LE(length+2)!==0) return null;
  const relative=bytes.subarray(0,length).toString('utf16le');
  if(!relative || path.isAbsolute(relative) || relative.includes('\0')) return null;
  try {return await fs.realpath(path.resolve(path.dirname(executable),'..',relative));}
  catch(error){if(error && typeof error==='object' && 'code' in error && ['ENOENT','ENOTDIR'].includes(String(error.code)))return null;throw error;}
}
async function bunPointsTo(executable:string,expected:string) {
  if (!windows) return pointsTo(executable,expected);
  const target=await bunShimTarget(executable);
  return target!==null && comparable(target)===comparable(await fs.realpath(expected));
}

async function packageDirectory(manager:PackageManager,command:string,packageName:string) {
  if (manager === 'bun') {
    const output=await run(command,['pm','ls','--global']);
    const root=output.split(/\r?\n/)[0].match(/^(.*) node_modules \(\d+ installed\)$/)?.[1];
    if (!root || !path.isAbsolute(root)) throw Error('Bun 未报告可验证的全局目录');
    const directory=path.join(root,'node_modules',packageName);
    if ((await fs.lstat(directory)).isSymbolicLink()) throw Error('Bun 链接的开发包不能联动升级');
    return directory;
  }
  if (manager === 'yarn') {
    const root=await run(command,['global','dir']);
    if (!path.isAbsolute(root)) throw Error('Yarn 全局目录无效');
    const directory=path.join(root,'node_modules',packageName);
    if ((await fs.lstat(directory)).isSymbolicLink()) throw Error('Yarn 链接的开发包不能联动升级');
    return directory;
  }
  if (manager === 'npm') {
    const root=await run(command,['root','--global']);
    if (!path.isAbsolute(root)) throw Error('npm 全局目录无效');
    const directory=path.join(root,packageName);
    if ((await fs.lstat(directory)).isSymbolicLink()) throw Error('npm 链接的开发包不能联动升级');
    return directory;
  }
  const projects:unknown=JSON.parse(await run(command,['list','--global','--depth','0','--json',packageName]));
  if (!Array.isArray(projects)) throw Error('pnpm 全局包列表无效');
  const directories=projects.flatMap(project=>{
    const dependencies=record(project).dependencies;
    if (!dependencies || !Object.hasOwn(record(dependencies),packageName)) return [];
    const item=record(record(dependencies)[packageName]);
    return typeof item.path === 'string' && path.isAbsolute(item.path) ? [item.path] : [];
  });
  if (directories.length !== 1) throw Error('pnpm 找不到唯一的全局包');
  return directories[0];
}

export function installArguments(installation:CliInstallation,version:string) {
  validatePackageBinding(installation.packageName,installation.bin,version);
  const target=installation.packageName+'@'+version;
  return installation.manager === 'yarn' ? ['global','add',target] : [installation.manager === 'npm' ? 'install' : 'add','--global',target];
}

async function registryFor(command:string,packageName:string,manager:PackageManager) {
  if(manager==='bun') {
    const envRegistry=process.env.BUN_CONFIG_REGISTRY ?? process.env.NPM_CONFIG_REGISTRY;
    const home=os.homedir(), xdg=process.env.XDG_CONFIG_HOME;
    let defaultNpmrc=path.join(home,'.npmrc');
    if(xdg && path.isAbsolute(xdg)) {
      const xdgNpmrc=path.join(xdg,'.npmrc');
      try {await fs.access(xdgNpmrc);defaultNpmrc=xdgNpmrc;} catch(error) {if(!(error && typeof error==='object' && 'code' in error && error.code==='ENOENT'))throw error;}
    }
    const rawNpmrc=process.env.NPM_CONFIG_USERCONFIG ?? defaultNpmrc;
    const userNpmrc=/^~[\\/]/.test(rawNpmrc) ? path.join(home,rawNpmrc.slice(2)) : path.resolve(rawNpmrc);
    const bunfig=xdg && path.isAbsolute(xdg) ? path.join(xdg,'.bunfig.toml') : path.join(home,'.bunfig.toml');
    let project=process.cwd();
    while(true) {
      try {await fs.access(path.join(project,'package.json'));break;} catch(error) {
        if(!(error && typeof error==='object' && 'code' in error && ['ENOENT','ENOTDIR'].includes(String(error.code))))throw error;
        const parent=path.dirname(project);if(parent===project)break;project=parent;
      }
    }
    const read=async(file:string)=>{
      try {const info=await fs.stat(file);if(info.size>1024*1024)throw Error('Bun 配置文件过大');return await fs.readFile(file,'utf8');}
      catch(error){if(error && typeof error==='object' && 'code' in error && error.code==='ENOENT')return '';throw error;}
    };
    const configs=await Promise.all([read(path.resolve(userNpmrc)),read(path.join(project,'.npmrc')),read(bunfig),read(path.join(project,'bunfig.toml'))]);
    const scope=packageName.startsWith('@') ? packageName.split('/')[0] : null;
    const normalize=(input:string)=>{
      if(input.includes('$'))throw Error('Bun registry 包含未核实的环境变量');
      let value=input.trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))value=value.slice(1,-1);
      let url:URL;try{url=new URL(value);}catch{throw Error('Bun registry 地址无效');}
      if (!['https:','http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw Error('Bun registry 地址不可核对');
      return url.href;
    };
    let defaultRegistry:string|undefined,scopeRegistry:string|undefined;
    for(const config of configs.slice(0,2))for(const line of config.split(/\r?\n/)) {
      const trimmed=line.trim();if(!trimmed || /^[#;]/.test(trimmed))continue;
      const equal=trimmed.indexOf('=');if(equal<0)continue;
      const key=trimmed.slice(0,equal).trim().replace(/^['"]|['"]$/g,'').toLowerCase();
      if(key!=='registry' && (!scope || key!==(scope+':registry').toLowerCase()))continue;
      let value=trimmed.slice(equal+1).trim();
      if(!value.startsWith('\"') && !value.startsWith("'")) {
        if(value.includes('\\'))throw Error('Bun registry 转义配置无法安全解析');
        value=value.split(/[;#]/,1)[0].trim();
      }
      if(key==='registry')defaultRegistry=value ? normalize(value) : undefined;
      else scopeRegistry=value ? normalize(value) : undefined;
    }
    const script="const [file,scope]=process.argv.slice(1);const x=Bun.TOML.parse(await Bun.file(file).text());const i=x.install||{};const pick=v=>{if(v===undefined||v===null||v==='')return null;const u=typeof v==='string'?v:v&&typeof v==='object'?v.url:null;if(typeof u!=='string'||u.includes('$'))return {bad:true};try{const p=new URL(u);if(!['http:','https:'].includes(p.protocol)||p.search||p.hash)return {bad:true};p.username='';p.password='';return {url:p.href};}catch{return {bad:true};}};const m=i.scopes||{};console.log(JSON.stringify({base:pick(i.registry),scoped:scope?pick(m[scope]??m[scope.slice(1)]):null}));";
    for(const [index,file] of [bunfig,path.join(project,'bunfig.toml')].entries()) {
      if(!configs[index+2])continue;
      let parsed:Record<string,unknown>;
      try {parsed=record(JSON.parse(await run(command,['-e',script,file,scope??''])));}catch{throw Error('Bun 配置无法安全解析');}
      for(const [field,target] of [['base','default'],['scoped','scope']] as const) {
        if(parsed[field]===null)continue;
        const entry=record(parsed[field]);
        if(entry.bad===true || typeof entry.url!=='string')throw Error('Bun registry 配置无法安全解析');
        if(target==='default')defaultRegistry=normalize(entry.url);else scopeRegistry=normalize(entry.url);
      }
    }
    const env=envRegistry ? normalize(envRegistry) : undefined;
    if(scopeRegistry && env && scopeRegistry!==env)throw Error('Bun 作用域 registry 与环境配置冲突，无法确认实际归属');
    return scopeRegistry ?? env ?? defaultRegistry ?? 'https://registry.npmjs.org/';
  }
  const scope=packageName.startsWith('@') ? packageName.split('/')[0] : undefined;
  const scoped=scope ? await run(command,['config','get',scope+':registry']) : '';
  const registry=new URL(scoped && !['undefined','null'].includes(scoped) ? scoped : await run(command,['config','get','registry']));
  if (!['https:','http:'].includes(registry.protocol) || registry.username || registry.password || registry.search || registry.hash) throw Error('注册表地址不可核对');
  return registry.href;
}

export const globalCliPackages:CliPackageOps = {
  async locate(packageName,bin) {
    validatePackageBinding(packageName,bin);
    const binPath=await findExecutable(bin);
    if (!binPath) throw Error('PATH 中未找到 CLI: '+bin);
    const candidates:CliInstallation[]=[];
    const errors:string[]=[];
    for (const manager of ['npm','pnpm','yarn','bun'] as const) {
      const command=await findExecutable(manager);
      if (!command) continue;
      try {
        if (manager === 'yarn' && !/^1\./.test(await run(command,['--version']))) throw Error('仅支持 Yarn Classic 全局安装');
        const prefix=await run(command,manager === 'npm' ? ['prefix','--global'] : manager === 'yarn' ? ['global','bin'] : manager === 'bun' ? ['pm','bin','--global'] : ['bin','--global']);
        if (!path.isAbsolute(prefix)) continue;
        const binDirectory=manager === 'npm' && !windows ? path.join(prefix,'bin') : prefix;
        if (comparable(path.dirname(binPath)) !== comparable(binDirectory)) continue;
        const directory=await packageDirectory(manager,command,packageName);
        const metadata=record(JSON.parse(await fs.readFile(path.join(directory,'package.json'),'utf8')));
        if (metadata.name !== packageName || typeof metadata.version !== 'string') throw Error('全局包清单与请求的包不符');
        validatePackageBinding(packageName,bin,metadata.version);
        const entry=await fs.realpath(path.join(directory,declaredBin(metadata,packageName,bin)));
        const relative=path.relative(await fs.realpath(directory),entry);
        if (!relative || relative === '..' || relative.startsWith('..'+path.sep) || path.isAbsolute(relative)) throw Error('bin 指向包目录之外');
        if (!await (manager==='bun' ? bunPointsTo(binPath,entry) : pointsTo(binPath,entry))) throw Error('PATH 中的命令没有指向已核对的包');
        const registry=await registryFor(command,packageName,manager);
        candidates.push({manager,command,packageName,bin,version:metadata.version,binPath,binDirectory,registry,packageDirectory:await fs.realpath(directory)});
      } catch (error) { errors.push(manager+': '+(error instanceof Error ? error.message.split(/\r?\n/)[0] : String(error))); }
    }
    if (candidates.length !== 1) throw Error('无法确认 CLI 的唯一全局包归属: '+bin+(errors.length ? ' ('+errors.join(', ')+')' : ''));
    return candidates[0];
  },
  async release(installation,version) {
    const {packageName,bin,command}=installation;
    validatePackageBinding(packageName,bin,version);
    const raw=JSON.parse(await run(command,installation.manager === 'yarn' || installation.manager === 'bun' ? ['info',packageName+'@'+version,'--json'] : ['view',packageName+'@'+version,'name','version','bin','dist.integrity','--json']));
    const result=installation.manager === 'yarn' ? record(record(raw).data) : record(raw);
    const integrity=installation.manager === 'yarn' || installation.manager === 'bun' ? record(result.dist).integrity : result['dist.integrity'];
    if (result.name !== packageName || result.version !== version || typeof integrity !== 'string' || !integrity) {
      throw Error('注册表没有可核对的 '+packageName+'@'+version);
    }
    return {version,binPath:declaredBin(result,packageName,bin),integrity};
  },
  async version(installation) {
    const text=await run(installation.binPath,['--version'],10000);
    const value=text.match(/\b\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\b/)?.[0];
    if (!value) throw Error('CLI 未报告确切版本: '+installation.bin);
    return value;
  },
  async install(installation,release) {
    await run(installation.command,installArguments(installation,release.version),180000);
  },
};

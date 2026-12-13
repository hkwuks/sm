import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { constants } from 'node:fs';
import { promisify } from 'node:util';

export type PackageManager = 'npm' | 'pnpm';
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

async function run(command:string,args:string[],timeout=20000) {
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

async function findExecutable(name:string) {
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

async function pointsTo(executable:string,expected:string) {
  const canonical=await fs.realpath(expected);
  if (comparable(await fs.realpath(executable)) === comparable(canonical)) return true;
  if (windows && !/\.(cmd|bat)$/i.test(executable)) return false;
  if ((await fs.stat(executable)).size > 32768) return false;
  const basedir=path.dirname(executable);
  const shim=await fs.readFile(executable,'utf8');
  for (const [,token] of shim.matchAll(/"([^"\r\n]+)"/g)) {
    const candidate=windows ? token.replace(/%~dp0|%dp0%/ig,basedir+path.sep) : token.replace(/\$\{basedir\}|\$basedir/g,basedir);
    if (!path.isAbsolute(candidate) || path.basename(candidate).toLowerCase() !== path.basename(expected).toLowerCase()) continue;
    try { if (comparable(await fs.realpath(candidate)) === comparable(canonical)) return true; }
    catch (error) {
      if (!error || typeof error !== 'object' || !('code' in error) || !['ENOENT','ENOTDIR'].includes(String(error.code))) throw error;
    }
  }
  return false;
}

async function packageDirectory(manager:PackageManager,command:string,packageName:string) {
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
  return [installation.manager === 'npm' ? 'install' : 'add','--global',installation.packageName+'@'+version];
}

async function registryFor(command:string,packageName:string) {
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
    for (const manager of ['npm','pnpm'] as const) {
      const command=await findExecutable(manager);
      if (!command) continue;
      try {
        const prefix=await run(command,manager === 'npm' ? ['prefix','--global'] : ['bin','--global']);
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
        if (!await pointsTo(binPath,entry)) throw Error('PATH 中的命令没有指向已核对的包');
        const registry=await registryFor(command,packageName);
        candidates.push({manager,command,packageName,bin,version:metadata.version,binPath,binDirectory,registry,packageDirectory:await fs.realpath(directory)});
      } catch (error) { errors.push(manager+': '+(error instanceof Error ? error.message.split(/\r?\n/)[0] : String(error))); }
    }
    if (candidates.length !== 1) throw Error('无法确认 CLI 的唯一全局包归属: '+bin+(errors.length ? ' ('+errors.join(', ')+')' : ''));
    return candidates[0];
  },
  async release(installation,version) {
    const {packageName,bin,command}=installation;
    validatePackageBinding(packageName,bin,version);
    const result=record(JSON.parse(await run(command,['view',packageName+'@'+version,'name','version','bin','dist.integrity','--json'])));
    if (result.name !== packageName || result.version !== version || typeof result['dist.integrity'] !== 'string' || !result['dist.integrity']) {
      throw Error('注册表没有可核对的 '+packageName+'@'+version);
    }
    return {version,binPath:declaredBin(result,packageName,bin),integrity:result['dist.integrity']};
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

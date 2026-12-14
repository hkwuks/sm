import * as fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {bunShimTarget,findExecutable,run as runExecutable} from './cli-packages.mjs';

export interface LarkCliInfo { path:string; binaryPath:string; fingerprint:string; version:string; official:string[] }
const isMissing=(error:unknown)=>error instanceof Error && 'code' in error && ['ENOENT','ENOTDIR'].includes(String(error.code));
const comparable=(file:string)=>process.platform==='win32'?path.resolve(file).toLowerCase():path.resolve(file);
const samePath=(left:string,right:string)=>comparable(left)===comparable(right);
function record(value:unknown):Record<string,unknown> {
  if(!value || typeof value!=='object' || Array.isArray(value))throw Error('Lark CLI 元数据格式无效');
  return value as Record<string,unknown>;
}
async function hashFile(file:string) {
  const hash=crypto.createHash('sha256');
  for await(const chunk of createReadStream(file))hash.update(chunk as Buffer);
  return hash.digest('hex');
}
async function nativeBinary(file:string) {
  const canonical=await fs.realpath(file),stat=await fs.lstat(canonical);
  if(!stat.isFile() || stat.isSymbolicLink())throw Error('Lark CLI 不是普通二进制文件');
  const handle=await fs.open(canonical,'r');
  const header=Buffer.alloc(4);let length:number;
  try {({bytesRead:length}=await handle.read(header,0,4,0));} finally {await handle.close();}
  const valid=process.platform==='win32' ? length>=2 && header[0]===0x4d && header[1]===0x5a
    : process.platform==='linux' ? length===4 && header.equals(Buffer.from([0x7f,0x45,0x4c,0x46]))
    : process.platform==='darwin' ? length===4 && ['feedface','feedfacf','cefaedfe','cffaedfe','cafebabe','bebafeca'].includes(header.toString('hex')) : false;
  if(!valid)throw Error('无法验证 Lark CLI 原生二进制格式');
  return canonical;
}
async function packageBinary(script:string) {
  let directory=path.dirname(script);
  for(let depth=0;depth<8;depth++) {
    const manifest=path.join(directory,'package.json');
    try {
      const info=await fs.lstat(manifest);
      if(info.isSymbolicLink() || !info.isFile() || info.size>1024*1024)throw Error('Lark CLI 包清单不是安全的普通文件');
      const metadata=record(JSON.parse(await fs.readFile(manifest,'utf8')));
      if(metadata.name!=='@larksuite/cli')throw Error('Lark CLI 启动脚本不属于官方包');
      const declared=typeof metadata.bin==='string' ? metadata.bin : record(metadata.bin)['lark-cli'];
      if(typeof declared!=='string' || path.isAbsolute(declared) || declared.includes('\\'))throw Error('Lark CLI 包未声明可验证的入口');
      const root=await fs.realpath(directory),entry=await fs.realpath(path.resolve(directory,declared));
      const relative=path.relative(root,entry);
      if(!relative || relative==='..' || relative.startsWith('..'+path.sep) || path.isAbsolute(relative) || !samePath(entry,script))throw Error('Lark CLI 包入口与启动脚本不一致');
      const binary=await nativeBinary(path.join(root,'bin','lark-cli'+(process.platform==='win32'?'.exe':'')));
      const binaryRelative=path.relative(root,binary);
      if(!binaryRelative || binaryRelative==='..' || binaryRelative.startsWith('..'+path.sep) || path.isAbsolute(binaryRelative))throw Error('Lark CLI 二进制超出包目录');
      return {binary,files:[script,await fs.realpath(manifest),binary]};
    } catch(error) {if(!isMissing(error))throw error;}
    const parent=path.dirname(directory);if(parent===directory)break;directory=parent;
  }
  throw Error('无法核实 Lark CLI 包的实际二进制');
}
async function resolveExecutable(input:string,visited=new Set<string>()):Promise<{binary:string;files:string[]}> {
  const file=await fs.realpath(input),key=comparable(file);
  if(visited.has(key) || visited.size>=8)throw Error('Lark CLI 启动链接循环或层数过多');
  visited.add(key);
  const stat=await fs.lstat(file);if(!stat.isFile())throw Error('Lark CLI 入口不是普通文件');
  if(process.platform==='win32' && /\.(?:cmd|bat)$/i.test(file)) {
    if(stat.size>65536)throw Error('Lark CLI 启动脚本过大');
    const content=await fs.readFile(file,'utf8'),candidates=new Set<string>();
    for(const line of content.split(/\r?\n/)) {
      if(/^\s*@?(?:rem\b|::)/i.test(line))continue;
      const forward=line.match(/^\s*@?"([^"\r\n]+\.(?:cmd|bat|exe))"\s+%\*\s*$/i)?.[1];
      const node=line.match(/(?:^|[\s&])(?:@?node(?:\.exe)?|"[^"\r\n]*[\\/]node\.exe"|"%_prog%")\s+"([^"\r\n]+\.(?:js|cjs|mjs))"\s+%\*\s*$/i)?.[1];
      const token=node ?? forward;if(!token)continue;
      const value=token.replace(/%~dp0|%dp0%/ig,path.dirname(file)+path.sep);
      if(path.isAbsolute(value) && (node || /^lark-cli\.(?:cmd|bat|exe)$/i.test(path.basename(value))))candidates.add(path.resolve(value));
    }
    const matches:Array<{binary:string;files:string[]}>=[];
    for(const candidate of candidates)try {matches.push(await resolveExecutable(candidate,new Set(visited)));}catch(error){if(!isMissing(error))throw error;}
    if(matches.length!==1)throw Error('无法唯一核实 Lark CLI 启动脚本');
    return {binary:matches[0].binary,files:[file,...matches[0].files]};
  }
  if(process.platform==='win32' && /\.exe$/i.test(file)) {
    const sidecar=file.replace(/\.exe$/i,'.bunx');
    let hasSidecar=false;
    try {await fs.lstat(sidecar);hasSidecar=true;}catch(error){if(!isMissing(error))throw error;}
    if(hasSidecar) {
      const target=await bunShimTarget(file);if(!target)throw Error('无法核实 Bun 的 Lark CLI 启动入口');
      const resolved=await resolveExecutable(target,visited);
      return {binary:resolved.binary,files:[file,sidecar,...resolved.files]};
    }
  }
  if(process.platform!=='win32' && stat.size<=65536 && !/\.(?:js|cjs|mjs)$/i.test(file)) {
    const handle=await fs.open(file,'r');const header=Buffer.alloc(2);let length:number;
    try {({bytesRead:length}=await handle.read(header,0,2,0));} finally {await handle.close();}
    if(length===2 && header.toString()==='#!') {
      const content=await fs.readFile(file,'utf8'),candidates=new Set<string>();
      for(const line of content.split(/\r?\n/)) {
        const token=line.match(/^\s*exec\s+(?:node|"\$\{?basedir\}?(?:\/node)")\s+"(\$\{?basedir(?:_abs)?\}?\/[^"\r\n]+\.(?:js|cjs|mjs))"\s+"\$@"\s*$/)?.[1];
        if(!token)continue;
        const target=token.replace(/^\$\{basedir(?:_abs)?\}|^\$basedir(?:_abs)?(?=\/)/,path.dirname(file));
        if(path.isAbsolute(target))candidates.add(path.resolve(target));
      }
      const matches=new Map<string,{binary:string;files:string[]}>();
      for(const candidate of candidates)try {const resolved=await resolveExecutable(candidate,new Set(visited));matches.set(comparable(resolved.binary),resolved);}catch(error){if(!isMissing(error))throw error;}
      if(matches.size!==1)throw Error('无法唯一核实 Lark CLI 启动脚本');
      const resolved=[...matches.values()][0];return {binary:resolved.binary,files:[file,...resolved.files]};
    }
  }
  if(/\.(?:js|cjs|mjs)$/i.test(file))return packageBinary(file);
  const binary=await nativeBinary(file);
  return {binary,files:[binary]};
}
export async function observeLarkCli():Promise<LarkCliInfo> {
  const bin=await findExecutable('lark-cli');if(!bin)throw Error('PATH 中未找到 lark-cli');
  const resolved=await resolveExecutable(bin),files=[];
  for(const file of [...new Set(resolved.files)])files.push({path:file,sha256:await hashFile(file)});
  const fingerprint=crypto.createHash('sha256').update(JSON.stringify({entry:path.resolve(bin),files})).digest('hex');
  const versionText=await runExecutable(resolved.binary,['--version']);
  const version=versionText.match(/(?:^|[^0-9A-Za-z])v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)(?=$|[^0-9A-Za-z.-])/)?.[1];
  if(!version)throw Error('无法确认 lark-cli 版本');
  const result=record(JSON.parse(await runExecutable(resolved.binary,['skills','list','--json'])));
  if(result.ok!==true || !Array.isArray(result.skills))throw Error('无法读取 lark-cli 官方 skill 列表');
  const official=result.skills.map(item=>{const info=record(item);if(typeof info.name!=='string')throw Error('lark-cli skill 列表无效');return info.name;});
  return {path:path.resolve(bin),binaryPath:resolved.binary,fingerprint,version,official};
}

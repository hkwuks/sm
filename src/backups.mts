import * as fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { gzip, gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { spawn } from 'node:child_process';
import type { Manifest, ChangeOptions } from './types.mjs';

const compress=promisify(gzip), decompress=promisify(gunzip);
const hash=(data:Uint8Array)=>crypto.createHash('sha256').update(data).digest('hex');
const uid=()=>crypto.randomUUID();
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const contentShape=(x:BackupIndex)=>({dirs:x.dirs.map(d=>d.path),files:x.files.map(({path,hash,size})=>({path,hash,size}))});
const absent=(e:unknown)=>e instanceof Error && 'code' in e && e.code==='ENOENT';
const exists=async(p:string)=>{try{return await fs.lstat(p)}catch(e){if(absent(e))return null;throw e}};
const indexName='backup-index.json';
interface BackupFile {path:string; hash:string; size:number; mode:number; mtimeMs:number; birthtimeMs:number}
interface BackupDir {path:string; mode:number; mtimeMs:number; birthtimeMs:number}
interface BackupIndex {format:'sm-backup';version:1;rootMode:number;rootMtimeMs:number;rootBirthtimeMs:number;dirs:BackupDir[];files:BackupFile[]}
type FileSource={entry:BackupFile;source?:string;bytes?:Buffer};
interface Capture {index:BackupIndex;sources:FileSource[]}
const manager=(root:string)=>path.join(root,'skill-manager');
const backups=(root:string)=>path.join(manager(root),'backups');
const objects=(root:string)=>path.join(manager(root),'backup-objects');
function safeRelative(value:string) {
  if (!value || value.includes('\\') || value.includes('\0') || path.posix.isAbsolute(value) || path.posix.normalize(value)!==value || value.split('/').some(x=>!x || x==='.' || x==='..' || /[<>:"|?*\x00-\x1f]/.test(x) || /[. ]$/.test(x) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(x))) throw Error('无效的备份内部路径');
  return value;
}
function backupId(id:string) {
  if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(id) || id.endsWith('.') || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(id) || ['constructor','prototype','__proto__'].includes(id)) throw Error('无效的备份名称');
  return id;
}
async function safeDir(dir:string,create=false) {
  const s=await exists(dir);
  if(s && (s.isSymbolicLink() || !s.isDirectory())) throw Error('备份路径不是普通目录: '+dir);
  if(!s && create){await fs.mkdir(dir);const n=await fs.lstat(dir);if(n.isSymbolicLink()||!n.isDirectory())throw Error('备份路径发生变化: '+dir);}
}
async function prepare(root:string) {
  await safeDir(manager(root),true);
  await safeDir(backups(root),true);
  await safeDir(objects(root),true);
}
function fileEntry(name:string,data:Buffer,mode=0o600,mtimeMs=Date.now(),birthtimeMs=mtimeMs):BackupFile {return {path:safeRelative(name),hash:hash(data),size:data.length,mode,mtimeMs,birthtimeMs};}
function sortCapture(c:Capture) {c.index.dirs.sort((a,b)=>a.path.localeCompare(b.path));c.index.files.sort((a,b)=>a.path.localeCompare(b.path));c.sources.sort((a,b)=>a.entry.path.localeCompare(b.entry.path));return c;}
async function captureTree(base:string,prefix=''):Promise<Capture> {
  const rootInfo=await fs.lstat(base);
  const cap:Capture={index:{format:'sm-backup',version:1,rootMode:rootInfo.mode&0o777,rootMtimeMs:rootInfo.mtimeMs,rootBirthtimeMs:rootInfo.birthtimeMs,dirs:[],files:[]},sources:[]};
  async function walk(dir:string,rel:string) {
    const st=await fs.lstat(dir);if(st.isSymbolicLink()||!st.isDirectory())throw Error('备份目录不安全: '+dir);
    if(rel)cap.index.dirs.push({path:safeRelative(rel),mode:st.mode&0o777,mtimeMs:st.mtimeMs,birthtimeMs:st.birthtimeMs});
    for(const child of await fs.readdir(dir,{withFileTypes:true})) {
      const name=rel?rel+'/'+child.name:child.name,full=path.join(dir,child.name), info=await fs.lstat(full);
      if(info.isSymbolicLink())throw Error('拒绝备份目录内的链接: '+full);
      if(info.isDirectory())await walk(full,name);
      else if(info.isFile()){const data=await fs.readFile(full);const entry=fileEntry(name,data,info.mode&0o777,info.mtimeMs,info.birthtimeMs);cap.index.files.push(entry);cap.sources.push({entry,source:full});}
      else throw Error('不支持的备份文件类型: '+full);
    }
  }
  await walk(base,prefix);return sortCapture(cap);
}
function addBytes(cap:Capture,name:string,data:Buffer) {const entry=fileEntry(name,data);cap.index.files.push(entry);cap.sources.push({entry,bytes:data});}
async function verifiedObject(root:string,entry:BackupFile) {
  const file=path.join(objects(root),entry.hash+'.gz'),st=await fs.lstat(file);
  if(st.isSymbolicLink()||!st.isFile())throw Error('备份内容不是普通文件: '+file);
  const data=await decompress(await fs.readFile(file),{maxOutputLength:Math.max(entry.size,1)});
  if(data.length!==entry.size||hash(data)!==entry.hash)throw Error('备份内容校验失败: '+entry.hash);
  return data;
}
async function putObject(root:string,entry:BackupFile,data:Buffer) {
  if(data.length!==entry.size||hash(data)!==entry.hash)throw Error('备份期间源文件发生变化: '+entry.path);
  const file=path.join(objects(root),entry.hash+'.gz');
  if(await exists(file)){await verifiedObject(root,entry);return;}
  const packed=await compress(data),tmp=path.join(objects(root),'.pending-'+uid());
  try {
    await fs.writeFile(tmp,packed,{flag:'wx',mode:0o600});
    try{await fs.link(tmp,file)}catch(e){
      const code=e instanceof Error && 'code' in e ? String(e.code) : '';
      if(code==='EEXIST') { /* Another writer already stored this content. */ }
      else if(['EPERM','ENOTSUP','EOPNOTSUPP','ENOSYS','EXDEV'].includes(code)) {
        try {await fs.copyFile(tmp,file,constants.COPYFILE_EXCL)} catch(copyError) {
          if(!(copyError instanceof Error && 'code' in copyError && copyError.code==='EEXIST'))throw copyError;
        }
      } else throw e;
    }
    await verifiedObject(root,entry);
  } finally {await fs.rm(tmp,{force:true});}
}
async function saveCapture(root:string,dir:string,cap:Capture) {
  await fs.mkdir(dir);
  for(const item of cap.sources){const data=item.bytes??await fs.readFile(item.source!);await putObject(root,item.entry,data);}
  await fs.writeFile(path.join(dir,indexName),JSON.stringify(sortCapture(cap).index,null,2)+'\n',{flag:'wx',mode:0o600});
  await fs.chmod(dir,cap.index.rootMode);
  await fs.utimes(dir,cap.index.rootMtimeMs/1000,cap.index.rootMtimeMs/1000);
}
function validateIndex(value:unknown):BackupIndex {
  if(!value || typeof value!=='object')throw Error('备份索引无效');
  const x=value as BackupIndex;
  if(x.format!=='sm-backup'||x.version!==1||!Number.isInteger(x.rootMode)||x.rootMode<0||x.rootMode>0o777||!Number.isFinite(x.rootMtimeMs)||!Number.isFinite(x.rootBirthtimeMs)||!Array.isArray(x.files)||!Array.isArray(x.dirs))throw Error('备份索引格式无效');
  const seen=new Set<string>();
  for(const d of x.dirs){if(!d || typeof d.path!=='string' || !Number.isInteger(d.mode) || d.mode<0 || d.mode>0o777 || !Number.isFinite(d.mtimeMs) || !Number.isFinite(d.birthtimeMs))throw Error('备份目录记录无效');safeRelative(d.path);const key=process.platform==='win32'?d.path.toLowerCase():d.path;if(seen.has(key))throw Error('备份路径重复');seen.add(key);}
  for(const f of x.files){if(!f||typeof f.path!=='string'||typeof f.hash!=='string'||!/^[a-f0-9]{64}$/.test(f.hash)||!Number.isSafeInteger(f.size)||f.size<0||!Number.isInteger(f.mode)||f.mode<0||f.mode>0o777||!Number.isFinite(f.mtimeMs)||!Number.isFinite(f.birthtimeMs))throw Error('备份文件记录无效');safeRelative(f.path);const key=process.platform==='win32'?f.path.toLowerCase():f.path;if(seen.has(key))throw Error('备份路径重复');seen.add(key);}
  return x;
}
async function readIndex(dir:string):Promise<BackupIndex|null> {
  const file=path.join(dir,indexName),st=await exists(file);if(!st)return null;if(st.isSymbolicLink()||!st.isFile())throw Error('备份索引不安全');
  return validateIndex(JSON.parse(await fs.readFile(file,'utf8')));
}
async function verifyIndex(root:string,index:BackupIndex) {for(const f of index.files)await verifiedObject(root,f);}

// The backup format does not yet represent NTFS alternate streams. Never drop them.
async function namedStreams(roots:string[]):Promise<string[]> {
  if(process.platform!=='win32' || !roots.length)return [];
  const script='[Console]::InputEncoding=[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); $ErrorActionPreference="Stop"; $roots=ConvertFrom-Json ([Console]::In.ReadToEnd()); $found=@(); foreach($root in $roots){$root=[string]$root; $items=@(Get-Item -LiteralPath $root -Force) + @(Get-ChildItem -LiteralPath $root -Recurse -Force); foreach($item in $items){$streams=@(Get-Item -LiteralPath $item.FullName -Stream * -ErrorAction Stop | Where-Object {$_.Stream -ne ":`$DATA"}); if($streams.Count){$found += $root;break}}}; ConvertTo-Json -Compress -InputObject @($found)';
  return new Promise((resolve,reject)=>{
    const child=spawn('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,stdio:['pipe','pipe','pipe']});
    let output='',errors='';
    child.stdout.on('data',(chunk:Buffer)=>{output+=chunk.toString();if(output.length>1024*1024)child.kill();});
    child.stderr.on('data',(chunk:Buffer)=>{errors+=chunk.toString();if(errors.length>16384)child.kill();});
    child.on('error',reject);child.on('close',code=>{if(code!==0)return reject(Error('检查附加数据流失败: '+errors.trim()));try{const parsed:unknown=JSON.parse(output);if(!Array.isArray(parsed)||parsed.some(x=>typeof x!=='string'))throw Error('invalid result');resolve(parsed as string[]);}catch{reject(Error('检查附加数据流的结果无效'));}});
    child.stdin.on('error',reject);child.stdin.end(JSON.stringify(roots));
  });
}

async function restoreWindowsBirthtimes(stage:string,index:BackupIndex) {
  if(process.platform!=='win32')return;
  const entries=[...index.files.map(f=>({path:path.join(stage,...f.path.split('/')),birthtimeMs:f.birthtimeMs,dir:false})),
    ...[...index.dirs].reverse().map(d=>({path:path.join(stage,...d.path.split('/')),birthtimeMs:d.birthtimeMs,dir:true})),
    {path:stage,birthtimeMs:index.rootBirthtimeMs,dir:true}];
  const script='[Console]::InputEncoding=[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); $ErrorActionPreference="Stop"; $rows=ConvertFrom-Json ([Console]::In.ReadToEnd()); foreach($r in $rows){$t=[DateTimeOffset]::FromUnixTimeMilliseconds([long][Math]::Round([double]$r.birthtimeMs)).UtcDateTime; if($r.dir){[IO.Directory]::SetCreationTimeUtc([string]$r.path,$t)}else{[IO.File]::SetCreationTimeUtc([string]$r.path,$t)}}';
  await new Promise<void>((resolve,reject)=>{
    const child=spawn('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,stdio:['pipe','ignore','pipe']});
    let errors='';child.stderr.on('data',(chunk:Buffer)=>{errors+=chunk.toString();if(errors.length>16384)child.kill();});
    child.on('error',reject);child.on('close',code=>code===0?resolve():reject(Error('恢复创建时间失败: '+errors.trim())));
    child.stdin.on('error',reject);child.stdin.end(JSON.stringify(entries));
  });
}

export async function createBackup(root:string,data:Manifest,paths:string[],label:string,extraFiles:Array<{name:string;bytes:Buffer}>=[]) {
  const reserved=new Set(['manifest.json','paths.json']);
  for(const extra of extraFiles) {
    const name=safeRelative(extra.name);
    if (name.includes('/') || name.startsWith('item-') || reserved.has(name)) throw Error('额外备份文件名冲突');
    reserved.add(name);
  }
  await prepare(root);
  const id=backupId(label+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+uid()), final=path.join(backups(root),id),pending=path.join(backups(root),'.sm-backup-'+uid());
  const cap:Capture={index:{format:'sm-backup',version:1,rootMode:0o700,rootMtimeMs:Date.now(),rootBirthtimeMs:Date.now(),dirs:[],files:[]},sources:[]};
  const records:Array<{path:string;kind:string;target?:string;copy?:string}>=[];
  const checks:Array<{path:string;capture:BackupIndex}>=[];
  addBytes(cap,'manifest.json',Buffer.from(JSON.stringify(data,null,2)+'\n'));
  for(const extra of extraFiles) addBytes(cap,extra.name,extra.bytes);
  for(const original of new Set(paths)) {
    const info=await exists(original);
    if(!info){records.push({path:original,kind:'missing'});continue;}
    if(info.isSymbolicLink()){records.push({path:original,kind:'link',target:await fs.readlink(original)});continue;}
    if(!info.isDirectory())throw Error('无法备份非目录: '+original);
    const copy='item-'+(records.length+1),part=await captureTree(original,copy);
    cap.index.dirs.push(...part.index.dirs);cap.index.files.push(...part.index.files);cap.sources.push(...part.sources);
    checks.push({path:original,capture:part.index});records.push({path:original,kind:'directory',copy});
  }
  addBytes(cap,'paths.json',Buffer.from(JSON.stringify(records,null,2)+'\n'));
  const streams=await namedStreams(checks.map(c=>c.path));
  if(streams.length)throw Error('备份源含 NTFS 附加数据流，当前格式无法保留: '+streams.join(', '));
  try {
    await saveCapture(root,pending,cap);
    for(const c of checks)if(!same((await captureTree(c.path,c.capture.dirs[0].path)).index,c.capture))throw Error('备份期间内容发生变化: '+c.path);
    for(const r of records)if(r.kind==='link' && await fs.readlink(r.path)!==r.target)throw Error('备份期间链接发生变化: '+r.path);
    await verifyIndex(root,cap.index);await fs.rename(pending,final);return final;
  } catch(e) {await fs.rm(pending,{recursive:true,force:true});throw e;}
}

export async function listBackups(root:string) {
  const parent=backups(root),st=await exists(parent);if(!st)return [];
  await safeDir(parent);const result=[];
  for(const ent of (await fs.readdir(parent,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
    if(ent.name.startsWith('.sm-'))throw Error('存在未完成的备份操作，请先检查: '+ent.name);if(ent.name.startsWith('.'))continue;if(ent.isSymbolicLink()||!ent.isDirectory())throw Error('备份目录包含异常对象: '+ent.name);
    const dir=path.join(parent,backupId(ent.name)),index=await readIndex(dir);
    result.push({name:ent.name,format:index?'deduplicated':'legacy',files:index?.files.length});
  }
  return result;
}

export async function inspectLegacyBackupMigration(root:string) {
  const rows=await listBackups(root),records:Array<{name:string;format:string;fingerprint:string;files:number}>=[];
  const references=new Map<string,number>();
  for(const row of rows) {
    const dir=path.join(backups(root),backupId(row.name));await safeDir(dir);
    if((await namedStreams([dir])).length)throw Error('旧备份含 NTFS 附加数据流，不能安全迁移: '+row.name);
    const capture=await captureTree(dir);
    const index=await readIndex(dir);
    if(index) {
      await verifyIndex(root,index);
      for(const object of new Set(index.files.map(file=>file.hash)))references.set(object,(references.get(object)??0)+1);
      records.push({name:row.name,format:row.format,fingerprint:hash(Buffer.from(JSON.stringify(capture.index))),files:index.files.length});
    } else {
      records.push({name:row.name,format:row.format,fingerprint:hash(Buffer.from(JSON.stringify(capture.index))),files:capture.index.files.length});
    }
  }
  return {records,sharedObjects:[...references.values()].filter(count=>count>1).length};
}

export async function exportBackup(root:string,id:string,dest:string,opts:ChangeOptions={}) {
  backupId(id);const backup=path.join(backups(root),id);await safeDir(backups(root));await safeDir(backup);
  const requested=path.resolve(dest),parent=await fs.realpath(path.dirname(requested));await safeDir(parent);
  const target=path.join(parent,path.basename(requested));
  const backupRoot=await fs.realpath(backups(root));
  const objectRoot=await exists(objects(root)) ? await fs.realpath(objects(root)) : objects(root);
  for(const protectedRoot of [backupRoot,objectRoot]) {
    const rel=path.relative(protectedRoot,target);
    if(rel==='' || (!path.isAbsolute(rel) && rel!=='..' && !rel.startsWith('..'+path.sep)))throw Error('导出目标不能位于备份存储内部');
  }
  if(await exists(target))throw Error('导出目标已存在: '+target);
  const index=await readIndex(backup);
  if(!index && (await namedStreams([backup])).length)throw Error('旧备份含 NTFS 附加数据流，当前导出格式无法保留；请使用原备份目录');
  const capture=index ? null : await captureTree(backup);
  const verified=index??capture!.index;
  if(index){await safeDir(manager(root));await safeDir(objects(root));await verifyIndex(root,index);}
  const state={id,backup,target,index:verified};opts.review?.(state);
  if(!opts.apply)return {id,target,files:verified.files.length,format:index?'deduplicated':'legacy'};
  const stage=path.join(parent,'.sm-export-'+uid());
  try {
    await fs.mkdir(stage);
    for(const d of verified.dirs)await fs.mkdir(path.join(stage,...d.path.split('/')),{recursive:true,mode:d.mode});
    for(const f of verified.files){const out=path.join(stage,...f.path.split('/'));await fs.mkdir(path.dirname(out),{recursive:true});const data=index?await verifiedObject(root,f):await fs.readFile(path.join(backup,...f.path.split('/')));if(data.length!==f.size||hash(data)!==f.hash)throw Error('备份内容发生变化: '+f.path);await fs.writeFile(out,data,{flag:'wx',mode:f.mode});await fs.chmod(out,f.mode);await fs.utimes(out,f.mtimeMs/1000,f.mtimeMs/1000);}
    for(const d of [...verified.dirs].reverse()){const folder=path.join(stage,...d.path.split('/'));await fs.chmod(folder,d.mode);await fs.utimes(folder,d.mtimeMs/1000,d.mtimeMs/1000);}
    await fs.chmod(stage,verified.rootMode);await fs.utimes(stage,verified.rootMtimeMs/1000,verified.rootMtimeMs/1000);
    await restoreWindowsBirthtimes(stage,verified);
    if(!same(contentShape((await captureTree(stage)).index),contentShape(verified)))throw Error('恢复校验失败');
    const current=await readIndex(backup), currentIndex=current??(await captureTree(backup)).index;
    if(Boolean(current)!==Boolean(index)||!same(currentIndex,verified))throw Error('备份在导出期间发生变化');
    if(!same(await fs.realpath(parent),parent))throw Error('导出目录在操作期间发生变化');
    if(await exists(target))throw Error('导出目标已出现: '+target);
    await fs.rename(stage,target);
  } finally {await fs.rm(stage,{recursive:true,force:true});}
  return {id,target,files:verified.files.length,format:index?'deduplicated':'legacy'};
}

export async function compactBackups(root:string,opts:ChangeOptions={}) {
  const parent=backups(root);await safeDir(parent);
  const rows=[] as Array<{id:string;index:BackupIndex}>;
  const legacy=(await listBackups(root)).filter(row=>row.format==='legacy');
  const skipped=await namedStreams(legacy.map(row=>path.join(parent,row.name)));
  for(const row of legacy){
    const dir=path.join(parent,row.name);
    if(skipped.includes(dir))continue;
    const capture=await captureTree(dir);
    if(capture.index.files.some(f=>f.path===indexName))throw Error('旧备份与索引文件名冲突: '+row.name);
    rows.push({id:row.name,index:capture.index});
  }
  const files=rows.flatMap(x=>x.index.files),unique=new Map(files.map(f=>[f.hash,f.size]));
  const result={backups:rows.length,files:files.length,bytes:files.reduce((n,f)=>n+f.size,0),uniqueBytes:[...unique.values()].reduce((a,b)=>a+b,0),skipped:skipped.map(dir=>({name:path.basename(dir),reason:'NTFS alternate data streams'}))};
  if(!rows.length)return result;
  opts.review?.({rows,result});if(!opts.apply)return result;
  await prepare(root);
  for(const row of rows){
    const original=path.join(parent,row.id),pending=path.join(parent,'.sm-compact-'+uid()),held=path.join(parent,'.sm-old-'+uid());
    const current=await captureTree(original);if(!same(current.index,row.index))throw Error('备份在预览后发生变化: '+row.id);
    let moved=false,installed=false;
    try {
      await saveCapture(root,pending,current);await verifyIndex(root,current.index);
      if(!same((await captureTree(original)).index,row.index))throw Error('备份在整理期间发生变化: '+row.id);
      await fs.rename(original,held);moved=true;await fs.rename(pending,original);installed=true;
      const written=await readIndex(original);if(!same(written,row.index))throw Error('备份索引校验失败: '+row.id);
      await verifyIndex(root,written!);
      if(!same((await captureTree(held)).index,row.index))throw Error('旧备份在转换期间发生变化: '+row.id);
      if((await namedStreams([held])).length)throw Error('旧备份包含附加数据流，保留原备份: '+row.id);
    } catch(e) {
      if(installed)await fs.rm(original,{recursive:true,force:true});
      if(moved)await fs.rename(held,original);
      throw e;
    } finally {await fs.rm(pending,{recursive:true,force:true});}
    await fs.rm(held,{recursive:true,force:true});
    opts.log?.('已核对并整理: '+row.id);
  }
  return result;
}

export async function removeBackup(root:string,id:string,opts:ChangeOptions={}) {
  backupId(id);const parent=backups(root),dir=path.join(parent,id);await safeDir(parent);await safeDir(dir);
  const index=await readIndex(dir),before=index??(await captureTree(dir)).index;
  if(index)await verifyIndex(root,index);
  const result={name:id,format:index?'deduplicated':'legacy',files:before.files.length};
  opts.review?.({dir,before,result});if(!opts.apply)return result;
  const current=await readIndex(dir),now=current??(await captureTree(dir)).index;
  if(!same(before,now)||Boolean(index)!==Boolean(current))throw Error('备份在预览后发生变化');
  const held=path.join(parent,'.sm-remove-'+uid());await fs.rename(dir,held);
  try {const check=await readIndex(held),heldIndex=check??(await captureTree(held)).index;if(!same(before,heldIndex))throw Error('备份在删除期间发生变化');await fs.rm(held,{recursive:true});}
  catch(e){if(!await exists(dir) && await exists(held))await fs.rename(held,dir);throw e;}
  return result;
}

async function gcPlan(root:string) {
  const parent=backups(root),objectDir=objects(root),parentInfo=await exists(parent),objectInfo=await exists(objectDir);
  if(!objectInfo)return {used:[] as string[],orphans:[] as Array<{name:string;size:number;digest:string}>};
  await safeDir(manager(root));await safeDir(objectDir);
  const used=new Set<string>();
  if(parentInfo){await safeDir(parent);for(const ent of await fs.readdir(parent,{withFileTypes:true})){
    if(ent.name.startsWith('.'))throw Error('存在隐藏或未完成的备份对象，请先检查: '+ent.name);
    if(ent.isSymbolicLink()||!ent.isDirectory())throw Error('备份目录包含异常对象: '+ent.name);
    const index=await readIndex(path.join(parent,backupId(ent.name)));
    if(index){await verifyIndex(root,index);for(const f of index.files)used.add(f.hash);}
  }}
  const orphans:Array<{name:string;size:number;digest:string}>=[];
  for(const ent of await fs.readdir(objectDir,{withFileTypes:true})){
    if(!/^[a-f0-9]{64}\.gz$/.test(ent.name)||ent.isSymbolicLink()||!ent.isFile())throw Error('备份内容目录含未知对象: '+ent.name);
    if(!used.has(ent.name.slice(0,-3))){const data=await fs.readFile(path.join(objectDir,ent.name));orphans.push({name:ent.name,size:data.length,digest:hash(data)});}
  }
  orphans.sort((a,b)=>a.name.localeCompare(b.name));return {used:[...used].sort(),orphans};
}

export async function garbageCollectBackups(root:string,opts:ChangeOptions={}) {
  const plan=await gcPlan(root),result={objects:plan.orphans.length,bytes:plan.orphans.reduce((n,x)=>n+x.size,0)};
  if(!plan.orphans.length)return result;
  opts.review?.({plan,result});if(!opts.apply)return result;
  if(!same(await gcPlan(root),plan))throw Error('备份引用或待清理内容已变化');
  for(const item of plan.orphans){const file=path.join(objects(root),item.name);const st=await fs.lstat(file);if(st.isSymbolicLink()||!st.isFile()||hash(await fs.readFile(file))!==item.digest)throw Error('待清理内容发生变化: '+item.name);await fs.unlink(file);}
  return result;
}

export async function markVersionBackupComplete(root:string,backup:string) {
  const dir=path.join(backups(root),backupId(path.basename(backup)));
  await safeDir(backups(root));await safeDir(dir);
  await fs.writeFile(path.join(dir,'.sm-committed'),'committed\n',{flag:'wx'});
}
export async function versionBackupAssociations(root:string) {
  const result:Array<{name:string;fingerprint:string;keys:string[];cleanable:boolean}>=[];
  for(const row of await listBackups(root)) {
    if(row.format!=='deduplicated')continue;
    const marker=await exists(path.join(backups(root),row.name,'.sm-committed'));
    if(!marker?.isFile() || marker.isSymbolicLink())continue;
    const index=await readIndex(path.join(backups(root),row.name));
    const metadata=index?.files.find(file=>file.path==='skill-versions.json');
    if(!metadata)continue;
    const value:unknown=JSON.parse((await verifiedObject(root,metadata)).toString('utf8'));
    if(!Array.isArray(value) || !value.length || value.some(key=>typeof key!=='string' || !/^[a-f0-9]{64}$/.test(key)))continue;
    const cleanable=same((await fs.readdir(path.join(backups(root),row.name))).sort(),['.sm-committed',indexName].sort());
    result.push({name:row.name,fingerprint:hash(Buffer.from(JSON.stringify(index))),keys:value as string[],cleanable});
  }
  return result;
}
export async function planVersionBackups(root:string,live:Set<string>) {
  return (await versionBackupAssociations(root)).filter(item=>item.cleanable && item.keys.every(key=>!live.has(key))).map(({name,fingerprint})=>({name,fingerprint}));
}
export async function protectedBackupTargets(root:string,ignore?:string):Promise<string[]> {
  const targets=new Set<string>();
  for(const row of await listBackups(root)) {
    if(row.name===ignore)continue;
    const dir=path.join(backups(root),row.name),index=await readIndex(dir);
    const marker=await exists(path.join(dir,'.sm-committed'));
    const metadata=index?.files.find(file=>file.path==='skill-versions.json');
    if(metadata && marker?.isFile() && !marker.isSymbolicLink()) {
      const value:unknown=JSON.parse((await verifiedObject(root,metadata)).toString('utf8'));
      if(Array.isArray(value) && value.length && value.every(key=>typeof key==='string' && /^[a-f0-9]{64}$/.test(key)))continue;
    }
    let bytes:Buffer;
    if(index) {
      const item=index.files.find(file=>file.path==='paths.json');
      if(!item)throw Error('备份缺少路径记录: '+row.name);
      bytes=await verifiedObject(root,item);
    } else {
      const file=path.join(dir,'paths.json'),stat=await exists(file);
      if(!stat?.isFile() || stat.isSymbolicLink())throw Error('无法核实旧备份路径: '+row.name);
      bytes=await fs.readFile(file);
    }
    const records:unknown=JSON.parse(bytes.toString('utf8'));
    if(!Array.isArray(records))throw Error('备份路径记录无效: '+row.name);
    if(!records.length) {
      let manifestBytes:Buffer;
      if(index) {
        const item=index.files.find(file=>file.path==='manifest.json');
        if(!item)throw Error('备份缺少清单记录: '+row.name);
        manifestBytes=await verifiedObject(root,item);
      } else {
        const file=path.join(dir,'manifest.json'),stat=await exists(file);
        if(!stat?.isFile() || stat.isSymbolicLink())throw Error('无法核实旧备份清单: '+row.name);
        manifestBytes=await fs.readFile(file);
      }
      const manifest:unknown=JSON.parse(manifestBytes.toString('utf8'));
      if(!manifest || typeof manifest!=='object' || Array.isArray(manifest))throw Error('备份清单无效: '+row.name);
      const groups=(manifest as {groups?:unknown}).groups;
      if(groups && typeof groups==='object' && !Array.isArray(groups))for(const group of Object.values(groups)) {
        if(group && typeof group==='object' && typeof (group as {directory?:unknown}).directory==='string')targets.add((group as {directory:string}).directory.toLowerCase());
      }
    }
    for(const record of records) {
      if(!record || typeof record!=='object')throw Error('备份路径记录无效: '+row.name);
      const item=record as {kind?:unknown;target?:unknown};
      if(item.kind==='link') {
        if(typeof item.target!=='string')throw Error('备份链接记录无效: '+row.name);
        const name=item.target.split(/[\\/]+/).filter(Boolean).at(-1);
        if(name)targets.add(name.toLowerCase());
      }
    }
  }
  return [...targets].sort();
}
export async function stageVersionBackups(root:string,live:Set<string>,allowed:Array<{name:string;fingerprint:string}>) {
  const existingOrphans=new Set((await gcPlan(root)).orphans.map(item=>item.name));
  const available=new Map((await planVersionBackups(root,live)).map(row=>[row.name,row.fingerprint]));
  for(const row of allowed)if(available.get(row.name)!==row.fingerprint)throw Error('待清理备份或版本引用已变化: '+row.name);
  const held:Array<{original:string;path:string;fingerprint:string}>=[];
  const rollback=async()=>{
    for(const item of [...held].reverse())if(await exists(item.path))await fs.rename(item.path,item.original);
  };
  try {
    for(const row of allowed) {
      await safeDir(backups(root));
      const original=path.join(backups(root),backupId(row.name));await safeDir(original);
      if(!same((await fs.readdir(original)).sort(),['.sm-committed',indexName].sort()))throw Error('备份含未登记文件，拒绝清理: '+row.name);
      const marker=await exists(path.join(original,'.sm-committed'));
      if(!marker?.isFile() || marker.isSymbolicLink())throw Error('待清理备份状态已变化: '+row.name);
      const index=await readIndex(original);
      if(!index || hash(Buffer.from(JSON.stringify(index)))!==row.fingerprint)throw Error('待清理备份已变化: '+row.name);
      await verifyIndex(root,index);
      const target=path.join(backups(root),'.sm-retention-'+uid());
      await fs.rename(original,target);held.push({original,path:target,fingerprint:row.fingerprint});await safeDir(target);
      const movedMarker=await exists(path.join(target,'.sm-committed'));
      if(!movedMarker?.isFile() || movedMarker.isSymbolicLink())throw Error('清理期间备份状态已变化: '+row.name);
    }
  } catch(error) {await rollback();throw error;}
  return {rollback,commit:async()=>{
    for(const item of held) {
      if(!same((await fs.readdir(item.path)).sort(),['.sm-committed',indexName].sort()))throw Error('清理期间备份目录发生变化: '+item.path);
      const index=await readIndex(item.path);
      if(!index || hash(Buffer.from(JSON.stringify(index)))!==item.fingerprint)throw Error('清理期间备份已变化: '+item.path);
      await verifyIndex(root,index);await fs.rm(item.path,{recursive:true});
    }
    if(!held.length)return;
    const plan=await gcPlan(root);
    if(!same(await gcPlan(root),plan))throw Error('备份引用或待清理内容已变化');
    for(const item of plan.orphans) {
      if(existingOrphans.has(item.name))continue;
      const file=path.join(objects(root),item.name),st=await fs.lstat(file);
      if(st.isSymbolicLink() || !st.isFile() || hash(await fs.readFile(file))!==item.digest)throw Error('待清理内容发生变化: '+item.name);
      await fs.unlink(file);
    }
  }};
}

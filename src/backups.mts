import * as fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { spawn } from 'node:child_process';
import type { Manifest, ChangeOptions } from './types.mjs';

const decompress=promisify(gunzip);
const hash=(data:Uint8Array)=>crypto.createHash('sha256').update(data).digest('hex');
const uid=()=>crypto.randomUUID();
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const contentShape=(x:BackupIndex)=>({dirs:x.dirs.map(d=>d.path),files:x.files.map(({path,hash,size})=>({path,hash,size}))});
const absent=(e:unknown)=>e instanceof Error && 'code' in e && e.code==='ENOENT';
const exists=async(p:string)=>{try{return await fs.lstat(p)}catch(e){if(absent(e))return null;throw e}};
const indexName='backup-index.json';
const storeIndexName='.sm-store-backup.json';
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
interface StoreBackup {index:BackupIndex;refs:Array<{item:string;directory:string}>}
interface CatalogRecord {stored:StoreBackup;files:Record<string,string>;committed:boolean}
interface BackupCatalog {version:1;records:Record<string,CatalogRecord>}
const catalogFile=(root:string)=>path.join(backups(root),'backup-info.json');
async function readCatalog(root:string):Promise<{value:BackupCatalog;revision:string|null}> {
  const file=catalogFile(root),st=await exists(file);
  if(!st)return {value:{version:1,records:{}},revision:null};
  if(st.isSymbolicLink()||!st.isFile())throw Error('备份信息索引不安全');
  const bytes=await fs.readFile(file),raw:unknown=JSON.parse(bytes.toString('utf8'));
  if(!raw || typeof raw!=='object' || !('version' in raw) || raw.version!==1 || !('records' in raw) || !raw.records || typeof raw.records!=='object' || Array.isArray(raw.records))throw Error('备份信息索引无效');
  const value=raw as BackupCatalog;
  for(const [id,record] of Object.entries(value.records)) {
    backupId(id);
    if(!record || typeof record!=='object' || typeof record.committed!=='boolean' || !record.files || typeof record.files!=='object' || Array.isArray(record.files))throw Error('备份记录无效');
    record.stored=validateStoreBackup(record.stored);
    for(const [name,encoded] of Object.entries(record.files)) {
      safeRelative(name);if(name.includes('/') || typeof encoded!=='string')throw Error('备份信息文件无效');
      const item=record.stored.index.files.find(file=>file.path===name),decoded=Buffer.from(encoded,'base64');
      if(!item || decoded.toString('base64')!==encoded || decoded.length!==item.size || hash(decoded)!==item.hash)throw Error('备份信息校验失败: '+name);
    }
    if(!Object.hasOwn(record.files,'manifest.json') || !Object.hasOwn(record.files,'paths.json'))throw Error('备份信息缺少清单或路径记录');
    for(const file of record.stored.index.files)if(!record.stored.refs.some(ref=>file.path.startsWith(ref.item+'/')) && !Object.hasOwn(record.files,file.path))throw Error('备份信息缺失: '+file.path);
  }
  return {value,revision:hash(bytes)};
}
async function writeCatalog(root:string,value:BackupCatalog,revision:string|null) {
  const file=catalogFile(root),tmp=path.join(backups(root),'.sm-catalog-'+uid());
  try {
    await fs.writeFile(tmp,JSON.stringify(value)+'\n',{flag:'wx',mode:0o600});
    if((await readCatalog(root)).revision!==revision)throw Error('备份信息在写入期间发生变化');
    await fs.rename(tmp,file);
  } finally {await fs.rm(tmp,{force:true});}
}
function validateStoreBackup(value:unknown):StoreBackup {
  if(!value || typeof value!=='object' || !('index' in value) || !('refs' in value) || !Array.isArray(value.refs))throw Error('store 备份信息无效');
  const index=validateIndex(value.index),refs:Array<{item:string;directory:string}>=[];
  for(const raw of value.refs) {
    if(!raw || typeof raw!=='object' || typeof raw.item!=='string' || !/^item-[1-9][0-9]*$/.test(raw.item) || typeof raw.directory!=='string' || raw.directory.startsWith('.') || raw.directory.includes('/') || raw.directory.includes('\\'))throw Error('store 备份引用无效');
    safeRelative(raw.directory);if(refs.some(ref=>ref.item===raw.item))throw Error('store 备份引用重复');
    refs.push({item:raw.item,directory:raw.directory});
  }
  const items=new Set(refs.map(ref=>ref.item));
  if(index.dirs.some(dir=>!items.has(dir.path.split('/')[0])) || refs.some(ref=>!index.dirs.some(dir=>dir.path===ref.item)) || index.files.some(file=>file.path.includes('/') && !items.has(file.path.split('/')[0])))throw Error('store 备份引用不完整');
  return {index,refs};
}
async function readStoreBackup(dir:string):Promise<StoreBackup|null> {
  const file=path.join(dir,storeIndexName),st=await exists(file);if(!st)return null;
  if(st.isSymbolicLink()||!st.isFile())throw Error('store 备份信息不安全');
  return validateStoreBackup(JSON.parse(await fs.readFile(file,'utf8')));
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

export async function createBackup(root:string,data:Manifest,paths:string[],label:string,extraFiles:Array<{name:string;bytes:Buffer}>=[],excludedStoreDirectories:string[]=[]) {
  const reserved=new Set(['manifest.json','paths.json']);
  for(const extra of extraFiles) {
    const name=safeRelative(extra.name);
    if (name.includes('/') || name.startsWith('item-') || reserved.has(name)) throw Error('额外备份文件名冲突');
    reserved.add(name);
  }
  await safeDir(manager(root),true);await safeDir(backups(root),true);
  const id=backupId(label+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+uid()),pending=path.join(backups(root),'.sm-backup-'+uid());
  const cap:Capture={index:{format:'sm-backup',version:1,rootMode:0o700,rootMtimeMs:Date.now(),rootBirthtimeMs:Date.now(),dirs:[],files:[]},sources:[]};
  const records:Array<{path:string;kind:string;target?:string;copy?:string}>=[];
  const checks:Array<{path:string;capture:BackupIndex}>=[];
  const refs:Array<{item:string;directory:string}>=[];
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
    await fs.mkdir(pending);
    if(checks.length)await safeDir(path.join(manager(root),'store'),true);
    for(const check of checks) {
      const item=check.capture.dirs[0].path,store=path.join(manager(root),'store');
      const expected=contentShape(check.capture);let directory:string|undefined;
      for(const group of Object.values(data.groups??{})) {
        if(typeof group.directory!=='string' || group.directory.startsWith('.') || group.directory.includes('/') || group.directory.includes('\\'))continue;
        if(excludedStoreDirectories.some(name=>name.toLowerCase()===group.directory.toLowerCase()))continue;
        try {safeRelative(group.directory);const candidate=await captureTree(path.join(store,group.directory),item);if(same(contentShape(candidate.index),expected)){directory=group.directory;break;}}catch { /* Unverifiable candidates are not reused. */ }
      }
      if(!directory) {
        const name=path.basename(check.path).replace(/[^a-zA-Z0-9._-]/g,'-').replace(/^[^a-zA-Z0-9]+/,'').slice(0,80)||'skill';
        const normalized={dirs:expected.dirs.map(value=>value.slice(item.length)),files:expected.files.map(file=>({...file,path:file.path.slice(item.length)}))};
        directory=name+'-'+hash(Buffer.from(JSON.stringify(normalized))).slice(0,12);
        if(excludedStoreDirectories.some(excluded=>excluded.toLowerCase()===directory!.toLowerCase()))directory+='-backup';
        const destination=path.join(store,directory),current=await exists(destination);
        if(current) {
          if(!same(contentShape((await captureTree(destination,item)).index),expected))throw Error('store 版本目录冲突: '+destination);
        } else {
          const staged=path.join(store,'.sm-snapshot-'+uid());
          try {
            await fs.cp(check.path,staged,{recursive:true,errorOnExist:true,force:false});
            if(!same(contentShape((await captureTree(staged,item)).index),expected))throw Error('备份期间内容发生变化: '+check.path);
            if(await exists(destination))throw Error('store 版本目录已出现: '+destination);
            await fs.rename(staged,destination);
          } finally {await fs.rm(staged,{recursive:true,force:true});}
        }
      }
      refs.push({item,directory});
    }
    for(const item of cap.sources.filter(item=>item.bytes!==undefined))await fs.writeFile(path.join(pending,item.entry.path),item.bytes!,{flag:'wx',mode:item.entry.mode});
    await fs.writeFile(path.join(pending,storeIndexName),JSON.stringify({index:sortCapture(cap).index,refs})+'\n',{flag:'wx',mode:0o600});
    for(const c of checks)if(!same((await captureTree(c.path,c.capture.dirs[0].path)).index,c.capture))throw Error('备份期间内容发生变化: '+c.path);
    for(const r of records)if(r.kind==='link' && await fs.readlink(r.path)!==r.target)throw Error('备份期间链接发生变化: '+r.path);
    const catalog=await readCatalog(root);
    if(Object.hasOwn(catalog.value.records,id))throw Error('备份编号已存在');
    catalog.value.records[id]={stored:{index:sortCapture(cap).index,refs},files:Object.fromEntries(cap.sources.filter(source=>source.bytes!==undefined).map(source=>[source.entry.path,source.bytes!.toString('base64')])),committed:false};
    await writeCatalog(root,catalog.value,catalog.revision);
    await fs.rm(pending,{recursive:true,force:true});return id;
  } catch(e) {await fs.rm(pending,{recursive:true,force:true});throw e;}
}

export async function listBackups(root:string) {
  const parent=backups(root),st=await exists(parent);if(!st)return [];
  await safeDir(parent);const catalog=await readCatalog(root);
  const result:Array<{name:string;format:string;files?:number}>=Object.entries(catalog.value.records).map(([name,record])=>({name,format:'catalog',files:record.stored.index.files.length}));
  for(const ent of (await fs.readdir(parent,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
    if(ent.name===path.basename(catalogFile(root)))continue;
    if(ent.name.startsWith('.sm-'))throw Error('存在未完成的备份操作，请先检查: '+ent.name);if(ent.name.startsWith('.'))continue;if(ent.isSymbolicLink()||!ent.isDirectory())throw Error('备份目录包含异常对象: '+ent.name);
    const dir=path.join(parent,backupId(ent.name)),index=await readIndex(dir),stored=await readStoreBackup(dir);
    if(index && stored)throw Error('备份格式冲突: '+ent.name);
    result.push({name:ent.name,format:index?'deduplicated':stored?'store':'legacy',files:index?.files.length??stored?.index.files.length});
  }
  return result.sort((a,b)=>a.name.localeCompare(b.name));
}
export async function backupExists(root:string,id:string) {
  backupId(id);if(Object.hasOwn((await readCatalog(root)).value.records,id))return true;
  return Boolean(await exists(path.join(backups(root),id)));
}

export async function inspectLegacyBackupMigration(root:string) {
  const rows=await listBackups(root),records:Array<{name:string;format:string;fingerprint:string;files:number;reusableVersions:Array<{key:string;directory:string;item:string}>}>=[];
  const references=new Map<string,number>();
  for(const row of rows) {
    if(row.format==='catalog')continue;
    const dir=path.join(backups(root),backupId(row.name));await safeDir(dir);
    if((await namedStreams([dir])).length)throw Error('旧备份含 NTFS 附加数据流，不能安全迁移: '+row.name);
    const capture=await captureTree(dir);
    const index=await readIndex(dir);
    if(index) {
      await verifyIndex(root,index);
      for(const object of new Set(index.files.map(file=>file.hash)))references.set(object,(references.get(object)??0)+1);
      const reusableVersions=await reusableBackupVersions(root,index);
      records.push({name:row.name,format:row.format,fingerprint:hash(Buffer.from(JSON.stringify(capture.index))),files:index.files.length,reusableVersions});
    } else {
      const reusableVersions=await reusableBackupVersions(root,capture.index,dir);
      records.push({name:row.name,format:row.format,fingerprint:hash(Buffer.from(JSON.stringify(capture.index))),files:capture.index.files.length,reusableVersions});
    }
  }
  return {records,sharedObjects:[...references.values()].filter(count=>count>1).length};
}

async function readMigrationFile(root:string,file:BackupFile,legacyDir?:string) {
    if(!legacyDir)return verifiedObject(root,file);
    const parts=safeRelative(file.path).split('/');let parent=legacyDir;
    for(const part of parts.slice(0,-1)){parent=path.join(parent,part);await safeDir(parent);}
    const target=path.join(parent,parts.at(-1)!);const stat=await fs.lstat(target);
    if(stat.isSymbolicLink() || !stat.isFile())throw Error('旧备份文件不安全: '+target);
    const bytes=await fs.readFile(target);if(bytes.length!==file.size || hash(bytes)!==file.hash)throw Error('旧备份在检查期间变化: '+target);
    return bytes;
}
async function reusableBackupVersions(root:string,index:BackupIndex,legacyDir?:string) {
  const result:Array<{key:string;directory:string;item:string}>=[];
  const versions=index.files.find(file=>file.path==='skill-versions.json');
  const manifest=index.files.find(file=>file.path==='manifest.json');
  const paths=index.files.find(file=>file.path==='paths.json');
  if(!versions || !manifest || !paths)return result;
  const keys:unknown=JSON.parse((await readMigrationFile(root,versions,legacyDir)).toString('utf8'));
  const data:unknown=JSON.parse((await readMigrationFile(root,manifest,legacyDir)).toString('utf8'));
  const entries:unknown=JSON.parse((await readMigrationFile(root,paths,legacyDir)).toString('utf8'));
  if(!Array.isArray(keys) || !Array.isArray(entries) || !data || typeof data!=='object' || !('groups' in data) || !data.groups || typeof data.groups!=='object')return result;
  const groups=data.groups as Record<string,{directory?:unknown}>;
  const store=path.join(manager(root),'store');if(!(await exists(store)))return result;await safeDir(store);
  for(const key of keys) {
    if(typeof key!=='string' || !/^[a-f0-9]{64}$/.test(key))continue;
    const directory=groups[key]?.directory;
    if(typeof directory!=='string' || !directory || directory.startsWith('.') || directory.includes('/') || directory.includes('\\'))continue;
    try {safeRelative(directory);} catch {continue;}
    for(const entry of entries) {
      if(!entry || typeof entry!=='object' || entry.kind!=='directory' || typeof entry.copy!=='string' || !/^item-[1-9][0-9]*$/.test(entry.copy))continue;
      const item=entry.copy;
      try {
        const candidate=await captureTree(path.join(store,directory),item);
        const selected={...index,dirs:index.dirs.filter(d=>d.path===item || d.path.startsWith(item+'/')),files:index.files.filter(f=>f.path.startsWith(item+'/'))};
        if(same(contentShape(candidate.index),contentShape(selected)))result.push({key,directory,item});
      } catch { /* Unverifiable versions must not be reused. */ }
    }
  }
  return result;
}

export async function migrateVerifiedBackups(root:string,opts:ChangeOptions={}) {
  const inspected=await inspectLegacyBackupMigration(root);
  const candidates:Array<{name:string;format:string;fingerprint:string;objects:string[];refs:Array<{item:string;directory:string;create?:boolean}>}>=[];
  for(const row of inspected.records) {
    if(row.format!=='deduplicated' && row.format!=='legacy')continue;
    const legacyDir=row.format==='legacy'?path.join(backups(root),row.name):undefined;
    const index=legacyDir?(await captureTree(legacyDir)).index:await readIndex(path.join(backups(root),row.name));
    if(!index)continue;
    if(!index.files.some(file=>file.path==='manifest.json') || !index.files.some(file=>file.path==='paths.json'))continue;
    const items=[...new Set(index.dirs.map(dir=>dir.path.split('/')[0]))];
    if(items.some(item=>!/^item-[1-9][0-9]*$/.test(item)))continue;
    if(index.files.some(file=>/^item-[1-9][0-9]*$/.test(file.path)))continue;
    if(index.files.some(file=>file.path.includes('/') && !items.includes(file.path.split('/')[0])))continue;
    const refs:Array<{item:string;directory:string;create?:boolean}|undefined>=items.map(item=>row.reusableVersions.find(version=>version.item===item));
    if(refs.some(ref=>!ref)) {
      const versions=index.files.find(file=>file.path==='skill-versions.json'),manifest=index.files.find(file=>file.path==='manifest.json'),paths=index.files.find(file=>file.path==='paths.json');
      if(versions && manifest && paths) {
        const keys:unknown=JSON.parse((await readMigrationFile(root,versions,legacyDir)).toString('utf8'));
        const data:unknown=JSON.parse((await readMigrationFile(root,manifest,legacyDir)).toString('utf8'));
        const pathsData:unknown=JSON.parse((await readMigrationFile(root,paths,legacyDir)).toString('utf8'));
        if(Array.isArray(keys) && Array.isArray(pathsData) && data && typeof data==='object' && 'groups' in data && data.groups && typeof data.groups==='object') {
          const groups=data.groups as Record<string,{skill?:unknown;directory?:unknown}>;
          for(let i=0;i<items.length;i++) {
            if(refs[i])continue;
            const item=items[i],record=pathsData.find(entry=>entry && typeof entry==='object' && entry.copy===item && typeof entry.path==='string');
            const leaf=record?.path.split(/[\\/]+/).filter(Boolean).at(-1);
            const valid=keys.filter((key):key is string=>typeof key==='string' && /^[a-f0-9]{64}$/.test(key));
            const matching=valid.filter(key=>groups[key]?.skill===leaf || groups[key]?.directory===leaf);
            const chosen=matching.length===1?matching[0]:valid.length===1?valid[0]:undefined;
            const skill=chosen?groups[chosen]?.skill:undefined;
            if(typeof skill!=='string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(skill) || ['constructor','prototype','__proto__'].includes(skill))continue;
            const selected={...index,dirs:index.dirs.filter(d=>d.path===item || d.path.startsWith(item+'/')),files:index.files.filter(f=>f.path.startsWith(item+'/'))};
            const shape=contentShape(selected),normalized={dirs:shape.dirs.map(value=>value.slice(item.length)),files:shape.files.map(file=>({...file,path:file.path.slice(item.length)}))};
            refs[i]={item,directory:skill+'-'+hash(Buffer.from(JSON.stringify(normalized))).slice(0,12),create:true};
          }
        }
      }
    }
    if(refs.some(ref=>!ref))continue;
    candidates.push({name:row.name,format:row.format,fingerprint:row.fingerprint,objects:legacyDir?[]:[...new Set(index.files.map(file=>file.hash))],refs:refs.map(ref=>({item:ref!.item,directory:ref!.directory,...(ref!.create?{create:true}:{})}))});
  }
  const selected=new Set(candidates.map(item=>item.name));
  const result={migrated:candidates.map(item=>item.name),skipped:inspected.records.filter(row=>(row.format==='deduplicated'||row.format==='legacy')&&!selected.has(row.name)).map(row=>row.name)};
  if(!candidates.length)return result;
  opts.review?.({action:'migrate-link-backups',root,candidates});if(!opts.apply)return result;
  const movedObjects=new Set<string>();
  for(const item of candidates) {
    const original=path.join(backups(root),item.name),stage=path.join(manager(root),'.sm-migrate-'+uid()),held=path.join(backups(root),'.sm-migrate-'+uid()),verification=path.join(manager(root),'.sm-verify-'+uid());
    let moved=false,catalogAdded:CatalogRecord|undefined;
    try {
      const before=await captureTree(original);
      if(hash(Buffer.from(JSON.stringify(before.index)))!==item.fingerprint)throw Error('备份在预览后发生变化: '+item.name);
      await exportBackup(root,item.name,stage,{apply:true},true);
      for(const file of item.format==='deduplicated'?before.index.files:[]) {
        if(file.path===indexName)continue;
        if(file.path.includes('/'))throw Error('备份含额外目录，不能安全迁移: '+item.name);
        const src=path.join(original,file.path),dst=path.join(stage,file.path);
        if(await exists(dst))throw Error('备份信息名称冲突: '+file.path);
        await fs.copyFile(src,dst,constants.COPYFILE_EXCL);
        const bytes=await fs.readFile(dst);if(bytes.length!==file.size || hash(bytes)!==file.hash)throw Error('备份额外信息校验失败: '+file.path);
      }
      const originalIndex=item.format==='legacy'?before.index:await readIndex(original);if(!originalIndex)throw Error('旧备份索引缺失');
      if(item.refs.length) {
        for(const ref of item.refs) {
          const store=path.join(manager(root),'store');await safeDir(store,true);
          const destination=path.join(store,ref.directory);
          const selected={...originalIndex,dirs:originalIndex.dirs.filter(d=>d.path===ref.item || d.path.startsWith(ref.item+'/')),files:originalIndex.files.filter(f=>f.path.startsWith(ref.item+'/'))};
          if(ref.create && !await exists(destination))await fs.rename(path.join(stage,ref.item),destination);
          const candidate=await captureTree(destination,ref.item);
          if(!same(contentShape(candidate.index),contentShape(selected)))throw Error('store 版本在迁移期间变化: '+ref.directory);
          if(await exists(path.join(stage,ref.item)))await fs.rm(path.join(stage,ref.item),{recursive:true});
        }
      }
      const stored={index:originalIndex,refs:item.refs.map(({item,directory})=>({item,directory}))};
      const files:Record<string,string>={};
      for(const file of originalIndex.files)if(!stored.refs.some(ref=>file.path.startsWith(ref.item+'/'))) {
        const bytes=await fs.readFile(path.join(stage,...file.path.split('/')));
        if(bytes.length!==file.size||hash(bytes)!==file.hash)throw Error('迁移备份信息校验失败: '+file.path);
        files[file.path]=bytes.toString('base64');
      }
      const marker=await exists(path.join(stage,'.sm-committed'));
      if(marker && (marker.isSymbolicLink() || !marker.isFile()))throw Error('备份完成标记不安全');
      const known=new Set([indexName,'.sm-committed']);
      if(item.format==='deduplicated' && before.index.files.some(file=>!known.has(file.path)))throw Error('备份含额外信息，不能安全集中: '+item.name);
      const catalog=await readCatalog(root);
      const added:CatalogRecord={stored,files,committed:Boolean(marker)};
      const existing=catalog.value.records[item.name];
      if(existing && !same(existing,added))throw Error('备份编号已存在: '+item.name);
      if(!existing) {
        catalog.value.records[item.name]=added;
        await writeCatalog(root,catalog.value,catalog.revision);catalogAdded=added;
      }
      await exportBackup(root,item.name,verification,{apply:true});
      if(!same(contentShape((await captureTree(verification)).index),contentShape(originalIndex)))throw Error('迁移后的备份恢复验证失败: '+item.name);
      if(hash(Buffer.from(JSON.stringify((await captureTree(original)).index)))!==item.fingerprint)throw Error('备份在迁移期间发生变化: '+item.name);
      await fs.rename(original,held);moved=true;
      if(hash(Buffer.from(JSON.stringify((await captureTree(held)).index)))!==item.fingerprint)throw Error('备份在迁移期间发生变化: '+item.name);
      await fs.rm(held,{recursive:true});moved=false;
      catalogAdded=undefined;
      for(const object of item.objects)movedObjects.add(object);
    } catch(error) {
      if(moved)await fs.rename(held,original);
      if(catalogAdded) {
        const current=await readCatalog(root);
        if(!same(current.value.records[item.name],catalogAdded))throw Error('恢复时备份信息已变化，保留原备份: '+item.name,{cause:error});
        delete current.value.records[item.name];await writeCatalog(root,current.value,current.revision);
      }
      throw error;
    } finally {await fs.rm(stage,{recursive:true,force:true});await fs.rm(verification,{recursive:true,force:true});}
  }
  const plan=await gcPlan(root);
  if(!same(await gcPlan(root),plan))throw Error('备份引用在清理期间发生变化');
  for(const item of plan.orphans) {
    if(!movedObjects.has(item.name.slice(0,-3)))continue;
    const file=path.join(objects(root),item.name),st=await fs.lstat(file);
    if(st.isSymbolicLink() || !st.isFile() || hash(await fs.readFile(file))!==item.digest)throw Error('待清理对象发生变化: '+item.name);
    await fs.unlink(file);
  }
  for(const item of result.skipped)opts.log?.('保留尚不能安全迁移的备份: '+item);
  return result;
}

export async function exportBackup(root:string,id:string,dest:string,opts:ChangeOptions={},legacySource=false) {
  backupId(id);const backup=path.join(backups(root),id);await safeDir(backups(root));
  const catalog=await readCatalog(root),record=legacySource?undefined:catalog.value.records[id];if(!record)await safeDir(backup);
  const requested=path.resolve(dest),parent=await fs.realpath(path.dirname(requested));await safeDir(parent);
  const target=path.join(parent,path.basename(requested));
  const backupRoot=await fs.realpath(backups(root));
  const objectRoot=await exists(objects(root)) ? await fs.realpath(objects(root)) : objects(root);
  for(const protectedRoot of [backupRoot,objectRoot]) {
    const rel=path.relative(protectedRoot,target);
    if(rel==='' || (!path.isAbsolute(rel) && rel!=='..' && !rel.startsWith('..'+path.sep)))throw Error('导出目标不能位于备份存储内部');
  }
  if(await exists(target))throw Error('导出目标已存在: '+target);
  const index=record?null:await readIndex(backup),stored=record?.stored??await readStoreBackup(backup);
  if(index && stored)throw Error('备份格式冲突');
  if(!record && !index && (await namedStreams([backup])).length)throw Error('旧备份含 NTFS 附加数据流，当前导出格式无法保留；请使用原备份目录');
  const capture=index || stored ? null : await captureTree(backup);
  const verified=index??stored?.index??capture!.index;
  if(index){await safeDir(manager(root));await safeDir(objects(root));await verifyIndex(root,index);}
  const state={id,backup,target,index:verified,...(record?{catalogRevision:catalog.revision,record}: {})};opts.review?.(state);
  if(!opts.apply)return {id,target,files:verified.files.length,format:index?'deduplicated':stored?'store':'legacy'};
  const stage=path.join(parent,'.sm-export-'+uid());
  try {
    await fs.mkdir(stage);
    for(const d of verified.dirs)await fs.mkdir(path.join(stage,...d.path.split('/')),{recursive:true,mode:d.mode});
    for(const f of verified.files){
      const out=path.join(stage,...f.path.split('/'));await fs.mkdir(path.dirname(out),{recursive:true});
      const ref=stored?.refs.find(item=>f.path.startsWith(item.item+'/'));
      let data:Buffer;
      if(index)data=await verifiedObject(root,f);
      else if(ref) {
        const base=path.join(manager(root),'store',ref.directory);await safeDir(path.join(manager(root),'store'));await safeDir(base);
        const relative=f.path.slice(ref.item.length+1).split('/');let parent=base;
        for(const part of relative.slice(0,-1)){parent=path.join(parent,part);await safeDir(parent);}
        const source=path.join(parent,relative.at(-1)!);const info=await fs.lstat(source);
        if(info.isSymbolicLink()||!info.isFile())throw Error('store 版本文件不安全: '+source);
        data=await fs.readFile(source);
      } else if(record) {
        const encoded=record.files[f.path];if(typeof encoded!=='string')throw Error('备份信息缺失: '+f.path);
        data=Buffer.from(encoded,'base64');
      } else data=await fs.readFile(path.join(backup,...f.path.split('/')));
      if(data.length!==f.size||hash(data)!==f.hash)throw Error('备份内容发生变化: '+f.path);
      await fs.writeFile(out,data,{flag:'wx',mode:f.mode});await fs.chmod(out,f.mode);await fs.utimes(out,f.mtimeMs/1000,f.mtimeMs/1000);
    }
    for(const d of [...verified.dirs].reverse()){const folder=path.join(stage,...d.path.split('/'));await fs.chmod(folder,d.mode);await fs.utimes(folder,d.mtimeMs/1000,d.mtimeMs/1000);}
    await fs.chmod(stage,verified.rootMode);await fs.utimes(stage,verified.rootMtimeMs/1000,verified.rootMtimeMs/1000);
    await restoreWindowsBirthtimes(stage,verified);
    if(!same(contentShape((await captureTree(stage)).index),contentShape(verified)))throw Error('恢复校验失败');
    if(record) {
      const current=await readCatalog(root);if(current.revision!==catalog.revision || !same(current.value.records[id],record))throw Error('备份在导出期间发生变化');
    } else {
      const current=await readIndex(backup),currentStored=await readStoreBackup(backup),currentIndex=current??currentStored?.index??(await captureTree(backup)).index;
      if(Boolean(current)!==Boolean(index)||!same(currentStored,stored)||!same(currentIndex,verified))throw Error('备份在导出期间发生变化');
    }
    if(!same(await fs.realpath(parent),parent))throw Error('导出目录在操作期间发生变化');
    if(await exists(target))throw Error('导出目标已出现: '+target);
    await fs.rename(stage,target);
  } finally {await fs.rm(stage,{recursive:true,force:true});}
  return {id,target,files:verified.files.length,format:index?'deduplicated':stored?'store':'legacy'};
}

export async function removeBackup(root:string,id:string,opts:ChangeOptions={}) {
  backupId(id);const parent=backups(root),dir=path.join(parent,id);await safeDir(parent);
  const catalog=await readCatalog(root),record=catalog.value.records[id];
  if(record) {
    const result={name:id,format:'catalog',files:record.stored.index.files.length};
    opts.review?.({id,record,revision:catalog.revision,result});if(!opts.apply)return result;
    const current=await readCatalog(root);if(current.revision!==catalog.revision || !same(current.value.records[id],record))throw Error('备份在预览后发生变化');
    delete current.value.records[id];await writeCatalog(root,current.value,current.revision);return result;
  }
  await safeDir(dir);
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
    if(ent.name===path.basename(catalogFile(root)))continue;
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
  const id=backupId(path.basename(backup)),catalog=await readCatalog(root),record=catalog.value.records[id];
  if(record){if(record.committed)throw Error('备份已标记完成');record.committed=true;await writeCatalog(root,catalog.value,catalog.revision);return;}
  const dir=path.join(backups(root),id);
  await safeDir(backups(root));await safeDir(dir);
  await fs.writeFile(path.join(dir,'.sm-committed'),'committed\n',{flag:'wx'});
}
async function inspectStoredAssociation(root:string,dir:string,stored:StoreBackup) {
  const meta=stored.index.files.find(file=>file.path==='skill-versions.json'),manifest=stored.index.files.find(file=>file.path==='manifest.json');
  if(!meta || !manifest)return null;
  const read=async(file:BackupFile)=>{
    if(file.path.includes('/'))throw Error('备份信息路径无效');
    const target=path.join(dir,file.path),st=await fs.lstat(target);
    if(st.isSymbolicLink()||!st.isFile())throw Error('备份信息文件不安全');
    const bytes=await fs.readFile(target);if(bytes.length!==file.size || hash(bytes)!==file.hash)throw Error('备份信息内容发生变化');
    return bytes;
  };
  const keys:unknown=JSON.parse((await read(meta)).toString('utf8'));
  const data:unknown=JSON.parse((await read(manifest)).toString('utf8'));
  if(!Array.isArray(keys)||!keys.length||keys.some(key=>typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key)) || !data || typeof data!=='object' || !('groups' in data) || !data.groups || typeof data.groups!=='object')return null;
  const groups=data.groups as Record<string,{directory?:unknown}>;
  const represented=new Set((keys as string[]).map(key=>groups[key]?.directory).filter((value):value is string=>typeof value==='string'));
  if(stored.refs.some(ref=>!represented.has(ref.directory)))return null;
  for(const ref of stored.refs) {
    const source=path.join(manager(root),'store',ref.directory);
    const selected={...stored.index,dirs:stored.index.dirs.filter(d=>d.path===ref.item||d.path.startsWith(ref.item+'/')),files:stored.index.files.filter(f=>f.path.startsWith(ref.item+'/'))};
    const actual=await captureTree(source,ref.item);
    if(!same(contentShape(actual.index),contentShape(selected)))return null;
  }
  const standalone=stored.index.files.filter(file=>!stored.refs.some(ref=>file.path.startsWith(ref.item+'/')));
  if(standalone.some(file=>file.path.includes('/')))return null;
  for(const file of standalone)await read(file);
  const names=[storeIndexName,'.sm-committed',...standalone.map(file=>file.path)].sort();
  return {keys:keys as string[],cleanable:same((await fs.readdir(dir)).sort(),names),fingerprint:hash(Buffer.from(JSON.stringify(stored)))};
}
async function inspectCatalogAssociation(root:string,record:CatalogRecord) {
  if(!record.committed || !record.files['skill-versions.json'] || !record.files['manifest.json'])return null;
  const keys:unknown=JSON.parse(Buffer.from(record.files['skill-versions.json'],'base64').toString('utf8'));
  const data:unknown=JSON.parse(Buffer.from(record.files['manifest.json'],'base64').toString('utf8'));
  if(!Array.isArray(keys)||!keys.length||keys.some(key=>typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key)) || !data || typeof data!=='object' || !('groups' in data) || !data.groups || typeof data.groups!=='object')return null;
  const groups=data.groups as Record<string,{directory?:unknown}>;
  const represented=new Set((keys as string[]).map(key=>groups[key]?.directory).filter((value):value is string=>typeof value==='string'));
  if(record.stored.refs.some(ref=>!represented.has(ref.directory)))return null;
  for(const ref of record.stored.refs) {
    const source=path.join(manager(root),'store',ref.directory),index=record.stored.index;
    const selected={...index,dirs:index.dirs.filter(d=>d.path===ref.item||d.path.startsWith(ref.item+'/')),files:index.files.filter(f=>f.path.startsWith(ref.item+'/'))};
    const actual=await captureTree(source,ref.item);if(!same(contentShape(actual.index),contentShape(selected)))return null;
  }
  return {keys:keys as string[],cleanable:true,fingerprint:hash(Buffer.from(JSON.stringify(record)))};
}
export async function versionBackupAssociations(root:string) {
  const result:Array<{name:string;fingerprint:string;keys:string[];cleanable:boolean}>=[];
  const catalog=await readCatalog(root);
  for(const row of await listBackups(root)) {
    if(row.format==='catalog') {
      try {const association=await inspectCatalogAssociation(root,catalog.value.records[row.name]);if(association)result.push({name:row.name,...association});}
      catch { /* Unverifiable records remain protected. */ }
      continue;
    }
    if(row.format==='store') {
      const dir=path.join(backups(root),row.name),marker=await exists(path.join(dir,'.sm-committed')),stored=await readStoreBackup(dir);
      if(!marker?.isFile() || marker.isSymbolicLink() || !stored)continue;
      try {const association=await inspectStoredAssociation(root,dir,stored);if(association)result.push({name:row.name,...association});}
      catch { /* Unverifiable records remain protected. */ }
      continue;
    }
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
export async function protectedBackupTargets(root:string,ignore?:string,includeEligible=false):Promise<string[]> {
  const targets=new Set<string>();
  const associations=new Map((await versionBackupAssociations(root)).map(item=>[item.name,item]));
  const catalog=await readCatalog(root);
  for(const row of await listBackups(root)) {
    if(row.name===ignore)continue;
    if(row.format==='catalog') {
      const record=catalog.value.records[row.name];if(!includeEligible && associations.get(row.name)?.cleanable)continue;
      for(const ref of record.stored.refs)targets.add(ref.directory.toLowerCase());
      const paths:unknown=JSON.parse(Buffer.from(record.files['paths.json']??'W10=','base64').toString('utf8'));
      if(!Array.isArray(paths))throw Error('备份路径记录无效: '+row.name);
      for(const entry of paths)if(entry && typeof entry==='object' && entry.kind==='link' && typeof entry.target==='string') {
        const name=entry.target.split(/[\\/]+/).filter(Boolean).at(-1);if(name)targets.add(name.toLowerCase());
      }
      if(!paths.length && record.files['manifest.json']) {
        const value:unknown=JSON.parse(Buffer.from(record.files['manifest.json'],'base64').toString('utf8'));
        if(value && typeof value==='object' && 'groups' in value && value.groups && typeof value.groups==='object')for(const group of Object.values(value.groups))if(group && typeof group==='object' && 'directory' in group && typeof group.directory==='string')targets.add(group.directory.toLowerCase());
      }
      continue;
    }
    const dir=path.join(backups(root),row.name),index=await readIndex(dir);
    const stored=await readStoreBackup(dir);
    if(stored && !includeEligible && associations.get(row.name)?.cleanable)continue;
    if(stored)for(const ref of stored.refs)targets.add(ref.directory.toLowerCase());
    const marker=await exists(path.join(dir,'.sm-committed'));
    const metadata=index?.files.find(file=>file.path==='skill-versions.json');
    if(!includeEligible && metadata && marker?.isFile() && !marker.isSymbolicLink()) {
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
async function verifyRemovableBackup(root:string,dir:string,fingerprint:string) {
  await safeDir(dir);
  const marker=await exists(path.join(dir,'.sm-committed'));
  if(!marker?.isFile() || marker.isSymbolicLink())throw Error('待清理备份状态已变化: '+dir);
  const stored=await readStoreBackup(dir);
  if(stored) {
    const association=await inspectStoredAssociation(root,dir,stored);
    if(!association?.cleanable || association.fingerprint!==fingerprint)throw Error('待清理备份已变化: '+dir);
    return;
  }
  if(!same((await fs.readdir(dir)).sort(),['.sm-committed',indexName].sort()))throw Error('备份含未登记文件，拒绝清理: '+dir);
  const index=await readIndex(dir);
  if(!index || hash(Buffer.from(JSON.stringify(index)))!==fingerprint)throw Error('待清理备份已变化: '+dir);
  await verifyIndex(root,index);
}
export async function stageVersionBackups(root:string,live:Set<string>,allowed:Array<{name:string;fingerprint:string}>) {
  const existingOrphans=new Set((await gcPlan(root)).orphans.map(item=>item.name));
  const available=new Map((await planVersionBackups(root,live)).map(row=>[row.name,row.fingerprint]));
  for(const row of allowed)if(available.get(row.name)!==row.fingerprint)throw Error('待清理备份或版本引用已变化: '+row.name);
  const held:Array<{original:string;path:string;fingerprint:string}>=[];
  const catalog=await readCatalog(root),catalogHeld:Record<string,CatalogRecord>={};
  let journal:string|undefined,catalogMoved=false,catalogRevision:string|null=null;
  const rollback=async()=>{
    if(catalogMoved) {
      const current=await readCatalog(root);
      for(const [id,record] of Object.entries(catalogHeld)) {
        if(Object.hasOwn(current.value.records,id))throw Error('备份恢复时编号已存在: '+id);
        current.value.records[id]=record;
      }
      await writeCatalog(root,current.value,current.revision);catalogMoved=false;
    }
    for(const item of [...held].reverse())if(await exists(item.path))await fs.rename(item.path,item.original);
    if(journal)await fs.rm(journal,{force:true});
  };
  try {
    for(const row of allowed) {
      const record=catalog.value.records[row.name];
      if(record) {
        const association=await inspectCatalogAssociation(root,record);
        if(!association?.cleanable || association.fingerprint!==row.fingerprint)throw Error('待清理备份已变化: '+row.name);
        catalogHeld[row.name]=record;continue;
      }
      await safeDir(backups(root));
      const original=path.join(backups(root),backupId(row.name));await safeDir(original);
      await verifyRemovableBackup(root,original,row.fingerprint);
      const target=path.join(backups(root),'.sm-retention-'+uid());
      await fs.rename(original,target);held.push({original,path:target,fingerprint:row.fingerprint});await safeDir(target);
      const movedMarker=await exists(path.join(target,'.sm-committed'));
      if(!movedMarker?.isFile() || movedMarker.isSymbolicLink())throw Error('清理期间备份状态已变化: '+row.name);
    }
    if(Object.keys(catalogHeld).length) {
      journal=path.join(backups(root),'.sm-retention-'+uid());
      await fs.writeFile(journal,JSON.stringify({records:catalogHeld})+'\n',{flag:'wx',mode:0o600});
      for(const id of Object.keys(catalogHeld))delete catalog.value.records[id];
      await writeCatalog(root,catalog.value,catalog.revision);catalogMoved=true;
      catalogRevision=(await readCatalog(root)).revision;
    }
  } catch(error) {await rollback();throw error;}
  return {rollback,commit:async()=>{
    if(catalogMoved) {
      const current=await readCatalog(root);
      if(current.revision!==catalogRevision || Object.keys(catalogHeld).some(id=>Object.hasOwn(current.value.records,id)))throw Error('清理期间备份信息发生变化');
    }
    for(const item of held)await verifyRemovableBackup(root,item.path,item.fingerprint);
    for(const item of held)await fs.rm(item.path,{recursive:true});
    if(catalogMoved) {if(journal)await fs.rm(journal,{force:true});journal=undefined;catalogMoved=false;}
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

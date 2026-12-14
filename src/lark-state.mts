export interface LarkManagedEvidence {
  name:string;
  source:string;
  ref:string;
  commit:string;
  actual:string;
  upstream:string;
}
export interface LarkEvidence {
  version:string;
  official:string[];
  commit:string;
  managed:LarkManagedEvidence[];
}
export interface LarkState {
  version:string;
  source_identity:string;
  layout:'separate';
  official_skills:string[];
  updated_skills:string[];
  added_official_skills:string[];
  skipped_deleted_skills:string[];
  updated_at:string;
}
const versionPattern=/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const namePattern=/^lark-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const commitPattern=/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i;
function names(value:unknown,label:string):string[] {
  if (!Array.isArray(value) || value.some(item=>typeof item !== 'string' || !namePattern.test(item)) || new Set(value).size !== value.length) throw Error('无效的 Lark skill 列表: '+label);
  return [...value].sort();
}
function validatePrior(input:unknown) {
  if (input === null) return;
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Lark 状态格式无效');
  const state=input as Record<string,unknown>;
  const allowed=new Set(['version','source_identity','layout','official_skills','official_skills_unknown','updated_skills','added_official_skills','skipped_deleted_skills','updated_at']);
  if (Object.keys(state).some(key=>!allowed.has(key)) || typeof state.version !== 'string' || !versionPattern.test(state.version) ||
    (state.source_identity !== undefined && state.source_identity !== '' && state.source_identity !== 'official') ||
    (state.layout !== undefined && state.layout !== '' && state.layout !== 'separate') ||
    (state.official_skills_unknown !== undefined && typeof state.official_skills_unknown !== 'boolean') ||
    typeof state.updated_at !== 'string' || Number.isNaN(Date.parse(state.updated_at))) throw Error('不支持或无法验证现有 Lark 状态');
  for (const field of ['official_skills','updated_skills','added_official_skills','skipped_deleted_skills']) names(state[field],field);
}
/** Produces state metadata only; callers must independently verify all supplied file and CLI evidence. */
export function planLarkState(input:{before:unknown; evidence:LarkEvidence; updated:string[]; now:string}):LarkState {
  validatePrior(input.before);
  const {evidence}=input;
  if (!versionPattern.test(evidence.version) || !commitPattern.test(evidence.commit) || Number.isNaN(Date.parse(input.now))) throw Error('Lark CLI 版本、提交或时间无效');
  const official=names(evidence.official,'official');
  if (!official.length || !evidence.managed.length) throw Error('缺少已验证的 Lark skill 证据');
  const selected=new Set<string>();
  for (const entry of evidence.managed) {
    if (!official.includes(entry.name) || entry.source !== 'larksuite/cli' || entry.ref !== 'v'+evidence.version ||
      entry.commit.toLowerCase() !== evidence.commit.toLowerCase() || !entry.actual || entry.actual !== entry.upstream) throw Error('Lark skill 的来源、版本或内容不一致: '+entry.name);
    selected.add(entry.name);
  }
  const updated=names(input.updated,'updated');
  if (updated.some(name=>!selected.has(name))) throw Error('不能将未核实的 skill 标记为已更新');
  return {version:evidence.version,source_identity:'official',layout:'separate',official_skills:official,updated_skills:updated,added_official_skills:[],skipped_deleted_skills:[],updated_at:input.now};
}

import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

export interface LarkStateFile {
  file:string;
  parent:string;
  bytes:Buffer|null;
  mode:number|null;
  missingDirs:string[];
}
export interface WrittenLarkState { before:LarkStateFile; after:LarkStateFile }
export function larkStatePath(env:NodeJS.ProcessEnv=process.env,home:string=os.homedir()) {
  const configured=env.LARKSUITE_CLI_CONFIG_DIR;
  return path.join(configured ? path.resolve(configured) : path.join(home,'.lark-cli'),'skills-state.json');
}
export async function captureLarkStateFile(file:string):Promise<LarkStateFile> {
  if (!path.isAbsolute(file) || path.basename(file) !== 'skills-state.json') throw Error('Lark 状态路径无效');
  const dir=path.dirname(file),missingDirs:string[]=[];
  let cursor=dir;
  for(;;) {
    try {
      const info=await fs.lstat(cursor);
      if(info.isSymbolicLink() || !info.isDirectory())throw Error('Lark 状态目录是链接或不是目录');
      break;
    } catch(error) {
      if(!(error instanceof Error && 'code' in error && error.code==='ENOENT'))throw error;
      missingDirs.push(cursor);const next=path.dirname(cursor);if(next===cursor)throw Error('无法核对 Lark 状态目录');cursor=next;
    }
  }
  const parent=path.resolve(await fs.realpath(cursor),path.relative(cursor,dir));
  if(missingDirs.length)return {file,parent,bytes:null,mode:null,missingDirs};
  let stat;
  try {stat=await fs.lstat(file);} catch (error) {
    if (error instanceof Error && 'code' in error && error.code==='ENOENT') return {file,parent,bytes:null,mode:null,missingDirs};
    throw error;
  }
  if (stat.isSymbolicLink() || !stat.isFile()) throw Error('Lark 状态文件是链接或不是普通文件');
  if (stat.size>1024*1024) throw Error('Lark 状态文件过大');
  const bytes=await fs.readFile(file);
  if (bytes.length!==stat.size || await fs.realpath(dir)!==parent) throw Error('读取时 Lark 状态发生变化');
  return {file,parent,bytes,mode:stat.mode&0o777,missingDirs};
}
function sameStateFile(left:LarkStateFile,right:LarkStateFile) {
  return left.file===right.file && left.parent===right.parent && left.mode===right.mode &&
    JSON.stringify(left.missingDirs)===JSON.stringify(right.missingDirs) &&
    (left.bytes===null ? right.bytes===null : right.bytes!==null && left.bytes.equals(right.bytes));
}
async function removeCreatedDirectories(before:LarkStateFile,dirs:string[]) {
  const targetDir=path.dirname(before.file);
  for(const directory of dirs) {
    const info=await fs.lstat(directory);
    const expected=path.resolve(before.parent,path.relative(targetDir,directory));
    if(info.isSymbolicLink() || !info.isDirectory() || await fs.realpath(directory)!==expected)throw Error('恢复目录期间路径发生变化: '+directory);
    await fs.rmdir(directory);
  }
}
async function replaceStateFile(expected:LarkStateFile,bytes:Buffer|null,mode:number|null,recover=true):Promise<LarkStateFile> {
  if (!sameStateFile(await captureLarkStateFile(expected.file),expected)) throw Error('Lark 状态文件已变化，请重新预览');
  if (bytes===null) {
    if (expected.bytes!==null) await fs.unlink(expected.file);
    return captureLarkStateFile(expected.file);
  }
  const temp=path.join(path.dirname(expected.file),'.sm-lark-'+crypto.randomUUID()),created:string[]=[];
  let renamed=false;
  try {
    for(const directory of [...expected.missingDirs].reverse()) {await fs.mkdir(directory,{mode:0o700});created.unshift(directory);}
    const ready={...expected,missingDirs:[]};
    if(!sameStateFile(await captureLarkStateFile(expected.file),ready))throw Error('Lark 状态目录已变化，请重新预览');
    await fs.writeFile(temp,bytes,{flag:'wx',mode:mode??0o600});
    if (!sameStateFile(await captureLarkStateFile(expected.file),ready)) throw Error('Lark 状态文件已变化，请重新预览');
    await fs.rename(temp,expected.file);renamed=true;
    const written=await captureLarkStateFile(expected.file);
    if (!written.bytes?.equals(bytes)) throw Error('Lark 状态写入校验失败');
    return written;
  } catch(error) {
    const failures:string[]=[];
    try {await fs.rm(temp,{force:true});}catch(failure){failures.push(failure instanceof Error?failure.message:String(failure));}
    if(renamed && recover)try {
      const current=await captureLarkStateFile(expected.file);
      if(!current.bytes?.equals(bytes))throw Error('写入后状态文件已被其他进程修改');
      await replaceStateFile(current,expected.bytes,expected.mode,false);
    } catch(failure){failures.push(failure instanceof Error?failure.message:String(failure));}
    if(created.length)try {await removeCreatedDirectories(expected,created);}catch(failure){failures.push(failure instanceof Error?failure.message:String(failure));}
    if(failures.length)throw Error((error instanceof Error?error.message:String(error))+'；Lark 状态恢复失败: '+failures.join('；'),{cause:error});
    throw error;
  } finally { await fs.rm(temp,{force:true}); }
}
export async function writeLarkStateFile(before:LarkStateFile,bytes:Buffer):Promise<WrittenLarkState> {
  return {before,after:await replaceStateFile(before,bytes,before.mode)};
}
export async function restoreLarkStateFile(written:WrittenLarkState) {
  await replaceStateFile(written.after,written.before.bytes,written.before.mode);
  if(written.before.missingDirs.length)await removeCreatedDirectories(written.before,written.before.missingDirs);
}

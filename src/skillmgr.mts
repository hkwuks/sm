#!/usr/bin/env node
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { createTwoFilesPatch } from 'diff';
import { parse as parseYaml } from 'yaml';
import { resolveSource, installSkills, getSupportedAgents, detectAgents, searchSkills } from 'skills';
import { targetRecord, verifyTarget, nestedPaths, resolvedDirectory } from './targets.mjs';
import { assertNotExternallyManaged } from './ownership.mjs';
import type { Manifest, SkillEntry, Snapshot, RegisterOptions, UpdateOptions, FetchSkill, VersionReader, StageResult, Log, Ask, TargetOptions } from './types.mjs';

export const agents = ['codex', 'claude', 'dsh', 'opencode'];

const uid = () => crypto.randomUUID();
const missing = (error: unknown) => error instanceof Error && 'code' in error && error.code === 'ENOENT';
const namePattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const badKeys = new Set(['constructor', 'prototype', '__proto__']);
const sha = (bytes: Uint8Array) => crypto.createHash('sha256').update(bytes).digest('hex');
const output: Log = text => console.log(text);
const errorMessage = (error: unknown): string => error instanceof Error ? error.message : String(error);

export function validateName(name: string) {
  if (typeof name !== 'string' || !namePattern.test(name) || badKeys.has(name)) throw Error('无效的 skill 名称');
  return name;
}
export function nativeOwner(name: string) {
  if (name.startsWith('lark-')) return 'lark-cli：请先核实所属 CLI；官方共享规则要求使用 lark-cli update 同步更新';
  if (name === 'agent-browser') return 'agent-browser：skill 内容由已安装的 CLI 提供，请使用 agent-browser skills get';
  return null;
}
async function statSafe(p: string) { try { return await fs.lstat(p); } catch (err) { if (missing(err)) return null; throw err; } }
async function assertNoLink(p: string) {
  const s = await statSafe(p);
  if (s?.isSymbolicLink()) throw Error(`拒绝处理链接: ${p}`);
  return s;
}
export async function snapshot(dir: string) {
  const st = await assertNoLink(dir);
  if (!st) return null;
  if (!st.isDirectory()) throw Error(`不是目录: ${dir}`);
  const files: Snapshot = {};
  async function walk(base: string, rel = '') {
    for (const entry of await fs.readdir(base, { withFileTypes: true })) {
      const sub = rel ? `${rel}/${entry.name}` : entry.name;
      const full = path.join(base, entry.name);
      const info = await assertNoLink(full);
      if (!info) throw Error(`文件在扫描期间消失: ${full}`);
      if (info.isDirectory()) await walk(full, sub);
      else if (info.isFile()) files[sub] = sha(await fs.readFile(full));
      else throw Error(`不支持的文件类型: ${full}`);
    }
  }
  await walk(dir);
  return Object.fromEntries(Object.entries(files).sort(([a],[b]) => a.localeCompare(b)));
}
const same = (a: unknown,b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export async function agentDirectory(root: string, agent: string, data: Manifest | null = null) {
  data ??= await readManifest(root);
  if (data.targets && Object.hasOwn(data.targets, agent)) return verifyTarget(data.targets[agent]);
  if (!agents.includes(agent)) throw Error('未知 Agent：请先配置安装目录');
  const agentDir = path.join(root, agent), base = path.join(agentDir, 'skills');
  if (!(await assertNoLink(agentDir))?.isDirectory() || !(await assertNoLink(base))?.isDirectory()) throw Error(`Agent skills 目录不存在: ${base}`);
  return fs.realpath(base);
}
export async function targetPath(root: string, agent: string, name: string) {
  validateName(name);
  return path.join(await agentDirectory(root, agent), name);
}
const manifestPath = (root: string) => path.join(root, 'skill-manager', 'manifest.json');
export async function readManifest(root: string): Promise<Manifest> {
  const file = manifestPath(root);
  const stat = await assertNoLink(file);
  if (!stat) return {version: 1, entries: {}};
  const obj = JSON.parse(await fs.readFile(file, 'utf8'));
  if (obj.version !== 1 || !obj.entries || typeof obj.entries !== 'object' || Array.isArray(obj.entries)) throw Error('无法识别的清单格式');
  return obj;
}
export async function saveManifest(root: string, data: Manifest) {
  const file = manifestPath(root), tmp = path.join(path.dirname(file), `.manifest-${uid()}.tmp`);
  await fs.mkdir(path.dirname(file), {recursive: true});
  try {
    await fs.writeFile(tmp, JSON.stringify(data, null, 2) + '\n', {flag: 'wx'});
    await fs.rename(tmp, file);
  } finally { await fs.rm(tmp, {force: true}); }
}
export async function withLock<T>(root: string, fn: () => Promise<T>): Promise<T> {
  const parent = path.dirname(manifestPath(root)), lock = path.join(parent, '.skillmgr-lock');
  await fs.mkdir(parent, {recursive: true});
  try { await fs.mkdir(lock); } catch (err) { if (err instanceof Error && 'code' in err && err.code === 'EEXIST') throw Error(`另一个操作正在运行或锁未清理: ${lock}`); throw err; }
  try { return await fn(); } finally { await fs.rmdir(lock); }
}
function safeSource(source: string) {
  if (!source || source.startsWith('-') || source.includes('\0')) throw Error('无效来源');
  try { const url = new URL(source); if (url.username || url.password || url.search) throw Error('来源地址不得包含凭据或查询参数'); }
  catch (err) { if (err instanceof Error && err.message.includes('不得')) throw err; }
  return source;
}
async function stageSkill(entry: SkillEntry, name: string, stage: string): Promise<StageResult> {
  let source;
  try {
    source = await resolveSource(safeSource(entry.source), {cwd: stage, ...(entry.ref ? {ref: entry.ref} : {})});
    const warnings: string[] = [];
    const result = await installSkills(source, {cwd: stage, scope: 'project', skills: [name], agents: ['universal'], mode: 'copy', lockfile: false, telemetry: false, duplicates: 'error', symlinks: 'reject', onWarning: w => warnings.push(w.message)});
    if (warnings.length || result.failed.length) throw Error([...warnings, ...result.failed.map(e => e.message)].join('\n'));
    const dir = path.join(stage, '.agents', 'skills', name);
    if (!await snapshot(dir) || !(await statSafe(path.join(dir, 'SKILL.md')))?.isFile()) throw Error('来源中未找到预期 skill');
    return {dir, commit: source.source.commit ?? null};
  } finally { if (source) await source.dispose(); }
}
export async function inStage<T>(entry: SkillEntry, name: string, fn: (stage: StageResult) => Promise<T>, fetch: FetchSkill = stageSkill): Promise<T> {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), 'skillmgr-'));
  try { const resolved = await fetch(entry, name, stage); return await fn(resolved); }
  finally { await fs.rm(stage, {recursive: true, force: true}); }
}
function changeList(before: Snapshot | null, after: Snapshot | null) {
  const paths = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].sort();
  return paths.filter(p => before?.[p] !== after?.[p]).map(p => ({name: p, kind: !before?.[p] ? '新增' : !after?.[p] ? '删除' : '修改'}));
}
export async function showDiff(oldDir: string, newDir: string, before: Snapshot | null, after: Snapshot | null, details = true, log: Log = output) {
  const changes = changeList(before, after);
  if (!changes.length) { log('文件内容相同'); return; }
  for (const item of changes) {
    log(`${item.kind} ${item.name}`);
    if (!details) continue;
    const a = before?.[item.name] ? await fs.readFile(path.join(oldDir, item.name)) : Buffer.alloc(0);
    const b = after?.[item.name] ? await fs.readFile(path.join(newDir, item.name)) : Buffer.alloc(0);
    if (a.includes(0) || b.includes(0)) { log('  二进制文件'); continue; }
    log(createTwoFilesPatch('当前/' + item.name, '上游/' + item.name, a.toString('utf8'), b.toString('utf8')));
  }
}
async function protectExternal(root: string,data: Manifest,agent: string,name: string) {
  const record = data.targets?.[agent];
  const physical = await agentDirectory(root,agent,data);
  const paths = new Set([physical, ...(record?.directory ? [record.directory] : [])]);
  for (const dir of paths) await assertNotExternallyManaged(dir,name);
}
function getEntry(data: Manifest, agent: string, name: string): SkillEntry | null { return Object.hasOwn(data.entries, agent) && Object.hasOwn(data.entries[agent], name) ? data.entries[agent][name] : null; }
export async function list(root: string, data: Manifest, log: Log = output) {
  const knownAgents = [...new Set([...agents, ...Object.keys(data.targets ?? {})])];
  for (const agent of knownAgents) {
    let dir;
    try { dir = await agentDirectory(root, agent, data); } catch (error) { log(`${agent}: ${errorMessage(error)}`); continue; }
    const exists = await statSafe(dir);
    if (!exists) log(`${agent}: 目录不存在`);
    const seen = new Set<string>();
    for (const ent of (exists ? await fs.readdir(dir, {withFileTypes: true}) : []).sort((a,b) => a.name.localeCompare(b.name))) {
      if (ent.name.startsWith('.') || (!ent.isDirectory() && !ent.isSymbolicLink())) continue;
      seen.add(process.platform === 'win32' ? ent.name.toLowerCase() : ent.name);
      const owner = nativeOwner(ent.name), entry = getEntry(data, agent, ent.name);
      let label = owner ? 'CLI 管理: ' + owner : entry?.source ?? '未登记';
      if (ent.isSymbolicLink()) {
        if (entry?.mode === 'shared') {
          try { await inspectTarget(root, ent.name, entry, path.join(dir, ent.name)); label += ' [共享]'; }
          catch (error) { label += ' [链接异常: ' + errorMessage(error) + ']'; }
        } else {
          let related = null;
          if (!entry) {
            for (const peer of await sameDestinationPeers(root,data,agent,ent.name)) {
              const other = getEntry(data,peer,ent.name);
              if (other?.mode !== 'shared') continue;
              try { await inspectTarget(root,ent.name,other,path.join(dir,ent.name)); related=peer; break; } catch {}
            }
          }
          label += related ? ` [与 ${related} 共用目录]` : ' [外部链接]';
        }
      } else if (entry?.mode === 'copy') label += ' [独立]';
      log(`${agent.padEnd(9)} ${ent.name.padEnd(35)} ${label}`);
    }
    for (const [name, entry] of Object.entries(data.entries[agent] ?? {})) {
      if (!seen.has(process.platform === 'win32' ? name.toLowerCase() : name)) log(`${agent.padEnd(9)} ${name.padEnd(35)} ${entry.source} [已登记，未安装或缺失]`);
    }
  }
}
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function readDeclaredBins(value: unknown): unknown {
  if (!isRecord(value) || !isRecord(value.metadata) || !isRecord(value.metadata.requires)) return undefined;
  return value.metadata.requires.bins;
}
export async function declaredBins(dir: string): Promise<string[]> {
  const file = path.join(dir, 'SKILL.md');
  const info = await statSafe(file);
  if (!info) return [];
  const text = (await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, '');
  const match = text.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|\s*$)/);
  if (!match) return [];
  const header: unknown = parseYaml(match[1]);
  const bins = readDeclaredBins(header);
  if (bins === undefined) return [];
  if (!Array.isArray(bins) || bins.some(x => typeof x !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(x))) throw Error('skill CLI 依赖声明无效');
  return [...new Set(bins)];
}
export async function verifyDeclaredCli(entry: SkillEntry, dirs: string[]) {
  const found = new Set();
  for (const dir of dirs) for (const bin of await declaredBins(dir)) found.add(bin);
  if (found.size && (!entry.cli || found.size !== 1 || !found.has(entry.cli.name) || !entry.ref))
    throw Error('skill 声明依赖 CLI: ' + [...found].join(', ') + '；需要已验证的 CLI 版本与来源 ref，无法确定时禁止通用更新');
}
function readCliVersion(cli: string): Promise<string> {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(cli)) throw Error('CLI 名称无效');
  return new Promise<string>((resolve, reject) => {
    const win = process.platform === 'win32';
    const command = win ? 'powershell.exe' : cli;
    const args = win ? ['-NoLogo','-NoProfile','-NonInteractive','-Command', `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $cmd = Get-Command -Name '${cli}' -CommandType Application -ErrorAction Stop | Select-Object -First 1 -ExpandProperty Source; & $cmd --version`] : ['--version'];
    const child = spawn(command, args, {shell: false, windowsHide: true, stdio: ['ignore','pipe','pipe']});
    let out = '', errout = '';
    child.stdout.on('data', c => { out += c; if (out.length > 16384) child.kill(); });
    child.stderr.on('data', c => { errout += c; if (errout.length > 16384) child.kill(); });
    const timer = setTimeout(() => child.kill(), 10000);
    child.on('error', err => { clearTimeout(timer); reject(err); });
    child.on('close', code => { clearTimeout(timer); if (code !== 0) reject(Error(`无法读取 ${cli} 版本: ${errout.trim()}`)); else resolve(out.trim()); });
  });
}
export async function verifyCli(entry: SkillEntry, getVersion: VersionReader = readCliVersion) {
  if (!entry.cli) return;
  const text = await getVersion(entry.cli.name);
  const match = text.match(/\b\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?\b/);
  if (!match || match[0] !== entry.cli.version) throw Error(`${entry.cli.name} 版本不匹配：要求 ${entry.cli.version}，实际 ${text || '未知'}`);
}
const samePhysical = (a: string,b: string) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
function groupKey(name: string, entry: SkillEntry) {
  return sha(Buffer.from(JSON.stringify([name, entry.source, entry.ref, entry.cli])));
}
function safeSharedName(name: string) {
  const trimmed = name.replace(/\.+$/, '');
  const base = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(trimmed) ? `skill-${trimmed}` : trimmed;
  return base || 'skill';
}
function validSharedDirectory(name: unknown): name is string {
  return typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name) && !name.endsWith('.') && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
}
async function allocateSharedDirectory(root: string, data: Manifest, name: string) {
  const store = path.join(root, 'skill-manager', 'store');
  for (const p of [path.dirname(store), store]) {
    const info = await assertNoLink(p);
    if (info && !info.isDirectory()) throw Error(`共享目录不是目录: ${p}`);
  }
  const used = new Set(Object.values(data.groups ?? {}).map(group => {
    if (!validSharedDirectory(group.directory)) throw Error('共享目录记录无效，请先迁移旧数据');
    return group.directory.toLowerCase();
  }));
  try { for (const item of await fs.readdir(store)) used.add(item.toLowerCase()); }
  catch (error) { if (!missing(error)) throw error; }
  const base = safeSharedName(name);
  let candidate = base;
  for (let suffix = 2; used.has(candidate.toLowerCase()); suffix++) candidate = `${base}-${suffix}`;
  return candidate;
}
async function sharedLocation(root: string, name: string, entry: SkillEntry) {
  if (entry.sharedKey !== groupKey(name, entry) || !validSharedDirectory(entry.sharedDir)) throw Error('共享记录无效，请先迁移旧数据');
  const manager = path.join(root, 'skill-manager'), store = path.join(manager, 'store'), canonical = path.join(store, entry.sharedDir);
  for (const p of [manager, store, canonical]) {
    const info = await assertNoLink(p);
    if (info && !info.isDirectory()) throw Error(`共享目录不是目录: ${p}`);
  }
  return canonical;
}
async function inspectTarget(root: string, name: string, entry: SkillEntry, dest: string): Promise<{kind:'missing' | 'directory' | 'link'; content: Snapshot | null}> {
  const info = await statSafe(dest);
  if (!info) return {kind:'missing', content:null};
  if (!info.isSymbolicLink()) return {kind:'directory', content:await snapshot(dest)};
  if (entry.mode !== 'shared') throw Error(`拒绝操作未管理链接: ${dest}`);
  const shared = await sharedLocation(root, name, entry);
  let actual, expected;
  try { actual = await fs.realpath(dest); expected = await fs.realpath(shared); }
  catch { throw Error(`共享链接损坏: ${dest}`); }
  if (!samePhysical(actual, expected)) throw Error(`共享链接目标已改变: ${dest}`);
  return {kind:'link', content:await snapshot(shared)};
}
export async function sameDestinationPeers(root: string, data: Manifest, agent: string, name: string) {
  const dest = await targetPath(root,agent,name), peers=[];
  for (const other of new Set([...agents,...Object.keys(data.targets ?? {})])) {
    if (other === agent) continue;
    let candidate;
    try { candidate=await targetPath(root,other,name); }
    catch (error) { if (data.targets?.[other]) throw error; continue; }
    if (samePhysical(candidate,dest)) peers.push(other);
  }
  return peers.sort();
}
async function reportDestinationPeers(root: string,data: Manifest,agent: string,name: string) {
  const peers=await sameDestinationPeers(root,data,agent,name);
  if (peers.length) output(`注意：${peers.join(', ')} 也配置为同一目录，可能同时读取该 skill。`);
}
async function ensureNoCollision(root: string, data: Manifest, agent: string, name: string, entry: SkillEntry) {
  const dest = await targetPath(root, agent, name), conflicts = [];
  for (const [other, entries] of Object.entries(data.entries)) {
    if (other === agent || !Object.hasOwn(entries,name)) continue;
    const otherDest = await targetPath(root, other, name);
    if (!samePhysical(dest, otherDest)) continue;
    const candidate = entries[name];
    if (entry.mode !== 'shared' || candidate.mode !== 'shared' || candidate.sharedKey !== entry.sharedKey) conflicts.push(other);
  }
  if (conflicts.length) throw Error(`目标目录与 ${conflicts.join(', ')} 相同，不能保持独立或不同来源版本`);
}
async function linkedRefs(root: string, data: Manifest, name: string, key: string | undefined, canonical: string) {
  const refs: Array<{agent:string;dest:string}> = [];
  for (const [agent, entries] of Object.entries(data.entries)) {
    const entry = entries[name];
    if (!entry || entry.mode !== 'shared' || entry.sharedKey !== key) continue;
    if (entry.sharedDir !== path.basename(canonical)) throw Error('共享目录记录不一致，拒绝操作');
    const dest = await targetPath(root, agent, name), info = await statSafe(dest);
    if (!info?.isSymbolicLink()) continue;
    const item = await inspectTarget(root, name, entry, dest);
    if (item.kind !== 'link') throw Error(`无效共享引用: ${dest}`);
    refs.push({agent, dest});
  }
  return refs.sort((a,b) => a.agent.localeCompare(b.agent));
}
async function updateShared(root: string, data: Manifest, agent: string, name: string, entry: SkillEntry, dest: string, opts: UpdateOptions) {
  await ensureNoCollision(root, data, agent, name, entry);
  const canonical = await sharedLocation(root, name, entry);
  const sharedKey = entry.sharedKey;
  if (!sharedKey) throw Error('共享记录缺失');
  const group = data.groups?.[sharedKey];
  if (!group || group.directory !== entry.sharedDir) throw Error('共享目录记录不一致，拒绝操作');
  if (Object.entries(data.groups ?? {}).some(([key, other]) => key !== sharedKey && validSharedDirectory(other.directory) && other.directory.toLowerCase() === group.directory.toLowerCase())) throw Error('共享目录被多个来源占用，拒绝操作');
  const stored = await snapshot(canonical), before = await inspectTarget(root, name, entry, dest);
  const storeConflict = stored === null ? group.baseline !== null : group.baseline === null || !same(stored, group.baseline);
  const targetConflict = before.kind === 'directory' && (entry.baseline === null || !same(before.content, entry.baseline));
  const refs = await linkedRefs(root, data, name, sharedKey, canonical);
  return inStage(entry, name, async ({dir, commit}) => {
    const remote = await snapshot(dir);
    await verifyDeclaredCli(entry, [dir, ...(before.content ? [dest] : [])]);
    output(`${agent}/${name}：共享模式，实际共享目录 ${canonical}`);
    const affected = [...new Set([agent, ...refs.map(x=>x.agent)])];
    output(`更新影响的已登记 Agent: ${affected.join(', ')}`);
    await reportDestinationPeers(root,data,agent,name);
    await showDiff(dest, dir, before.content, remote, opts.details !== false);
    if (storeConflict || targetConflict) {
      const baseline = storeConflict ? group.baseline : entry.baseline;
      const current = storeConflict ? stored : before.content;
      const changed = changeList(baseline, current);
      output(baseline === null ? '基线未知，无法确认本地修改。' : `相对登记基线的变化: ${changed.map(x => x.name).join(', ') || '内容缺失'}`);
      if (opts.apply) throw Error(storeConflict ? '共享内容缺失或有本地修改，拒绝覆盖' : '基线未知或本地有修改，拒绝覆盖');
      output('仅预览；本地修改或未知基线将阻止应用。');
      return;
    }
    if (before.kind !== 'link') output(`将创建共享链接: ${dest}`);
    if (!opts.apply) { output('仅预览；使用 --apply 并确认后应用。'); return; }
    if (before.kind === 'link' && same(stored, remote)) { output('无需更新。'); return; }
    if (!await (opts.confirm ?? confirmation)()) throw Error('已取消更新');
    const storeParent = path.dirname(canonical), destParent = path.dirname(dest);
    await fs.mkdir(storeParent,{recursive:true}); await fs.mkdir(destParent,{recursive:true});
    await sharedLocation(root, name, entry);
    const next = path.join(storeParent, `.sm-new-${uid()}`), oldStore = path.join(storeParent, `.sm-old-${uid()}`), oldTarget = path.join(destParent, `.sm-old-${uid()}`);
    let storedMoved=false, storedNew=false, targetMoved=false, linked=false;
    try {
      await fs.cp(dir,next,{recursive:true,errorOnExist:true,force:false});
      const now = await inspectTarget(root,name,entry,dest);
      if (!same(await snapshot(next),remote) || !same(await snapshot(canonical),stored) || now.kind !== before.kind || !same(now.content,before.content)) throw Error('文件在预览期间改变，取消更新');
      const nowRefs = await linkedRefs(root,data,name,sharedKey,canonical);
      if (JSON.stringify(nowRefs) !== JSON.stringify(refs)) throw Error('共享引用在预览期间改变，取消更新');
      await ensureNoCollision(root,data,agent,name,entry);
      for (const ref of refs) await protectExternal(root,data,ref.agent,name);
      await protectExternal(root,data,agent,name);
      if (stored !== null) { await fs.rename(canonical,oldStore); storedMoved=true; }
      await fs.rename(next,canonical); storedNew=true;
      if (before.kind !== 'link') {
        if (before.kind === 'directory') { await fs.rename(dest,oldTarget); targetMoved=true; }
        await fs.symlink(canonical,dest,process.platform === 'win32' ? 'junction' : 'dir'); linked=true;
      }
      group.baseline=remote; group.commit=commit;
      entry.baseline=remote; entry.commit=commit;
      for (const ref of refs) { data.entries[ref.agent][name].baseline=remote; data.entries[ref.agent][name].commit=commit; }
      await (opts.save ?? saveManifest)(root,data);
    } catch (error) {
      if (linked) await fs.unlink(dest);
      if (targetMoved) await fs.rename(oldTarget,dest);
      if (storedNew) await fs.rm(canonical,{recursive:true,force:true});
      if (storedMoved) await fs.rename(oldStore,canonical);
      throw error;
    } finally { await fs.rm(next,{recursive:true,force:true}); }
    if (targetMoved) await fs.rm(oldTarget,{recursive:true});
    if (storedMoved) await fs.rm(oldStore,{recursive:true});
    output('共享更新完成。');
  }, opts.fetch);
}

export async function register(root: string, agent: string, name: string, source: string, options: RegisterOptions = {}, fetch?: FetchSkill) {
  const owner = nativeOwner(name);
  if (owner) throw Error(`该 skill 由 CLI 维护，禁止通过通用来源覆盖。${owner}`);
  safeSource(source);
  if (Boolean(options.cli) !== Boolean(options.cliVersion) || (options.cli && !options.ref)) throw Error('CLI 绑定必须同时指定 --cli、--cli-version 和已验证的 --ref');
  if (options.cliVersion && !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(options.cliVersion)) throw Error('CLI 版本必须是完整版本号');
  await withLock(root, async () => {
    const data = await readManifest(root), dest = await targetPath(root, agent, name);
    if (getEntry(data, agent, name)) throw Error('已登记；不会覆盖原登记信息');
    await protectExternal(root,data,agent,name);
    const mode = options.mode ?? 'shared';
    if (!['shared','copy'].includes(mode)) throw Error('模式必须为 shared 或 copy');
    const entry: SkillEntry = {source, ref: options.ref ?? null, cli: options.cli && options.cliVersion ? {name: options.cli, version: options.cliVersion} : null, baseline: null, mode};
    if (mode === 'shared') {
      entry.sharedKey = groupKey(name,entry);
      data.groups ??= {};
      const group = data.groups[entry.sharedKey] ?? {baseline:null,commit:null,directory:await allocateSharedDirectory(root,data,name)};
      if (!validSharedDirectory(group.directory)) throw Error('共享目录记录无效，请先迁移旧数据');
      data.groups[entry.sharedKey] = group;
      entry.sharedDir = group.directory;
    }
    await ensureNoCollision(root,data,agent,name,entry);
    if (entry.cli) await verifyCli(entry, options.getVersion);
    await inStage(entry, name, async ({dir, commit}) => {
      const local = (await inspectTarget(root,name,entry,dest)).content, remote = await snapshot(dir);
      await verifyDeclaredCli(entry, [dir, ...(local ? [dest] : [])]);
      entry.baseline = local !== null && same(local, remote) ? local : null;
      entry.commit = commit;
      data.entries[agent] ??= {};
      data.entries[agent][name] = entry;
      await saveManifest(root, data);
      if (local === null) output('已登记；目标不存在，可预览后安装。');
      else if (entry.baseline === null) { output('基线未知，不允许覆盖；请核对差异。'); await showDiff(dest, dir, local, remote, false); }
      else output('内容一致，已建立基线。');
    }, fetch);
  });
}
export interface ManagementOptions {
  apply?: boolean;
  confirm?: () => Promise<boolean>;
  confirmShared?: () => Promise<boolean>;
  save?: (root: string, data: Manifest) => Promise<void>;
  fetch?: FetchSkill;
}

async function backupState(root: string, data: Manifest, paths: string[], label: string) {
  const manager = path.join(root, 'skill-manager'), parent = path.join(manager, 'backups');
  for (const dir of [manager,parent]) {
    const info = await assertNoLink(dir);
    if (info && !info.isDirectory()) throw Error(`备份目录不是目录: ${dir}`);
  }
  await fs.mkdir(parent,{recursive:true});
  await assertNoLink(parent);
  const backup = path.join(parent, `${label}-${new Date().toISOString().replace(/[:.]/g, '-')}-${uid()}`);
  await fs.mkdir(backup);
  const records: Array<{path:string; kind:string; target?:string; copy?:string}> = [];
  try {
    await fs.writeFile(path.join(backup,'manifest.json'), JSON.stringify(data,null,2)+'\n',{flag:'wx'});
    for (const original of new Set(paths)) {
      const info = await statSafe(original);
      if (!info) { records.push({path:original,kind:'missing'}); continue; }
      if (info.isSymbolicLink()) { records.push({path:original,kind:'link',target:await fs.readlink(original)}); continue; }
      if (!info.isDirectory()) throw Error(`无法备份非目录: ${original}`);
      const before = await snapshot(original), copy = `item-${records.length+1}`;
      await fs.cp(original,path.join(backup,copy),{recursive:true,errorOnExist:true,force:false});
      if (!same(before,await snapshot(path.join(backup,copy))) || !same(before,await snapshot(original))) throw Error('备份期间内容发生变化');
      records.push({path:original,kind:'directory',copy});
    }
    await fs.writeFile(path.join(backup,'paths.json'),JSON.stringify(records,null,2)+'\n',{flag:'wx'});
    return backup;
  } catch (error) { throw Error(`备份未完成，保留检查材料 ${backup}: ${errorMessage(error)}`); }
}

async function discardHeld(held: string, kind: 'link'|'directory', content: Snapshot | null, linkTarget: string | null) {
  try {
    const info=await statSafe(held);
    if (!info) return;
    const matches=kind === 'link' ? info.isSymbolicLink() && await fs.readlink(held) === linkTarget : !info.isSymbolicLink() && same(await snapshot(held),content);
    if (!matches) {output(`待清理对象已变化，保留供检查: ${held}`);return;}
    await fs.rm(held,{recursive:true,force:true});
  } catch(error) {output(`清理未完成，保留 ${held}: ${errorMessage(error)}`);}
}

async function reportModified(entry: SkillEntry, name: string, dir: string, baseline: Snapshot | null, actual: Snapshot | null, fetch?: FetchSkill) {
  if (baseline === null) output('基线未知，不能确定已修改文件。');
  else output(`相对登记基线的变化: ${changeList(baseline,actual).map(x=>x.name).join(', ') || '内容缺失'}`);
  if (actual !== null) {
    try { await inStage(entry,name,async ({dir:upstream})=>showDiff(dir,upstream,actual,await snapshot(upstream)),fetch); }
    catch (error) { output(`无法获取上游差异: ${errorMessage(error)}`); }
  }
}

export async function remove(root: string, agent: string, name: string, opts: ManagementOptions = {}) {
  validateName(name);
  const run = async () => {
    const data = await readManifest(root), entry = getEntry(data,agent,name);
    if (!entry) throw Error('请先为该 Agent 登记来源');
    const priorManifest=JSON.stringify(data);
    if (nativeOwner(name)) throw Error('该 skill 由其他 CLI 管理，拒绝删除');
    await protectExternal(root,data,agent,name);
    const dest = await targetPath(root,agent,name), before = await inspectTarget(root,name,entry,dest);
    const oldLink = before.kind === 'link' ? await fs.readlink(dest) : null;
    const shared = entry.mode === 'shared' ? await sharedLocation(root,name,entry) : null;
    const group = entry.sharedKey ? data.groups?.[entry.sharedKey] : undefined;
    if (shared && (!group || group.directory !== entry.sharedDir)) throw Error('共享目录记录不一致，拒绝操作');
    if (shared && group && Object.entries(data.groups ?? {}).some(([key,other]) => key !== entry.sharedKey && validSharedDirectory(other.directory) && other.directory.toLowerCase() === group.directory.toLowerCase())) throw Error('共享目录被多个来源占用，拒绝操作');
    const stored = shared ? await snapshot(shared) : null;
    const conflict = shared && group ? (stored === null ? group.baseline !== null : group.baseline === null || !same(stored,group.baseline)) : false;
    const localConflict = before.kind === 'directory' && (entry.baseline === null || !same(before.content,entry.baseline));
    if (conflict || localConflict) {
      await reportModified(entry,name,conflict ? shared! : dest,conflict ? group!.baseline : entry.baseline,conflict ? stored : before.content,opts.fetch);
      throw Error('基线未知或本地有修改，拒绝删除');
    }
    const peers = await sameDestinationPeers(root,data,agent,name);
    const registered = Object.entries(data.entries).flatMap(([other,entries]) => other !== agent && entries[name]?.sharedKey === entry.sharedKey && entry.sharedKey ? [other] : []);
    const keepTarget = peers.length > 0;
    const lastShared = Boolean(shared && stored !== null && registered.length === 0 && !keepTarget);
    output(`删除预览: ${agent}/${name}，目标 ${dest}`);
    output(`备份目录: ${path.join(root, 'skill-manager', 'backups')}`);
    if (peers.length) output(`共用同一目标的 Agent: ${peers.join(', ')}；将保留目标文件。`);
    if (registered.length) output(`共享引用保留: ${registered.join(', ')}`);
    if (lastShared) output(`这是最后一个已登记共享引用；共享内容 ${shared} 是否删除将另行确认，外部引用无法完全枚举。`);
    if (!opts.apply) {output('仅预览；使用 --apply 并确认后执行。'); return;}
    if (!await (opts.confirm ?? (()=>confirmation('确认删除该 Agent 的登记和目标？输入 yes 继续: ')))()) throw Error('已取消删除');
    const deleteShared = lastShared && await (opts.confirmShared ?? (()=>confirmation('同时删除最后的共享内容？输入 yes 删除，其他输入保留: ')))();
    const backup = await backupState(root,data,[dest,...(shared ? [shared] : [])],`remove-${name}`);
    output(`备份: ${backup}`);
    await protectExternal(root,data,agent,name);
    if (JSON.stringify(await readManifest(root)) !== JSON.stringify(data) || !samePhysical(await targetPath(root,agent,name),dest)) throw Error('确认期间配置或目标变化，取消删除');
    const after = await inspectTarget(root,name,entry,dest);
    if (after.kind !== before.kind || !same(after.content,before.content) || (shared && !same(await snapshot(shared),stored)) || !same(await sameDestinationPeers(root,data,agent,name),peers)) throw Error('确认期间内容或引用变化，取消删除');
    const hold = path.join(path.dirname(dest),`.sm-rm-${uid()}`), storeHold = shared ? path.join(path.dirname(shared),`.sm-rm-${uid()}`) : null;
    let targetMoved=false, storeMoved=false;
    try {
      if (!keepTarget && before.kind !== 'missing') {await fs.rename(dest,hold); targetMoved=true;}
      if (deleteShared && shared && storeHold) {await fs.rename(shared,storeHold);storeMoved=true;}
      if (JSON.stringify(await readManifest(root)) !== priorManifest) throw Error('操作期间清单发生变化');
      delete data.entries[agent][name];
      if (deleteShared && entry.sharedKey && data.groups) delete data.groups[entry.sharedKey];
      await (opts.save ?? saveManifest)(root,data);
    } catch (error) {
      const failures:string[]=[];
      if (storeMoved && storeHold && shared) try {if(await statSafe(shared)) throw Error(`恢复目标已存在: ${shared}`);await fs.rename(storeHold,shared);} catch(e) {failures.push(errorMessage(e));}
      if (targetMoved) try {if(await statSafe(dest)) throw Error(`恢复目标已存在: ${dest}`);await fs.rename(hold,dest);} catch(e) {failures.push(errorMessage(e));}
      try {const current=JSON.stringify(await readManifest(root));if(current !== priorManifest) {if(current !== JSON.stringify(data) || failures.length) throw Error('清单已变化或文件恢复失败，请根据备份检查');await saveManifest(root,JSON.parse(priorManifest));}} catch(e) {failures.push(errorMessage(e));}
      throw Error(`删除失败，已尝试恢复；备份: ${backup}；${errorMessage(error)}${failures.length ? `；恢复失败: ${failures.join('; ')}` : ''}`);
    }
    if (targetMoved) await discardHeld(hold,before.kind === 'link' ? 'link' : 'directory',before.content,oldLink);
    if (storeMoved && storeHold) await discardHeld(storeHold,'directory',stored,null);
    output(deleteShared ? '删除完成；共享内容已删除。' : shared ? '删除完成；其他引用和共享内容已保留。' : '删除完成。');
  };
  return opts.apply ? withLock(root,run) : run();
}

async function confirmation(prompt = '确认按以上差异更新？输入 yes 继续: ') {
  if (!process.stdin.isTTY) throw Error('应用更新需要交互式终端确认');
  const rl = createInterface({input: process.stdin, output: process.stdout});
  try { return (await rl.question(prompt)).trim().toLowerCase() === 'yes'; }
  finally { rl.close(); }
}
export async function update(root: string, agent: string, name: string, opts: UpdateOptions = {}) {
  if (nativeOwner(name)) throw Error(`该 skill 由 CLI 维护，禁止通用更新：${nativeOwner(name)}`);
  const action = async () => {
    const data = await readManifest(root), dest = await targetPath(root, agent, name), entry = getEntry(data, agent, name);
    if (!entry) throw Error('请先为该 Agent 登记来源');
    await protectExternal(root,data,agent,name);
    await verifyCli(entry, opts.getVersion);
    if (entry.mode === 'shared') return updateShared(root,data,agent,name,entry,dest,opts);
    await ensureNoCollision(root,data,agent,name,entry);
    const before = await snapshot(dest);
    await inStage(entry, name, async ({dir, commit}) => {
      const remote = await snapshot(dir);
      await verifyDeclaredCli(entry, [dir, ...(before ? [dest] : [])]);
      output(`${agent}/${name}：`);
      await reportDestinationPeers(root,data,agent,name);
      await showDiff(dest, dir, before, remote, opts.details !== false);
      if (before !== null && (entry.baseline === null || !same(before, entry.baseline))) throw Error('基线未知或本地有修改，拒绝覆盖');
      if (!opts.apply) { output('仅预览；使用 --apply 并确认后应用。'); return; }
      if (same(before, remote)) { output('无需更新。'); return; }
      if (!await (opts.confirm ?? confirmation)()) throw Error('已取消更新');
      const parent = path.dirname(dest);
      await fs.mkdir(parent, {recursive:true});
      const next = path.join(parent, `.skillmgr-new-${uid()}`), old = path.join(parent, `.skillmgr-old-${uid()}`);
      let moved = false, installed = false;
      try {
        await fs.cp(dir, next, {recursive: true, errorOnExist: true, force: false});
        if (!same(await snapshot(next), remote) || !same(await snapshot(dest), before)) throw Error('文件在预览期间改变，取消更新');
        await protectExternal(root,data,agent,name);
        if (before !== null) { await fs.rename(dest, old); moved = true; }
        await fs.rename(next, dest); installed = true;
        entry.baseline = remote; entry.commit = commit;
        await (opts.save ?? saveManifest)(root, data);
      } catch (err) {
        if (installed) await fs.rm(dest, {recursive: true, force: true});
        if (moved) await fs.rename(old, dest);
        throw err;
      } finally { await fs.rm(next, {recursive: true, force: true}); }
      if (moved) await fs.rm(old, {recursive: true});
      output('更新完成。');
    }, opts.fetch);
  };
  return opts.apply ? withLock(root, action) : action();
}
export async function effectiveOverlaps(root: string,data: Manifest): Promise<string[][]> {
  const items=[];
  for (const agent of new Set([...agents,...Object.keys(data.targets ?? {})])) {
    try { items.push({agent,dir:await agentDirectory(root,agent,data)}); }
    catch (error) { if (data.targets?.[agent]) throw error; }
  }
  const result=[];
  for(let i=0;i<items.length;i++) for(let j=i+1;j<items.length;j++)
    if(samePhysical(items[i].dir,items[j].dir)) result.push([items[i].agent,items[j].agent,items[i].dir]);
  return result;
}
export async function configureTarget(root: string, agent: string, options: TargetOptions, opts: ManagementOptions = {}) {
  const record = await targetRecord(agent, options);
  return withLock(root, async () => {
    const data = await readManifest(root);
    const stateDir = await resolvedDirectory(path.join(root, 'skill-manager'));
    if (samePhysical(record.resolved,stateDir) || nestedPaths(record.resolved,stateDir)) throw Error('安装目录不能与管理器状态目录重叠');
    for (const other of new Set([...agents,...Object.keys(data.targets ?? {})])) {
      if (other === agent) continue;
      let dir;
      try { dir = await agentDirectory(root,other,data); } catch (error) { if (data.targets?.[other]) throw error; continue; }
      if (nestedPaths(record.resolved,dir)) throw Error(`安装目录不能与 ${other} 的目录互相嵌套`);
    }
    const entries = Object.entries(data.entries[agent] ?? {});
    if (!entries.length) {
      data.targets ??= {}; data.targets[agent] = record;
      const overlaps = await effectiveOverlaps(root,data); await saveManifest(root, data);
      output(`已配置 ${agent}: ${record.directory}`); output(`实际目录: ${record.resolved}`);
      for (const [a,b,dir] of overlaps) output(`注意：${a} 和 ${b} 共用目录 ${dir}，不能在此目录保持独立版本。`);
      return;
    }
    const oldDir = await agentDirectory(root,agent,data);
    if (samePhysical(oldDir,record.resolved)) {output('目标目录未变化。'); return;}
    const priorManifest=JSON.stringify(data);
    const newPeers:string[]=[];
    for (const other of new Set([...agents,...Object.keys(data.targets ?? {})])) {
      if (other === agent) continue;
      try {if (samePhysical(await agentDirectory(root,other,data),record.resolved)) newPeers.push(other);}
      catch(error) {if (data.targets?.[other]) throw error;}
    }
    if (newPeers.length) output(`注意：新目标与 ${newPeers.join(', ')} 共用目录，技能可能同时可见。`);
    const items: Array<{name:string;entry:SkillEntry;old:string;next:string;before:{kind:'missing'|'directory'|'link';content:Snapshot|null};shared:string|null;stored:Snapshot|null;peers:string[]}> = [];
    output(`迁移预览: ${agent} ${oldDir} → ${record.resolved}`);
    output(`备份目录: ${path.join(root, 'skill-manager', 'backups')}`);
    for (const [name,entry] of entries) {
      validateName(name);
      if (nativeOwner(name)) throw Error(`${name} 由其他 CLI 管理，拒绝迁移`);
      await protectExternal(root,data,agent,name);
      for (const dir of new Set([record.directory,record.resolved])) await assertNotExternallyManaged(dir,name);
      const old=path.join(oldDir,name),next=path.join(record.resolved,name);
      for (const other of newPeers) {
        const peer=getEntry(data,other,name);
        if (peer && (entry.mode !== 'shared' || peer.mode !== 'shared' || peer.sharedKey !== entry.sharedKey)) throw Error(`新目标与 ${other} 的 ${name} 登记冲突，不能保持独立版本`);
      }
      const before=await inspectTarget(root,name,entry,old);
      if (await statSafe(next)) throw Error(`新目标已存在，拒绝覆盖: ${next}`);
      const shared=entry.mode === 'shared' ? await sharedLocation(root,name,entry) : null;
      const group=entry.sharedKey ? data.groups?.[entry.sharedKey] : undefined;
      if (shared && (!group || group.directory !== entry.sharedDir)) throw Error('共享目录记录不一致，拒绝迁移');
      if (shared && group && Object.entries(data.groups ?? {}).some(([key,other]) => key !== entry.sharedKey && validSharedDirectory(other.directory) && other.directory.toLowerCase() === group.directory.toLowerCase())) throw Error('共享目录被多个来源占用，拒绝迁移');
      const stored=shared ? await snapshot(shared) : null;
      const storeConflict=shared && group ? (stored === null ? group.baseline !== null : group.baseline === null || !same(stored,group.baseline)) : false;
      const localConflict=before.kind === 'directory' && (entry.baseline === null || !same(before.content,entry.baseline));
      if (storeConflict || localConflict) {
        await reportModified(entry,name,storeConflict ? shared! : old,storeConflict ? group!.baseline : entry.baseline,storeConflict ? stored : before.content,opts.fetch);
        throw Error(`${name} 基线未知或本地有修改，拒绝迁移`);
      }
      const peers=await sameDestinationPeers(root,data,agent,name);
      output(`  ${name}: ${old} → ${next}${before.kind === 'missing' ? '（未安装）' : ''}${peers.length ? `；旧路径由 ${peers.join(', ')} 共用，将保留` : ''}`);
      items.push({name,entry,old,next,before,shared,stored,peers});
    }
    if (!opts.apply) {output('仅预览；使用 --apply 并确认后迁移。');return;}
    if (!await (opts.confirm ?? (()=>confirmation('确认备份并迁移该 Agent 的受管理 skill？输入 yes 继续: ')))()) throw Error('已取消迁移');
    const backup=await backupState(root,data,items.flatMap(item=>[item.old,...(item.shared ? [item.shared] : [])]),`move-${agent}`);
    output(`备份: ${backup}`);
    if (JSON.stringify(await readManifest(root)) !== priorManifest || !samePhysical(await verifyTarget(record),record.resolved) || !samePhysical(await agentDirectory(root,agent,data),oldDir)) throw Error('确认期间配置或目标变化，取消迁移');
    for (const item of items) {
      await protectExternal(root,data,agent,item.name);
      for (const dir of new Set([record.directory,record.resolved])) await assertNotExternallyManaged(dir,item.name);
      const now=await inspectTarget(root,item.name,item.entry,item.old);
      if (now.kind !== item.before.kind || !same(now.content,item.before.content) || (item.shared && !same(await snapshot(item.shared),item.stored)) || !same(await sameDestinationPeers(root,data,agent,item.name),item.peers) || await statSafe(item.next)) throw Error(`${item.name} 在确认期间发生变化，取消迁移`);
    }
    const created:Array<{path:string;kind:'link'|'directory';shared:string|null;content:Snapshot|null}>=[], moved:Array<{old:string;hold:string;kind:'link'|'directory';content:Snapshot|null;linkTarget:string|null}>=[];
    try {
      await fs.mkdir(record.resolved,{recursive:true});
      for (const item of items) {
        if (item.before.kind === 'missing') continue;
        if (item.before.kind === 'link' && item.shared) { await fs.symlink(item.shared,item.next,process.platform === 'win32' ? 'junction' : 'dir'); created.push({path:item.next,kind:'link',shared:item.shared,content:item.before.content}); }
        else {await fs.mkdir(item.next);created.push({path:item.next,kind:'directory',shared:null,content:item.before.content});for (const part of await fs.readdir(item.old)) await fs.cp(path.join(item.old,part),path.join(item.next,part),{recursive:true,errorOnExist:true,force:false});if(!same(await snapshot(item.next),item.before.content))throw Error(`${item.name} 复制验证失败`);}
      }
      for (const item of items) {
        const now=await inspectTarget(root,item.name,item.entry,item.old);
        if (now.kind !== item.before.kind || !same(now.content,item.before.content) || (item.shared && !same(await snapshot(item.shared),item.stored))) throw Error(`${item.name} 在迁移期间发生变化`);
        if (item.before.kind !== 'missing' && !item.peers.length) {const hold=path.join(path.dirname(item.old),`.sm-move-${uid()}`), linkTarget=item.before.kind === 'link' ? await fs.readlink(item.old) : null;await fs.rename(item.old,hold);moved.push({old:item.old,hold,kind:item.before.kind,content:item.before.content,linkTarget});}
      }
      if (JSON.stringify(await readManifest(root)) !== priorManifest) throw Error('操作期间清单发生变化');
      data.targets ??= {}; data.targets[agent]=record;
      await (opts.save ?? saveManifest)(root,data);
    } catch(error) {
      const failures:string[]=[];
      for (const item of moved.reverse()) try {if(await statSafe(item.old)) throw Error(`恢复目标已存在: ${item.old}`);await fs.rename(item.hold,item.old);} catch(e) {failures.push(errorMessage(e));}
      for (const item of created.reverse()) try {
        const info=await statSafe(item.path);
        if (!info) continue;
        const matches=item.kind === 'link' ? info.isSymbolicLink() && item.shared !== null && samePhysical(await fs.realpath(item.path),await fs.realpath(item.shared)) : !info.isSymbolicLink() && same(await snapshot(item.path),item.content);
        if (!matches) {failures.push(`新目标已变化，保留供检查: ${item.path}`);continue;}
        await fs.rm(item.path,{recursive:true,force:true});
      } catch(e) {failures.push(`${item.path}: ${errorMessage(e)}`);}
      try {const current=JSON.stringify(await readManifest(root));if(current !== priorManifest) {if(current !== JSON.stringify(data) || failures.length) throw Error('清单已变化或文件恢复失败，请根据备份检查');await saveManifest(root,JSON.parse(priorManifest));}} catch(e) {failures.push(errorMessage(e));}
      throw Error(`迁移失败，备份: ${backup}；${errorMessage(error)}${failures.length ? `；恢复失败: ${failures.join('; ')}` : ''}`);
    }
    for (const item of moved) await discardHeld(item.hold,item.kind,item.content,item.linkTarget);
    output(`迁移完成: ${agent} → ${record.resolved}`);
  });
}
export async function showTargets(root: string, log: Log = output) {
  const data = await readManifest(root);
  const names = [...new Set([...agents, ...Object.keys(data.targets ?? {})])];
  for (const agent of names) {
    try {
      const dir = await agentDirectory(root, agent, data);
      log(`${agent}: ${dir} (${data.targets?.[agent]?.kind ?? '原有目录'})`);
    } catch (error) { log(`${agent}: ${errorMessage(error)}`); }
  }
  for (const [a,b,dir] of await effectiveOverlaps(root,data)) log(`注意：${a} 和 ${b} 共用目录 ${dir}，不能保持独立版本。`);
}
export function configFile(env: NodeJS.ProcessEnv = process.env) {
  const base = env.SKILLMGR_CONFIG_HOME || (process.platform === 'win32' ? env.APPDATA : env.XDG_CONFIG_HOME) || path.join(os.homedir(), '.config');
  return path.join(base, 'skillmgr', 'config.json');
}
export async function configuredRoot(env: NodeJS.ProcessEnv = process.env) {
  if (env.SKILLMGR_ROOT) return path.resolve(env.SKILLMGR_ROOT);
  const file = configFile(env);
  const st = await assertNoLink(file);
  if (!st) throw Error('尚未设置 LLMConfig 目录，请运行 skillmgr init --root <目录>');
  const config = JSON.parse(await fs.readFile(file, 'utf8'));
  if (config.version !== 1 || typeof config.root !== 'string' || !path.isAbsolute(config.root)) throw Error('配置无效，请检查 ' + file);
  return config.root;
}
export async function init(rootArg: string | undefined, env: NodeJS.ProcessEnv = process.env) {
  if (!rootArg) throw Error('初始化需要 --root <LLMConfig 目录>');
  const root = path.resolve(rootArg);
  const rootStat = await statSafe(root);
  if (!rootStat?.isDirectory()) throw Error('目标目录不存在或不是目录');
  const file = configFile(env);
  const existing = await assertNoLink(file);
  if (existing) {
    const config = JSON.parse(await fs.readFile(file, 'utf8'));
    if (config.version === 1 && config.root === root) { output('已配置目录: ' + root); return; }
    throw Error('配置已存在，请先检查 ' + file + '；不会自动覆盖');
  }
  await fs.mkdir(path.dirname(file), {recursive: true});
  await fs.writeFile(file, JSON.stringify({version:1,root}, null, 2) + '\n', {flag:'wx'});
  output('已配置目录: ' + root);
}
export type InteractiveAction = 'list' | 'add' | 'check' | 'diff' | 'update' | 'targets' | 'remove';
export interface InteractiveDeps { list: typeof list; register: typeof register; update: typeof update; readManifest: typeof readManifest; configureTarget: typeof configureTarget; showTargets: typeof showTargets; remove?: typeof remove }
export async function interactive(root: string, ask: Ask, initialAction: InteractiveAction | null = null, deps: InteractiveDeps = {list, register, update, readManifest, configureTarget, showTargets}, log: Log = output) {
  async function selectAgent() {
    const configured = await deps.readManifest(root);
    const options = [...new Set([...agents, ...Object.keys(configured.targets ?? {})])];
    log('选择 Agent：');
    options.forEach((agent, i) => log(`  ${i + 1}. ${agent}`));
    const answer = (await ask('序号或其他 Agent ID（0 返回）: ')).trim();
    if (answer === '0' || !answer) return null;
    const n = Number(answer);
    if (Number.isInteger(n)) {
      if (n < 1 || n > options.length) throw Error('无效的 Agent 序号');
      return options[n - 1];
    }
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(answer)) throw Error('无效的 Agent ID');
    return answer;
  }
  async function selectTracked() {
    const data = await deps.readManifest(root);
    const items = Object.entries(data.entries).flatMap(([agent, entries]) => Object.keys(entries).map(name => ({agent, name})));
    if (!items.length) { log('还没有登记来源，请先选择添加。'); return null; }
    log('选择已登记的 skill：');
    items.forEach((item, i) => log(`  ${i + 1}. ${item.agent} / ${item.name}`));
    const answer = (await ask('序号（0 返回）: ')).trim();
    if (answer === '0' || !answer) return null;
    const n = Number(answer);
    if (!Number.isInteger(n) || n < 1 || n > items.length) throw Error('无效的 skill 序号');
    return items[n - 1];
  }
  async function run(action: InteractiveAction) {
    if (action === 'list') return deps.list(root, await deps.readManifest(root), log);
    if (action === 'targets') {
      await deps.showTargets(root, log);
      const agent = await selectAgent(); if (!agent) return;
      log('  1. 自定义目录\n  2. Vercel 全局默认目录\n  3. Vercel 项目默认目录\n  0. 返回');
      const kind = (await ask('请选择: ')).trim();
      if (!kind || kind === '0') return;
      let target:TargetOptions;
      if (kind === '1') target={directory:(await ask('安装目录绝对路径: ')).trim()};
      else if (kind === '2') target={scope:'global'};
      else if (kind === '3') target={scope:'project',project:(await ask('项目根目录绝对路径: ')).trim()};
      else throw Error('无效的目录选项');
      const data=await deps.readManifest(root);
      if (!Object.keys(data.entries[agent] ?? {}).length) return deps.configureTarget(root,agent,target);
      return deps.configureTarget(root,agent,target,{apply:true,confirm:async()=> (await ask('确认备份并迁移该 Agent 的受管理 skill？输入 yes 继续: ')).trim().toLowerCase() === 'yes'});
    }

    if (action === 'add') {
      const agent = await selectAgent(); if (!agent) return;
      const name = validateName((await ask('Skill 名称: ')).trim());
      const source = (await ask('来源（例如 owner/repo）: ')).trim();
      const choice = (await ask('存放方式（回车共享，输入 c 独立副本）: ')).trim().toLowerCase();
      if (choice && choice !== 'c') throw Error('请输入 c 或回车');
      const mode = choice === 'c' ? 'copy' : 'shared';
      const cli = (await ask('关联 CLI 名称（没有则直接回车）: ')).trim();
      const cliVersion = cli ? (await ask('已核实匹配的 CLI 完整版本: ')).trim() : undefined;
      const ref = (await ask(cli ? '已核实匹配的来源 Git ref: ' : '来源 Git ref（跟随默认分支则回车）: ')).trim() || undefined;
      await deps.register(root, agent, name, source, {cli: cli || undefined, cliVersion, ref, mode});
      return;
    }
    if (action === 'check') {
      const data = await deps.readManifest(root), errors = []; let count = 0;
      for (const [agent, entries] of Object.entries(data.entries)) for (const name of Object.keys(entries)) {
        count++; try { await deps.update(root, agent, name, {details:false}); } catch (err) { errors.push(`${agent}/${name}: ${errorMessage(err)}`); }
      }
      if (!count) log('还没有登记来源，请先选择添加。');
      if (errors.length) log(errors.join('\n'));
      return;
    }
    if (action === 'remove') {
      const chosen = await selectTracked(); if (!chosen) return;
      return (deps.remove ?? remove)(root,chosen.agent,chosen.name,{
        apply:true,
        confirm:async () => (await ask('确认删除该 Agent 的登记和目标？输入 yes 继续: ')).trim().toLowerCase() === 'yes',
        confirmShared:async () => (await ask('同时删除最后的共享内容？输入 yes 删除，其他输入保留: ')).trim().toLowerCase() === 'yes'
      });
    }
    if (action === 'diff' || action === 'update') {
      const chosen = await selectTracked(); if (!chosen) return;
      return deps.update(root, chosen.agent, chosen.name, {apply: action === 'update', confirm: async () => (await ask('确认按以上差异更新？输入 yes 继续: ')).trim().toLowerCase() === 'yes'});
    }
  }
  if (initialAction) { await run(initialAction); return; }
  while (true) {
    log('\nSkill 管理\n  1. 查看列表\n  2. 添加来源\n  3. 检查更新\n  4. 查看差异\n  5. 更新 skill\n  6. 管理安装目录\n  7. 删除 skill\n  0. 退出');
    const answer = (await ask('请选择: ')).trim();
    if (!answer || answer === '0') return;
    const actions: Record<string, InteractiveAction> = {'1':'list','2':'add','3':'check','4':'diff','5':'update','6':'targets','7':'remove'};
    const action = actions[answer];
    if (!action) { log('请输入 0 到 7。'); continue; }
    try { await run(action); } catch (err) { log('错误: ' + errorMessage(err)); }
  }
}
async function openMenu(root: string, action?: InteractiveAction) {
  if (!process.stdin.isTTY) throw Error('交互菜单需要终端，请使用 --help 查看参数形式');
  const rl = createInterface({input:process.stdin, output:process.stdout});
  try { await interactive(root, q => rl.question(q), action); } finally { rl.close(); }
}

export async function main(args: string[] = process.argv.slice(2)) {
  const {values, positionals} = parseArgs({args, allowPositionals: true, strict: true, options: {root:{type:'string'}, agent:{type:'string'}, apply:{type:'boolean'}, ref:{type:'string'}, cli:{type:'string'}, 'cli-version':{type:'string'}, path:{type:'string'}, scope:{type:'string'}, project:{type:'string'}, mode:{type:'string'}, help:{type:'boolean'}}});
  const [rawAction, name, source] = positionals;
  const action = ({ls:'list', add:'add-source', c:'check', up:'update', rm:'remove'})[rawAction] ?? rawAction;
  if (values.help) { output('用法: sm（交互菜单） | sm list | sm add | sm check | sm diff | sm up | sm targets | sm rm NAME --agent AGENT [--apply] | sm find QUERY | sm detect\n目录: sm target AGENT --path PATH [--apply] | sm target AGENT --scope global [--apply] | sm target AGENT --scope project --project PATH [--apply]\n高级参数: skillmgr init --root PATH | add-source NAME SOURCE --agent AGENT [--ref REF --cli NAME --cli-version VERSION] [--mode shared|copy] | check [NAME] [--agent AGENT] | diff NAME --agent AGENT | update NAME --agent AGENT [--apply]'); return; }
  if (action === 'find' && name) {
    const result = await searchSkills(positionals.slice(1).join(' '));
    for (const skill of result.skills) output(`${skill.name}  ${skill.source}${skill.installs === undefined ? '' : ` (${skill.installs})`}`);
    if (!result.skills.length) output('没有找到匹配的 skill。');
    return;
  }
  if (action === 'detect' && positionals.length === 1) {
    const result = await detectAgents();
    for (const agent of result.agents) output(`${agent.id}: ${agent.name}`);
    if (!result.agents.length) output('未检测到受支持的 Agent。');
    return;
  }
  if (action === 'init' && positionals.length === 1) return init(values.root);
  const root = values.root ? path.resolve(values.root) : await configuredRoot();
  if (!action) return openMenu(root);
  if (action === 'add-source' && !name) return openMenu(root, 'add');
  if ((action === 'diff' || action === 'update' || action === 'remove') && !name) return openMenu(root, action);
  if (action === 'agents' && positionals.length === 1) { for (const item of getSupportedAgents()) output(`${item.id}: ${item.name}`); return; }
  if (action === 'targets' && positionals.length === 1) return showTargets(root);
  if (action === 'target' && name && positionals.length === 2) return configureTarget(root, name, {directory: values.path, scope: values.scope, project: values.project}, {apply:values.apply});
  if (action === 'list' && positionals.length === 1) return list(root, await readManifest(root));
  if (action === 'add-source' && name && source && positionals.length === 3 && values.agent) {
    const mode = values.mode;
    if (mode !== undefined && mode !== 'shared' && mode !== 'copy') throw Error('模式必须为 shared 或 copy');
    return register(root, values.agent, validateName(name), source, {ref: values.ref, cli: values.cli, cliVersion: values['cli-version'], mode});
  }
  if (action === 'check' && positionals.length <= 2) {
    const data = await readManifest(root), errors = [];
    let count = 0;
    for (const [agent, items] of Object.entries(data.entries)) for (const skill of Object.keys(items)) {
      if (values.agent && agent !== values.agent || name && skill !== name) continue;
      count++;
      try { await update(root, agent, validateName(skill), {details: false}); } catch (err) { errors.push(`${agent}/${skill}: ${errorMessage(err)}`); }
    }
    if (!count) throw Error('没有匹配的已登记 skill');
    if (errors.length) throw Error(errors.join('\n'));
    return;
  }
  if (action === 'remove' && name && values.agent && positionals.length === 2) return remove(root,values.agent,name,{apply:values.apply});
  if (['diff','update'].includes(action) && name && values.agent && positionals.length === 2) return update(root, values.agent, validateName(name), {apply: action === 'update' && values.apply});
  throw Error('参数错误，使用 --help 查看用法');
}
export async function isEntrypoint(argvPath: string | undefined, moduleUrl = import.meta.url) {
  if (!argvPath) return false;
  try { return (await fs.realpath(argvPath)) === (await fs.realpath(fileURLToPath(moduleUrl))); }
  catch { return false; }
}
if (await isEntrypoint(process.argv[1])) {
  main().catch(error => { console.error(`错误: ${errorMessage(error)}`); process.exitCode = 1; });
}

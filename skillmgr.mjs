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
import { resolveSource, installSkills } from 'skills';

export const agents = ['codex', 'claude', 'dsh', 'opencode'];

const uid = () => crypto.randomUUID();
const missing = error => error?.code === 'ENOENT';
const namePattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const badKeys = new Set(['constructor', 'prototype', '__proto__']);
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const output = text => console.log(text);

export function validateName(name) {
  if (typeof name !== 'string' || !namePattern.test(name) || badKeys.has(name)) throw Error('无效的 skill 名称');
  return name;
}
export function nativeOwner(name) {
  if (name.startsWith('lark-')) return 'lark-cli：请先核实所属 CLI；官方共享规则要求使用 lark-cli update 同步更新';
  if (name === 'agent-browser') return 'agent-browser：skill 内容由已安装的 CLI 提供，请使用 agent-browser skills get';
  return null;
}
async function statSafe(p) { try { return await fs.lstat(p); } catch (err) { if (missing(err)) return null; throw err; } }
async function assertNoLink(p) {
  const s = await statSafe(p);
  if (s?.isSymbolicLink()) throw Error(`拒绝处理链接: ${p}`);
  return s;
}
export async function snapshot(dir) {
  const st = await assertNoLink(dir);
  if (!st) return null;
  if (!st.isDirectory()) throw Error(`不是目录: ${dir}`);
  const files = {};
  async function walk(base, rel = '') {
    for (const entry of await fs.readdir(base, { withFileTypes: true })) {
      const sub = rel ? `${rel}/${entry.name}` : entry.name;
      const full = path.join(base, entry.name);
      const info = await assertNoLink(full);
      if (info.isDirectory()) await walk(full, sub);
      else if (info.isFile()) files[sub] = sha(await fs.readFile(full));
      else throw Error(`不支持的文件类型: ${full}`);
    }
  }
  await walk(dir);
  return Object.fromEntries(Object.entries(files).sort(([a],[b]) => a.localeCompare(b)));
}
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
export async function targetPath(root, agent, name) {
  if (!agents.includes(agent)) throw Error('未知 Agent');
  validateName(name);
  const agentDir = path.join(root, agent), base = path.join(agentDir, 'skills');
  if (!(await assertNoLink(agentDir))?.isDirectory() || !(await assertNoLink(base))?.isDirectory()) throw Error(`Agent skills 目录不存在: ${base}`);
  return path.join(base, name);
}
const manifestPath = root => path.join(root, 'skill-manager', 'manifest.json');
export async function readManifest(root) {
  const file = manifestPath(root);
  const stat = await assertNoLink(file);
  if (!stat) return {version: 1, entries: {}};
  const obj = JSON.parse(await fs.readFile(file, 'utf8'));
  if (obj.version !== 1 || !obj.entries || typeof obj.entries !== 'object' || Array.isArray(obj.entries)) throw Error('无法识别的清单格式');
  return obj;
}
export async function saveManifest(root, data) {
  const file = manifestPath(root), tmp = path.join(path.dirname(file), `.manifest-${uid()}.tmp`);
  await fs.mkdir(path.dirname(file), {recursive: true});
  try {
    await fs.writeFile(tmp, JSON.stringify(data, null, 2) + '\n', {flag: 'wx'});
    await fs.rename(tmp, file);
  } finally { await fs.rm(tmp, {force: true}); }
}
export async function withLock(root, fn) {
  const parent = path.dirname(manifestPath(root)), lock = path.join(parent, '.skillmgr-lock');
  await fs.mkdir(parent, {recursive: true});
  try { await fs.mkdir(lock); } catch (err) { if (err.code === 'EEXIST') throw Error(`另一个操作正在运行或锁未清理: ${lock}`); throw err; }
  try { return await fn(); } finally { await fs.rmdir(lock); }
}
function safeSource(source) {
  if (!source || source.startsWith('-') || source.includes('\0')) throw Error('无效来源');
  try { const url = new URL(source); if (url.username || url.password || url.search) throw Error('来源地址不得包含凭据或查询参数'); }
  catch (err) { if (err.message.includes('不得')) throw err; }
  return source;
}
async function stageSkill(entry, name, stage) {
  let source;
  try {
    source = await resolveSource(safeSource(entry.source), {cwd: stage, ...(entry.ref ? {ref: entry.ref} : {})});
    const warnings = [];
    const result = await installSkills(source, {cwd: stage, scope: 'project', skills: [name], agents: ['universal'], mode: 'copy', lockfile: false, telemetry: false, gitignore: false, duplicates: 'error', symlinks: 'reject', onWarning: w => warnings.push(w.message)});
    if (warnings.length || result.failed.length) throw Error([...warnings, ...result.failed.map(e => e.message)].join('\n'));
    const dir = path.join(stage, '.agents', 'skills', name);
    if (!await snapshot(dir) || !(await statSafe(path.join(dir, 'SKILL.md')))?.isFile()) throw Error('来源中未找到预期 skill');
    return {dir, commit: source.commit ?? null};
  } finally { if (source) await source.dispose(); }
}
export async function inStage(entry, name, fn, fetch = stageSkill) {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), 'skillmgr-'));
  try { const resolved = await fetch(entry, name, stage); return await fn(resolved); }
  finally { await fs.rm(stage, {recursive: true, force: true}); }
}
function changeList(before, after) {
  const paths = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].sort();
  return paths.filter(p => before?.[p] !== after?.[p]).map(p => ({name: p, kind: !before?.[p] ? '新增' : !after?.[p] ? '删除' : '修改'}));
}
export async function showDiff(oldDir, newDir, before, after, details = true, log = output) {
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
function getEntry(data, agent, name) { return Object.hasOwn(data.entries, agent) && Object.hasOwn(data.entries[agent], name) ? data.entries[agent][name] : null; }
export async function list(root, data, log = output) {
  for (const agent of agents) {
    const dir = path.join(root, agent, 'skills');
    if (!(await statSafe(dir))) { log(`${agent}: 目录不存在`); continue; }
    for (const ent of (await fs.readdir(dir, {withFileTypes: true})).sort((a,b) => a.name.localeCompare(b.name))) {
      if (ent.name.startsWith('.') || !ent.isDirectory()) continue;
      const owner = nativeOwner(ent.name), entry = getEntry(data, agent, ent.name);
      log(`${agent.padEnd(9)} ${ent.name.padEnd(35)} ${owner ? 'CLI 管理: ' + owner : entry?.source ?? '未登记'}`);
    }
  }
}
export async function declaredBins(dir) {
  const file = path.join(dir, 'SKILL.md');
  const info = await statSafe(file);
  if (!info) return [];
  const text = (await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, '');
  const match = text.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|\s*$)/);
  if (!match) return [];
  const header = parseYaml(match[1]);
  const bins = header?.metadata?.requires?.bins;
  if (bins === undefined) return [];
  if (!Array.isArray(bins) || bins.some(x => typeof x !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(x))) throw Error('skill CLI 依赖声明无效');
  return [...new Set(bins)];
}
export async function verifyDeclaredCli(entry, dirs) {
  const found = new Set();
  for (const dir of dirs) for (const bin of await declaredBins(dir)) found.add(bin);
  if (found.size && (!entry.cli || found.size !== 1 || !found.has(entry.cli.name) || !entry.ref))
    throw Error('skill 声明依赖 CLI: ' + [...found].join(', ') + '；需要已验证的 CLI 版本与来源 ref，无法确定时禁止通用更新');
}
function readCliVersion(cli) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(cli)) throw Error('CLI 名称无效');
  return new Promise((resolve, reject) => {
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
export async function verifyCli(entry, getVersion = readCliVersion) {
  if (!entry.cli) return;
  const text = await getVersion(entry.cli.name);
  const match = text.match(/\b\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?\b/);
  if (!match || match[0] !== entry.cli.version) throw Error(`${entry.cli.name} 版本不匹配：要求 ${entry.cli.version}，实际 ${text || '未知'}`);
}
export async function register(root, agent, name, source, options = {}, fetch) {
  const owner = nativeOwner(name);
  if (owner) throw Error(`该 skill 由 CLI 维护，禁止通过通用来源覆盖。${owner}`);
  safeSource(source);
  if (Boolean(options.cli) !== Boolean(options.cliVersion) || (options.cli && !options.ref)) throw Error('CLI 绑定必须同时指定 --cli、--cli-version 和已验证的 --ref');
  if (options.cliVersion && !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(options.cliVersion)) throw Error('CLI 版本必须是完整版本号');
  await withLock(root, async () => {
    const data = await readManifest(root), dest = await targetPath(root, agent, name);
    if (getEntry(data, agent, name)) throw Error('已登记；不会覆盖原登记信息');
    const entry = {source, ref: options.ref ?? null, cli: options.cli ? {name: options.cli, version: options.cliVersion} : null, baseline: null};
    if (entry.cli) await verifyCli(entry, options.getVersion);
    await inStage(entry, name, async ({dir, commit}) => {
      const local = await snapshot(dest), remote = await snapshot(dir);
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
async function confirmation() {
  if (!process.stdin.isTTY) throw Error('应用更新需要交互式终端确认');
  const rl = createInterface({input: process.stdin, output: process.stdout});
  try { return (await rl.question('确认按以上差异更新？输入 yes 继续: ')).trim().toLowerCase() === 'yes'; }
  finally { rl.close(); }
}
export async function update(root, agent, name, opts = {}) {
  if (nativeOwner(name)) throw Error(`该 skill 由 CLI 维护，禁止通用更新：${nativeOwner(name)}`);
  const action = async () => {
    const data = await readManifest(root), dest = await targetPath(root, agent, name), entry = getEntry(data, agent, name);
    if (!entry) throw Error('请先为该 Agent 登记来源');
    await verifyCli(entry, opts.getVersion);
    const before = await snapshot(dest);
    await inStage(entry, name, async ({dir, commit}) => {
      const remote = await snapshot(dir);
      await verifyDeclaredCli(entry, [dir, ...(before ? [dest] : [])]);
      output(`${agent}/${name}：`);
      await showDiff(dest, dir, before, remote, opts.details !== false);
      if (before !== null && (entry.baseline === null || !same(before, entry.baseline))) throw Error('基线未知或本地有修改，拒绝覆盖');
      if (!opts.apply) { output('仅预览；使用 --apply 并确认后应用。'); return; }
      if (same(before, remote)) { output('无需更新。'); return; }
      if (!await (opts.confirm ?? confirmation)()) throw Error('已取消更新');
      const parent = path.dirname(dest), next = path.join(parent, `.skillmgr-new-${uid()}`), old = path.join(parent, `.skillmgr-old-${uid()}`);
      let moved = false, installed = false;
      try {
        await fs.cp(dir, next, {recursive: true, errorOnExist: true, force: false});
        if (!same(await snapshot(next), remote) || !same(await snapshot(dest), before)) throw Error('文件在预览期间改变，取消更新');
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
export function configFile(env = process.env) {
  const base = env.SKILLMGR_CONFIG_HOME || (process.platform === 'win32' ? env.APPDATA : env.XDG_CONFIG_HOME) || path.join(os.homedir(), '.config');
  return path.join(base, 'skillmgr', 'config.json');
}
export async function configuredRoot(env = process.env) {
  if (env.SKILLMGR_ROOT) return path.resolve(env.SKILLMGR_ROOT);
  const file = configFile(env);
  const st = await assertNoLink(file);
  if (!st) throw Error('尚未设置 LLMConfig 目录，请运行 skillmgr init --root <目录>');
  const config = JSON.parse(await fs.readFile(file, 'utf8'));
  if (config.version !== 1 || typeof config.root !== 'string' || !path.isAbsolute(config.root)) throw Error('配置无效，请检查 ' + file);
  return config.root;
}
export async function init(rootArg, env = process.env) {
  if (!rootArg) throw Error('初始化需要 --root <LLMConfig 目录>');
  const root = path.resolve(rootArg);
  for (const agent of agents) await targetPath(root, agent, 'validation-skill');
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
export async function interactive(root, ask, initialAction = null, deps = {list, register, update, readManifest}, log = output) {
  async function selectAgent() {
    log('选择 Agent：');
    agents.forEach((agent, i) => log(`  ${i + 1}. ${agent}`));
    const answer = (await ask('序号（0 返回）: ')).trim();
    if (answer === '0' || !answer) return null;
    const n = Number(answer);
    if (!Number.isInteger(n) || n < 1 || n > agents.length) throw Error('无效的 Agent 序号');
    return agents[n - 1];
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
  async function run(action) {
    if (action === 'list') return deps.list(root, await deps.readManifest(root), log);
    if (action === 'add') {
      const agent = await selectAgent(); if (!agent) return;
      const name = validateName((await ask('Skill 名称: ')).trim());
      const source = (await ask('来源（例如 owner/repo）: ')).trim();
      const cli = (await ask('关联 CLI 名称（没有则直接回车）: ')).trim();
      const cliVersion = cli ? (await ask('已核实匹配的 CLI 完整版本: ')).trim() : undefined;
      const ref = (await ask(cli ? '已核实匹配的来源 Git ref: ' : '来源 Git ref（跟随默认分支则回车）: ')).trim() || undefined;
      await deps.register(root, agent, name, source, {cli: cli || undefined, cliVersion, ref});
      return;
    }
    if (action === 'check') {
      const data = await deps.readManifest(root), errors = []; let count = 0;
      for (const [agent, entries] of Object.entries(data.entries)) for (const name of Object.keys(entries)) {
        count++; try { await deps.update(root, agent, name, {details:false}); } catch (err) { errors.push(`${agent}/${name}: ${err.message}`); }
      }
      if (!count) log('还没有登记来源，请先选择添加。');
      if (errors.length) log(errors.join('\n'));
      return;
    }
    if (action === 'diff' || action === 'update') {
      const chosen = await selectTracked(); if (!chosen) return;
      return deps.update(root, chosen.agent, chosen.name, {apply: action === 'update', confirm: async () => (await ask('确认按以上差异更新？输入 yes 继续: ')).trim().toLowerCase() === 'yes'});
    }
  }
  if (initialAction) { await run(initialAction); return; }
  while (true) {
    log('\nSkill 管理\n  1. 查看列表\n  2. 添加来源\n  3. 检查更新\n  4. 查看差异\n  5. 更新 skill\n  0. 退出');
    const answer = (await ask('请选择: ')).trim();
    if (!answer || answer === '0') return;
    const action = ({'1':'list','2':'add','3':'check','4':'diff','5':'update'})[answer];
    if (!action) { log('请输入 0 到 5。'); continue; }
    try { await run(action); } catch (err) { log('错误: ' + err.message); }
  }
}
async function openMenu(root, action) {
  if (!process.stdin.isTTY) throw Error('交互菜单需要终端，请使用 --help 查看参数形式');
  const rl = createInterface({input:process.stdin, output:process.stdout});
  try { await interactive(root, q => rl.question(q), action); } finally { rl.close(); }
}

export async function main(args = process.argv.slice(2)) {
  const {values, positionals} = parseArgs({args, allowPositionals: true, strict: true, options: {root:{type:'string'}, agent:{type:'string'}, apply:{type:'boolean'}, ref:{type:'string'}, cli:{type:'string'}, 'cli-version':{type:'string'}, help:{type:'boolean'}}});
  const [rawAction, name, source] = positionals;
  const action = ({ls:'list', add:'add-source', c:'check', up:'update'})[rawAction] ?? rawAction;
  if (values.help) { output('用法: sk（交互菜单） | sk list | sk add | sk check | sk diff | sk up\n高级参数: skillmgr init --root PATH | add-source NAME SOURCE --agent AGENT [--ref REF --cli NAME --cli-version VERSION] | check [NAME] [--agent AGENT] | diff NAME --agent AGENT | update NAME --agent AGENT [--apply]'); return; }
  if (action === 'init' && positionals.length === 1) return init(values.root);
  const root = values.root ? path.resolve(values.root) : await configuredRoot();
  if (!action) return openMenu(root);
  if (action === 'add-source' && !name) return openMenu(root, 'add');
  if (['diff', 'update'].includes(action) && !name) return openMenu(root, action);
  if (action === 'list' && positionals.length === 1) return list(root, await readManifest(root));
  if (action === 'add-source' && name && source && positionals.length === 3 && values.agent) return register(root, values.agent, validateName(name), source, {ref: values.ref, cli: values.cli, cliVersion: values['cli-version']});
  if (action === 'check' && positionals.length <= 2) {
    const data = await readManifest(root), errors = [];
    let count = 0;
    for (const [agent, items] of Object.entries(data.entries)) for (const skill of Object.keys(items)) {
      if (values.agent && agent !== values.agent || name && skill !== name) continue;
      count++;
      try { await update(root, agent, validateName(skill), {details: false}); } catch (err) { errors.push(`${agent}/${skill}: ${err.message}`); }
    }
    if (!count) throw Error('没有匹配的已登记 skill');
    if (errors.length) throw Error(errors.join('\n'));
    return;
  }
  if (['diff','update'].includes(action) && name && values.agent && positionals.length === 2) return update(root, values.agent, validateName(name), {apply: action === 'update' && values.apply});
  throw Error('参数错误，使用 --help 查看用法');
}
export async function isEntrypoint(argvPath, moduleUrl = import.meta.url) {
  if (!argvPath) return false;
  try { return (await fs.realpath(argvPath)) === (await fs.realpath(fileURLToPath(moduleUrl))); }
  catch { return false; }
}
if (await isEntrypoint(process.argv[1])) {
  main().catch(error => { console.error(`错误: ${error.message}`); process.exitCode = 1; });
}

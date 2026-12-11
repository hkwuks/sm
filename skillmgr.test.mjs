import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { snapshot, register, update, readManifest, verifyCli, withLock, targetPath, nativeOwner, init, configuredRoot, configFile, isEntrypoint, interactive } from './skillmgr.mjs';

async function fixture(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'skillmgr-test-'));
  t.after(() => fs.rm(base, {recursive:true, force:true}));
  const root = path.join(base, 'repo'), source = path.join(base, 'source', 'demo');
  for (const agent of ['codex','claude','dsh','opencode']) await fs.mkdir(path.join(root, agent, 'skills'), {recursive:true});
  await fs.mkdir(source, {recursive:true});
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test skill\n---\nversion one\n');
  await fs.mkdir(path.join(source,'scripts'));
  await fs.writeFile(path.join(source,'scripts','demo.js'),'one');
  const fetch = async () => ({dir: source, commit: 'abc'});
  const dest = agent => path.join(root,agent,'skills','demo');
  return {base,root,source,fetch,dest};
}

test('per-agent update, preview, local changes and full file tree', async t => {
  const {root,source,fetch,dest} = await fixture(t);
  await fs.cp(source,dest('codex'),{recursive:true}); await fs.cp(source,dest('claude'),{recursive:true});
  await register(root,'codex','demo','fake',{},fetch); await register(root,'claude','demo','fake',{},fetch);
  await fs.writeFile(path.join(source,'SKILL.md'),'version two'); await fs.rm(path.join(source,'scripts','demo.js')); await fs.writeFile(path.join(source,'new.txt'),'new');
  await update(root,'claude','demo',{fetch}); assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/version one/);
  await update(root,'claude','demo',{fetch,apply:true,confirm:async()=>true});
  assert.equal(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),'version two');
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
  await fs.writeFile(path.join(dest('codex'),'SKILL.md'),'local edit');
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true}),/本地有修改/);
  assert.equal(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),'local edit');
  assert.equal((await snapshot(dest('claude')))['scripts/demo.js'],undefined);
});

test('unknown baseline blocks overwrite and cancel preserves original', async t => {
  const {root,source,fetch,dest} = await fixture(t);
  await fs.cp(source,dest('codex'),{recursive:true}); await fs.writeFile(path.join(dest('codex'),'SKILL.md'),'custom');
  await register(root,'codex','demo','fake',{},fetch);
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true}),/基线未知/);
  await fs.cp(source,dest('claude'),{recursive:true}); await register(root,'claude','demo','fake',{},fetch);
  await fs.writeFile(path.join(source,'SKILL.md'),'new');
  await assert.rejects(update(root,'claude','demo',{fetch,apply:true,confirm:async()=>false}),/取消/);
  assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/version one/);
});

test('failed manifest save rolls back and writer lock prevents concurrency', async t => {
  const {root,source,fetch,dest} = await fixture(t);
  await fs.cp(source,dest('codex'),{recursive:true}); await register(root,'codex','demo','fake',{},fetch);
  await fs.writeFile(path.join(source,'SKILL.md'),'new');
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true,save:async()=>{throw Error('disk failure')}}),/disk failure/);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
  await withLock(root, async () => assert.rejects(withLock(root, async()=>{}),/正在运行/));
  await assert.rejects(targetPath(root,'codex','../escape'),/无效/);
});

test('CLI managed skills and exact version bindings are protected', async t => {
  const {root,fetch} = await fixture(t);
  assert.match(nativeOwner('lark-doc'),/lark-cli/); assert.match(nativeOwner('agent-browser'),/agent-browser/);
  await assert.rejects(register(root,'codex','lark-doc','repo',{},fetch),/CLI 维护/);
  await assert.rejects(register(root,'codex','demo','repo',{cli:'fake',cliVersion:'1.2.3'},fetch),/--ref/);
  await register(root,'codex','demo','repo',{cli:'fake',cliVersion:'1.2.3',ref:'v1.2.3',getVersion:async()=> 'fake 1.2.3'},fetch);
  const entry=(await readManifest(root)).entries.codex.demo;
  assert.equal(entry.ref,'v1.2.3');
  await assert.rejects(verifyCli(entry,async()=> 'fake 1.2.4'),/版本不匹配/);
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true,getVersion:async()=> 'fake 1.2.4'}),/版本不匹配/);
  assert.equal(await snapshot(path.join(root,'codex','skills','demo')),null);
});

test('Vercel public API downloads local source into isolated staging directory', async t => {
  const {root,source,dest} = await fixture(t);
  await register(root,'dsh','demo',source);
  await update(root,'dsh','demo',{apply:true,confirm:async()=>true});
  assert.match(await fs.readFile(path.join(dest('dsh'),'SKILL.md'),'utf8'),/version one/);
  assert.equal(await snapshot(dest('codex')),null);
});

test('declared CLI dependencies cannot bypass version binding', async t => {
  const {root,source,fetch,dest}=await fixture(t);
  await fs.writeFile(path.join(source,'SKILL.md'), '---\nname: demo\ndescription: test\nmetadata:\n  requires:\n    bins: [demo-cli]\n---\ntest\n');
  await assert.rejects(register(root,'codex','demo','repo',{},fetch), /声明依赖 CLI/);
  await assert.rejects(register(root,'codex','demo','repo',{cli:'other',cliVersion:'1.0.0',ref:'v1.0.0',getVersion:async()=> '1.0.0'},fetch), /声明依赖 CLI/);
  await register(root,'codex','demo','repo',{cli:'demo-cli',cliVersion:'1.0.0',ref:'v1.0.0',getVersion:async()=> 'demo-cli 1.0.0'},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true,getVersion:async()=> 'demo-cli 1.0.0'});
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'), /demo-cli/);
});

test('installed CLI initialization persists a safe root and refuses overwrite', async t => {
  const {root,base}=await fixture(t);
  const env={SKILLMGR_CONFIG_HOME: path.join(base,'config')};
  await assert.rejects(configuredRoot(env), /尚未设置/);
  await init(root,env);
  assert.equal(await configuredRoot(env),root);
  await assert.rejects(init(path.join(base,'missing'),env), /不存在/);
  assert.equal(await configuredRoot(env),root);
  assert.match(configFile(env), /config\.json$/);
});

test('entrypoint comparison follows filesystem links and works when installed', async () => {
  assert.equal(await isEntrypoint(new URL('./skillmgr.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), true);
  assert.equal(await isEntrypoint('nonexistent-skillmgr.mjs'), false);
});

test('interactive menu selects target and requires update confirmation', async () => {
  const answers=['5','1','no','0']; let target; const messages=[];
  const deps={readManifest:async()=>({entries:{codex:{demo:{}}}}), update:async(root,agent,name,opts)=>{target={agent,name,apply:opts.apply,confirmed:await opts.confirm()}}, list:async()=>{},register:async()=>{}};
  await interactive('root', async()=>answers.shift(), null, deps, x=>messages.push(x));
  assert.deepEqual(target,{agent:'codex',name:'demo',apply:true,confirmed:false});
  assert.ok(messages.some(x=>x.includes('Skill 管理')));
});

test('interactive add collects short selections and optional CLI version', async () => {
  const answers=['2','demo','owner/repo','demo-cli','1.2.3','v1.2.3']; let received;
  const deps={list:async()=>{},readManifest:async()=>({entries:{}}),update:async()=>{},register:async(...args)=>{received=args}};
  await interactive('root', async()=>answers.shift(), 'add', deps, ()=>{});
  assert.deepEqual(received,['root','claude','demo','owner/repo',{cli:'demo-cli',cliVersion:'1.2.3',ref:'v1.2.3'}]);
});

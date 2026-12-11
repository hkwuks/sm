import { test, type TestContext } from 'node:test';
import type { InteractiveDeps } from './skillmgr.mjs';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { snapshot, register, update, readManifest, verifyCli, withLock, targetPath, nativeOwner, init, configuredRoot, configFile, isEntrypoint, interactive, list } from './skillmgr.mjs';

async function fixture(t: TestContext) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'skillmgr-test-'));
  t.after(() => fs.rm(base, {recursive:true, force:true}));
  const root = path.join(base, 'repo'), source = path.join(base, 'source', 'demo');
  for (const agent of ['codex','claude','dsh','opencode']) await fs.mkdir(path.join(root, agent, 'skills'), {recursive:true});
  await fs.mkdir(source, {recursive:true});
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test skill\n---\nversion one\n');
  await fs.mkdir(path.join(source,'scripts'));
  await fs.writeFile(path.join(source,'scripts','demo.js'),'one');
  const fetch = async () => ({dir: source, commit: 'abc'});
  const dest = (agent: string) => path.join(root,agent,'skills','demo');
  return {base,root,source,fetch,dest};
}

test('per-agent update, preview, local changes and full file tree', async t => {
  const {root,source,fetch,dest} = await fixture(t);
  await fs.cp(source,dest('codex'),{recursive:true}); await fs.cp(source,dest('claude'),{recursive:true});
  await register(root,'codex','demo','fake',{mode:'copy'},fetch); await register(root,'claude','demo','fake',{mode:'copy'},fetch);
  await fs.writeFile(path.join(source,'SKILL.md'),'version two'); await fs.rm(path.join(source,'scripts','demo.js')); await fs.writeFile(path.join(source,'new.txt'),'new');
  await update(root,'claude','demo',{fetch}); assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/version one/);
  await update(root,'claude','demo',{fetch,apply:true,confirm:async()=>true});
  assert.equal(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),'version two');
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
  await fs.writeFile(path.join(dest('codex'),'SKILL.md'),'local edit');
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true}),/本地有修改/);
  assert.equal(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),'local edit');
  const current = await snapshot(dest('claude'));
  assert.ok(current);
  assert.equal(current['scripts/demo.js'],undefined);
});

test('unknown baseline blocks overwrite and cancel preserves original', async t => {
  const {root,source,fetch,dest} = await fixture(t);
  await fs.cp(source,dest('codex'),{recursive:true}); await fs.writeFile(path.join(dest('codex'),'SKILL.md'),'custom');
  await register(root,'codex','demo','fake',{mode:'copy'},fetch);
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true}),/基线未知/);
  await fs.cp(source,dest('claude'),{recursive:true}); await register(root,'claude','demo','fake',{mode:'copy'},fetch);
  await fs.writeFile(path.join(source,'SKILL.md'),'new');
  await assert.rejects(update(root,'claude','demo',{fetch,apply:true,confirm:async()=>false}),/取消/);
  assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/version one/);
});

test('failed manifest save rolls back and writer lock prevents concurrency', async t => {
  const {root,source,fetch,dest} = await fixture(t);
  await fs.cp(source,dest('codex'),{recursive:true}); await register(root,'codex','demo','fake',{mode:'copy'},fetch);
  await fs.writeFile(path.join(source,'SKILL.md'),'new');
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true,save:async()=>{throw Error('disk failure')}}),/disk failure/);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
  await withLock(root, async () => assert.rejects(withLock(root, async()=>{}),/正在运行/));
  await assert.rejects(targetPath(root,'codex','../escape'),/无效/);
});

test('CLI managed skills and exact version bindings are protected', async t => {
  const {root,fetch} = await fixture(t);
  const lark = nativeOwner('lark-doc'), browser = nativeOwner('agent-browser');
  assert.ok(lark); assert.ok(browser);
  assert.match(lark,/lark-cli/); assert.match(browser,/agent-browser/);
  await assert.rejects(register(root,'codex','lark-doc','repo',{},fetch),/CLI 维护/);
  await assert.rejects(register(root,'codex','demo','repo',{mode:'copy',cli:'fake',cliVersion:'1.2.3'},fetch),/--ref/);
  await register(root,'codex','demo','repo',{mode:'copy',cli:'fake',cliVersion:'1.2.3',ref:'v1.2.3',getVersion:async()=> 'fake 1.2.3'},fetch);
  const entry=(await readManifest(root)).entries.codex.demo;
  assert.equal(entry.ref,'v1.2.3');
  await assert.rejects(verifyCli(entry,async()=> 'fake 1.2.4'),/版本不匹配/);
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true,getVersion:async()=> 'fake 1.2.4'}),/版本不匹配/);
  assert.equal(await snapshot(path.join(root,'codex','skills','demo')),null);
});

test('Vercel public API downloads local source into isolated staging directory', async t => {
  const {root,source,dest} = await fixture(t);
  await register(root,'dsh','demo',source,{mode:'copy'});
  await update(root,'dsh','demo',{apply:true,confirm:async()=>true});
  assert.match(await fs.readFile(path.join(dest('dsh'),'SKILL.md'),'utf8'),/version one/);
  assert.equal(await snapshot(dest('codex')),null);
});

test('declared CLI dependencies cannot bypass version binding', async t => {
  const {root,source,fetch,dest}=await fixture(t);
  await fs.writeFile(path.join(source,'SKILL.md'), '---\nname: demo\ndescription: test\nmetadata:\n  requires:\n    bins: [demo-cli]\n---\ntest\n');
  await assert.rejects(register(root,'codex','demo','repo',{mode:'copy'},fetch), /声明依赖 CLI/);
  await assert.rejects(register(root,'codex','demo','repo',{mode:'copy',cli:'other',cliVersion:'1.0.0',ref:'v1.0.0',getVersion:async()=> '1.0.0'},fetch), /声明依赖 CLI/);
  await register(root,'codex','demo','repo',{mode:'copy',cli:'demo-cli',cliVersion:'1.0.0',ref:'v1.0.0',getVersion:async()=> 'demo-cli 1.0.0'},fetch);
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
  const answers=['5','1','no','0']; let target: unknown; const messages: string[]=[];
  const deps: InteractiveDeps={readManifest:async()=>({version:1,entries:{codex:{demo:{source:'fake',ref:null,cli:null,baseline:null}}}}), update:async(_root,agent,name,opts={})=>{assert.ok(opts.confirm);target={agent,name,apply:opts.apply,confirmed:await opts.confirm()}}, list:async()=>{},register:async()=>{},configureTarget:async()=>{},showTargets:async()=>{}};
  await interactive('root', async()=>{const answer=answers.shift(); if(answer===undefined) throw Error('缺少测试输入'); return answer;}, null, deps, x=>messages.push(x));
  assert.deepEqual(target,{agent:'codex',name:'demo',apply:true,confirmed:false});
  assert.ok(messages.some(x=>x.includes('Skill 管理')));
});

test('interactive add collects short selections and optional CLI version', async () => {
  const answers=['2','demo','owner/repo','c','demo-cli','1.2.3','v1.2.3']; let received: unknown;
  const deps: InteractiveDeps={list:async()=>{},readManifest:async()=>({version:1,entries:{}}),update:async()=>{},register:async(...args)=>{received=args},configureTarget:async()=>{},showTargets:async()=>{}};
  await interactive('root', async()=>{const answer=answers.shift(); if(answer===undefined) throw Error('缺少测试输入'); return answer;}, 'add', deps, ()=>{});
  assert.deepEqual(received,['root','claude','demo','owner/repo',{cli:'demo-cli',cliVersion:'1.2.3',ref:'v1.2.3',mode:'copy'}]);
});
test('default shared mode links agents and updates the common content', async t => {
  const {root,source,fetch,dest}=await fixture(t);
  await register(root,'codex','demo','fake',{},fetch);
  await register(root,'claude','demo','fake',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await update(root,'claude','demo',{fetch,apply:true,confirm:async()=>true});
  assert.equal((await fs.lstat(dest('codex'))).isSymbolicLink(),true);
  assert.equal((await fs.lstat(dest('claude'))).isSymbolicLink(),true);
  assert.equal(await fs.realpath(dest('codex')),await fs.realpath(dest('claude')));
  const lines: string[]=[]; await list(root,await readManifest(root),line=>lines.push(line));
  assert.equal(lines.filter(line=>line.includes('demo') && line.includes('[共享]')).length,2);
  await fs.writeFile(path.join(source,'SKILL.md'),'shared version two');
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  assert.equal(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),'shared version two');
  await fs.writeFile(path.join(dest('codex'),'SKILL.md'),'local shared edit');
  await assert.rejects(update(root,'claude','demo',{fetch,apply:true,confirm:async()=>true}),/共享内容缺失或有本地修改/);
  assert.equal(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),'local shared edit');
});

test('shared update rolls back content and links on manifest failure', async t => {
  const {root,source,fetch,dest}=await fixture(t);
  await register(root,'codex','demo','fake',{},fetch); await register(root,'claude','demo','fake',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await update(root,'claude','demo',{fetch,apply:true,confirm:async()=>true});
  await fs.writeFile(path.join(source,'SKILL.md'),'next');
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true,save:async()=>{throw Error('simulated failure')}}),/simulated failure/);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
  assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/version one/);
  assert.equal(await fs.realpath(dest('codex')),await fs.realpath(dest('claude')));
});

test('same physical target rejects independent copies or a different source', async t => {
  const {root,fetch}=await fixture(t);
  const {configureTarget} = await import('./skillmgr.mjs');
  const dir=path.join(root,'common'); await fs.mkdir(dir);
  await configureTarget(root,'codex',{directory:dir}); await configureTarget(root,'claude',{directory:dir});
  await register(root,'codex','demo','source-one',{},fetch);
  await assert.rejects(register(root,'claude','demo','source-two',{},fetch),/不能保持独立/);
  await assert.rejects(register(root,'claude','demo','source-one',{mode:'copy'},fetch),/不能保持独立/);
  await register(root,'claude','demo','source-one',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await update(root,'claude','demo',{fetch,apply:true,confirm:async()=>true});
  assert.equal((await fs.lstat(path.join(dir,'demo'))).isSymbolicLink(),true);
});
test('interactive target configuration supports Vercel project paths', async () => {
  const answers=['6','1','3',path.resolve('project'),'0']; let selected: unknown; const messages: string[]=[];
  const deps: InteractiveDeps={readManifest:async()=>({version:1,entries:{}}), showTargets:async()=>{}, list:async()=>{}, register:async()=>{}, update:async()=>{}, configureTarget:async(...args)=>{selected=args}};
  await interactive('root',async()=>{const answer=answers.shift(); if(answer===undefined) throw Error('缺少测试输入'); return answer;},null,deps,line=>messages.push(line));
  assert.deepEqual(selected,['root','codex',{scope:'project',project:path.resolve('project')}]);
  assert.ok(messages.some(line=>line.includes('管理安装目录')));
});
test('shared conversion restores original directory if saving fails', async t => {
  const {root,source,fetch,dest}=await fixture(t);
  await fs.cp(source,dest('codex'),{recursive:true}); await register(root,'codex','demo','fake',{},fetch);
  await fs.writeFile(path.join(source,'SKILL.md'),'new shared content');
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true,save:async()=>{throw Error('save failure')}}),/save failure/);
  assert.equal((await fs.lstat(dest('codex'))).isDirectory(),true);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
  assert.equal((await fs.readdir(path.dirname(dest('codex')))).filter(x=>x.startsWith('.sm-')).length,0);
});

test('redirected shared junction is never followed for updates', async t => {
  const {root,source,fetch,dest,base}=await fixture(t);
  await register(root,'codex','demo','fake',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const other=path.join(base,'other'); await fs.mkdir(other); await fs.writeFile(path.join(other,'SKILL.md'),'other');
  await fs.unlink(dest('codex')); await fs.symlink(other,dest('codex'),'junction');
  await fs.writeFile(path.join(source,'SKILL.md'),'new');
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true}),/链接目标已改变/);
  assert.equal(await fs.readFile(path.join(other,'SKILL.md'),'utf8'),'other');
});
test('unregistered agent sharing a physical directory is correctly labeled', async t => {
  const {root,fetch}=await fixture(t); const {configureTarget}=await import('./skillmgr.mjs');
  const dir=path.join(root,'common'); await fs.mkdir(dir);
  await configureTarget(root,'codex',{directory:dir}); await configureTarget(root,'opencode',{directory:dir});
  await register(root,'codex','demo','fake',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const output: string[]=[]; await list(root,await readManifest(root),s=>output.push(s));
  assert.ok(output.some(s=>s.startsWith('opencode') && s.includes('与 codex 共用目录')));
});

test('shared storage uses readable names and separates same-name sources', async t => {
  const {root,source,fetch,dest}=await fixture(t);
  await register(root,'codex','demo','source-one',{},fetch);
  await register(root,'claude','demo','source-two',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await update(root,'claude','demo',{fetch,apply:true,confirm:async()=>true});
  const first=await fs.realpath(dest('codex')), second=await fs.realpath(dest('claude'));
  assert.equal(path.basename(first),'demo');
  assert.equal(path.basename(second),'demo-2');
  assert.notEqual(first,second);
  await fs.writeFile(path.join(source,'SKILL.md'),'only first group updates');
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/version one/);
});

test('unmanaged and case-insensitive directory collisions are never taken over', async t => {
  const {root,fetch,dest}=await fixture(t);
  const store=path.join(root,'skill-manager','store');
  await fs.mkdir(path.join(store,'DEMO'),{recursive:true});
  await fs.writeFile(path.join(store,'DEMO','keep.txt'),'user data');
  await register(root,'codex','demo','source-one',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  assert.equal(path.basename(await fs.realpath(dest('codex'))),'demo-2');
  assert.equal(await fs.readFile(path.join(store,'DEMO','keep.txt'),'utf8'),'user data');
});

test('tampered shared directory metadata and unexpected target are rejected', async t => {
  const {root,fetch,dest}=await fixture(t);
  await register(root,'codex','demo','source-one',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const manifest=await readManifest(root);
  manifest.entries.codex.demo.sharedDir='../outside';
  await fs.writeFile(path.join(root,'skill-manager','manifest.json'),JSON.stringify(manifest));
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true}),/共享记录无效/);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
});

test('same skill and source with different refs use independent readable stores', async t => {
  const {root,source,fetch,dest}=await fixture(t);
  await register(root,'codex','demo','same-source',{ref:'v1'},fetch);
  await register(root,'claude','demo','same-source',{ref:'v2'},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await update(root,'claude','demo',{fetch,apply:true,confirm:async()=>true});
  assert.equal(path.basename(await fs.realpath(dest('codex'))),'demo');
  assert.equal(path.basename(await fs.realpath(dest('claude'))),'demo-2');
  await fs.writeFile(path.join(source,'SKILL.md'),'new v1 content');
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/version one/);
});

test('conflicting group directory records cannot update another group', async t => {
  const {root,fetch,dest}=await fixture(t);
  await register(root,'codex','demo','source-one',{},fetch);
  await register(root,'claude','demo','source-two',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await update(root,'claude','demo',{fetch,apply:true,confirm:async()=>true});
  const manifest=await readManifest(root);
  const a=manifest.entries.codex.demo, b=manifest.entries.claude.demo;
  assert.ok(a.sharedKey && b.sharedKey && manifest.groups);
  manifest.groups[b.sharedKey].directory=manifest.groups[a.sharedKey].directory;
  await fs.writeFile(path.join(root,'skill-manager','manifest.json'),JSON.stringify(manifest));
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true}),/多个来源占用/);
  assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/version one/);
});

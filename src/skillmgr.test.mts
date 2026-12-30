import { adopt, applyInteractive, bindRemote, declareLocal, manageBatch, mapCli, purgeShared, remove as removeSkill, saveManifest, share, syncCliGroup, syncLarkState, observeLarkCli, linkedCliVersion } from './skillmgr.mjs';
import { exportBackup, createBackup, listBackups, removeBackup, markVersionBackupComplete, backupExists } from './backups.mjs';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Ask, SkillEntry } from './types.mjs';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { snapshot, register, update, readManifest, verifyCli, withLock, targetPath, nativeOwner, init, configuredRoot, configFile, isEntrypoint, list } from './skillmgr.mjs';

async function fixture(t: TestContext) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'skillmgr-test-'));
  t.after(() => fs.rm(base, {recursive:true, force:true}));
  const root = path.join(base, 'repo'), source = path.join(base, 'source', 'demo');
  for (const agent of ['codex','claude','dsh','opencode']) await fs.mkdir(path.join(root, agent, 'skills'), {recursive:true});
  const targets: Record<string, {kind:'custom'; directory:string; resolved:string}> = {};
  for (const agent of ['codex','claude','dsh','opencode']) { const directory=await fs.realpath(path.join(root,agent,'skills')); targets[agent]={kind:'custom',directory,resolved:directory}; }
  await saveManifest(root,{version:1,entries:{},targets});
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

test('edited declared-local copies can be shared and one reference can be removed safely',async t=>{
  const {root,source,dest}=await fixture(t);
  for(const agent of ['codex','claude'])await fs.cp(source,dest(agent),{recursive:true});
  await declareLocal(root,'demo',['codex','claude'],{apply:true,log:()=>{}});
  for(const agent of ['codex','claude'])await fs.appendFile(path.join(dest(agent),'SKILL.md'),'local edit\n');
  await share(root,'demo',['codex','claude'],{apply:true,log:()=>{}});
  assert.equal(await fs.realpath(dest('codex')),await fs.realpath(dest('claude')));
  await fs.appendFile(path.join(dest('codex'),'SKILL.md'),'another local edit\n');
  await removeSkill(root,'codex','demo',{apply:true,confirm:async()=>true,log:()=>{}});
  await assert.rejects(fs.lstat(dest('codex')),{code:'ENOENT'});
  assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/another local edit/);
});

test('terminal conflict shows explicit commands without prompting or mutation',async t=>{
  const {root,source,fetch,dest}=await fixture(t);
  await register(root,'codex','demo',source,{mode:'copy'},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await fs.appendFile(path.join(dest('codex'),'SKILL.md'),'local edit\n');
  const before=await readManifest(root),content=await snapshot(dest('codex')),lines:string[]=[];
  await assert.rejects(applyInteractive(['update','demo','--agent','codex','--root',root],async()=>{throw Error('unexpected prompt');},line=>lines.push(line)),/本地/);
  assert.ok(lines.some(line=>line.includes('sm local demo --agent codex')));
  assert.ok(lines.some(line=>line.includes('--replace-local')));
  assert.ok(lines.every(line=>!/^[0-9]+\. /.test(line)));
  assert.deepEqual(await readManifest(root),before);assert.deepEqual(await snapshot(dest('codex')),content);
});

test('suggested conflict command preserves paths with spaces and quotes in the user shell',async t=>{
  const {base,root,source,fetch,dest}=await fixture(t);
  await register(root,'codex','demo',source,{mode:'copy'},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await fs.appendFile(path.join(dest('codex'),'SKILL.md'),'local edit\n');
  const alias=path.join(base,"root space's alias");
  await fs.symlink(root,alias,process.platform === 'win32' ? 'junction' : 'dir');
  const lines:string[]=[];
  await assert.rejects(applyInteractive(['update','demo','--agent','codex','--root',alias],async()=>{throw Error('unexpected prompt');},line=>lines.push(line)),/本地/);
  const line=lines.find(item=>item.includes('sm local demo')); assert.ok(line);
  const command=line.slice(line.indexOf('sm local'));
  const exec=promisify(execFile);
  const args=process.platform === 'win32'
    ? JSON.parse((await exec('powershell.exe',['-NoProfile','-Command','function sm { $args | ConvertTo-Json -Compress }; '+command])).stdout) as string[]
    : (await exec('sh',['-c','sm() { printf \'%s\\n\' "$@"; }; '+command])).stdout.trimEnd().split('\n');
  assert.deepEqual(args,['local','demo','--agent','codex','--root',alias]);
});

test('explicit local declaration requires confirmation after a blocked conflict',async t=>{
  const {root,source,fetch,dest}=await fixture(t);
  await register(root,'codex','demo',source,{mode:'copy'},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await fs.appendFile(path.join(dest('codex'),'SKILL.md'),'local edit\n');
  const before=await readManifest(root),content=await snapshot(dest('codex'));
  const args=['local','demo','--agent','codex','--root',root];
  await assert.rejects(applyInteractive(args,async()=>'no',()=>{}),/已取消/);
  assert.deepEqual(await readManifest(root),before);assert.deepEqual(await snapshot(dest('codex')),content);
  await applyInteractive(args,async()=>'yes',()=>{});
  assert.equal((await readManifest(root)).entries.codex.demo.source,null);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/local edit/);
});

test('explicit replacement confirms and backs up local changes',async t=>{
  const {root,source,fetch,dest}=await fixture(t);
  await register(root,'codex','demo',source,{mode:'copy'},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await fs.appendFile(path.join(dest('codex'),'SKILL.md'),'local edit\n');
  await fs.appendFile(path.join(source,'SKILL.md'),'remote change\n');
  const args=['update','demo','--agent','codex','--root',root,'--replace-local'];
  await assert.rejects(applyInteractive(args,async()=>'no',()=>{}),/已取消/);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/local edit/);
  await applyInteractive(args,async()=>'yes',()=>{});
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/remote change/);
  assert.ok((await fs.readdir(path.join(root,'skill-manager','backups'))).length>0);
});

test('unknown source reports an explicit bind command without asking for source',async t=>{
  const {root,source,dest}=await fixture(t);
  await fs.cp(source,dest('codex'),{recursive:true});
  const before=await readManifest(root),content=await snapshot(dest('codex')),lines:string[]=[];
  await assert.rejects(applyInteractive(['install','demo','--agent','codex','--root',root],async()=>{throw Error('unexpected prompt');},line=>lines.push(line)),/来源/);
  assert.ok(lines.some(line=>line.includes('sm bind demo --agent codex') && line.includes('--source')));
  assert.deepEqual(await readManifest(root),before);assert.deepEqual(await snapshot(dest('codex')),content);
});

test('declaring a remote skill local backs up the original remote manifest',async t=>{
  const {root,source,fetch}=await fixture(t);
  await manageBatch(root,'install','demo',['codex'],{source,mode:'copy',apply:true,fetch,log:()=>{}});
  const manifest=path.join(root,'skill-manager','manifest.json'),before=JSON.parse(await fs.readFile(manifest,'utf8'));
  const result=await declareLocal(root,'demo',['codex'],{apply:true,log:()=>{}});
  assert.ok('backup' in result && result.backup);
  const restored=path.join(root,'local-backup-export');await exportBackup(root,path.basename(result.backup),restored,{apply:true});
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(restored,'manifest.json'),'utf8')),before);
});

test('failed remote binding restores all local copies and preserves the manifest',async t=>{
  const {root,source,fetch,dest}=await fixture(t);
  for(const agent of ['codex','claude']){
    await fs.cp(source,dest(agent),{recursive:true});
    await fs.appendFile(path.join(dest(agent),'SKILL.md'),'local edit\n');
  }
  await declareLocal(root,'demo',['codex','claude'],{apply:true,log:()=>{}});
  const before=await readManifest(root),content=await snapshot(dest('codex'));
  const opts={apply:true,replaceLocal:true,fetch,log:()=>{},save:async()=>{throw Error('injected manifest failure');}};
  await assert.rejects(bindRemote(root,'demo',source,['codex','claude'],opts),/injected manifest failure/);
  assert.deepEqual(await readManifest(root),before);
  for(const agent of ['codex','claude'])assert.deepEqual(await snapshot(dest(agent)),content);
  assert.ok((await fs.readdir(path.join(root,'skill-manager','backups'))).length>0);
});

test('remote binding rolls back a manifest write that reports failure after persisting',async t=>{
  const {root,source,fetch,dest}=await fixture(t);
  for(const agent of ['codex','claude']){
    await fs.cp(source,dest(agent),{recursive:true});
    await fs.appendFile(path.join(dest(agent),'SKILL.md'),'local edit\n');
  }
  await declareLocal(root,'demo',['codex','claude'],{apply:true,log:()=>{}});
  const manifest=path.join(root,'skill-manager','manifest.json'),before=await fs.readFile(manifest,'utf8'),content=await snapshot(dest('codex'));
  const save=async (_root:string,doc:unknown)=>{await fs.writeFile(manifest,JSON.stringify(doc,null,2)+'\n');throw Error('injected persisted failure');};
  await assert.rejects(bindRemote(root,'demo',source,['codex','claude'],{apply:true,replaceLocal:true,fetch,log:()=>{},save}),/injected persisted failure/);
  assert.equal(await fs.readFile(manifest,'utf8'),before);
  for(const agent of ['codex','claude'])assert.deepEqual(await snapshot(dest(agent)),content);
});

test('binding a local skill can explicitly verify its required CLI and version',async t=>{
  const {root,source,fetch,dest}=await fixture(t);
  const skill='---\nname: demo\ndescription: test\nmetadata:\n  requires:\n    bins: [demo-cli]\n---\nbody\n';
  await fs.writeFile(path.join(source,'SKILL.md'),skill);await fs.cp(source,dest('codex'),{recursive:true});
  await declareLocal(root,'demo',['codex'],{apply:true,log:()=>{}});
  const options={apply:true,fetch,log:()=>{},ref:'v1.0.0',cli:'demo-cli',cliVersion:'1.0.0',getVersion:async()=> 'demo-cli 1.0.0'};
  await bindRemote(root,'demo',source,['codex'],options);
  const entry=(await readManifest(root)).entries.codex.demo;
  assert.equal(entry.source,source);assert.deepEqual(entry.cli,{name:'demo-cli',version:'1.0.0'});assert.equal(entry.ref,'v1.0.0');
});

test('remote changes require a choice while runtime caches are ignored', async t => {
  const {root,source,fetch,dest}=await fixture(t);
  for (const [agent,mode] of [['codex','shared'],['claude','copy']] as const) {
    await register(root,agent,'demo','owner/repo',{mode},fetch);
    await update(root,agent,'demo',{fetch,apply:true,confirm:async()=>true});
  }
  const rows=async()=>{const result:Array<{agent:string;name?:string;status:string;source?:string;historicalSource?:string}>=[];await list(root,await readManifest(root),()=>{},row=>result.push(row));return result;};
  await fs.mkdir(path.join(dest('codex'),'__pycache__'));
  await fs.writeFile(path.join(dest('codex'),'__pycache__','generated.pyc'),'cache');
  assert.equal((await rows()).find(row=>row.agent==='codex'&&row.name==='demo')?.status,'installed');
  await fs.writeFile(path.join(dest('codex'),'SKILL.md'),'local edit');
  await fs.writeFile(path.join(dest('claude'),'extra.txt'),'local addition');
  for (const agent of ['codex','claude']) {
    const row=(await rows()).find(item=>item.agent===agent&&item.name==='demo');
    assert.equal(row?.status,'modified');assert.equal(row?.source,'owner/repo');assert.equal(row?.historicalSource,undefined);
    await assert.rejects(manageBatch(root,'update','demo',[agent],{fetch,apply:true}),/本地.*修改/);
  }
  await fs.writeFile(path.join(source,'SKILL.md'),'remote update');
  await manageBatch(root,'update','demo',['claude'],{fetch,apply:true,replaceLocal:true});
  assert.equal(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),'remote update');
  assert.equal((await rows()).find(row=>row.agent==='claude'&&row.name==='demo')?.status,'installed');
  const store=await fs.realpath(dest('codex'));
  const restored=await manageBatch(root,'update','demo',['codex'],{fetch,apply:true,replaceLocal:true});
  assert.equal(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),'remote update');
  assert.equal((await rows()).find(row=>row.agent==='codex'&&row.name==='demo')?.status,'installed');
  assert.ok('backup' in restored);assert.ok(restored.backup);
  const exported=path.join(root,'restore-check');await exportBackup(root,path.basename(restored.backup),exported,{apply:true});
  const records=JSON.parse(await fs.readFile(path.join(exported,'paths.json'),'utf8')) as Array<{path:string;copy?:string}>;
  const old=records.find(item=>item.path===store);assert.ok(old?.copy);
  assert.equal(await fs.readFile(path.join(exported,old.copy,'SKILL.md'),'utf8'),'local edit');
  assert.ok((await fs.readdir(path.join(root,'skill-manager','backups'))).length>0);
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

test('new shared installs use a platform intermediary and roll back safely',async t=>{
  const {root,source,fetch,dest}=await fixture(t);
  const {environmentIdentity}=await import('./environments.mjs');
  const middle=path.join(root,'skill-manager','local',environmentIdentity().name,'demo');
  const remote=path.join(root,'skill-manager','local','other-platform','demo');
  await fs.mkdir(path.dirname(remote),{recursive:true});await fs.symlink(source,remote,process.platform==='win32'?'junction':'dir');
  await assert.rejects(manageBatch(root,'install','demo',['codex','claude'],{source,fetch,apply:true,log:()=>{},save:async()=>{throw Error('injected install failure');}}),/injected install failure/);
  await assert.rejects(fs.lstat(middle),{code:'ENOENT'});await assert.rejects(fs.lstat(dest('codex')),{code:'ENOENT'});assert.equal(await fs.realpath(remote),await fs.realpath(source));
  await manageBatch(root,'install','demo',['codex','claude'],{source,fetch,apply:true,log:()=>{}});
  for(const agent of ['codex','claude'])assert.equal(path.resolve(await fs.readlink(dest(agent))),path.resolve(middle));
  assert.equal(await fs.realpath(remote),await fs.realpath(source));assert.equal(await fs.realpath(dest('codex')),await fs.realpath(middle));
});

test('selected shared update keeps a single platform version without installing other agents',async t=>{
  const {root,source,fetch,dest}=await fixture(t);
  await manageBatch(root,'install','demo',['codex','claude'],{source:'first',fetch,apply:true,log:()=>{}});
  const beforeCodex=path.resolve(await fs.readlink(dest('codex'))),beforeClaude=path.resolve(await fs.readlink(dest('claude')));
  assert.equal(beforeCodex,beforeClaude);await fs.appendFile(path.join(source,'SKILL.md'),'version two\n');
  const result=await manageBatch(root,'update','demo',['codex'],{fetch:async()=>({dir:source,commit:'2'.repeat(40)}),apply:true,log:()=>{}});
  assert.ok(result.pluginVersions.every(item=>item.status==='unknown'));
  assert.equal(path.resolve(await fs.readlink(dest('codex'))),beforeCodex);assert.equal(path.resolve(await fs.readlink(dest('claude'))),beforeClaude);
  for(const agent of ['codex','claude'])assert.match(await fs.readFile(path.join(dest(agent),'SKILL.md'),'utf8'),/version two/);
  await assert.rejects(fs.lstat(dest('dsh')),{code:'ENOENT'});const entries=(await readManifest(root)).entries;
  assert.equal(entries.dsh?.demo,undefined);assert.equal(entries.codex.demo.commit,entries.claude.demo.commit);
});

test('plugin version mismatch is reported in preview and does not block a skill update',async t=>{
  const {base,root,source,fetch,dest}=await fixture(t),previous=process.env.CLAUDE_CONFIG_DIR;
  t.after(()=>{if(previous===undefined)delete process.env.CLAUDE_CONFIG_DIR;else process.env.CLAUDE_CONFIG_DIR=previous;});
  const config=path.join(base,'claude-config'),install=path.join(base,'plugin'),manifest=path.join(install,'.claude-plugin');
  await fs.mkdir(path.join(config,'plugins'),{recursive:true});await fs.mkdir(manifest,{recursive:true});await fs.mkdir(path.join(install,'skills','demo'),{recursive:true});
  await fs.writeFile(path.join(manifest,'plugin.json'),JSON.stringify({repository:'https://github.com/example/demo.git'}));
  await fs.writeFile(path.join(install,'skills','demo','SKILL.md'),'plugin skill');
  await fs.writeFile(path.join(config,'plugins','installed_plugins.json'),JSON.stringify({plugins:{'demo@example':[{installPath:install,version:'1.2.3'}]}}));
  process.env.CLAUDE_CONFIG_DIR=config;
  await manageBatch(root,'install','demo',['claude'],{source:'example/demo',ref:'v1.2.4',fetch,apply:true,log:()=>{}});
  await fs.appendFile(path.join(source,'SKILL.md'),'new release\n');
  const changed=async()=>({dir:source,commit:'2'.repeat(40)}),preview=await manageBatch(root,'update','demo',['claude'],{fetch:changed,apply:false,log:()=>{}});
  assert.equal(preview.pluginVersions[0].status,'mismatch');
  const applied=await manageBatch(root,'update','demo',['claude'],{fetch:changed,apply:true,log:()=>{}});
  assert.equal(applied.pluginVersions[0].status,'mismatch');assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/new release/);
});

test('shared platform environment registration and links roll back after a persisted save failure',async t=>{
  const {root,source,fetch,dest}=await fixture(t),previous=process.env.SKM_ENV;
  t.after(()=>{if(previous===undefined)delete process.env.SKM_ENV;else process.env.SKM_ENV=previous;});
  for(const [environment,agent] of [['first','codex'],['second','claude']]) {
    process.env.SKM_ENV=environment;const view=await readManifest(root),directory=path.dirname(dest(agent));
    view.targets??={};view.targets[agent]={kind:'custom',directory,resolved:await fs.realpath(directory)};await saveManifest(root,view);
    await manageBatch(root,'install','demo',[agent],{source:'first',fetch,apply:true,log:()=>{}});
  }
  process.env.SKM_ENV='first';const file=path.join(root,'skill-manager','manifest.json'),before=await fs.readFile(file,'utf8');
  await fs.appendFile(path.join(source,'SKILL.md'),'version two\n');
  await assert.rejects(manageBatch(root,'update','demo',['codex'],{fetch:async()=>({dir:source,commit:'2'.repeat(40)}),apply:true,log:()=>{},save:async(r,m)=>{await saveManifest(r,m);throw Error('injected persisted failure');}}),/injected persisted failure/);
  assert.equal(await fs.readFile(file,'utf8'),before);
  for(const agent of ['codex','claude'])assert.doesNotMatch(await fs.readFile(path.join(dest(agent),'SKILL.md'),'utf8'),/version two/);
});

test('shared-platform local declaration and binding update all linked registrations with rollback',async t=>{
  const {root,fetch,dest}=await fixture(t),previous=process.env.SKM_ENV,file=path.join(root,'skill-manager','manifest.json');
  t.after(()=>{if(previous===undefined)delete process.env.SKM_ENV;else process.env.SKM_ENV=previous;});
  for(const [environment,agent] of [['first','codex'],['second','claude']]) {
    process.env.SKM_ENV=environment;const view=await readManifest(root),directory=path.dirname(dest(agent));view.targets??={};view.targets[agent]={kind:'custom',directory,resolved:await fs.realpath(directory)};await saveManifest(root,view);
    await manageBatch(root,'install','demo',[agent],{source:'first',fetch,apply:true,log:()=>{}});
  }
  process.env.SKM_ENV='first';await declareLocal(root,'demo',['codex'],{apply:true,log:()=>{}});
  let doc=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(doc.environments.first.entries.codex.demo.source,null);assert.equal(doc.environments.second.entries.claude.demo.source,null);
  const before=await fs.readFile(file,'utf8'),old=await fs.realpath(dest('codex'));
  const save=async(_root:string,value:unknown)=>{await fs.writeFile(file,JSON.stringify(value,null,2)+'\n');throw Error('injected after bind write');};
  await assert.rejects(bindRemote(root,'demo','first',['codex'],{apply:true,fetch,log:()=>{},save}),/injected after bind write/);
  assert.equal(await fs.readFile(file,'utf8'),before);assert.equal(await fs.realpath(dest('codex')),old);assert.equal(await fs.realpath(dest('claude')),old);
  await bindRemote(root,'demo','first',['codex'],{apply:true,fetch,log:()=>{}});
  doc=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(doc.environments.first.entries.codex.demo.source,'first');assert.equal(doc.environments.second.entries.claude.demo.source,'first');
  assert.equal(doc.environments.first.entries.codex.demo.sharedKey,doc.environments.second.entries.claude.demo.sharedKey);
});

test('new agent installation joins the current shared platform version',async t=>{
  const {root,source,fetch,dest}=await fixture(t);
  await manageBatch(root,'install','demo',['codex'],{source:'first',fetch,apply:true,log:()=>{}});
  await fs.appendFile(path.join(source,'SKILL.md'),'version two\n');const updated=async()=>({dir:source,commit:'2'.repeat(40)});
  await manageBatch(root,'update','demo',['codex'],{fetch:updated,apply:true,log:()=>{}});
  await manageBatch(root,'install','demo',['claude'],{source:'first',fetch:updated,apply:true,log:()=>{}});
  assert.equal(path.resolve(await fs.readlink(dest('codex'))),path.resolve(await fs.readlink(dest('claude'))));
  assert.equal(await fs.realpath(dest('codex')),await fs.realpath(dest('claude')));
  assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/version two/);
});

test('same-name conflicting sources do not overwrite the existing platform skill',async t=>{
  const {root,source,base,fetch,dest}=await fixture(t),second=path.join(base,'second');await fs.cp(source,second,{recursive:true});await fs.appendFile(path.join(second,'SKILL.md'),'other version\n');
  await manageBatch(root,'install','demo',['codex'],{source:'first',fetch,apply:true,log:()=>{}});
  const middle=await fs.readlink(dest('codex')),old=await fs.realpath(dest('codex'));
  await assert.rejects(manageBatch(root,'install','demo',['claude'],{source:'second',fetch:async()=>({dir:second,commit:'b'.repeat(40)}),apply:true,log:()=>{}}),/different source or version/);
  assert.equal(await fs.realpath(dest('codex')),old);assert.equal(await fs.readlink(dest('codex')),middle);
  await assert.rejects(fs.lstat(dest('claude')),{code:'ENOENT'});
});

test('shared installation resolves an alias to the configuration root',async t=>{
  const {root,base,source,fetch,dest}=await fixture(t),alias=path.join(base,'alias');await fs.symlink(root,alias,process.platform==='win32'?'junction':'dir');
  await register(root,'codex','demo',source,{},fetch);await update(alias,'codex','demo',{fetch,apply:true,confirm:async()=>true,log:()=>{}});
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
});

test('shared installation refuses a redirected local platform directory',async t=>{
  const {root,base,source,fetch,dest}=await fixture(t),{environmentIdentity}=await import('./environments.mjs');
  const local=path.join(root,'skill-manager','local'),outside=path.join(base,'outside');await fs.mkdir(local,{recursive:true});await fs.mkdir(outside);
  await fs.symlink(outside,path.join(local,environmentIdentity().name),process.platform==='win32'?'junction':'dir');
  await assert.rejects(manageBatch(root,'install','demo',['codex'],{source,fetch,apply:true,log:()=>{}}),/\u94fe\u63a5|link/i);
  assert.deepEqual(await fs.readdir(outside),[]);await assert.rejects(fs.lstat(dest('codex')),{code:'ENOENT'});
});

test('updating a legacy direct store link migrates it to the platform intermediary',async t=>{
  const {root,source,fetch,dest}=await fixture(t),{environmentIdentity}=await import('./environments.mjs');
  await manageBatch(root,'install','demo',['codex'],{source:'first',fetch,apply:true,log:()=>{}});
  const store=await fs.realpath(dest('codex')),middle=path.join(root,'skill-manager','local',environmentIdentity().name,'demo');
  await fs.unlink(dest('codex'));await fs.symlink(store,dest('codex'),process.platform==='win32'?'junction':'dir');await fs.unlink(middle);
  await manageBatch(root,'update','demo',['codex'],{fetch,apply:true,log:()=>{}});
  assert.equal(path.resolve(await fs.readlink(dest('codex'))),path.resolve(middle));
  await fs.unlink(dest('codex'));await fs.symlink(store,dest('codex'),process.platform==='win32'?'junction':'dir');
  await fs.appendFile(path.join(source,'SKILL.md'),'updated legacy\n');
  await manageBatch(root,'update','demo',['codex'],{fetch:async()=>({dir:source,commit:'2'.repeat(40)}),apply:true,log:()=>{}});
  assert.equal(path.resolve(await fs.readlink(dest('codex'))),path.resolve(middle));
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/updated legacy/);
});

test('verified dangling shared links recover missing store content for installed peers',async t=>{
  const {root,source,fetch,dest}=await fixture(t),{environmentIdentity}=await import('./environments.mjs');
  await manageBatch(root,'install','demo',['codex','claude'],{source:'first',fetch,apply:true,log:()=>{}});
  const middle=path.join(root,'skill-manager','local',environmentIdentity().name,'demo'),store=await fs.realpath(middle);
  const before=await readManifest(root);await fs.rm(store,{recursive:true});
  const preview=await manageBatch(root,'update','demo',['codex'],{fetch,apply:false,log:()=>{}});
  assert.deepEqual(new Set(preview.affected),new Set(['codex','claude']));
  assert.deepEqual(await readManifest(root),before);await assert.rejects(fs.stat(store),{code:'ENOENT'});
  await manageBatch(root,'update','demo',['codex'],{fetch,apply:true,log:()=>{}});
  for(const agent of ['codex','claude']){assert.equal(await fs.realpath(dest(agent)),await fs.realpath(middle));assert.match(await fs.readFile(path.join(dest(agent),'SKILL.md'),'utf8'),/version one/);}
});

test('dangling shared links can advance to a new verified version and roll back on failure',async t=>{
  const {root,source,fetch,dest}=await fixture(t),{environmentIdentity}=await import('./environments.mjs');
  await manageBatch(root,'install','demo',['codex','claude'],{source:'first',fetch,apply:true,log:()=>{}});
  const middle=path.join(root,'skill-manager','local',environmentIdentity().name,'demo'),store=await fs.realpath(middle),oldTarget=await fs.readlink(middle),before=await readManifest(root);
  await fs.rm(store,{recursive:true});await fs.appendFile(path.join(source,'SKILL.md'),'new version\n');
  const newer=async()=>({dir:source,commit:'2'.repeat(40)});
  await assert.rejects(manageBatch(root,'update','demo',['codex'],{fetch:newer,apply:true,log:()=>{},save:async()=>{throw Error('injected save failure');}}),/injected save failure/);
  assert.deepEqual(await readManifest(root),before);assert.equal(await fs.readlink(middle),oldTarget);await assert.rejects(fs.stat(store),{code:'ENOENT'});
  await manageBatch(root,'update','demo',['codex'],{fetch:newer,apply:true,log:()=>{}});
  for(const agent of ['codex','claude'])assert.match(await fs.readFile(path.join(dest(agent),'SKILL.md'),'utf8'),/new version/);
});

test('dangling shared recovery preserves other platform registrations',async t=>{
  const {root,source,fetch,dest}=await fixture(t),{environmentIdentity}=await import('./environments.mjs');
  await manageBatch(root,'install','demo',['codex','claude'],{source:'first',fetch,apply:true,log:()=>{}});
  const file=path.join(root,'skill-manager','manifest.json'),doc=JSON.parse(await fs.readFile(file,'utf8')),active=environmentIdentity().name;
  const entry=structuredClone(doc.environments[active].entries.codex.demo);
  doc.environments.remote={identity:{name:'remote',platform:process.platform==='win32'?'linux':'win32'},targets:{},entries:{codex:{demo:entry}}};await fs.writeFile(file,JSON.stringify(doc,null,2)+'\n');
  const middle=path.join(root,'skill-manager','local',environmentIdentity().name,'demo'),oldStore=await fs.realpath(middle);await fs.rm(oldStore,{recursive:true});
  await fs.appendFile(path.join(source,'SKILL.md'),'new version\n');
  await manageBatch(root,'update','demo',['codex'],{fetch:async()=>({dir:source,commit:'2'.repeat(40)}),apply:true,log:()=>{}});
  const after=JSON.parse(await fs.readFile(file,'utf8'));assert.deepEqual(after.environments.remote.entries.codex.demo,entry);
  for(const agent of ['codex','claude'])assert.match(await fs.readFile(path.join(dest(agent),'SKILL.md'),'utf8'),/new version/);
});

test('dangling CLI-linked skill recovers only with a verified actual-version mapping',async t=>{
  const {root,source,dest,base}=await fixture(t),newer=path.join(base,'newer');await fs.cp(source,newer,{recursive:true});await fs.appendFile(path.join(newer,'SKILL.md'),'new CLI skill\n');
  const fetch:import('./types.mjs').FetchSkill=async e=>e.ref==='v2'?{dir:newer,commit:'2'.repeat(40)}:{dir:source,commit:'1'.repeat(40)};
  let version='1.0.0';const opts={fetch,getVersion:async()=>version,log:()=>{}};
  for(const agent of ['codex','claude']){await register(root,agent,'demo','owner/repo',{mode:'shared',ref:'v1',cli:'demo-cli',cliVersion:version,getVersion:opts.getVersion,log:()=>{}},fetch);await update(root,agent,'demo',{...opts,apply:true,confirm:async()=>true});}
  const store=await fs.realpath(dest('codex'));await fs.rm(store,{recursive:true});version='2.0.0';
  await assert.rejects(manageBatch(root,'update','demo',['codex'],{...opts,apply:true}),/mapping|skill/i);
  await mapCli(root,'demo',{source:'owner/repo',packageName:'demo-cli',bin:'demo-cli',version:'2.0.0',ref:'v2'},{...opts,apply:true});
  await manageBatch(root,'update','demo',['codex'],{...opts,apply:true});
  for(const agent of ['codex','claude']){assert.match(await fs.readFile(path.join(dest(agent),'SKILL.md'),'utf8'),/new CLI skill/);assert.equal((await readManifest(root)).entries[agent].demo.cli?.version,'2.0.0');}
});

test('sync-cli recovers a dangling shared skill without reinstalling an already upgraded CLI',async t=>{
  const {root,source,dest,base}=await fixture(t),group=path.join(base,'group');await fs.mkdir(group);await fs.cp(source,path.join(group,'demo'),{recursive:true});await fs.appendFile(path.join(group,'demo','SKILL.md'),'cli group newer\n');
  let version='1.0.0',writes=0;const fetch=async()=>({dir:source,commit:'1'.repeat(40)}),getVersion=async()=>version;
  for(const agent of ['codex','claude']){await register(root,agent,'demo','owner/repo',{mode:'shared',ref:'v1',cli:'demo-cli',cliVersion:version,getVersion,log:()=>{}},fetch);await update(root,agent,'demo',{fetch,getVersion,apply:true,confirm:async()=>true,log:()=>{}});}
  const store=await fs.realpath(dest('codex'));await fs.rm(store,{recursive:true});version='2.0.0';
  const cliOps:import('./cli-packages.mjs').CliPackageOps={locate:async(packageName,bin)=>({manager:'pnpm',command:'pnpm',packageName,bin,version,binPath:'/prefix/demo',binDirectory:'/prefix',packageDirectory:'/prefix/pkg',registry:'https://registry.npmjs.org/'}),release:async(_i,v)=>({version:v,integrity:'sha512-test',binPath:'cli.mjs'}),version:async()=>version,install:async()=>{writes++;}};
  await syncCliGroup(root,'demo-cli',['codex'],{source:'owner/repo',packageName:'demo-cli',version,ref:'v2',cliOps,loadGroup:async()=>({directory:group,commit:'2'.repeat(40)}),log:()=>{},apply:true});
  for(const agent of ['codex','claude']){assert.match(await fs.readFile(path.join(dest(agent),'SKILL.md'),'utf8'),/cli group newer/);assert.equal((await readManifest(root)).entries[agent].demo.cli?.version,'2.0.0');}
  assert.equal(writes,0);
});

test('dangling recovery rejects link changes after preview without creating store content',async t=>{
  const {base,root,fetch}=await fixture(t),{environmentIdentity}=await import('./environments.mjs');
  await manageBatch(root,'install','demo',['codex'],{source:'first',fetch,apply:true,log:()=>{}});
  const middle=path.join(root,'skill-manager','local',environmentIdentity().name,'demo'),store=await fs.realpath(middle),outside=path.join(base,'outside');await fs.rm(store,{recursive:true});
  const sync=await import('node:fs');
  await assert.rejects(manageBatch(root,'update','demo',['codex'],{fetch,apply:true,log:()=>{},review:()=>{sync.unlinkSync(middle);sync.symlinkSync(outside,middle,process.platform==='win32'?'junction':'dir');}}));
  assert.equal(path.resolve(await fs.readlink(middle)),path.resolve(outside));await assert.rejects(fs.stat(store),{code:'ENOENT'});
});

test('dangling recovery refuses an absent intermediary or shared-store parent',async t=>{
  const {root,fetch}=await fixture(t),{environmentIdentity}=await import('./environments.mjs');
  await manageBatch(root,'install','demo',['codex'],{source:'first',fetch,apply:true,log:()=>{}});
  const middle=path.join(root,'skill-manager','local',environmentIdentity().name,'demo'),store=await fs.realpath(middle),parent=path.dirname(store);
  await fs.rm(store,{recursive:true});await fs.unlink(middle);
  await assert.rejects(manageBatch(root,'update','demo',['codex'],{fetch,apply:true,log:()=>{}}),/link/i);
  await fs.symlink(store,middle,process.platform==='win32'?'junction':'dir');await fs.rmdir(parent);
  await assert.rejects(manageBatch(root,'update','demo',['codex'],{fetch,apply:true,log:()=>{}}),/store parent/i);
});

test('dangling shared links redirected outside the registered chain cannot be repaired',async t=>{
  const {base,root,fetch,dest}=await fixture(t),{environmentIdentity}=await import('./environments.mjs');
  await manageBatch(root,'install','demo',['codex'],{source:'first',fetch,apply:true,log:()=>{}});
  const middle=path.join(root,'skill-manager','local',environmentIdentity().name,'demo'),store=await fs.realpath(middle),outside=path.join(base,'outside');
  await fs.rm(store,{recursive:true});await fs.unlink(middle);await fs.symlink(outside,middle,process.platform==='win32'?'junction':'dir');
  await assert.rejects(manageBatch(root,'update','demo',['codex'],{fetch,apply:true,log:()=>{}}),/link|\u94fe\u63a5/i);
  assert.equal(path.resolve(await fs.readlink(middle)),path.resolve(outside));await assert.rejects(fs.stat(store),{code:'ENOENT'});
});

test('reinstalling a missing link keeps a shared platform version',async t=>{
  const {root,source,fetch,dest}=await fixture(t);
  await manageBatch(root,'install','demo',['codex','claude'],{source:'first',fetch,apply:true,log:()=>{}});
  await fs.unlink(dest('codex'));await fs.appendFile(path.join(source,'SKILL.md'),'new release\n');
  await manageBatch(root,'update','demo',['codex'],{fetch:async()=>({dir:source,commit:'2'.repeat(40)}),apply:true,log:()=>{}});
  const middle=path.resolve(await fs.readlink(dest('codex'))),local=path.resolve(root,'skill-manager','local');
  assert.ok(middle.startsWith(local+path.sep));assert.equal(await fs.realpath(dest('claude')),await fs.realpath(dest('codex')));assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/new release/);
});

test('a foreign registration with no local target never blocks successive local updates',async t=>{
  const {root,source,fetch,dest}=await fixture(t),name='demo';
  await manageBatch(root,'install',name,['codex'],{source:'first',fetch,apply:true,log:()=>{}});
  const file=path.join(root,'skill-manager','manifest.json'),doc=JSON.parse(await fs.readFile(file,'utf8'));
  const local=Object.values(doc.environments)[0] as {entries:Record<string,Record<string,SkillEntry>>};
  doc.environments.remote={identity:{name:'remote',platform:process.platform},targets:{},entries:{codex:{demo:structuredClone(local.entries.codex.demo)}}};await fs.writeFile(file,JSON.stringify(doc,null,2)+'\n');
  for(const version of [2,3]){await fs.appendFile(path.join(source,'SKILL.md'),'version '+version+'\n');await manageBatch(root,'update',name,['codex'],{fetch:async()=>({dir:source,commit:String(version).repeat(40)}),apply:true,log:()=>{}});}
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version 3/);
});

test('single-agent shared update and target migration preserve the platform intermediary',async t=>{
  const {root,source,fetch,dest}=await fixture(t),{environmentIdentity}=await import('./environments.mjs'),{configureTarget}=await import('./skillmgr.mjs');
  const middle=path.join(root,'skill-manager','local',environmentIdentity().name,'demo');
  await register(root,'codex','demo',source,{},fetch);await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true,log:()=>{}});
  const catalog=JSON.parse(await fs.readFile(path.join(root,'skill-manager','backups','backup-info.json'),'utf8')) as {records:Record<string,{committed:boolean}>};
  assert.ok(Object.values(catalog.records).length>0 && Object.values(catalog.records).every(record=>record.committed));
  assert.equal(path.resolve(await fs.readlink(dest('codex'))),path.resolve(middle));
  const target=path.join(root,'new-codex');await configureTarget(root,'codex',{directory:target},{apply:true,confirm:async()=>true,log:()=>{}});
  assert.equal(path.resolve(await fs.readlink(path.join(target,'demo'))),path.resolve(middle));assert.match(await fs.readFile(path.join(target,'demo','SKILL.md'),'utf8'),/version one/);
});

test('converting copies to shared mode creates a platform intermediary and rolls it back on failure',async t=>{
  const {root,source,fetch,dest}=await fixture(t),{environmentIdentity}=await import('./environments.mjs');
  const middle=path.join(root,'skill-manager','local',environmentIdentity().name,'demo');
  for(const agent of ['codex','claude']){await fs.cp(source,dest(agent),{recursive:true});await register(root,agent,'demo',source,{mode:'copy',log:()=>{}},fetch);}
  await assert.rejects(share(root,'demo',['codex','claude'],{apply:true,log:()=>{},save:async()=>{throw Error('injected share failure');}}),/injected share failure/);
  for(const agent of ['codex','claude'])assert.ok((await fs.lstat(dest(agent))).isDirectory());await assert.rejects(fs.lstat(middle),{code:'ENOENT'});
  await share(root,'demo',['codex','claude'],{apply:true,log:()=>{}});
  for(const agent of ['codex','claude'])assert.equal(path.resolve(await fs.readlink(dest(agent))),path.resolve(middle));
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

test('platform intermediary updates installed local agents and preserves foreign links',async t=>{
  const {root,source,fetch,dest}=await fixture(t),name='demo';
  await register(root,'codex',name,'fake',{},fetch);await register(root,'claude',name,'fake',{},fetch);
  await update(root,'codex',name,{fetch,apply:true,confirm:async()=>true,log:()=>{}});
  await update(root,'claude',name,{fetch,apply:true,confirm:async()=>true,log:()=>{}});
  const old=await fs.realpath(dest('codex')),file=path.join(root,'skill-manager','manifest.json'),doc=JSON.parse(await fs.readFile(file,'utf8'));
  const local=Object.values(doc.environments)[0] as {identity:{name:string};entries:Record<string,Record<string,SkillEntry>>};
  doc.environments.remote={identity:{name:'remote',host:'other-machine',platform:'linux'},targets:{claude:{kind:'custom',directory:'/home/user/.claude/skills',resolved:'/home/user/.claude/skills'}},entries:{claude:{demo:structuredClone(local.entries.codex.demo)}}};
  await fs.writeFile(file,JSON.stringify(doc,null,2)+'\n');
  const middle=path.join(root,'skill-manager','local',local.identity.name,name),remote=path.join(root,'skill-manager','local','remote',name),kind=process.platform==='win32'?'junction':'dir';
  await fs.mkdir(path.dirname(middle),{recursive:true});await fs.mkdir(path.dirname(remote),{recursive:true});
  assert.equal(await fs.realpath(middle),old);await fs.symlink(old,remote,kind);
  for(const agent of ['codex','claude']){await fs.unlink(dest(agent));await fs.symlink(middle,dest(agent),kind);}
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test\n---\nnew version\n');
  const changed=async()=>({dir:source,commit:'2'.repeat(40)}),sync=await import('node:fs');
  await assert.rejects(manageBatch(root,'update',name,['codex'],{fetch:changed,apply:true,log:()=>{},review:()=>{sync.unlinkSync(middle);sync.symlinkSync(source,middle,kind);}}),/\u53d8\u5316/);
  assert.equal(await fs.realpath(middle),await fs.realpath(source));await fs.unlink(middle);await fs.symlink(old,middle,kind);
  await assert.rejects(manageBatch(root,'update',name,['codex'],{fetch:changed,apply:true,log:()=>{},save:async(r,m)=>{await saveManifest(r,m);throw Error('rollback injection');}}),/rollback injection/);
  assert.equal(await fs.realpath(dest('codex')),old);assert.equal(await fs.realpath(dest('claude')),old);assert.equal(await fs.realpath(remote),old);
  await manageBatch(root,'update',name,['codex'],{fetch:changed,apply:true,log:()=>{}});
  assert.notEqual(await fs.realpath(dest('codex')),old);assert.equal(await fs.realpath(dest('claude')),await fs.realpath(dest('codex')));assert.equal(await fs.realpath(remote),old);
  const target=await fs.readlink(dest('codex'));assert.ok(path.resolve(target).startsWith(path.resolve(root,'skill-manager','local',local.identity.name)+path.sep));
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/new version/);
  await manageBatch(root,'update',name,['claude'],{fetch:changed,apply:true,log:()=>{}});
  assert.equal(path.resolve(await fs.readlink(dest('claude'))),path.resolve(middle));
  assert.equal(await fs.realpath(dest('claude')),await fs.realpath(dest('codex')));assert.equal(await fs.realpath(remote),old);
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test\n---\nthird version\n');
  await manageBatch(root,'update',name,['codex'],{fetch:async()=>({dir:source,commit:'3'.repeat(40)}),apply:true,log:()=>{}});
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/third version/);
  assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/third version/);assert.equal(await fs.realpath(remote),old);
});

test('local declaration and remote binding retain the platform intermediary',async t=>{
  const {root,source,fetch,dest}=await fixture(t),name='demo';
  await register(root,'codex',name,'fake',{},fetch);await update(root,'codex',name,{fetch,apply:true,confirm:async()=>true,log:()=>{}});
  const old=await fs.realpath(dest('codex')),file=path.join(root,'skill-manager','manifest.json'),doc=JSON.parse(await fs.readFile(file,'utf8'));
  const local=Object.values(doc.environments)[0] as {identity:{name:string};entries:Record<string,Record<string,SkillEntry>>};
  doc.environments.remote={identity:{name:'remote',host:'other-machine',platform:'linux'},targets:{claude:{kind:'custom',directory:'/home/user/.claude/skills',resolved:'/home/user/.claude/skills'}},entries:{claude:{demo:structuredClone(local.entries.codex.demo)}}};await fs.writeFile(file,JSON.stringify(doc,null,2)+'\n');
  const middle=path.join(root,'skill-manager','local',local.identity.name,name),kind=process.platform==='win32'?'junction':'dir';
  assert.equal(await fs.realpath(middle),old);await fs.unlink(dest('codex'));await fs.symlink(middle,dest('codex'),kind);
  await declareLocal(root,name,['codex'],{apply:true,log:()=>{}});
  assert.equal(path.resolve(await fs.readlink(dest('codex'))),path.resolve(middle));assert.notEqual(await fs.realpath(middle),old);
  const rebound=JSON.parse(await fs.readFile(file,'utf8'));rebound.environments.remote.entries.claude.demo=structuredClone((Object.values(rebound.environments).find((item:unknown)=>(item as {identity:{name:string}}).identity.name===local.identity.name) as {entries:Record<string,Record<string,SkillEntry>>}).entries.codex.demo);await fs.writeFile(file,JSON.stringify(rebound,null,2)+'\n');
  await assert.rejects(bindRemote(root,name,source,['codex'],{apply:true,fetch,log:()=>{},save:async()=>{throw Error('binding rollback injection');}}),/binding rollback injection/);
  assert.equal(path.resolve(await fs.readlink(dest('codex'))),path.resolve(middle));
  await bindRemote(root,name,source,['codex'],{apply:true,fetch,log:()=>{}});
  assert.equal(path.resolve(await fs.readlink(dest('codex'))),path.resolve(middle));assert.equal(await fs.readFile(path.join(old,'SKILL.md'),'utf8'),await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'));
});

test('all selected Agents retain the platform intermediary during foreign-version fork',async t=>{
  const {root,source,fetch,dest}=await fixture(t),name='demo';
  for(const agent of ['codex','claude']){await register(root,agent,name,'fake',{},fetch);await update(root,agent,name,{fetch,apply:true,confirm:async()=>true,log:()=>{}});}
  const old=await fs.realpath(dest('codex')),file=path.join(root,'skill-manager','manifest.json'),doc=JSON.parse(await fs.readFile(file,'utf8'));
  const local=Object.values(doc.environments)[0] as {identity:{name:string};entries:Record<string,Record<string,SkillEntry>>};
  doc.environments.remote={identity:{name:'remote',host:'other-machine',platform:'linux'},targets:{claude:{kind:'custom',directory:'/home/user/.claude/skills',resolved:'/home/user/.claude/skills'}},entries:{claude:{demo:structuredClone(local.entries.codex.demo)}}};await fs.writeFile(file,JSON.stringify(doc,null,2)+'\n');
  const middle=path.join(root,'skill-manager','local',local.identity.name,name),remote=path.join(root,'skill-manager','local','remote',name),kind=process.platform==='win32'?'junction':'dir';
  assert.equal(await fs.realpath(middle),old);await fs.mkdir(path.dirname(remote),{recursive:true});await fs.symlink(old,remote,kind);
  for(const agent of ['codex','claude']){await fs.unlink(dest(agent));await fs.symlink(middle,dest(agent),kind);}
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test\n---\nnew version\n');const changed=async()=>({dir:source,commit:'2'.repeat(40)});
  await assert.rejects(manageBatch(root,'update',name,['codex','claude'],{fetch:changed,apply:true,log:()=>{},save:async(r,m)=>{await saveManifest(r,m);throw Error('rollback injection');}}),/rollback injection/);
  assert.equal(await fs.realpath(middle),old);assert.equal(await fs.realpath(remote),old);
  await manageBatch(root,'update',name,['codex','claude'],{fetch:changed,apply:true,log:()=>{}});
  for(const agent of ['codex','claude']){assert.equal(path.resolve(await fs.readlink(dest(agent))),path.resolve(middle));assert.notEqual(await fs.realpath(dest(agent)),old);}
  assert.equal(await fs.realpath(remote),old);assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/new version/);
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

test('shared storage keeps readable names and protects against same-name sources',async t=>{
  const {root,fetch,dest}=await fixture(t);
  await register(root,'codex','demo','source-one',{},fetch);await register(root,'claude','demo','source-two',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  assert.equal(path.basename(await fs.realpath(dest('codex'))),'demo');
  await assert.rejects(update(root,'claude','demo',{fetch,apply:true,confirm:async()=>true}),/different source or version/);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
  await assert.rejects(fs.lstat(dest('claude')),{code:'ENOENT'});
});

test('unmanaged and case-insensitive directory collisions are never taken over', async t => {
  const {root,fetch,dest}=await fixture(t);
  const store=path.join(root,'skill-manager','store');
  await fs.mkdir(path.join(store,'DEMO'),{recursive:true});
  await fs.writeFile(path.join(store,'DEMO','keep.txt'),'user data');
  await register(root,'codex','demo','source-one',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  assert.equal(path.basename(await fs.realpath(dest('codex'))),'demo-abc');
  assert.equal(await fs.readFile(path.join(store,'DEMO','keep.txt'),'utf8'),'user data');
});

test('tampered shared directory metadata and unexpected target are rejected', async t => {
  const {root,fetch,dest}=await fixture(t);
  await register(root,'codex','demo','source-one',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const manifest=await readManifest(root);
  manifest.entries.codex.demo.sharedDir='../outside';
  await saveManifest(root,manifest);
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true}),/共享记录无效/);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
});

test('same-name conflicting refs do not create separate platform links',async t=>{
  const {root,fetch,dest}=await fixture(t);
  await register(root,'codex','demo','same-source',{ref:'v1'},fetch);await register(root,'claude','demo','same-source',{ref:'v2'},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await assert.rejects(update(root,'claude','demo',{fetch,apply:true,confirm:async()=>true}),/different source or version/);
  assert.equal(path.basename(await fs.realpath(dest('codex'))),'demo');await assert.rejects(fs.lstat(dest('claude')),{code:'ENOENT'});
});

test('conflicting group directory records cannot update another group', async t => {
  const {root,fetch,dest}=await fixture(t);
  await register(root,'codex','demo','source-one',{},fetch);
  await register(root,'claude','demo','source-two',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const manifest=await readManifest(root);
  const a=manifest.entries.codex.demo, b=manifest.entries.claude.demo;
  assert.ok(a.sharedKey && b.sharedKey && manifest.groups);
  manifest.groups[b.sharedKey].directory=manifest.groups[a.sharedKey].directory;
  await saveManifest(root,manifest);
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true}),/多个来源占用/);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
});

test('registered missing skills remain visible in list', async t => {
  const {root,fetch}=await fixture(t);
  await register(root,'codex','demo','source',{},fetch);
  const lines:string[]=[]; await list(root,await readManifest(root),line=>lines.push(line));
  assert.ok(lines.some(line=>line.includes('codex') && line.includes('demo') && line.includes('未安装或缺失')));
});

test('shared local edits can be previewed but cannot be overwritten', async t => {
  const {root,source,fetch,dest}=await fixture(t);
  await register(root,'codex','demo','source',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await fs.writeFile(path.join(dest('codex'),'SKILL.md'),'local changes\n');
  await fs.writeFile(path.join(source,'SKILL.md'),'upstream changes\n');
  const lines:string[]=[];
  const original=console.log; console.log=(...args:unknown[])=>{lines.push(args.join(' '));};
  try { await update(root,'codex','demo',{fetch}); } finally {console.log=original;}
  assert.ok(lines.some(line=>line.includes('local changes') && line.includes('upstream changes')));
  assert.ok(lines.some(line=>line.includes('相对登记基线的变化') && line.includes('SKILL.md')));
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true}),/本地修改/);
  assert.equal(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),'local changes\n');
});

test('remove preview is read-only and removing one shared agent retains the other', async t => {
  const {root,fetch,dest}=await fixture(t); const {remove}=await import('./skillmgr.mjs');
  await register(root,'codex','demo','source',{},fetch); await register(root,'claude','demo','source',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true}); await update(root,'claude','demo',{fetch,apply:true,confirm:async()=>true});
  const before=await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8');
  await remove(root,'codex','demo');
  assert.equal(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'),before);
  assert.equal((await fs.lstat(dest('codex'))).isSymbolicLink(),true);
  let lastPrompt=0;
  await remove(root,'codex','demo',{apply:true,confirm:async()=>true,confirmShared:async()=>{lastPrompt++;return true}});
  assert.equal(lastPrompt,0); await assert.rejects(fs.lstat(dest('codex')),{code:'ENOENT'});
  assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/version one/);
  assert.ok((await readManifest(root)).entries.claude.demo);
});

test('last shared reference prompts independently and can preserve shared content', async t => {
  const {root,fetch,dest}=await fixture(t); const {remove}=await import('./skillmgr.mjs');
  await register(root,'codex','demo','source',{},fetch); await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const store=await fs.realpath(dest('codex')); let calls=0;
  await remove(root,'codex','demo',{apply:true,confirm:async()=>true,confirmShared:async()=>{calls++;return false}});
  assert.equal(calls,1); await assert.rejects(fs.lstat(dest('codex')),{code:'ENOENT'});
  assert.match(await fs.readFile(path.join(store,'SKILL.md'),'utf8'),/version one/);
  await register(root,'codex','demo','source',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  assert.equal(await fs.realpath(dest('codex')),store);
  await assert.rejects(remove(root,'codex','demo',{apply:true,confirm:async()=>true,confirmShared:async()=>true}),/备份.*引用/);
  for(const row of await listBackups(root))await removeBackup(root,row.name,{apply:true});
  await remove(root,'codex','demo',{apply:true,confirm:async()=>true,confirmShared:async()=>true});
  await assert.rejects(fs.stat(store),{code:'ENOENT'});
});

test('remove refuses local edits and preserves both files and manifest', async t => {
  const {root,source,fetch,dest}=await fixture(t); const {remove}=await import('./skillmgr.mjs');
  await register(root,'codex','demo','source',{},fetch); await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await fs.writeFile(path.join(dest('codex'),'SKILL.md'),'my local edit\n'); await fs.writeFile(path.join(source,'SKILL.md'),'new upstream\n');
  const before=await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'); const lines:string[]=[];
  const original=console.log; console.log=(...args:unknown[])=>{lines.push(args.join(' '));};
  try {await assert.rejects(remove(root,'codex','demo',{apply:true,confirm:async()=>true,fetch}),/拒绝删除/);} finally {console.log=original;}
  assert.ok(lines.some(x=>x.includes('my local edit') && x.includes('new upstream')));
  assert.equal(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'),before);
  assert.equal(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),'my local edit\n');
});

test('remove restores link and shared content when manifest saving fails', async t => {
  const {root,fetch,dest}=await fixture(t); const {remove}=await import('./skillmgr.mjs');
  await register(root,'codex','demo','source',{},fetch); await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const before=await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8');
  await assert.rejects(remove(root,'codex','demo',{apply:true,confirm:async()=>true,confirmShared:async()=>true,save:async()=>{throw Error('disk failure')}}),/disk failure/);
  assert.equal(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'),before);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
  assert.equal((await fs.lstat(dest('codex'))).isSymbolicLink(),true);
  assert.ok((await fs.readdir(path.join(root,'skill-manager','backups'))).length);
});

test('removing an agent sharing the same target does not remove its peer path', async t => {
  const {root,fetch}=await fixture(t); const {remove,configureTarget}=await import('./skillmgr.mjs');
  const common=path.join(root,'common'); await fs.mkdir(common);
  await configureTarget(root,'codex',{directory:common}); await configureTarget(root,'claude',{directory:common});
  await register(root,'codex','demo','source',{},fetch); await register(root,'claude','demo','source',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await remove(root,'codex','demo',{apply:true,confirm:async()=>true,confirmShared:async()=>true});
  assert.match(await fs.readFile(path.join(common,'demo','SKILL.md'),'utf8'),/version one/);
  assert.ok((await readManifest(root)).entries.claude.demo);
});

test('copy removal and cancellation preserve unrelated data and save a backup', async t => {
  const {root,fetch,dest}=await fixture(t); const {remove}=await import('./skillmgr.mjs');
  await register(root,'codex','demo','source',{mode:'copy'},fetch); await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const before=await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8');
  await assert.rejects(remove(root,'codex','demo',{apply:true,confirm:async()=>false}),/已取消删除/);
  assert.equal(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'),before);
  await remove(root,'codex','demo',{apply:true,confirm:async()=>true});
  await assert.rejects(fs.lstat(dest('codex')),{code:'ENOENT'});
  const {listBackups}=await import('./backups.mjs');
  const backups=await listBackups(root); assert.equal(backups.length,1);
  const restored=path.join(root,'restored-backup');
  await exportBackup(root,backups[0].name,restored,{apply:true});
  assert.match(await fs.readFile(path.join(restored,'item-1','SKILL.md'),'utf8'),/version one/);
  assert.equal(await fs.readFile(path.join(restored,'manifest.json'),'utf8'),JSON.stringify(JSON.parse(before),null,2)+'\n');
});

test('remove does not take over unregistered skill directories', async t => {
  const {root,dest}=await fixture(t); const {remove}=await import('./skillmgr.mjs');
  await fs.mkdir(dest('codex')); await fs.writeFile(path.join(dest('codex'),'SKILL.md'),'untouched');
  await assert.rejects(remove(root,'codex','demo',{apply:true,confirm:async()=>true}),/请先为该 Agent 登记/);
  assert.equal(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),'untouched');
});

test('remove cannot confirm without an interactive terminal', async t => {
  const {root,fetch,dest}=await fixture(t); const {remove}=await import('./skillmgr.mjs');
  await register(root,'codex','demo','source',{mode:'copy'},fetch); await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  if (!process.stdin.isTTY) await assert.rejects(remove(root,'codex','demo',{apply:true}),/交互式终端/);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
});

test('target migration previews, backs up, and moves managed skills without touching peers or untracked files', async t => {
  const {root,fetch,dest}=await fixture(t); const {configureTarget}=await import('./skillmgr.mjs');
  await register(root,'codex','demo','source',{},fetch); await register(root,'claude','demo','source',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true}); await update(root,'claude','demo',{fetch,apply:true,confirm:async()=>true});
  await register(root,'codex','note','source',{mode:'copy'},fetch); await update(root,'codex','note',{fetch,apply:true,confirm:async()=>true});
  const oldDir=path.join(root,'codex','skills'),newDir=path.join(root,'new-codex'); await fs.writeFile(path.join(oldDir,'untracked.txt'),'keep');
  const before=await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8');
  await configureTarget(root,'codex',{directory:newDir});
  assert.equal(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'),before); await assert.rejects(fs.stat(newDir),{code:'ENOENT'});
  await configureTarget(root,'codex',{directory:newDir},{apply:true,confirm:async()=>true});
  assert.match(await fs.readFile(path.join(newDir,'demo','SKILL.md'),'utf8'),/version one/);
  assert.match(await fs.readFile(path.join(newDir,'note','SKILL.md'),'utf8'),/version one/);
  assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/version one/);
  await assert.rejects(fs.lstat(dest('codex')),{code:'ENOENT'});
  assert.equal(await fs.readFile(path.join(oldDir,'untracked.txt'),'utf8'),'keep');
  assert.equal((await readManifest(root)).targets?.codex.resolved,await fs.realpath(newDir));
  assert.ok((await fs.readdir(path.join(root,'skill-manager','backups'))).length);
});

test('target migration refuses collisions and local edits before changes', async t => {
  const {root,fetch,dest}=await fixture(t); const {configureTarget}=await import('./skillmgr.mjs');
  await register(root,'codex','demo','source',{mode:'copy'},fetch); await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const target=path.join(root,'new-target'); await fs.mkdir(path.join(target,'demo'),{recursive:true}); await fs.writeFile(path.join(target,'demo','SKILL.md'),'other user data');
  const before=await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8');
  await assert.rejects(configureTarget(root,'codex',{directory:target},{apply:true,confirm:async()=>true}),/新目标已存在/);
  assert.equal(await fs.readFile(path.join(target,'demo','SKILL.md'),'utf8'),'other user data');
  await fs.rm(path.join(target,'demo'),{recursive:true}); await fs.writeFile(path.join(dest('codex'),'SKILL.md'),'local edit');
  await assert.rejects(configureTarget(root,'codex',{directory:target},{apply:true,confirm:async()=>true,fetch}),/本地有修改/);
  assert.equal(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'),before);
  assert.equal(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),'local edit');
});

test('target migration can explicitly preserve unknown and modified baselines without replacing content', async t => {
  const {root,source,fetch,dest}=await fixture(t);
  const {configureTarget}=await import('./skillmgr.mjs');
  await fs.cp(source,dest('codex'),{recursive:true});
  await fs.appendFile(path.join(dest('codex'),'SKILL.md'),'\nlocal change');
  await register(root,'codex','demo','source',{mode:'copy'},fetch);
  const before=(await readManifest(root)).entries.codex.demo;
  assert.equal(before.baseline,null);
  const target=path.join(root,'new-target');
  await assert.rejects(configureTarget(root,'codex',{directory:target},{apply:true,confirm:async()=>true,fetch}),/本地有修改/);
  const lines:string[]=[];
  await configureTarget(root,'codex',{directory:target},{preserveLocal:true,apply:false,fetch,log:line=>lines.push(line)});
  assert.ok(lines.some(line=>line.includes('保留原样')));
  await assert.rejects(fs.lstat(target),{code:'ENOENT'});
  await configureTarget(root,'codex',{directory:target},{preserveLocal:true,apply:true,confirm:async()=>true,fetch});
  assert.match(await fs.readFile(path.join(target,'demo','SKILL.md'),'utf8'),/local change/);
  assert.equal((await readManifest(root)).entries.codex.demo.baseline,null);
  assert.ok((await fs.readdir(path.join(root,'skill-manager','backups'))).length);
  await assert.rejects(update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true}),/基线未知或本地有修改/);
});

test('target preserve-local CLI refuses stale approval and restores after failed manifest save', async t => {
  const {root,source,fetch,dest}=await fixture(t);
  const {configureTarget}=await import('./skillmgr.mjs');
  await fs.cp(source,dest('codex'),{recursive:true});
  await fs.appendFile(path.join(dest('codex'),'SKILL.md'),'\nprivate change');
  await register(root,'codex','demo','source',{mode:'copy'},fetch);
  const target=path.join(root,'new-target');
  const before=await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8');
  await assert.rejects(configureTarget(root,'codex',{directory:target},{
    preserveLocal:true,apply:true,fetch,confirm:async()=>true,
    save:async()=>{throw Error('forced failure');},
  }),/forced failure/);
  assert.equal(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'),before);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/private change/);
  await assert.rejects(fs.lstat(path.join(target,'demo')),{code:'ENOENT'});
  const exec=promisify(execFile), bin=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url));
  const args=['target','codex','--path',target,'--preserve-local','--root',root,'--json'];
  const preview=JSON.parse((await exec(process.execPath,[bin,...args])).stdout);
  assert.equal(preview.status,'preview');
  await fs.appendFile(path.join(dest('codex'),'SKILL.md'),'\nchanged after preview');
  await assert.rejects(exec(process.execPath,[bin,...args,'--apply','--expect',preview.planId]),error=>{
    if (!(error instanceof Error) || !('stdout' in error) || typeof error.stdout !== 'string') return false;
    return JSON.parse(error.stdout).code==='STALE_PLAN';
  });
  assert.equal(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'),before);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/changed after preview/);
  await assert.rejects(fs.lstat(path.join(target,'demo')),{code:'ENOENT'});
});

test('target migration rolls back copies and junctions if saving fails', async t => {
  const {root,fetch,dest}=await fixture(t); const {configureTarget}=await import('./skillmgr.mjs');
  await register(root,'codex','demo','source',{},fetch); await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await register(root,'codex','note','source',{mode:'copy'},fetch); await update(root,'codex','note',{fetch,apply:true,confirm:async()=>true});
  const target=path.join(root,'new-target'),before=await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8');
  await assert.rejects(configureTarget(root,'codex',{directory:target},{apply:true,confirm:async()=>true,save:async()=>{throw Error('save error')}}),/save error/);
  assert.equal(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'),before);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
  assert.match(await fs.readFile(path.join(root,'codex','skills','note','SKILL.md'),'utf8'),/version one/);
  await assert.rejects(fs.lstat(path.join(target,'demo')),{code:'ENOENT'});
  await assert.rejects(fs.lstat(path.join(target,'note')),{code:'ENOENT'});
  assert.ok((await fs.readdir(path.join(root,'skill-manager','backups'))).length);
});

test('target migration retains the old target when another configured agent shares it', async t => {
  const {root,fetch}=await fixture(t); const {configureTarget}=await import('./skillmgr.mjs');
  const common=path.join(root,'common'); await fs.mkdir(common);
  await configureTarget(root,'codex',{directory:common}); await configureTarget(root,'claude',{directory:common});
  await register(root,'codex','demo','source',{},fetch); await register(root,'claude','demo','source',{},fetch);
  await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const target=path.join(root,'new-codex'); await configureTarget(root,'codex',{directory:target},{apply:true,confirm:async()=>true});
  assert.equal(await fs.realpath(path.join(common,'demo')),await fs.realpath(path.join(target,'demo')));
  assert.match(await fs.readFile(path.join(common,'demo','SKILL.md'),'utf8'),/version one/);
});

test('migration rollback preserves a destination modified during failure', async t => {
  const {root,fetch,dest}=await fixture(t); const {configureTarget}=await import('./skillmgr.mjs');
  await register(root,'codex','demo','source',{mode:'copy'},fetch); await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const target=path.join(root,'new-target');
  await assert.rejects(configureTarget(root,'codex',{directory:target},{apply:true,confirm:async()=>true,save:async()=>{await fs.writeFile(path.join(target,'demo','external.txt'),'other process');throw Error('save error')}}),/新目标已变化/);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
  assert.equal(await fs.readFile(path.join(target,'demo','external.txt'),'utf8'),'other process');
});

test('migration refuses a registered conflicting skill at the new shared target even when absent on disk', async t => {
  const {root,fetch,dest}=await fixture(t); const {configureTarget}=await import('./skillmgr.mjs');
  const newDir=path.join(root,'claude','skills');
  await register(root,'codex','demo','source-one',{},fetch); await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await register(root,'claude','demo','source-two',{},fetch);
  const before=await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8');
  await assert.rejects(configureTarget(root,'codex',{directory:newDir},{apply:true,confirm:async()=>true}),/登记冲突/);
  assert.equal(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'),before);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
  await assert.rejects(fs.lstat(dest('claude')),{code:'ENOENT'});
});

test('remove cancels if shared content changes during confirmation', async t => {
  const {root,fetch,dest}=await fixture(t); const {remove}=await import('./skillmgr.mjs');
  await register(root,'codex','demo','source',{},fetch); await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const before=await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8');
  await assert.rejects(remove(root,'codex','demo',{apply:true,confirm:async()=>{await fs.writeFile(path.join(dest('codex'),'SKILL.md'),'concurrent edit');return true},confirmShared:async()=>true}),/确认期间内容或引用变化/);
  assert.equal(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),'concurrent edit');
  assert.equal(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'),before);
});

test('migration never overwrites a destination created during confirmation', async t => {
  const {root,fetch,dest}=await fixture(t); const {configureTarget}=await import('./skillmgr.mjs');
  await register(root,'codex','demo','source',{mode:'copy'},fetch); await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const target=path.join(root,'new-target'); const before=await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8');
  await assert.rejects(configureTarget(root,'codex',{directory:target},{apply:true,confirm:async()=>{await fs.mkdir(path.join(target,'demo'),{recursive:true});await fs.writeFile(path.join(target,'demo','external.txt'),'keep');return true}}),/确认期间发生变化/);
  assert.equal(await fs.readFile(path.join(target,'demo','external.txt'),'utf8'),'keep');
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
  assert.equal(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'),before);
});

test('remove restores persisted manifest when save succeeds and then reports failure', async t => {
  const {root,fetch,dest}=await fixture(t); const {remove,saveManifest}=await import('./skillmgr.mjs');
  await register(root,'codex','demo','source',{},fetch); await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const before=await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8');
  await assert.rejects(remove(root,'codex','demo',{apply:true,confirm:async()=>true,confirmShared:async()=>true,save:async(r,d)=>{await saveManifest(r,d);throw Error('after write')}}),/after write/);
  assert.equal(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'),before);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
});

test('migration restores persisted manifest when save succeeds and then reports failure', async t => {
  const {root,fetch,dest}=await fixture(t); const {configureTarget,saveManifest}=await import('./skillmgr.mjs');
  await register(root,'codex','demo','source',{mode:'copy'},fetch); await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const before=await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'), target=path.join(root,'new-target');
  await assert.rejects(configureTarget(root,'codex',{directory:target},{apply:true,confirm:async()=>true,save:async(r,d)=>{await saveManifest(r,d);throw Error('after write')}}),/after write/);
  assert.equal(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'),before);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version one/);
  await assert.rejects(fs.lstat(path.join(target,'demo')),{code:'ENOENT'});
});

test('non-interactive CLI plans every management action without granting writes', async t => {
  const {root,source,dest,fetch} = await fixture(t);
  const exec = promisify(execFile);
  const bin = fileURLToPath(new URL('./skillmgr.mjs',import.meta.url));
  const configHome = path.join(root,'user-config');
  const env = {...process.env,SKILLMGR_CONFIG_HOME:configHome};
  const call = (args: string[]) => exec(process.execPath,[bin,...args],{env});
  const plan = async (args: string[]) => JSON.parse((await call([...args,'--root',root,'--json'])).stdout);
  const file = path.join(configHome,'skillmgr','config.json');
  const initPreview = await plan(['init']);
  assert.equal(initPreview.status,'preview');
  assert.match(initPreview.planId,/^[0-9a-f]{64}$/);
  await assert.rejects(call(['plan','init','--root',root,'--json']));
  const targetPreview = await plan(['target','edge','--path',path.join(root,'edge')]);
  assert.equal(targetPreview.status,'preview');
  assert.ok(targetPreview.lines.some((line: string) => line.startsWith('将配置 edge:')));
  assert.ok(!targetPreview.lines.some((line: string) => line.startsWith('已配置 edge:')));
  assert.equal((await plan(['add-source','demo',source,'--agent','codex'])).status,'preview');
  await assert.rejects(fs.stat(file),{code:'ENOENT'});
  assert.deepEqual((await readManifest(root)).entries,{});
  await assert.rejects(call(['init','--root',root,'--apply']),/真实交互式终端/);
  assert.equal(JSON.parse((await call(['init','--root',root,'--json','--apply','--expect',initPreview.planId])).stdout).status,'applied');
  assert.equal(JSON.parse(await fs.readFile(file,'utf8')).root,root);
  await assert.rejects(call(['target','edge','--path',path.join(root,'edge'),'--root',root,'--apply']),/真实交互式终端/);
  await assert.rejects(call(['add-source','demo',source,'--agent','codex','--root',root,'--apply']),/真实交互式终端/);
  await register(root,'codex','demo',source,{mode:'shared'},fetch);
  const entry = (await readManifest(root)).entries.codex.demo;
  const snapshots = JSON.stringify(await readManifest(root));
  assert.equal((await plan(['install','demo','--agent','codex'])).status,'preview');
  assert.equal((await plan(['update','demo','--agent','codex'])).status,'preview');
  assert.equal((await plan(['target','codex','--path',path.join(root,'next')])).status,'preview');
  assert.equal((await plan(['rm','demo','--agent','codex'])).status,'preview');
  assert.equal(JSON.stringify(await readManifest(root)),snapshots);
  await assert.rejects(fs.stat(dest('codex')),{code:'ENOENT'});
  await assert.rejects(call(['install','demo','--agent','codex','--root',root,'--apply']),/真实交互式终端/);
  await assert.rejects(call(['update','demo','--agent','codex','--root',root,'--apply']),/真实交互式终端/);
  await update(root,'codex','demo',{apply:true,fetch,confirm:async()=>true});
  await removeSkill(root,'codex','demo',{apply:true,confirm:async()=>true,confirmShared:async()=>false});
  await assert.rejects(purgeShared(root,entry.sharedDir!,{log:()=>{}}),/备份.*引用/);
  for(const row of await listBackups(root))await removeBackup(root,row.name,{apply:true});
  assert.equal((await plan(['purge',entry.sharedDir!])).status,'preview');
  await assert.rejects(call(['purge',entry.sharedDir!,'--root',root,'--apply']),/真实交互式终端/);
  assert.equal(await fs.readFile(path.join(root,'skill-manager','store',entry.sharedDir!,'SKILL.md'),'utf8'),await fs.readFile(path.join(source,'SKILL.md'),'utf8'));
});

test('interactive plan applies the reviewed bytes and releases the lock while asking', async t => {
  const {root,source,dest} = await fixture(t);
  const on = (args: string[], ask: Ask) => applyInteractive([...args,'--root',root],ask,()=>{});
  const approval = async () => 'yes';
  const add = ['add-source','demo',source,'--agent','codex','--mode','copy'];
  await assert.rejects(on(add,async()=> 'no'),/已取消/);
  assert.deepEqual((await readManifest(root)).entries,{});
  await on(add,approval);
  await assert.rejects(on(['install','demo','--agent','codex'],async()=>{
    await withLock(root,async()=>{});
    await fs.appendFile(path.join(source,'SKILL.md'),'\nupstream changed');
    return 'yes';
  }),/计划状态已变化/);
  await assert.rejects(fs.stat(dest('codex')),{code:'ENOENT'});
  await on(['install','demo','--agent','codex'],approval);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/upstream changed/);
  const next=path.join(root,'next');
  await on(['target','codex','--path',next],approval);
  await assert.rejects(fs.stat(dest('codex')),{code:'ENOENT'});
  assert.match(await fs.readFile(path.join(next,'demo','SKILL.md'),'utf8'),/upstream changed/);
  await on(['rm','demo','--agent','codex'],approval);
  await assert.rejects(fs.stat(path.join(next,'demo')),{code:'ENOENT'});
});

test('last shared removal and cleanup are separately approved and revalidated', async t => {
  const {root,source} = await fixture(t);
  const run = (args: string[], ask: Ask) => applyInteractive([...args,'--root',root],ask,()=>{});
  await run(['add-source','demo',source,'--agent','codex'],async()=> 'yes');
  await run(['install','demo','--agent','codex'],async()=> 'yes');
  const store=path.join(root,'skill-manager','store','demo');
  let prompts=0;
  await run(['rm','demo','--agent','codex'],async()=> { prompts++; return 'yes'; });
  assert.equal(prompts,1);
  assert.equal((await readManifest(root)).entries.codex.demo,undefined);
  assert.ok(await fs.stat(store));
  await assert.rejects(purgeShared(root,'demo',{log:()=>{}}),/备份.*引用/);
  for(const row of await listBackups(root))await removeBackup(root,row.name,{apply:true});
  await assert.rejects(run(['purge','demo'],async()=>{
    await run(['add-source','demo',source,'--agent','claude'],async()=> 'yes');
    return 'yes';
  }),/仍有登记引用|计划状态已变化/);
  assert.ok(await fs.stat(store));
  await run(['rm','demo','--agent','claude'],async()=> 'yes');
  assert.ok(await fs.stat(store));
  await assert.rejects(purgeShared(root,'demo',{log:()=>{}}),/备份.*引用/);
  for(const row of await listBackups(root))await removeBackup(root,row.name,{apply:true});
  await run(['purge','demo'],async()=> 'yes');
  await assert.rejects(fs.stat(store),{code:'ENOENT'});
});

test('purge keeps its backup exportable after deleting an unreferenced shared directory',async t=>{
  const {root,fetch,base}=await fixture(t);
  await register(root,'codex','demo','source',{},fetch);await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await removeSkill(root,'codex','demo',{apply:true,confirm:async()=>true,confirmShared:async()=>false});
  for(const row of await listBackups(root))await removeBackup(root,row.name,{apply:true});
  await purgeShared(root,'demo',{apply:true,log:()=>{}});
  const backup=(await listBackups(root)).find(row=>row.name.startsWith('purge-demo-'));assert.ok(backup);
  const out=path.join(base,'purge-export');await exportBackup(root,backup.name,out,{apply:true});
  assert.match(await fs.readFile(path.join(out,'item-1','SKILL.md'),'utf8'),/version one/);
});

test('purge refuses to delete a directory still needed by an existing backup',async t=>{
  const {root,fetch,base}=await fixture(t);
  await register(root,'codex','demo','source',{},fetch);await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await removeSkill(root,'codex','demo',{apply:true,confirm:async()=>true,confirmShared:async()=>false});
  const old=(await listBackups(root)).find(row=>row.name.startsWith('remove-demo-'));assert.ok(old);
  await assert.rejects(purgeShared(root,'demo',{apply:true,log:()=>{}}),/备份.*引用|备份.*保护/);
  const out=path.join(base,'existing-export');await exportBackup(root,old.name,out,{apply:true});
  const paths=JSON.parse(await fs.readFile(path.join(out,'paths.json'),'utf8')) as Array<{kind:string;copy?:string}>;
  const copy=paths.find(item=>item.kind==='directory')?.copy;assert.ok(copy);
  assert.match(await fs.readFile(path.join(out,copy,'SKILL.md'),'utf8'),/version one/);
});

test('purge protects even an eligible version backup until the backup is removed',async t=>{
  const {root,fetch,base}=await fixture(t);
  await register(root,'codex','demo','source',{},fetch);await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  await removeSkill(root,'codex','demo',{apply:true,confirm:async()=>true,confirmShared:async()=>false});
  for(const row of await listBackups(root))await removeBackup(root,row.name,{apply:true});
  const doc=await readManifest(root),key=Object.keys(doc.groups??{})[0];assert.ok(key);
  const saved=await createBackup(root,doc,[path.join(root,'skill-manager','store','demo')],'version-demo',[
    {name:'skill-versions.json',bytes:Buffer.from(JSON.stringify([key]))}
  ]);
  await markVersionBackupComplete(root,saved);
  await assert.rejects(purgeShared(root,'demo',{apply:true,log:()=>{}}),/备份.*引用|备份.*保护/);
  const out=path.join(base,'version-export');await exportBackup(root,saved,out,{apply:true});
  assert.match(await fs.readFile(path.join(out,'item-1','SKILL.md'),'utf8'),/version one/);
});

test('removing a final shared directory preserves an existing backup and target',async t=>{
  const {root,fetch,dest}=await fixture(t);
  await register(root,'codex','demo','source',{},fetch);await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  const store=path.join(root,'skill-manager','store','demo');
  const saved=await createBackup(root,await readManifest(root),[store],'pinned');
  await assert.rejects(removeSkill(root,'codex','demo',{apply:true,confirm:async()=>true,confirmShared:async()=>true,log:()=>{}}),/备份.*引用|备份.*保护/);
  assert.equal(await fs.realpath(dest('codex')),store);
  const out=path.join(root,'pinned-export');await exportBackup(root,saved,out,{apply:true});
  assert.match(await fs.readFile(path.join(out,'item-1','SKILL.md'),'utf8'),/version one/);
});

test('removing the final shared directory keeps the operation backup exportable',async t=>{
  const {root,fetch,base}=await fixture(t);
  await register(root,'codex','demo','source',{},fetch);await update(root,'codex','demo',{fetch,apply:true,confirm:async()=>true});
  for(const row of await listBackups(root))await removeBackup(root,row.name,{apply:true});
  await removeSkill(root,'codex','demo',{apply:true,confirm:async()=>true,confirmShared:async()=>true});
  const backup=(await listBackups(root)).find(row=>row.name.startsWith('remove-demo-'));assert.ok(backup);
  const out=path.join(base,'remove-export');await exportBackup(root,backup.name,out,{apply:true});
  const paths=JSON.parse(await fs.readFile(path.join(out,'paths.json'),'utf8')) as Array<{kind:string;copy?:string}>;
  const copy=paths.find(item=>item.kind==='directory')?.copy;assert.ok(copy);
  assert.match(await fs.readFile(path.join(out,copy,'SKILL.md'),'utf8'),/version one/);
});

test('batch adoption checks the entire selection and preserves a verified historical baseline', async t => {
  const {root,source,fetch,dest} = await fixture(t);
  await register(root,'codex','demo','old-source',{mode:'copy'},fetch);
  await fs.cp(source,dest('codex'),{recursive:true});
  await fs.cp(source,dest('claude'),{recursive:true});
  const prior = await readManifest(root);
  const ref = '0123456789abcdef0123456789abcdef01234567';
  const observed: Array<string | null> = [];
  const fetchHistory = async (entry: SkillEntry) => {
    observed.push(entry.ref);
    return {dir:source,commit:ref};
  };
  const options = {ref:'main',baselineRef:ref,fetch:fetchHistory,log:()=>{}};
  const changed = path.join(dest('claude'),'scripts','demo.js');
  await fs.appendFile(changed,' local edit');
  await assert.rejects(adopt(root,'demo',['codex','claude'],'new-source',options),/本地内容与已验证/);
  assert.deepEqual(await readManifest(root),prior);
  await fs.copyFile(path.join(source,'scripts','demo.js'),changed);
  const original = await snapshot(dest('codex'));
  const preview = await adopt(root,'demo',['claude','codex'],'new-source',{...options,apply:false});
  assert.deepEqual(preview.targets.map(target=>target.agent),['claude','codex']);
  assert.deepEqual(await readManifest(root),prior);
  const result = await adopt(root,'demo',['codex','claude'],'new-source',options);
  assert.ok(result.backup);
  const after = await readManifest(root);
  for (const agent of ['codex','claude']) {
    assert.equal(after.entries[agent].demo.source,'new-source');
    assert.equal(after.entries[agent].demo.ref,'main');
    assert.equal(after.entries[agent].demo.commit,ref);
    assert.deepEqual(await snapshot(dest(agent)),original);
  }
  assert.ok(observed.length && observed.every(value=>value===ref));
});

test('batch sharing rolls back all copied targets and reuses the verified shared store', async t => {
  const {root,source,fetch,dest} = await fixture(t);
  const names = ['codex','claude','dsh'];
  for (const agent of names) {
    await fs.cp(source,dest(agent),{recursive:true});
    await register(root,agent,'demo','upstream',{mode:'copy',log:()=>{}},fetch);
  }
  const prior = await readManifest(root);
  const original = await snapshot(source);
  const shareDir = path.join(root,'skill-manager','store','demo');
  await assert.rejects(share(root,'demo',names,{log:()=>{},save:async (r,m)=>{
    await saveManifest(r,m);
    throw Error('injected post-save failure');
  }}),/injected post-save failure/);
  assert.deepEqual(await readManifest(root),prior);
  await assert.rejects(fs.lstat(shareDir),{code:'ENOENT'});
  for (const agent of names) {
    assert.ok((await fs.lstat(dest(agent))).isDirectory());
    assert.deepEqual(await snapshot(dest(agent)),original);
  }
  const changed = path.join(dest('claude'),'SKILL.md');
  await fs.appendFile(changed,'\nlocal edit');
  await assert.rejects(share(root,'demo',names,{log:()=>{}}),/本地内容不一致/);
  assert.deepEqual(await readManifest(root),prior);
  await fs.copyFile(path.join(source,'SKILL.md'),changed);
  let prompts = 0;
  await assert.rejects(applyInteractive(['share','demo','--agent','codex,claude','--root',root],async()=>{
    prompts++;
    return 'no';
  },()=>{}),/已取消/);
  assert.equal(prompts,1);
  assert.deepEqual(await readManifest(root),prior);
  const result = await share(root,'demo',['codex','claude'],{log:()=>{}});
  assert.ok(result.backup);
  const dirs = await Promise.all(['codex','claude'].map(agent=>fs.realpath(dest(agent))));
  assert.ok(dirs.every(p=>p===dirs[0]));
  assert.ok((await fs.lstat(dest('codex'))).isSymbolicLink());
  assert.deepEqual(await snapshot(dirs[0]),original);
  assert.ok((await fs.lstat(dest('dsh'))).isDirectory());
  await share(root,'demo',names,{log:()=>{}});
  assert.equal(await fs.realpath(dest('dsh')),dirs[0]);
  assert.equal((await share(root,'demo',names,{log:()=>{}})).backup,undefined);
});

test('skill update follows a CLI already upgraded outside sm without reinstalling it', async t => {
  const {root,source,dest,base}=await fixture(t);
  const newer=path.join(base,'new-skill'), oldCommit='1'.repeat(40), newCommit='2'.repeat(40);
  await fs.cp(source,newer,{recursive:true});
  await fs.appendFile(path.join(newer,'SKILL.md'),'version two');
  const fetch: import('./types.mjs').FetchSkill=async entry=>entry.ref==='v2' ? {dir:newer,commit:newCommit} : {dir:source,commit:oldCommit};
  let version='1.0.0', writes=0;
  const cliOps: import('./cli-packages.mjs').CliPackageOps={
    locate:async(packageName,bin)=>({manager:'pnpm',command:'pnpm',packageName,bin,version,binPath:'/prefix/demo',binDirectory:'/prefix',packageDirectory:'/prefix/pkg',registry:'https://registry.npmjs.org/'}),
    release:async(_installation,v)=>({version:v,integrity:'sha512-test',binPath:'cli.mjs'}),
    version:async()=>version, install:async()=>{writes++;},
  };
  const opts={fetch,cliOps,getVersion:async()=>version,log:()=>{}};
  await register(root,'codex','demo','owner/repo',{mode:'copy',ref:'v1',cli:'demo-cli',cliVersion:version,getVersion:opts.getVersion},fetch);
  await update(root,'codex','demo',{...opts,apply:true,confirm:async()=>true});
  version='2.0.0';
  await assert.rejects(manageBatch(root,'update','demo',['codex'],{...opts,apply:true}),/没有已核实的 skill 映射/);
  assert.doesNotMatch(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version two/);
  await mapCli(root,'demo',{source:'owner/repo',packageName:'demo-cli',bin:'demo-cli',version:'2.0.0',ref:'v2'},{...opts,apply:true});
  await manageBatch(root,'update','demo',['codex'],{...opts,apply:false});
  await assert.rejects(manageBatch(root,'update','demo',['codex'],{...opts,apply:true,save:async()=>{throw Error('injected save failure');}}),/injected save failure/);
  assert.doesNotMatch(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version two/);
  assert.equal((await readManifest(root)).entries.codex.demo.cli?.version,'1.0.0');
  assert.equal(writes,0);
  await manageBatch(root,'update','demo',['codex'],{...opts,apply:true});
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version two/);
  assert.equal((await readManifest(root)).entries.codex.demo.cli?.version,'2.0.0');
  assert.equal(writes,0);
  const revision=path.join(base,'revision'), revisionCommit='3'.repeat(40);
  await fs.cp(newer,revision,{recursive:true});
  await fs.appendFile(path.join(revision,'SKILL.md'),' corrected');
  const fetchRevision: import('./types.mjs').FetchSkill=async entry=>entry.ref==='v2-fix' ? {dir:revision,commit:revisionCommit} : fetch(entry,'demo','');
  await mapCli(root,'demo',{source:'owner/repo',packageName:'demo-cli',bin:'demo-cli',version:'2.0.0',ref:'v2-fix'},{...opts,fetch:fetchRevision,apply:true});
  await manageBatch(root,'update','demo',['codex'],{...opts,fetch:fetchRevision,apply:true});
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/corrected/);
  assert.equal(writes,0);
});

test('externally upgraded CLI syncs all selected shared skill references safely', async t => {
  const {root,source,dest,base}=await fixture(t), newer=path.join(base,'new-skill');
  await fs.cp(source,newer,{recursive:true}); await fs.appendFile(path.join(newer,'SKILL.md'),'new skill');
  const fetch:import('./types.mjs').FetchSkill=async entry=>entry.ref==='v2' ? {dir:newer,commit:'2'.repeat(40)} : {dir:source,commit:'1'.repeat(40)};
  let version='1.0.0',writes=0;
  const cliOps:import('./cli-packages.mjs').CliPackageOps={
    locate:async(packageName,bin)=>({manager:'pnpm',command:'pnpm',packageName,bin,version,binPath:'/prefix/demo',binDirectory:'/prefix',packageDirectory:'/prefix/pkg',registry:'https://registry.npmjs.org/'}),
    release:async(_i,v)=>{if(version==='3.0.0')throw Error('skill-only sync must not query CLI releases');return {version:v,integrity:'sha512-test',binPath:'cli.mjs'};},version:async()=>version,install:async()=>{writes++;},
  };
  const opts={fetch,cliOps,getVersion:async()=>version,log:()=>{}};
  for(const agent of ['codex','claude']) {
    await register(root,agent,'demo','owner/repo',{mode:'shared',ref:'v1',cli:'demo-cli',cliVersion:version,getVersion:opts.getVersion,log:()=>{}},fetch);
    await update(root,agent,'demo',{...opts,apply:true,confirm:async()=>true});
  }
  await mapCli(root,'demo',{source:'owner/repo',packageName:'demo-cli',bin:'demo-cli',version:'2.0.0',ref:'v2'},{...opts,apply:true});
  version='2.0.0';
  await manageBatch(root,'update','demo',['codex','claude'],{...opts,apply:true});
  for(const agent of ['codex','claude']) {
    assert.match(await fs.readFile(path.join(dest(agent),'SKILL.md'),'utf8'),/new skill/);
    assert.equal((await readManifest(root)).entries[agent].demo.cli?.version,'2.0.0');
  }
  const group=path.join(base,'group'); await fs.mkdir(group); await fs.cp(newer,path.join(group,'demo'),{recursive:true});
  await fs.appendFile(path.join(group,'demo','SKILL.md'),' third');
  version='3.0.0';
  await syncCliGroup(root,'demo-cli',['codex'],{source:'owner/repo',packageName:'demo-cli',version,ref:'v3',cliOps,loadGroup:async()=>({directory:group,commit:'3'.repeat(40)}),log:()=>{},apply:true});
  assert.equal((await readManifest(root)).entries.claude.demo.cli?.version,'3.0.0');
  await syncCliGroup(root,'demo-cli',['claude'],{source:'owner/repo',packageName:'demo-cli',version,ref:'v3',cliOps,loadGroup:async()=>({directory:group,commit:'3'.repeat(40)}),log:()=>{},apply:true});
  for(const agent of ['codex','claude']) {
    assert.match(await fs.readFile(path.join(dest(agent),'SKILL.md'),'utf8'),/third/);
    assert.equal((await readManifest(root)).entries[agent].demo.cli?.version,'3.0.0');
  }
  assert.equal(await fs.realpath(dest('codex')),await fs.realpath(dest('claude')));
  assert.equal(writes,0);
});

test('shared updates retain two versions and prune expired unreferenced versions',async t=>{
  const {root,source,dest,base}=await fixture(t);
  let number=1,dir=source;
  const fetch:import('./types.mjs').FetchSkill=async()=>({dir,commit:String(number).repeat(40)});
  const opts={fetch,apply:true,details:false,log:()=>{}};
  await register(root,'codex','demo','fake',{mode:'shared',log:()=>{}},fetch);
  await update(root,'codex','demo',{...opts,confirm:async()=>true});
  const versions=[await fs.realpath(dest('codex'))];
  let firstBackup='',secondBackup='';
  for(number=2;number<=4;number++) {
    dir=path.join(base,'version-'+number);await fs.cp(source,dir,{recursive:true});
    await fs.appendFile(path.join(dir,'SKILL.md'),' version '+number);
    const preview=await manageBatch(root,'update','demo',['codex'],{...opts,apply:false});
    if(number===3){assert.ok(preview.retention.versions.includes(path.basename(versions[0])));assert.ok(preview.retention.backups.includes(path.basename(firstBackup)));}
    if(number===4){
      assert.ok(preview.retention.backups.includes(path.basename(secondBackup)));
      const syncFs=await import('node:fs'),index=path.join(root,'skill-manager','backups','backup-info.json'),bytes=await fs.readFile(index,'utf8');
      await assert.rejects(manageBatch(root,'update','demo',['codex'],{...opts,review:()=>{
        const changed=JSON.parse(bytes);changed.records[path.basename(secondBackup)].stored.index.rootMtimeMs+=1;syncFs.writeFileSync(index,JSON.stringify(changed));
      }}),/备份在预览后发生变化/);
      await fs.writeFile(index,bytes);
    }
    const result=await manageBatch(root,'update','demo',['codex'],opts);
    if(number===2 && 'backup' in result)firstBackup=result.backup;
    if(number===3 && 'backup' in result)secondBackup=result.backup;
    versions.push(await fs.realpath(dest('codex')));
  }
  await assert.rejects(fs.lstat(versions[0]),{code:'ENOENT'});
  await assert.rejects(fs.lstat(versions[1]),{code:'ENOENT'});
  assert.ok((await fs.lstat(versions[2])).isDirectory());
  assert.ok((await fs.lstat(versions[3])).isDirectory());
  assert.ok(firstBackup);assert.equal(await backupExists(root,path.basename(firstBackup)),false);
  assert.ok(secondBackup);assert.equal(await backupExists(root,path.basename(secondBackup)),false);
});

test('retention never deletes modified old shared content',async t=>{
  const {root,source,dest,base}=await fixture(t);
  let number=1,dir=source;
  const fetch:import('./types.mjs').FetchSkill=async()=>({dir,commit:String(number).repeat(40)});
  const opts={fetch,apply:true,details:false,log:()=>{}};
  await register(root,'codex','demo','fake',{mode:'shared',log:()=>{}},fetch);
  await update(root,'codex','demo',{...opts,confirm:async()=>true});
  const old=await fs.realpath(dest('codex'));
  for(number=2;number<=3;number++) {
    dir=path.join(base,'modified-version-'+number);await fs.cp(source,dir,{recursive:true});
    await fs.appendFile(path.join(dir,'SKILL.md'),' version '+number);
    if(number===3)await fs.writeFile(path.join(old,'local.txt'),'keep me');
    await manageBatch(root,'update','demo',['codex'],opts);
  }
  assert.equal(await fs.readFile(path.join(old,'local.txt'),'utf8'),'keep me');
});

test('retention preserves old versions with unverifiable empty directories',async t=>{
  const {root,source,dest,base}=await fixture(t);
  let number=1,dir=source;
  const fetch:import('./types.mjs').FetchSkill=async()=>({dir,commit:String(number).repeat(40)});
  const opts={fetch,apply:true,details:false,log:()=>{}};
  await register(root,'codex','demo','fake',{mode:'shared',log:()=>{}},fetch);
  await update(root,'codex','demo',{...opts,confirm:async()=>true});
  const old=await fs.realpath(dest('codex'));
  for(number=2;number<=3;number++){
    dir=path.join(base,'empty-version-'+number);await fs.cp(source,dir,{recursive:true});await fs.appendFile(path.join(dir,'SKILL.md'),' version '+number);
    if(number===3)await fs.mkdir(path.join(old,'user-empty-directory'));
    await manageBatch(root,'update','demo',['codex'],opts);
  }
  assert.ok((await fs.lstat(path.join(old,'user-empty-directory'))).isDirectory());
});

test('unclassified backups protect their linked shared versions',async t=>{
  const {root,source,dest,base}=await fixture(t);
  let number=1,dir=source;
  const fetch:import('./types.mjs').FetchSkill=async()=>({dir,commit:String(number).repeat(40)});
  const opts={fetch,apply:true,details:false,log:()=>{}};
  await register(root,'codex','demo','fake',{mode:'shared',log:()=>{}},fetch);
  await update(root,'codex','demo',{...opts,confirm:async()=>true});
  const old=await fs.realpath(dest('codex'));
  const backup=await createBackup(root,await readManifest(root),[dest('codex')],'unclassified');
  for(number=2;number<=3;number++){
    dir=path.join(base,'pinned-version-'+number);await fs.cp(source,dir,{recursive:true});
    await fs.appendFile(path.join(dir,'SKILL.md'),' version '+number);
    await manageBatch(root,'update','demo',['codex'],opts);
  }
  assert.ok((await fs.lstat(old)).isDirectory());
  await removeBackup(root,path.basename(backup),{apply:true});
  number=4;dir=path.join(base,'pinned-version-4');await fs.cp(source,dir,{recursive:true});await fs.appendFile(path.join(dir,'SKILL.md'),' version 4');
  await manageBatch(root,'update','demo',['codex'],opts);
  await assert.rejects(fs.lstat(old),{code:'ENOENT'});
});

test('a multi-skill backup protects every linked version until the entire backup expires',async t=>{
  const {root,source,dest,base}=await fixture(t);
  let number=1,dir=source;
  const fetch:import('./types.mjs').FetchSkill=async()=>({dir,commit:String(number).repeat(40)});
  const opts={fetch,apply:true,details:false,log:()=>{}};
  await register(root,'codex','demo','fake',{mode:'shared',log:()=>{}},fetch);
  await update(root,'codex','demo',{...opts,confirm:async()=>true});
  const old=await fs.realpath(dest('codex')),doc=await readManifest(root),oldKey=doc.entries.codex.demo.sharedKey!,otherKey='f'.repeat(64);
  doc.groups![otherKey]={directory:'other-version',commit:'f'.repeat(40),baseline:null};
  doc.entries.claude={other:{source:'fake',ref:null,cli:null,baseline:null,mode:'shared',sharedKey:otherKey,sharedDir:'other-version'}};
  await saveManifest(root,doc);
  const backup=await createBackup(root,doc,[dest('codex')],'multi-version',[{name:'skill-versions.json',bytes:Buffer.from(JSON.stringify([oldKey,otherKey]))}]);
  await markVersionBackupComplete(root,backup);
  for(number=2;number<=3;number++){
    dir=path.join(base,'multi-version-'+number);await fs.cp(source,dir,{recursive:true});await fs.appendFile(path.join(dir,'SKILL.md'),' version '+number);
    await manageBatch(root,'update','demo',['codex'],opts);
  }
  assert.ok((await fs.lstat(old)).isDirectory());
  assert.equal(await backupExists(root,path.basename(backup)),true);
  const revised=await readManifest(root);delete revised.entries.claude.other;delete revised.groups![otherKey];await saveManifest(root,revised);
  number=4;dir=path.join(base,'multi-version-4');await fs.cp(source,dir,{recursive:true});await fs.appendFile(path.join(dir,'SKILL.md'),' version 4');
  const preview=await manageBatch(root,'update','demo',['codex'],{...opts,apply:false});
  assert.ok(preview.retention.versions.includes(path.basename(old)));
  assert.ok(preview.retention.backups.includes(path.basename(backup)));
  await manageBatch(root,'update','demo',['codex'],opts);
  await assert.rejects(fs.lstat(old),{code:'ENOENT'});
  assert.equal(await backupExists(root,path.basename(backup)),false);
});

test('unified update retains its current backup and removes expired old versions',async t=>{
  const {root,source,dest,base}=await fixture(t);
  let number=1,dir=source;
  const fetch:import('./types.mjs').FetchSkill=async()=>({dir,commit:String(number).repeat(40)});
  const opts={fetch,apply:true,details:false,log:()=>{}};
  for(const agent of ['codex','claude','dsh']) {
    await register(root,agent,'demo','fake',{mode:'shared',log:()=>{}},fetch);
    await update(root,agent,'demo',{...opts,confirm:async()=>true});
  }
  const old=await fs.realpath(dest('claude'));
  for(number=2;number<=3;number++) {
    dir=path.join(base,'current-expiry-'+number);await fs.cp(source,dir,{recursive:true});await fs.appendFile(path.join(dir,'SKILL.md'),' version '+number);
    await manageBatch(root,'update','demo',['codex'],opts);
  }
  number=4;dir=path.join(base,'current-expiry-4');await fs.cp(source,dir,{recursive:true});await fs.appendFile(path.join(dir,'SKILL.md'),' version 4');
  const preview=await manageBatch(root,'update','demo',['claude','dsh'],{...opts,apply:false});
  assert.equal(preview.retention.currentBackupExpires,false);
  await assert.rejects(fs.lstat(old),{code:'ENOENT'});
  const result=await manageBatch(root,'update','demo',['claude','dsh'],opts);
  assert.equal('backupExpired' in result,false);
  assert.ok('backup' in result);
  assert.equal(await backupExists(root,path.basename(result.backup)),true);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version 4/);
  assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/version 4/);
});

test('update refuses stale retention preview before changing the installed version',async t=>{
  const {root,source,dest,base}=await fixture(t),syncFs=await import('node:fs');
  let number=1,dir=source;
  const fetch:import('./types.mjs').FetchSkill=async()=>({dir,commit:String(number).repeat(40)});
  const opts={fetch,apply:true,details:false,log:()=>{}};
  await register(root,'codex','demo','fake',{mode:'shared',log:()=>{}},fetch);
  await update(root,'codex','demo',{...opts,confirm:async()=>true});
  const old=await fs.realpath(dest('codex'));
  number=2;dir=path.join(base,'stale-v2');await fs.cp(source,dir,{recursive:true});await fs.appendFile(path.join(dir,'SKILL.md'),' v2');
  await manageBatch(root,'update','demo',['codex'],opts);
  number=3;dir=path.join(base,'stale-v3');await fs.cp(source,dir,{recursive:true});await fs.appendFile(path.join(dir,'SKILL.md'),' v3');
  await assert.rejects(manageBatch(root,'update','demo',['codex'],{...opts,review:()=>syncFs.writeFileSync(path.join(old,'late.txt'),'do not delete')}),/预览后发生变化/);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/v2/);
  assert.equal(await fs.readFile(path.join(old,'late.txt'),'utf8'),'do not delete');
});

test('copy-mode updates also retain two versions in the store',async t=>{
  const {root,source,dest,base}=await fixture(t);
  let number=1,dir=source;
  const fetch:import('./types.mjs').FetchSkill=async()=>({dir,commit:String(number).repeat(40)});
  const opts={fetch,apply:true,details:false,log:()=>{}};
  await register(root,'codex','demo','fake',{mode:'copy',log:()=>{}},fetch);
  await update(root,'codex','demo',{...opts,confirm:async()=>true});
  for(number=2;number<=3;number++){
    dir=path.join(base,'copy-version-'+number);await fs.cp(source,dir,{recursive:true});
    await fs.appendFile(path.join(dir,'SKILL.md'),' version '+number);
    await manageBatch(root,'update','demo',['codex'],opts);
  }
  const doc=await readManifest(root),groups=Object.values(doc.groups??{}).filter(group=>group.skill==='demo');
  assert.equal(groups.length,2);
  for(const group of groups)assert.ok((await fs.lstat(path.join(root,'skill-manager','store',group.directory))).isDirectory());
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/version 3/);
});

test('copy-mode locally modified history is retained beyond the version limit',async t=>{
  const {root,source,dest,base}=await fixture(t);
  let number=1,dir=source;
  const fetch:import('./types.mjs').FetchSkill=async()=>({dir,commit:String(number).repeat(40)});
  const opts={fetch,apply:true,details:false,log:()=>{}};
  await register(root,'codex','demo','fake',{mode:'copy',log:()=>{}},fetch);
  await update(root,'codex','demo',{...opts,confirm:async()=>true});
  await fs.writeFile(path.join(dest('codex'),'local.txt'),'keep local edit');
  for(number=2;number<=4;number++){
    dir=path.join(base,'copy-preserve-'+number);await fs.cp(source,dir,{recursive:true});
    await fs.appendFile(path.join(dir,'SKILL.md'),' version '+number);
    await manageBatch(root,'update','demo',['codex'],{...opts,replaceLocal:true});
  }
  const groups=Object.values((await readManifest(root)).groups??{});
  const local=groups.find(group=>group.skill==='demo' && group.preserve);
  assert.ok(local);
  assert.equal(await fs.readFile(path.join(root,'skill-manager','store',local.directory,'local.txt'),'utf8'),'keep local edit');
});

test('existing unannotated versions are ordered before newly installed versions',async t=>{
  const {root}=await fixture(t),file=path.join(root,'skill-manager','manifest.json');
  const initial=await readManifest(root),entry={source:'fake',ref:null,cli:null,baseline:null,mode:'shared' as const,sharedKey:'old',sharedDir:'demo-old'};
  initial.entries.codex={demo:entry};initial.groups={old:{directory:'demo-old',commit:null,baseline:null}};
  await saveManifest(root,initial);
  const doc=JSON.parse(await fs.readFile(file,'utf8'));delete doc.groups.old.skill;delete doc.groups.old.sequence;
  await fs.writeFile(file,JSON.stringify(doc));
  const next=await readManifest(root);next.entries.codex.demo={...entry,sharedKey:'new',sharedDir:'demo-new'};
  next.groups!.new={directory:'demo-new',commit:null,baseline:null};await saveManifest(root,next);
  const result=await readManifest(root);
  assert.ok(result.groups!.old.sequence! < result.groups!.new.sequence!);
});

test('selecting one agent updates all installed shared peers', async t => {
  const {root,source,fetch,dest}=await fixture(t);
  for (const agent of ['codex','claude']) {
    await register(root,agent,'demo','fake',{mode:'shared',log:()=>{}},fetch);
    await update(root,agent,'demo',{fetch,apply:true,confirm:async()=>true,log:()=>{}});
  }
  const original=await fs.realpath(dest('claude'));
  const unchanged=await manageBatch(root,'update','demo',['codex'],{fetch,apply:true,details:false,log:()=>{}});
  assert.equal(unchanged.changes.length,0);
  assert.equal(await fs.realpath(dest('codex')),original);
  await fs.appendFile(path.join(source,'SKILL.md'),'new content');
  await manageBatch(root,'update','demo',['codex'],{fetch,apply:true,details:false,log:()=>{}});
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/new content/);
  assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/new content/);
  assert.equal(await fs.realpath(dest('claude')),await fs.realpath(dest('codex')));
  assert.ok((await fs.lstat(dest('codex'))).isSymbolicLink());
  await manageBatch(root,'install','demo',['dsh'],{fetch,apply:true,details:false,log:()=>{}});
  assert.equal(await fs.realpath(dest('dsh')),await fs.realpath(dest('codex')));
  await manageBatch(root,'update','demo',['claude'],{fetch,apply:true,details:false,log:()=>{}});
  assert.equal(await fs.realpath(dest('claude')),await fs.realpath(dest('codex')));
});

test('same CLI version and ref updates all installed shared agents', async t => {
  const {root,source,base,dest}=await fixture(t),newer=path.join(base,'revised');
  await fs.cp(source,newer,{recursive:true});await fs.appendFile(path.join(newer,'SKILL.md'),'revised skill');
  let commit='1'.repeat(40);
  const fetch:import('./types.mjs').FetchSkill=async entry=>({dir:entry.ref===null ? source : commit==='1'.repeat(40) ? source : newer,commit:entry.ref===null ? '1'.repeat(40) : commit});
  const opts={fetch,getVersion:async()=> '1.0.0',log:()=>{}};
  for(const agent of ['codex','claude']) {
    await register(root,agent,'demo','owner/repo',{mode:'shared',ref:'v1',cli:'demo-cli',cliVersion:'1.0.0',getVersion:opts.getVersion,log:()=>{}},fetch);
    await update(root,agent,'demo',{...opts,apply:true,confirm:async()=>true});
  }
  await mapCli(root,'demo',{source:'owner/repo',packageName:'demo-cli',bin:'demo-cli',version:'1.0.0',ref:'v1'},{...opts,apply:true});
  commit='2'.repeat(40);
  await mapCli(root,'demo',{source:'owner/repo',packageName:'demo-cli',bin:'demo-cli',version:'1.0.0',ref:'v1'},{...opts,apply:true});
  await manageBatch(root,'update','demo',['codex'],{...opts,apply:true,details:false});
  assert.ok((await fs.lstat(dest('codex'))).isSymbolicLink());
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/revised skill/);
  assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/revised skill/);
  await manageBatch(root,'update','demo',['codex','claude'],{...opts,apply:true,details:false});
  assert.equal(await fs.realpath(dest('codex')),await fs.realpath(dest('claude')));
});

test('selecting one agent synchronizes the shared CLI-linked skill', async t => {
  const {root,source,dest,base}=await fixture(t), newer=path.join(base,'new-skill');
  await fs.cp(source,newer,{recursive:true}); await fs.appendFile(path.join(newer,'SKILL.md'),'new skill');
  const fetch:import('./types.mjs').FetchSkill=async entry=>entry.ref==='v2' ? {dir:newer,commit:'2'.repeat(40)} : {dir:source,commit:'1'.repeat(40)};
  let version='1.0.0';
  const opts={fetch,getVersion:async()=>version,log:()=>{}};
  for(const agent of ['codex','claude']) {
    await register(root,agent,'demo','owner/repo',{mode:'shared',ref:'v1',cli:'demo-cli',cliVersion:version,getVersion:opts.getVersion,log:()=>{}},fetch);
    await update(root,agent,'demo',{...opts,apply:true,confirm:async()=>true});
  }
  const oldStore=await fs.realpath(dest('claude'));
  await mapCli(root,'demo',{source:'owner/repo',packageName:'demo-cli',bin:'demo-cli',version:'2.0.0',ref:'v2'},{...opts,apply:true});
  version='2.0.0';
  const previewLines:string[]=[];
  await manageBatch(root,'update','demo',['codex'],{...opts,apply:false,details:false,log:line=>previewLines.push(line)});
  assert.ok(previewLines.some(line=>line.includes('SKILL.md')));
  await manageBatch(root,'update','demo',['codex'],{...opts,apply:true,details:false});
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/new skill/);
  assert.match(await fs.readFile(path.join(dest('claude'),'SKILL.md'),'utf8'),/new skill/);
  assert.equal(await fs.realpath(dest('claude')),await fs.realpath(dest('codex')));
  assert.notEqual(await fs.realpath(dest('codex')),oldStore);
  assert.equal((await readManifest(root)).entries.claude.demo.cli?.version,'2.0.0');
  assert.ok((await fs.lstat(dest('codex'))).isSymbolicLink());
  await manageBatch(root,'update','demo',['claude'],{...opts,apply:true,details:false});
  assert.equal(await fs.realpath(dest('claude')),await fs.realpath(dest('codex')));
});

test('linked upgrade requires explicit selection and restores both sides if the skill commit fails', async t => {
  const {root,source,dest,base}=await fixture(t);
  const originalRef='v1', newRef='v2', installedCommit='1'.repeat(40), candidateCommit='2'.repeat(40);
  const candidate=path.join(base,'new-skill');
  await fs.cp(source,candidate,{recursive:true});
  await fs.appendFile(path.join(candidate,'SKILL.md'),'release two');
  const fetch: import('./types.mjs').FetchSkill=async entry=>entry.ref === newRef
    ? {dir:candidate,commit:candidateCommit} : {dir:source,commit:installedCommit};
  let version='1.0.0';
  const writes:string[]=[];
  const cliOps: import('./cli-packages.mjs').CliPackageOps={
    locate:async (packageName,bin)=>({manager:'pnpm',command:'pnpm',packageName,bin,version,binPath:'/prefix/linked-demo',binDirectory:'/prefix',packageDirectory:'/prefix/demo',registry:'https://registry.npmjs.org/'}),
    release:async (_install,requested)=>({version:requested,integrity:'sha512-test-'+requested,binPath:'dist/cli.mjs'}),
    version:async ()=>version,
    install:async (_install,released)=>{version=released.version; writes.push(version);},
  };
  const options={fetch,getVersion:async()=>version,log:()=>{}};
  await register(root,'codex','demo','owner/repo',{mode:'copy',ref:originalRef,cli:'linked-demo',cliVersion:version,getVersion:options.getVersion},fetch);
  await update(root,'codex','demo',{...options,apply:true,confirm:async()=>true});
  await mapCli(root,'demo',{source:'owner/repo',packageName:'@owner/demo',bin:'linked-demo',version:'2.0.0',ref:newRef},{apply:true,fetch,log:()=>{}});
  const initial=await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8');
  const before=await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8');
  const ordinary=await manageBatch(root,'update','demo',['codex'],{...options,cliOps,apply:true});
  assert.equal(ordinary.cliUpgrade?.version,'2.0.0');
  assert.deepEqual(writes,[]);
  const linked={...options,cliOps,withCli:true};
  await assert.rejects(manageBatch(root,'update','demo',['codex'],{
    ...linked,apply:true,save:async(r,m)=>{await saveManifest(r,m);throw Error('injected skill write failure');}
  }),/injected skill write failure/);
  assert.deepEqual(writes,['2.0.0','1.0.0']);
  assert.equal(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'),initial);
  assert.equal(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),before);
  await manageBatch(root,'update','demo',['codex'],{...linked,apply:true});
  const entry=(await readManifest(root)).entries.codex.demo;
  assert.equal(entry.cli?.version,'2.0.0');
  assert.equal(entry.commit,candidateCommit);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/release two/);
});

test('upstream maps require the pinned commit and include all shared CLI consumers', async t => {
  const {root,source,dest,base}=await fixture(t);
  const upstream=path.join(base,'upstream'), mapped=path.join(base,'mapped');
  for (const directory of [upstream,mapped]) await fs.cp(source,directory,{recursive:true});
  let commit='2'.repeat(40), writes=0;
  await fs.writeFile(path.join(upstream,'sm-cli-versions.json'),JSON.stringify({
    version:1,package:'linked-fixture',bin:'linked-demo',versions:[{version:'2.0.0',ref:'v2',commit}],
  }));
  await fs.appendFile(path.join(mapped,'SKILL.md'),'new release');
  const fetch: import('./types.mjs').FetchSkill=async entry=>entry.ref === 'v2'
    ? {dir:mapped,commit} : {dir:entry.ref ? source : upstream,commit:'1'.repeat(40)};
  const cliOps: import('./cli-packages.mjs').CliPackageOps={
    locate:async (packageName,bin)=>({manager:'npm',command:'npm',packageName,bin,version:'1.0.0',binPath:'/prefix/linked-demo',
      binDirectory:'/prefix',packageDirectory:'/prefix/demo',registry:'https://registry.npmjs.org/'}),
    release:async (_installation,version)=>({version,integrity:'sha512-fixture-'+version,binPath:'dist/cli.mjs'}),
    version:async ()=>'1.0.0',
    install:async ()=>{writes++;},
  };
  const opts={fetch,cliOps,getVersion:async()=>'1.0.0',log:()=>{}};
  for (const agent of ['codex','claude']) {
    await register(root,agent,'demo','owner/repo',{mode:'shared',ref:'v1',cli:'linked-demo',cliVersion:'1.0.0',getVersion:opts.getVersion,log:()=>{}},fetch);
    await update(root,agent,'demo',{...opts,apply:true,confirm:async()=>true});
  }
  await mapCli(root,'demo',{source:'owner/repo',packageName:'linked-fixture',bin:'linked-demo',version:'2.0.0',ref:'v2'},{...opts,apply:true});
  const before=await readManifest(root);
  const one=await manageBatch(root,'update','demo',['codex'],{...opts,withCli:true,apply:false});
  assert.deepEqual(one.targets.map(target=>target.agent).sort(),['claude','codex']);
  const available=await manageBatch(root,'update','demo',['codex','claude'],{...opts,withCli:true,apply:false});
  assert.equal(available.cliUpgrade?.commit,commit);
  const middle=path.resolve(await fs.readlink(dest('codex')));
  assert.ok(available.changes.some(change=>change.path===middle));
  assert.deepEqual(available.targets.map(target=>target.agent).sort(),['claude','codex']);
  commit='3'.repeat(40);
  await assert.rejects(manageBatch(root,'update','demo',['codex','claude'],{...opts,withCli:true,apply:true}),/上游提交已变化/);
  assert.equal(writes,0);
  assert.deepEqual(await readManifest(root),before);
  assert.equal(await fs.realpath(dest('codex')),await fs.realpath(dest('claude')));
});

test('batch rollback restores originals and manifest after a persisted save reports failure', async t => {
  const {root,source,dest,fetch} = await fixture(t);
  const name='demo', selected=['codex','claude'];
  const manifest=path.join(root,'skill-manager','manifest.json');
  const save=async (...args:Parameters<typeof saveManifest>)=>{
    await saveManifest(...args);
    throw Error('injected persisted save failure');
  };
  const options={source,mode:'copy' as const,apply:true,fetch,log:()=>{}};
  const initialManifest=await fs.readFile(manifest,'utf8');
  await assert.rejects(manageBatch(root,'install',name,selected,{...options,save}),/injected persisted save failure/);
  assert.equal(await fs.readFile(manifest,'utf8'),initialManifest);
  for (const agent of selected) await assert.rejects(fs.lstat(dest(agent)),{code:'ENOENT'});
  await manageBatch(root,'install',name,selected,options);
  const before=await fs.readFile(manifest,'utf8');
  const original=await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8');
  await fs.appendFile(path.join(source,'SKILL.md'),'next');
  await assert.rejects(manageBatch(root,'update',name,selected,{apply:true,fetch,save,log:()=>{}}),/injected persisted save failure/);
  assert.equal(await fs.readFile(manifest,'utf8'),before);
  for (const agent of selected) assert.equal(await fs.readFile(path.join(dest(agent),'SKILL.md'),'utf8'),original);
  await assert.rejects(manageBatch(root,'remove',name,selected,{apply:true,fetch,save,log:()=>{}}),/injected persisted save failure/);
  assert.equal(await fs.readFile(manifest,'utf8'),before);
  for (const agent of selected) assert.equal(await fs.readFile(path.join(dest(agent),'SKILL.md'),'utf8'),original);
});

test('multi-agent install, update and remove use a single preview and retain unselected references', async t => {
  const {root,source,dest} = await fixture(t);
  const exec = promisify(execFile);
  const bin = fileURLToPath(new URL('./skillmgr.mjs',import.meta.url));
  const run = async (args: string[]) => JSON.parse((await exec(process.execPath,[bin,...args,'--root',root,'--json'])).stdout);
  const apply = async (args: string[]) => {
    const plan = await run(args);
    assert.equal(plan.status,'preview');
    assert.equal((await run([...args,'--apply','--expect',plan.planId])).status,'applied');
  };
  const install = ['install','demo','--source',source,'--agent','codex,claude'];
  await fs.mkdir(dest('claude'));
  await fs.writeFile(path.join(dest('claude'),'SKILL.md'),'local');
  await assert.rejects(run(install));
  assert.deepEqual((await readManifest(root)).entries,{});
  await assert.rejects(fs.lstat(dest('codex')),{code:'ENOENT'});
  await fs.rm(dest('claude'),{recursive:true});
  await apply(install);
  assert.equal(await fs.realpath(dest('claude')),await fs.realpath(dest('codex')));
  await apply(['install','demo','--source',source,'--agent','dsh']);
  const shared=await fs.realpath(dest('dsh'));
  await fs.appendFile(path.join(source,'SKILL.md'),'next');
  const updateArgs=['update','demo','--agent','codex,claude'];
  const updatePlan=await run(updateArgs);
  assert.ok(updatePlan.details.affected.includes('dsh'));
  await apply(updateArgs);
  assert.match(await fs.readFile(path.join(dest('dsh'),'SKILL.md'),'utf8'),/next/);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/next/);
  assert.equal(await fs.realpath(dest('codex')),await fs.realpath(dest('claude')));
  assert.equal(await fs.realpath(dest('codex')),await fs.realpath(dest('dsh')));
  const removeArgs=['rm','demo','--agent','codex,claude'];
  await apply(removeArgs);
  assert.ok((await readManifest(root)).entries.dsh.demo);
  assert.match(await fs.readFile(path.join(dest('dsh'),'SKILL.md'),'utf8'),/next/);
  await assert.rejects(fs.lstat(dest('codex')),{code:'ENOENT'});
  await assert.rejects(fs.lstat(dest('claude')),{code:'ENOENT'});
});

test('direct batch CLI binds the headless apply to the preview and refuses stale state', async t => {
  const {root,source,dest} = await fixture(t);
  for (const agent of ['codex','claude']) await fs.cp(source,dest(agent),{recursive:true});
  const exec = promisify(execFile);
  const bin = fileURLToPath(new URL('./skillmgr.mjs',import.meta.url));
  const run = (args: string[]) => exec(process.execPath,[bin,...args,'--root',root,'--json']);
  const blocked = (pattern: RegExp, field: 'reason' | 'code' = 'reason') => (error: unknown) => {
    if (!(error instanceof Error) || !('stdout' in error) || typeof error.stdout !== 'string') return false;
    const result = JSON.parse(error.stdout);
    assert.equal(result.status,'blocked');
    assert.match(result[field],pattern);
    return true;
  };
  const base = ['adopt','demo','--source',source,'--agent','codex,claude'];
  const preview = JSON.parse((await run(base)).stdout);
  assert.equal(preview.status,'preview');
  assert.match(preview.planId,/^[0-9a-f]{64}$/);
  assert.deepEqual((await readManifest(root)).entries,{});
  await assert.rejects(run([...base,'--apply']),blocked(/需要 --expect/));
  const changed = path.join(dest('claude'),'SKILL.md');
  await fs.appendFile(changed,'\nchanged after preview');
  await assert.rejects(run([...base,'--apply','--expect',preview.planId]),blocked(/本地内容与已验证/));
  assert.deepEqual((await readManifest(root)).entries,{});
  await fs.copyFile(path.join(source,'SKILL.md'),changed);
  const applied = JSON.parse((await run([...base,'--apply','--expect',preview.planId])).stdout);
  assert.equal(applied.status,'applied');
  assert.equal(applied.details.targets.length,2);
  const sharing = ['share','demo','--agent','codex,claude'];
  const plan = JSON.parse((await run(sharing)).stdout);
  assert.equal(plan.status,'preview');
  assert.ok((await fs.lstat(dest('codex'))).isDirectory());
  await assert.rejects(run([...sharing,'--apply','--expect','f'.repeat(64)]),blocked(/^STALE_PLAN$/,'code'));
  assert.ok((await fs.lstat(dest('codex'))).isDirectory());
  const common = JSON.parse((await run([...sharing,'--apply','--expect',plan.planId])).stdout);
  assert.equal(common.status,'applied');
  assert.equal(await fs.realpath(dest('codex')),await fs.realpath(dest('claude')));
  assert.ok(common.details.backup);
  const inventory = JSON.parse((await run(['list'])).stdout);
  const entry = inventory.data.find((row: {agent:string;name:string})=>row.agent==='codex'&&row.name==='demo');
  assert.equal(entry.mode,'shared');
  assert.equal(entry.sharedPath,await fs.realpath(dest('codex')));
  assert.equal(entry.source,source);
});


test('explicit CLI takeover preserves local changes, shares identical copies and blocks destructive updates', async t => {
  const {root,source,fetch}=await fixture(t);
  for (const agent of ['codex','claude']) {
    const dest=path.join(root,agent,'skills','lark-doc');
    await fs.cp(source,dest,{recursive:true});
    await fs.writeFile(path.join(dest,'local.txt'),'user content');
  }
  const before=await snapshot(path.join(root,'codex','skills','lark-doc'));
  const opts={fetch,log:()=>{},apply:true,ref:'v1.0.0',cli:'lark-cli',cliVersion:'1.0.0',getVersion:async()=> 'lark-cli 1.0.0'};
  await assert.rejects(adopt(root,'lark-doc',['codex','claude'],'upstream',opts),/其他 CLI 管理/);
  await assert.rejects(adopt(root,'lark-doc',['codex','claude'],'upstream',{...opts,takeover:true}),/上游基线不一致/);
  assert.equal((await readManifest(root)).entries.codex,undefined);
  await adopt(root,'lark-doc',['codex','claude'],'upstream',{...opts,takeover:true,preserveLocal:true});
  const entry=(await readManifest(root)).entries.codex['lark-doc'];
  assert.equal(entry.cliTakeover,true);
  assert.equal(entry.localChanges,true);
  assert.deepEqual(entry.baseline,before);
  assert.deepEqual(entry.upstreamBaseline,await snapshot(source));
  await share(root,'lark-doc',['codex','claude'],opts);
  const codex=path.join(root,'codex','skills','lark-doc');
  const claude=path.join(root,'claude','skills','lark-doc');
  const oldShared=await fs.realpath(codex);
  assert.equal(await fs.realpath(codex),await fs.realpath(claude));
  assert.deepEqual(await snapshot(await fs.realpath(codex)),before);
  await assert.rejects(update(root,'codex','lark-doc',{...opts}),/本地差异尚未解决/);
  await assert.rejects(removeSkill(root,'codex','lark-doc',opts),/本地差异尚未解决/);
  const rows: Array<{agent:string;name?:string;status:string;detail?:string}>=[];
  await list(root,await readManifest(root),()=>{},row=>rows.push(row));
  assert.ok(rows.some(row=>row.agent==='codex' && row.name==='lark-doc' && row.status==='local' && row.detail?.includes('本地')));
  const preview=await manageBatch(root,'update','lark-doc',['codex','claude'],{...opts,apply:false,replaceLocal:true});
  const middle=path.resolve(await fs.readlink(codex));
  assert.equal(path.resolve(await fs.readlink(claude)),middle);
  assert.ok(preview.changes.some(change=>change.path===middle));
  assert.deepEqual(preview.targets.map(target=>target.agent).sort(),['claude','codex']);
  assert.deepEqual(await snapshot(await fs.realpath(codex)),before);
  const applied=await manageBatch(root,'update','lark-doc',['codex','claude'],{...opts,replaceLocal:true});
  assert.ok('backup' in applied);
  const backup=applied.backup;
  const restored=path.join(root,'restored-local');
  await exportBackup(root,path.basename(backup),restored,{apply:true});
  const records=JSON.parse(await fs.readFile(path.join(restored,'paths.json'),'utf8'));
  const saved=records.find((item:{path:string})=>item.path===oldShared);
  assert.ok(saved);
  assert.deepEqual(await snapshot(path.join(restored,saved.copy)),before);
  assert.deepEqual(await snapshot(await fs.realpath(codex)),await snapshot(source));
  const after=await readManifest(root);
  assert.equal(after.entries.codex['lark-doc'].localChanges,undefined);
  assert.equal(after.entries.claude['lark-doc'].localChanges,undefined);
  await fs.writeFile(path.join(await fs.realpath(codex),'external.txt'),'changed by CLI');
  const changedRows: Array<{agent:string;name?:string;status:string;detail?:string}>=[];
  await list(root,await readManifest(root),()=>{},row=>changedRows.push(row));
  assert.ok(changedRows.some(row=>row.agent==='codex' && row.name==='lark-doc' && row.status==='modified'));
  await assert.rejects(manageBatch(root,'update','lark-doc',['codex','claude'],opts),/本地修改/);
  const reset=await manageBatch(root,'update','lark-doc',['codex','claude'],{...opts,replaceLocal:true});
  assert.ok('backup' in reset);assert.deepEqual(await snapshot(await fs.realpath(codex)),await snapshot(source));
  await fs.unlink(codex);
  await fs.mkdir(codex);
  const replacedRows: Array<{agent:string;name?:string;status:string;detail?:string}>=[];
  await list(root,await readManifest(root),()=>{},row=>replacedRows.push(row));
  assert.ok(replacedRows.some(row=>row.agent==='codex' && row.name==='lark-doc' && row.status==='invalid-link'));
});


test('CLI group sync validates all consumers and rolls back skill trees and CLI on failure', async t=>{
  const {root,source,base}=await fixture(t);
  const oldCommit='1'.repeat(40), newCommit='2'.repeat(40), remote=path.join(base,'remote-group');
  const names=['lark-one','lark-two'], agents=['codex','claude'];
  await fs.mkdir(remote);
  for (const name of names) {
    for (const agent of agents) await fs.cp(source,path.join(root,agent,'skills',name),{recursive:true});
    await fs.cp(source,path.join(remote,name),{recursive:true});
    await fs.appendFile(path.join(remote,name,'SKILL.md'),'upstream new\n');
    const opts={fetch:async()=>({dir:source,commit:oldCommit}),log:()=>{},ref:'v1',cli:'lark-cli',cliVersion:'1.0.0',getVersion:async()=> '1.0.0',apply:true,takeover:true};
    await adopt(root,name,agents,'larksuite/cli',opts);
    await share(root,name,agents,opts);
  }
  let version='1.0.0'; const writes:string[]=[];
  const cliOps:import('./cli-packages.mjs').CliPackageOps={
    locate:async(packageName,bin)=>({manager:'pnpm',command:'pnpm',packageName,bin,version,binPath:'/prefix/lark-cli',binDirectory:'/prefix',packageDirectory:'/prefix/pkg',registry:'https://registry.npmjs.org/'}),
    release:async(_installation,version)=>({version,integrity:'sha512-'+version,binPath:'bin/lark-cli'}),
    version:async()=>version, install:async(_installation,release)=>{version=release.version;writes.push(version);},
  };
  const stateDir=path.join(base,'lark-state');await fs.mkdir(stateDir);
  const stateFile=path.join(stateDir,'skills-state.json');
  const stateBefore=Buffer.from(JSON.stringify({version:'1.0.0',official_skills:names,updated_skills:names,added_official_skills:[],skipped_deleted_skills:[],updated_at:'2026-01-01T00:00:00Z'})+'\n');
  await fs.writeFile(stateFile,stateBefore);
  const lark={stateFile,cliInfo:async()=>({path:path.join(base,'lark-cli'),binaryPath:path.join(base,'lark-cli-native'),fingerprint:'test-cli',version,official:names}),loadGroup:async()=>({directory:remote,commit:newCommit,official:names})};
  const opts={source:'larksuite/cli',packageName:'@larksuite/cli',version:'1.0.1',ref:'v1.0.1',cliOps,loadGroup:async()=>({directory:remote,commit:newCommit}),lark,log:()=>{},replaceLocal:true};
  const before=await readManifest(root);
  const invalid=structuredClone(before);
  invalid.entries.codex['../escape']=structuredClone(invalid.entries.codex['lark-one']);
  await saveManifest(root,invalid);
  await assert.rejects(syncCliGroup(root,'lark-cli',agents,opts),/无效的 skill 名称/);
  await saveManifest(root,before);
  const selectedPreview=await syncCliGroup(root,'lark-cli',['codex'],{...opts,apply:false});assert.deepEqual(selectedPreview.agents.sort(),agents.sort());
  const collision=structuredClone(before);
  const directory=collision.entries.codex['lark-one'].sharedDir!;
  collision.groups!['foreign-group']={directory,baseline:null,commit:null};
  await saveManifest(root,collision);
  await assert.rejects(syncCliGroup(root,'lark-cli',agents,opts),/共享目录被多个来源占用/);
  await saveManifest(root,before);
  const drift=path.join(root,'skill-manager','store',directory,'external.txt');
  await fs.writeFile(drift,'external edit');
  await assert.rejects(syncCliGroup(root,'lark-cli',agents,opts),/共享内容缺失或已被改动/);
  await fs.unlink(drift);
  const preview=await syncCliGroup(root,'lark-cli',agents,{...opts,apply:false});
  assert.deepEqual(preview.names,names); assert.equal(version,'1.0.0'); assert.deepEqual(await readManifest(root),before);
  await assert.rejects(syncCliGroup(root,'lark-cli',agents,{...opts,apply:true,save:async(r,m)=>{await saveManifest(r,m);throw Error('injected failure')}}),/injected failure/);
  assert.deepEqual(writes,['1.0.1','1.0.0']); assert.deepEqual(await readManifest(root),before);
  assert.deepEqual(await fs.readFile(stateFile),stateBefore);
  for (const name of names) assert.match(await fs.readFile(path.join(root,'codex','skills',name,'SKILL.md'),'utf8'),/version one/);
  const applied=await syncCliGroup(root,'lark-cli',agents,{...opts,apply:true});
  assert.ok('backup' in applied); assert.equal(version,'1.0.1');
  assert.equal(JSON.parse(await fs.readFile(stateFile,'utf8')).version,'1.0.1');
  const after=await readManifest(root);
  for (const name of names) for (const agent of agents) {
    assert.equal(after.entries[agent][name].ref,'v1.0.1');
    assert.equal(after.entries[agent][name].cli?.version,'1.0.1');
    assert.match(await fs.readFile(path.join(root,agent,'skills',name,'SKILL.md'),'utf8'),/upstream new/);
  }
});


test('CLI group update forks a shared version used by another environment and rolls back on failure',async t=>{
  const {root,source,base}=await fixture(t),name='lark-one',agent='codex',oldCommit='1'.repeat(40),newCommit='2'.repeat(40);
  const dest=path.join(root,agent,'skills',name),remote=path.join(base,'remote-group');
  await fs.cp(source,dest,{recursive:true});await fs.mkdir(remote);await fs.cp(source,path.join(remote,name),{recursive:true});
  await fs.appendFile(path.join(remote,name,'SKILL.md'),'new remote\n');
  const setup={fetch:async()=>({dir:source,commit:oldCommit}),log:()=>{},ref:'v1',cli:'lark-cli',cliVersion:'1.0.0',getVersion:async()=> '1.0.0',apply:true,takeover:true};
  await adopt(root,name,[agent],'larksuite/cli',setup);await share(root,name,[agent],setup);
  const oldStore=await fs.realpath(dest),docFile=path.join(root,'skill-manager','manifest.json');
  const doc=JSON.parse(await fs.readFile(docFile,'utf8')),local=Object.values(doc.environments)[0] as {identity:{name:string};entries:Record<string,Record<string,SkillEntry>>};
  const middle=path.join(root,'skill-manager','local',local.identity.name,name);assert.equal(await fs.realpath(middle),oldStore);await fs.unlink(dest);await fs.symlink(middle,dest,process.platform==='win32'?'junction':'dir');
  const foreignEntry=structuredClone(local.entries.codex[name]);
  doc.environments.remote={identity:{name:'remote',host:'other-machine',platform:'linux'},targets:{claude:{kind:'custom',directory:'/home/user/.claude/skills',resolved:'/home/user/.claude/skills'}},entries:{claude:{[name]:foreignEntry}}};
  await fs.writeFile(docFile,JSON.stringify(doc,null,2)+'\n');
  const before=await fs.readFile(docFile,'utf8');let version='1.0.0';
  const cliOps:import('./cli-packages.mjs').CliPackageOps={
    locate:async(packageName,bin)=>({manager:'pnpm',command:'pnpm',packageName,bin,version,binPath:'/prefix/lark-cli',binDirectory:'/prefix',packageDirectory:'/prefix/pkg',registry:'https://registry.npmjs.org/'}),
    release:async(_installation,v)=>({version:v,integrity:'sha512-'+v,binPath:'bin/lark-cli'}),
    version:async()=>version,install:async(_installation,release)=>{version=release.version;},
  };
  const stateDir=path.join(base,'lark-state');await fs.mkdir(stateDir);
  const lark={stateFile:path.join(stateDir,'skills-state.json'),cliInfo:async()=>({path:path.join(base,'lark-cli'),binaryPath:path.join(base,'lark-cli-native'),fingerprint:'test-cli',version,official:[name]}),loadGroup:async()=>({directory:remote,commit:newCommit,official:[name]})};
  const opts={source:'larksuite/cli',packageName:'@larksuite/cli',version:'1.0.1',ref:'v1.0.1',cliOps,loadGroup:async()=>({directory:remote,commit:newCommit}),lark,log:()=>{},replaceLocal:true};
  await assert.rejects(syncCliGroup(root,'lark-cli',[agent],{...opts,apply:true,save:async(r,m)=>{await saveManifest(r,m);throw Error('injected fork failure')}}),/injected fork failure/);
  assert.equal(version,'1.0.0');assert.equal(await fs.readFile(docFile,'utf8'),before);assert.equal(await fs.realpath(dest),oldStore);
  await syncCliGroup(root,'lark-cli',[agent],{...opts,apply:true});
  const current=JSON.parse(await fs.readFile(docFile,'utf8')) as import('./environments.mjs').EnvironmentManifest;
  const updated=Object.values(current.environments).find(x=>x.identity.host!=='other-machine');assert.ok(updated);
  assert.equal(version,'1.0.1');assert.notEqual(await fs.realpath(dest),oldStore);
  assert.equal(path.resolve(await fs.readlink(dest)),path.resolve(middle));
  assert.match(await fs.readFile(path.join(dest,'SKILL.md'),'utf8'),/new remote/);
  assert.doesNotMatch(await fs.readFile(path.join(oldStore,'SKILL.md'),'utf8'),/new remote/);
  assert.equal(current.environments.remote.entries.claude[name].sharedKey,foreignEntry.sharedKey);
  assert.notEqual(updated.entries.codex[name].sharedKey,foreignEntry.sharedKey);
  assert.ok(current.groups[foreignEntry.sharedKey!]);
});


test('single CLI linked update forks another environment version and restores both sides after failure',async t=>{
  const {root,source,dest,base}=await fixture(t),oldCommit='1'.repeat(40),newCommit='2'.repeat(40),candidate=path.join(base,'candidate');
  await fs.cp(source,candidate,{recursive:true});await fs.appendFile(path.join(candidate,'SKILL.md'),'next version\n');
  const fetch:import('./types.mjs').FetchSkill=async entry=>entry.ref==='v2'?{dir:candidate,commit:newCommit}:{dir:source,commit:oldCommit};
  let version='1.0.0';const cliOps:import('./cli-packages.mjs').CliPackageOps={
    locate:async(packageName,bin)=>({manager:'pnpm',command:'pnpm',packageName,bin,version,binPath:'/prefix/demo',binDirectory:'/prefix',packageDirectory:'/prefix/pkg',registry:'https://registry.npmjs.org/'}),
    release:async(_installation,v)=>({version:v,integrity:'sha512-'+v,binPath:'bin/demo'}),version:async()=>version,install:async(_installation,r)=>{version=r.version;},
  };
  const opts={fetch,getVersion:async()=>version,log:()=>{}};
  await register(root,'codex','demo','owner/repo',{mode:'shared',ref:'v1',cli:'linked-demo',cliVersion:version,getVersion:opts.getVersion},fetch);
  await update(root,'codex','demo',{...opts,apply:true,confirm:async()=>true});
  await mapCli(root,'demo',{source:'owner/repo',packageName:'linked-fixture',bin:'linked-demo',version:'2.0.0',ref:'v2'},{apply:true,fetch,log:()=>{}});
  const oldStore=await fs.realpath(dest('codex')),file=path.join(root,'skill-manager','manifest.json'),doc=JSON.parse(await fs.readFile(file,'utf8'));
  const local=Object.values(doc.environments)[0] as {entries:Record<string,Record<string,SkillEntry>>},foreign=structuredClone(local.entries.codex.demo);
  doc.environments.remote={identity:{name:'remote',host:'other-machine',platform:'linux'},targets:{claude:{kind:'custom',directory:'/home/user/.claude/skills',resolved:'/home/user/.claude/skills'}},entries:{claude:{demo:foreign}}};
  await fs.writeFile(file,JSON.stringify(doc,null,2)+'\n');const before=await fs.readFile(file,'utf8');
  const linked={...opts,cliOps,withCli:true};
  await assert.rejects(manageBatch(root,'update','demo',['codex'],{...linked,apply:true,save:async(r,m)=>{await saveManifest(r,m);throw Error('injected fork failure')}}),/injected fork failure/);
  assert.equal(version,'1.0.0');assert.equal(await fs.readFile(file,'utf8'),before);assert.equal(await fs.realpath(dest('codex')),oldStore);
  await manageBatch(root,'update','demo',['codex'],{...linked,apply:true});
  assert.equal(version,'2.0.0');assert.notEqual(await fs.realpath(dest('codex')),oldStore);
  assert.match(await fs.readFile(path.join(dest('codex'),'SKILL.md'),'utf8'),/next version/);
  assert.doesNotMatch(await fs.readFile(path.join(oldStore,'SKILL.md'),'utf8'),/next version/);
  const after=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(after.environments.remote.entries.claude.demo.sharedKey,foreign.sharedKey);
  assert.ok(after.groups[foreign.sharedKey!]);
});

test('Lark state-only repair verifies managed trees, preserves partial installs, and backs up exact previous bytes',async t=>{
  const {root,source,base}=await fixture(t), commit='1'.repeat(40),name='lark-doc';
  const remote=path.join(base,'lark-upstream'),config=path.join(base,'lark-config');
  await fs.mkdir(remote);await fs.mkdir(config);
  for (const item of ['lark-doc','lark-mail']) await fs.cp(source,path.join(remote,item),{recursive:true});
  for (const agent of ['codex','claude']) await fs.cp(source,path.join(root,agent,'skills',name),{recursive:true});
  const adoptOptions={fetch:async()=>({dir:source,commit}),log:()=>{},ref:'v1.0.0',cli:'lark-cli',cliVersion:'1.0.0',getVersion:async()=> '1.0.0',apply:true,takeover:true};
  await adopt(root,name,['codex','claude'],'larksuite/cli',adoptOptions);
  await share(root,name,['codex','claude'],adoptOptions);
  const recorded=await readManifest(root);recorded.entries.opencode={'lark-unused':{...structuredClone(recorded.entries.codex[name]),source:'other/old',ref:'v0.9.0'}};await saveManifest(root,recorded);
  const file=path.join(config,'skills-state.json');
  const previous=Buffer.from(JSON.stringify({version:'0.9.0',official_skills:['lark-doc'],updated_skills:['lark-doc'],added_official_skills:[],skipped_deleted_skills:[],updated_at:'2026-01-01T00:00:00Z'})+'\n');
  await fs.writeFile(file,previous);
  const options={stateFile:file,cliInfo:async()=>({path:path.join(base,'lark-cli'),binaryPath:path.join(base,'lark-cli-native'),fingerprint:'cli-fingerprint',version:'1.0.0',official:['lark-doc','lark-mail']}),loadGroup:async()=>({directory:remote,commit,official:['lark-doc','lark-mail']}),log:()=>{}};
  await assert.rejects(syncLarkState(root,{...options,cliInfo:async()=>({path:path.join(base,'lark-cli'),binaryPath:path.join(base,'lark-cli-native'),fingerprint:'cli-fingerprint',version:'1.0.0',official:['lark-doc']})}),/官方.*列表/);
  const preview=await syncLarkState(root,{...options,apply:false});
  assert.equal(preview.skills.length,1);assert.deepEqual(await fs.readFile(file),previous);
  const created=path.join(root,'opencode','skills','lark-unused');
  const syncFs=await import('node:fs');
  await assert.rejects(syncLarkState(root,{...options,apply:true,review:()=>syncFs.mkdirSync(created)}),/变化|出现/);
  assert.deepEqual(await fs.readFile(file),previous);await fs.rmdir(created);
  const installed=path.join(root,'codex','skills',name);
  await fs.writeFile(path.join(installed,'changed.txt'),'changed');
  await assert.rejects(syncLarkState(root,{...options,apply:true}),/不一致|修改/);
  assert.deepEqual(await fs.readFile(file),previous);
  await fs.unlink(path.join(installed,'changed.txt'));
  await assert.rejects(syncLarkState(root,{...options,apply:true,afterStateWrite:async()=>{throw Error('injected after write');}}),/injected after write.*已恢复/);
  assert.deepEqual(await fs.readFile(file),previous);
  const result=await syncLarkState(root,{...options,apply:true});
  assert.equal(result.state.version,'1.0.0');assert.deepEqual(result.state.updated_skills,[]);
  assert.equal(await fs.stat(path.join(root,'codex','skills','lark-mail')).then(()=>true,()=>false),false);
  const exported=path.join(base,'lark-backup-export');
  assert.ok('backup' in result);
  await exportBackup(root,path.basename(result.backup),exported,{apply:true});
  assert.deepEqual(await fs.readFile(path.join(exported,'lark-state.json')),previous);
});

test('install reconciles Lark state in the same transaction and restores state and link on failure',async t=>{
  const {root,source,base}=await fixture(t),name='lark-doc',commit='1'.repeat(40),agents=['codex','claude'];
  const remote=path.join(base,'lark-source'),stateDir=path.join(base,'lark-config');await fs.mkdir(remote);await fs.mkdir(stateDir);await fs.cp(source,path.join(remote,name),{recursive:true});
  for(const agent of agents)await fs.cp(source,path.join(root,agent,'skills',name),{recursive:true});
  const common={fetch:async()=>({dir:source,commit}),log:()=>{},ref:'v1.0.0',cli:'lark-cli',cliVersion:'1.0.0',getVersion:async()=> '1.0.0',apply:true,takeover:true};
  await adopt(root,name,agents,'larksuite/cli',common);await share(root,name,agents,common);
  const recorded=await readManifest(root);recorded.entries.opencode={'lark-unused':{...structuredClone(recorded.entries.codex[name]),source:'other/old',ref:'v0.9.0'}};await saveManifest(root,recorded);
  const dest=path.join(root,'codex','skills',name);await fs.unlink(dest);
  const stateFile=path.join(stateDir,'skills-state.json');
  const stateBefore=Buffer.from(JSON.stringify({version:'0.9.0',official_skills:[name],updated_skills:[name],added_official_skills:[],skipped_deleted_skills:[],updated_at:'2026-01-01T00:00:00Z'})+'\n');
  await fs.writeFile(stateFile,stateBefore);
  const lark={stateFile,cliInfo:async()=>({path:path.join(base,'lark-cli'),binaryPath:path.join(base,'lark-cli-native'),fingerprint:'test-cli',version:'1.0.0',official:[name]}),loadGroup:async()=>({directory:remote,commit,official:[name]})};
  const opts={fetch:common.fetch,getVersion:common.getVersion,log:()=>{},apply:true,lark};
  const created=path.join(root,'opencode','skills','lark-unused'),syncFs=await import('node:fs');
  await assert.rejects(manageBatch(root,'install',name,['codex'],{...opts,review:()=>syncFs.mkdirSync(created)}),/变化|出现/);
  assert.deepEqual(await fs.readFile(stateFile),stateBefore);await fs.rmdir(created);
  await assert.rejects(manageBatch(root,'install',name,['codex'],{...opts,save:async(r,m)=>{await saveManifest(r,m);throw Error('injected install failure')}}),/injected install failure/);
  assert.deepEqual(await fs.readFile(stateFile),stateBefore);assert.equal(await fs.lstat(dest).then(()=>true,()=>false),false);
  await manageBatch(root,'install',name,['codex'],opts);
  assert.equal(JSON.parse(await fs.readFile(stateFile,'utf8')).version,'1.0.0');assert.equal(await fs.realpath(dest),await fs.realpath(path.join(root,'claude','skills',name)));
  await fs.writeFile(path.join(dest,'changed.txt'),'modified');await fs.writeFile(stateFile,stateBefore);
  await assert.rejects(manageBatch(root,'update',name,agents,{...opts,replaceLocal:true,save:async(r,m)=>{await saveManifest(r,m);throw Error('injected update failure')}}),/injected update failure/);
  assert.deepEqual(await fs.readFile(stateFile),stateBefore);assert.equal(await fs.readFile(path.join(dest,'changed.txt'),'utf8'),'modified');
  await manageBatch(root,'update',name,agents,{...opts,replaceLocal:true});
  assert.equal(JSON.parse(await fs.readFile(stateFile,'utf8')).version,'1.0.0');
  assert.equal(await fs.stat(path.join(dest,'changed.txt')).then(()=>true,()=>false),false);
  await fs.writeFile(stateFile,stateBefore);
  let reviewed=false;
  const noChange=await manageBatch(root,'update',name,agents,{...opts,apply:false,review:()=>{reviewed=true;}});
  assert.equal(noChange.changes.length,0);assert.equal(reviewed,true);assert.ok('lark' in noChange);assert.deepEqual(await fs.readFile(stateFile),stateBefore);
  const manifestBefore=JSON.parse(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'));
  await manageBatch(root,'update',name,agents,opts);
  assert.equal(JSON.parse(await fs.readFile(stateFile,'utf8')).version,'1.0.0');
  const manifestAfter=JSON.parse(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'));
  const environment=Object.keys(manifestAfter.environments)[0];
  assert.ok(manifestAfter.environments[environment].maintenance[name].maintained);
  delete manifestBefore.environments[environment].maintenance;delete manifestAfter.environments[environment].maintenance;
  assert.deepEqual(manifestAfter,manifestBefore);
});

test('a fresh explicitly approved Lark installation records takeover and reconciles state',async t=>{
  const {root,source,base}=await fixture(t),name='lark-doc',commit='1'.repeat(40);
  const remote=path.join(base,'fresh-lark'),config=path.join(base,'fresh-config');await fs.mkdir(remote);await fs.mkdir(config);await fs.cp(source,path.join(remote,name),{recursive:true});
  const lark={stateFile:path.join(config,'skills-state.json'),cliInfo:async()=>({path:path.join(base,'lark-cli'),binaryPath:path.join(base,'lark-cli-native'),fingerprint:'test-cli',version:'1.0.0',official:[name]}),loadGroup:async()=>({directory:remote,commit,official:[name]})};
  const options={source:'larksuite/cli',ref:'v1.0.0',cli:'lark-cli',cliVersion:'1.0.0',takeover:true,fetch:async()=>({dir:source,commit}),getVersion:async()=> '1.0.0',lark,log:()=>{},apply:true};
  await manageBatch(root,'install',name,['codex'],options);
  assert.equal((await readManifest(root)).entries.codex[name].cliTakeover,true);
  assert.equal(JSON.parse(await fs.readFile(lark.stateFile,'utf8')).version,'1.0.0');
  assert.ok((await fs.lstat(path.join(root,'codex','skills',name))).isSymbolicLink());
});

test('Lark observation reads the actual binary without running a mutating package wrapper',async t=>{
  const {base}=await fixture(t),dir=path.join(base,'cli-bin'),pkg=path.join(dir,'package'),marker=path.join(base,'wrapper-ran');
  const script=path.join(pkg,'scripts','run.js'),binary=path.join(pkg,'bin','lark-cli'+(process.platform==='win32'?'.exe':''));
  await fs.mkdir(path.dirname(script),{recursive:true});await fs.mkdir(path.dirname(binary),{recursive:true});
  await fs.writeFile(path.join(pkg,'package.json'),JSON.stringify({name:'@larksuite/cli',bin:{'lark-cli':'scripts/run.js'}}));
  await fs.writeFile(script,'#!/usr/bin/env node\nrequire("fs").writeFileSync('+JSON.stringify(marker)+',"ran");if(process.argv[2]==="--version")console.log("1.0.0");else console.log(JSON.stringify({ok:true,skills:[{name:"lark-doc"}]}));\n',{mode:0o755});
  await fs.copyFile(process.execPath,binary);await fs.chmod(binary,0o755);
  await fs.writeFile(path.join(base,'skills'),'console.log(JSON.stringify({ok:true,skills:[{name:"lark-doc"}]}));\n');
  const shim=path.join(dir,'lark-cli'+(process.platform==='win32'?'.cmd':''));
  if(process.platform==='win32')await fs.writeFile(shim,'@node "%~dp0\\package\\scripts\\run.js" %*\r\n');
  else await fs.symlink(script,shim);
  const oldPath=process.env.PATH,oldCwd=process.cwd();
  try {
    process.env.PATH=[dir,oldPath].join(path.delimiter);process.chdir(base);
    const info=await observeLarkCli();
    assert.equal(info.version,process.versions.node);assert.deepEqual(info.official,['lark-doc']);
    assert.equal(info.binaryPath,await fs.realpath(binary));
    await verifyCli({source:'larksuite/cli',ref:'v'+process.versions.node,cli:{name:'lark-cli',version:process.versions.node},baseline:null});
    const {globalCliPackages}=await import('./cli-packages.mjs');
    assert.equal(await linkedCliVersion(globalCliPackages,{manager:'npm',command:'npm',packageName:'@larksuite/cli',bin:'lark-cli',version:process.versions.node,binPath:shim,binDirectory:dir,packageDirectory:pkg,registry:'https://registry.npmjs.org/'}),process.versions.node);
    assert.equal(await fs.stat(marker).then(()=>true,()=>false),false);
    if(process.platform==='win32') {
      await fs.writeFile(shim,'@rem node "%~dp0\\package\\scripts\\run.js" %*\r\n');
      await assert.rejects(observeLarkCli(),/启动脚本/);
      await fs.writeFile(shim,'@node "%~dp0\\package\\scripts\\run.js" %*\r\n');
    } else {
      await fs.unlink(shim);
      await fs.writeFile(shim,'#!/bin/sh\nexec "$basedir/node" "$basedir_abs/package/scripts/run.js" "$@"\nexec node "$basedir_abs/package/scripts/run.js" "$@"\n',{mode:0o755});
      const observed=await observeLarkCli();
      assert.equal(observed.binaryPath,await fs.realpath(binary));
      assert.equal(await fs.stat(marker).then(()=>true,()=>false),false);
      await fs.writeFile(shim,'#!/bin/sh\n# exec node "$basedir_abs/package/scripts/run.js" "$@"\n',{mode:0o755});
      await assert.rejects(observeLarkCli(),/启动脚本/);
      await fs.writeFile(shim,'#!/bin/sh\nexec node "$basedir_abs/package/scripts/run.js" "$@"\n',{mode:0o755});
    }
    await fs.appendFile(script,'\n// wrapper changed\n');
    assert.notEqual((await observeLarkCli()).fingerprint,info.fingerprint);
    if(process.platform==='win32') {
      await fs.copyFile(process.execPath,path.join(dir,'lark-cli.exe'));
      await fs.writeFile(path.join(dir,'lark-cli.bunx'),'invalid');
      await assert.rejects(observeLarkCli(),/Bun.*入口/);
      assert.equal(await fs.stat(marker).then(()=>true,()=>false),false);
    }
  } finally {process.chdir(oldCwd);if(oldPath===undefined)delete process.env.PATH;else process.env.PATH=oldPath;}
});


test('CLI help describes command-specific options and aliases', async () => {
  const exec = promisify(execFile);
  const bin = fileURLToPath(new URL('./skillmgr.mjs',import.meta.url));
  const {stdout} = await exec(process.execPath,[bin,'--help']);
  const lines = stdout.split(/\r?\n/);
  const commands = ['list','check','diff','find','agents','detect','targets','init','target',
    'add-source','install','update','remove','purge','adopt','share','local','bind','sync lark',
    'map-cli','sync-cli','envs','migrate','env-import','abandon','backups',
    'backup-export','backup-rm','backup-gc'];
  for (const command of commands) {
    assert.match(stdout,new RegExp('sm '+command+'(?=\\s|$)'), 'missing help for '+command);
  }
  const options: Record<string,string[]> = {
    adopt:['--source','--agent','--ref','--baseline-ref','--cli','--cli-version','--takeover','--preserve-local'],
    install:['--source','--agent','--mode','--ref','--cli','--cli-version','--takeover'],
    'add-source':['--agent','--mode','--ref','--cli','--cli-version'],
    target:['--path','--scope','--project','--preserve-local'],
    update:['--agent','--replace-local','--with-cli','--cli-version'],
    bind:['--source','--agent','--ref','--cli','--cli-version','--replace-local'],
    'sync-cli':['--source','--package','--agent','--cli-version','--ref','--replace-local'],
    'map-cli':['--source','--package','--bin','--cli-version','--ref'],
    abandon:['--in'],
    'backup-export':['--path'],
    'env-import':['--path'],
  };
  for (const [command,flags] of Object.entries(options)) {
    const line = lines.find(item => item.startsWith('sm '+command+' '));
    assert.ok(line, 'missing help for '+command);
    for (const flag of flags) assert.match(line,new RegExp(flag+'(?![a-z-])'), command+' help omits '+flag);
  }
  for (const alias of ['ls','add','c','up','rm']) {
    assert.match(stdout,new RegExp('\\b'+alias+'\\b'), 'missing alias '+alias);
  }
  for (const flag of ['--root','--env','--json','--apply','--expect']) assert.ok(stdout.includes(flag), 'missing common option '+flag);
  const {stdout:commandHelp} = await exec(process.execPath,[bin,'adopt','--help']);
  assert.match(commandHelp,/sm adopt/);
  assert.notEqual(commandHelp,stdout);
});

test('help entry points are command-specific, read-only and reject unknown commands', {timeout:120000}, async t => {
  const exec = promisify(execFile);
  const bin = fileURLToPath(new URL('./skillmgr.mjs',import.meta.url));
  const base = await fs.mkdtemp(path.join(os.tmpdir(),'sm-help-'));
  t.after(() => fs.rm(base,{recursive:true,force:true}));
  const env = {...process.env,SKILLMGR_ROOT:path.join(base,'missing-root'),SKILLMGR_CONFIG_HOME:path.join(base,'config')};
  const run = (args: string[]) => exec(process.execPath,[bin,...args],{cwd:base,env});
  const general = (await run(['--help'])).stdout;
  assert.equal((await run(['-h'])).stdout,general);
  assert.equal((await run(['help'])).stdout,general);
  const commands = ['list','check','diff','find','agents','detect','targets','init','target',
    'add-source','install','update','remove','purge','adopt','share','local','bind','sync',
    'map-cli','sync-cli','envs','migrate','env-import','abandon','backups',
    'backup-export','backup-rm','backup-gc','ls','add','c','up','rm'];
  for (const command of commands) {
    const long = (await run([command,'--help'])).stdout;
    const short = (await run([command,'-h'])).stdout;
    assert.equal(short,long,command+' short help differs');
    assert.notEqual(long,general,command+' shows general help');
    assert.match(long,/用法[:：]/,command+' lacks usage');
    assert.match(long,/选项[:：]/,command+' lacks option descriptions');
    assert.doesNotMatch(long,/undefined/,command+' has an undocumented option');
    assert.match(long,/示例[:：]/,command+' lacks example');
    if (command === 'install') assert.match(long,/--mode:.*shared.*copy/);
  }
  assert.equal((await run(['sync','lark','-h'])).stdout,(await run(['sync','--help'])).stdout);
  for (const args of [['unknown','-h'],['unknown','--help'],['constructor','--help'],['sync','unknown','--help']]) {
    await assert.rejects(run(args),error => {
      assert.ok(error instanceof Error && 'code' in error && error.code !== 0);
      assert.ok('stderr' in error && typeof error.stderr === 'string');
      assert.match(error.stderr,/未知命令/);
      return true;
    });
  }
  for (const args of [['h'],['help','install']]) await assert.rejects(run(args));
  assert.deepEqual(await fs.readdir(base),[]);
});

test('bare CLI presents grouped command help and missing arguments fail without state', {timeout:30000}, async t => {
  const exec = promisify(execFile);
  const bin = fileURLToPath(new URL('./skillmgr.mjs',import.meta.url));
  const base = await fs.mkdtemp(path.join(os.tmpdir(),'sm-commands-'));
  t.after(() => fs.rm(base,{recursive:true,force:true}));
  const env = {...process.env,SKILLMGR_ROOT:path.join(base,'missing-root'),SKILLMGR_CONFIG_HOME:path.join(base,'missing-config')};
  const run = (args: string[]) => exec(process.execPath,[bin,...args],{cwd:base,env});
  const summary = (await run([])).stdout;
  assert.match(summary,/用法[:：]/);
  assert.match(summary,/查看和查找/);
  assert.match(summary,/管理 skills/i);
  assert.match(summary,/\blist\b/);
  assert.match(summary,/\binstall\b/);
  assert.doesNotMatch(summary,/请选择|Skill 管理|\b0\. 退出/);
  for (const args of [['add'],['add','demo'],['add','demo','owner/repo'],['diff'],['diff','demo'],['up'],['up','demo'],['rm'],['rm','demo'],['add-source'],['update'],['remove']]) {
    await assert.rejects(run(args),error => {
      assert.ok(error instanceof Error && 'code' in error && error.code !== 0);
      assert.ok('stderr' in error && typeof error.stderr === 'string');
      assert.match(error.stderr,/缺少/);
      assert.match(error.stderr,/用法[:：]/);
      assert.doesNotMatch(error.stderr,/请选择/);
      return true;
    });
  }
  for (const [args,action] of [[['add','--json'],'add-source'],[['diff','--json'],'diff'],[['up','demo','--json'],'update'],[['rm','demo','--json'],'remove']] as const) {
    await assert.rejects(run([...args]),error => {
      assert.ok(error instanceof Error && 'stdout' in error && typeof error.stdout === 'string');
      const result = JSON.parse(error.stdout);
      assert.equal(result.status,'blocked');
      assert.equal(result.action,action);
      assert.match(result.reason,/缺少/);
      assert.ok(result.usage.includes('sm '+action));
      return true;
    });
  }
  assert.deepEqual(await fs.readdir(base),[]);
});

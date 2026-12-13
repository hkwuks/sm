import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {defaultDirectory, userDirectory, targetRecord, verifyTarget, overlappingTargets} from './targets.mjs';
import {configureTarget, readManifest, targetPath} from './skillmgr.mjs';

test('Vercel defaults resolve project and global using authoritative definitions', () => {
  const defs=[{id:'codex',projectSkillsDir:'.agents/skills',globalSkillsDir:path.resolve('home/codex')}, {id:'claude-code',projectSkillsDir:'.claude/skills',globalSkillsDir:path.resolve('home/claude')}];
  const project=path.resolve('workspace');
  assert.equal(defaultDirectory('codex','project',project,defs),path.join(project,'.agents','skills'));
  assert.equal(defaultDirectory('claude','global',null,defs),path.resolve('home/claude'));
  assert.throws(()=>defaultDirectory('unknown','global',null,defs),/不支持/);
});

test('custom paths, junctions and shared physical paths are detected and pinned', async t => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-path-test-')); t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const actual=path.join(root,'actual'), junction=path.join(root,'linked'); await fs.mkdir(actual); await fs.symlink(actual,junction,'junction');
  const a=await targetRecord('codex',{directory:actual}); const b=await targetRecord('claude',{directory:junction});
  assert.deepEqual(await overlappingTargets({codex:a,claude:b}),[['codex','claude',await fs.realpath(actual)]]);
  assert.equal(await verifyTarget(b),await fs.realpath(actual));
  await fs.unlink(junction); const replacement=path.join(root,'other'); await fs.mkdir(replacement); await fs.symlink(replacement,junction,'junction');
  await assert.rejects(verifyTarget(b),/链接目标已改变/);
});

test('agent target can be configured without rewriting user skill data', async t => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-config-test-')); t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const custom=path.join(root,'chosen'); await fs.mkdir(custom); await fs.writeFile(path.join(custom,'untouched'),'data');
  await configureTarget(root,'codex',{directory:custom});
  const m=await readManifest(root); assert.ok(m.targets); assert.equal(m.targets.codex.resolved,await fs.realpath(custom));
  assert.equal(await targetPath(root,'codex','demo'),path.join(await fs.realpath(custom),'demo'));
  assert.equal(await fs.readFile(path.join(custom,'untouched'),'utf8'),'data');
});
test('Vercel project lock ownership prevents automatic takeover', async t => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-owner-test-')); t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const {register, configureTarget}=await import('./skillmgr.mjs');
  const project=path.join(root,'project'), source=path.join(root,'source'); await fs.mkdir(project); await fs.mkdir(source);
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test\n---\nhello\n');
  await fs.writeFile(path.join(project,'skills-lock.json'),JSON.stringify({version:2,skills:{demo:{source:'someone/repo'}}}));
  await configureTarget(root,'codex',{scope:'project',project});
  await assert.rejects(register(root,'codex','demo','source',{},async()=>({dir:source,commit:null})),/已由 npx skills 跟踪/);
  await assert.rejects(fs.stat(path.join(project,'.agents','skills','demo')),{code:'ENOENT'});
});

test('Vercel global lock is respected for matching global target', async t => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-global-owner-test-')); t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const {assertNotExternallyManaged}=await import('./ownership.mjs');
  const home=path.join(root,'home'), globalDir=path.join(home,'.agents','skills');
  await fs.mkdir(globalDir,{recursive:true});
  await fs.writeFile(path.join(home,'.agents','.skill-lock.json'),JSON.stringify({version:3,skills:{demo:{}}}));
  const defs=[{id:'codex',projectSkillsDir:'.agents/skills',globalSkillsDir:globalDir}];
  await assert.rejects(assertNotExternallyManaged(globalDir,'demo',{},home,defs),/已由 npx skills 跟踪/);
  await assert.doesNotReject(assertNotExternallyManaged(globalDir,'other',{},home,defs));
});
test('peers sharing one physical target are reported even before registration', async t => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-peer-test-')); t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const {configureTarget,readManifest,sameDestinationPeers}=await import('./skillmgr.mjs');
  const dir=path.join(root,'common'); await fs.mkdir(dir);
  await configureTarget(root,'codex',{directory:dir}); await configureTarget(root,'opencode',{directory:dir});
  assert.deepEqual(await sameDestinationPeers(root,await readManifest(root),'codex','demo'),['opencode']);
});
test('new Vercel ownership detected after confirmation prevents installation', async t => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-owner-race-')); t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const {register,configureTarget,update}=await import('./skillmgr.mjs');
  const project=path.join(root,'project'), source=path.join(root,'source'); await fs.mkdir(project); await fs.mkdir(source);
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test\n---\nhello\n');
  await configureTarget(root,'codex',{scope:'project',project});
  await register(root,'codex','demo','fake',{},async()=>({dir:source,commit:null}));
  await assert.rejects(update(root,'codex','demo',{fetch:async()=>({dir:source,commit:null}),apply:true,confirm:async()=>{await fs.writeFile(path.join(project,'skills-lock.json'),JSON.stringify({version:2,skills:{demo:{}}})); return true}}),/已由 npx skills 跟踪/);
  await assert.rejects(fs.lstat(path.join(project,'.agents','skills','demo')),{code:'ENOENT'});
});
test('nested target and manager state directories are rejected', async t => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-nested-test-')); t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const {configureTarget}=await import('./skillmgr.mjs');
  const target=path.join(root,'targets'); await fs.mkdir(target);
  await configureTarget(root,'codex',{directory:target});
  await assert.rejects(configureTarget(root,'claude',{directory:path.join(target,'nested')}),/互相嵌套/);
  await assert.rejects(configureTarget(root,'claude',{directory:path.join(root,'skill-manager','store')}),/状态目录重叠/);
});
test('overlaps include two explicitly configured targets', async t => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-legacy-overlap-')); t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const {configureTarget,readManifest,effectiveOverlaps}=await import('./skillmgr.mjs');
  const dir=path.join(root,'claude','skills'); await fs.mkdir(dir,{recursive:true});
  await configureTarget(root,'claude',{directory:dir});
  await configureTarget(root,'codex',{directory:dir});
  assert.deepEqual(await effectiveOverlaps(root,await readManifest(root)),[['codex','claude',await fs.realpath(dir)]]);
});

test('configured overlaps resolve the physical path when the root is an alias', async t => {
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-alias-overlap-')); t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'root'), alias=path.join(base,'alias'), dir=path.join(root,'claude','skills');
  await fs.mkdir(dir,{recursive:true}); await fs.symlink(root,alias,'junction');
  const {configureTarget,readManifest,effectiveOverlaps}=await import('./skillmgr.mjs');
  await configureTarget(alias,'claude',{directory:dir});
  await configureTarget(alias,'codex',{directory:dir});
  assert.deepEqual(await effectiveOverlaps(alias,await readManifest(alias)),[['codex','claude',await fs.realpath(dir)]]);
});


test('user-level defaults use each agent directory and honor agent-specific configuration', async () => {
  const win='C:\\Users\\sample',linux='/home/sample';
  assert.equal(userDirectory('codex','win32',{},win),'C:\\Users\\sample\\.codex\\skills');
  assert.equal(userDirectory('claude','win32',{},win),'C:\\Users\\sample\\.claude\\skills');
  assert.equal(userDirectory('opencode','win32',{},win),'C:\\Users\\sample\\.config\\opencode\\skills');
  assert.equal(userDirectory('codex','linux',{},linux),'/home/sample/.codex/skills');
  assert.equal(userDirectory('claude','linux',{},linux),'/home/sample/.claude/skills');
  assert.equal(userDirectory('opencode','linux',{},linux),'/home/sample/.config/opencode/skills');
  assert.equal(userDirectory('codex','linux',{CODEX_HOME:'/custom/codex'},linux),'/custom/codex/skills');
  assert.equal(userDirectory('opencode','linux',{XDG_CONFIG_HOME:'/custom/config'},linux),'/custom/config/opencode/skills');
  assert.throws(()=>userDirectory('codex','linux',{CODEX_HOME:'relative'},linux),/绝对路径/);
  assert.throws(()=>userDirectory('dsh','linux',{},linux,[]),/没有已知/);
  const shared=[{id:'one',projectSkillsDir:'.agents/skills',globalSkillsDir:'/home/sample/.agents/skills'}, {id:'two',projectSkillsDir:'.agents/skills',globalSkillsDir:'/home/sample/.agents/skills'}];
  assert.throws(()=>userDirectory('one','linux',{},linux,shared),/被多个 Agent 共用/);
  assert.equal(defaultDirectory('one','global',null,shared),path.resolve('/home/sample/.agents/skills'));
  const record=await targetRecord('codex',{});
  assert.equal(record.scope,'user');
  assert.equal(record.directory,userDirectory('codex'));
});

test('fresh installation defaults to the user target and leaves preview read-only', {skip:process.platform!=='win32'}, async t=>{
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-user-install-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'root'),source=path.join(base,'source','demo'),profile=path.join(base,'profile');
  await fs.mkdir(root);await fs.mkdir(source,{recursive:true});await fs.mkdir(profile);
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: isolated test\n---\nhello\n');
  const bin=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)), exec=promisify(execFile), env={...process.env,USERPROFILE:profile,HOME:profile,CODEX_HOME:undefined};
  const args=['install','demo','--source',source,'--agent','codex','--root',root,'--json'];
  const run=async(extra:string[]=[])=>JSON.parse((await exec(process.execPath,[bin,...args,...extra],{env})).stdout);
  const expected=path.join(profile,'.codex','skills');
  const preview=await run();assert.equal(preview.status,'preview');
  await assert.rejects(fs.stat(expected),{code:'ENOENT'});
  assert.equal((await run(['--apply','--expect',preview.planId])).status,'applied');
  assert.equal((await readManifest(root)).targets?.codex.directory,expected);
  assert.match(await fs.readFile(path.join(expected,'demo','SKILL.md'),'utf8'),/isolated test/);
});

test('JSON list reports unavailable configured agents with a nonzero partial-result status', async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-list-status-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const dir=path.join(root,'codex');await fs.mkdir(dir);
  await configureTarget(root,'codex',{directory:dir});
  await configureTarget(root,'claude',{directory:path.join(root,'missing-claude')});
  const bin=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  await assert.rejects(exec(process.execPath,[bin,'list','--root',root,'--json']), (e:unknown)=>{
    if (!(e instanceof Error) || !('code' in e) || !('stdout' in e) || typeof e.stdout!=='string')return false;
    assert.equal(e.code,2);const rows=JSON.parse(e.stdout).data;
    assert.ok(rows.some((r:{agent:string;status:string})=>r.agent==='claude'&&r.status==='unavailable'));
    assert.ok(!rows.some((r:{agent:string})=>r.agent==='dsh'));
    return true;
  });
});


test('unavailable unrelated targets do not block another agent, and are reported by targets JSON',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-unavailable-peer-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const dir=path.join(root,'codex'),source=path.join(root,'source');await fs.mkdir(dir);await fs.mkdir(source);
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test\n---\nhello\n');
  await configureTarget(root,'codex',{directory:dir});
  const {saveManifest,register,update}=await import('./skillmgr.mjs'),data=await readManifest(root);
  data.targets!.opencode={kind:'custom',directory:'not-absolute',resolved:'not-absolute'};await saveManifest(root,data);
  await register(root,'codex','demo',source,{mode:'copy'},async()=>({dir:source,commit:null}));
  await update(root,'codex','demo',{apply:true,confirm:async()=>true,fetch:async()=>({dir:source,commit:null})});
  assert.equal(await fs.readFile(path.join(dir,'demo','SKILL.md'),'utf8'),'---\nname: demo\ndescription: test\n---\nhello\n');
  const bin=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const checked=JSON.parse((await exec(process.execPath,[bin,'check','demo','--agent','codex','--root',root,'--json'])).stdout);
  assert.equal(checked.data[0].result.status,'no-change');
  await assert.rejects(exec(process.execPath,[bin,'targets','--root',root,'--json']), (e:unknown)=>{
    if(!(e instanceof Error)||!('code' in e)||!('stdout' in e)||typeof e.stdout!=='string')return false;
    assert.equal(e.code,2);const value=JSON.parse(e.stdout);assert.ok(value.data.unavailable.some((x:{agent:string})=>x.agent==='opencode'));return true;
  });
});


test('agents JSON distinguishes the sm default from the Vercel global path',async()=>{
  const bin=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const result=JSON.parse((await exec(process.execPath,[bin,'agents','--json'])).stdout);
  const codex=result.data.find((item:{id:string})=>item.id==='codex');
  assert.equal(codex.defaultScope,'user');assert.equal(codex.defaultSkillsDir,userDirectory('codex'));
  assert.equal(codex.globalSkillsDir,defaultDirectory('codex','global'));
});

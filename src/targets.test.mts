import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {defaultDirectory, targetRecord, verifyTarget, overlappingTargets} from './targets.mjs';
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
test('overlaps include a configured path and an existing legacy agent directory', async t => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-legacy-overlap-')); t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const {configureTarget,readManifest,effectiveOverlaps}=await import('./skillmgr.mjs');
  const dir=path.join(root,'claude','skills'); await fs.mkdir(dir,{recursive:true});
  await configureTarget(root,'codex',{directory:dir});
  assert.deepEqual(await effectiveOverlaps(root,await readManifest(root)),[['codex','claude',await fs.realpath(dir)]]);
});

test('overlaps resolve the physical path when the root is an alias', async t => {
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-alias-overlap-')); t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'root'), alias=path.join(base,'alias'), dir=path.join(root,'claude','skills');
  await fs.mkdir(dir,{recursive:true}); await fs.symlink(root,alias,'junction');
  const {configureTarget,readManifest,effectiveOverlaps}=await import('./skillmgr.mjs');
  await configureTarget(alias,'codex',{directory:dir});
  assert.deepEqual(await effectiveOverlaps(alias,await readManifest(alias)),[['codex','claude',await fs.realpath(dir)]]);
});

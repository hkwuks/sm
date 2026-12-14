import {test} from 'node:test';
import assert from 'node:assert/strict';
import {environmentIdentity,migrateEnvironmentManifest} from './environments.mjs';
import type {Manifest} from './types.mjs';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

test('environment names distinguish hosts and WSL distributions and permit an explicit readable name',()=>{
  const a=environmentIdentity({host:'Desktop A',platform:'win32'});
  const b=environmentIdentity({host:'Desktop A',platform:'linux',distro:'Ubuntu 24.04'});
  const c=environmentIdentity({host:'Desktop A',platform:'linux',distro:'Debian'});
  assert.equal(a.name,'desktop-a-windows');assert.equal(b.name,'desktop-a-wsl-ubuntu-24.04');assert.notEqual(b.name,c.name);
  assert.equal(environmentIdentity({host:'Desktop A',platform:'win32',name:'office'}).name,'office');
  assert.throws(()=>environmentIdentity({host:'Desktop A',platform:'win32',name:'../bad'}),/无效/);
});

test('migration only assigns compatible target paths; unknown agents remain recoverable and sources are shared',()=>{
  const entry={source:'example/repo',ref:null,cli:null,baseline:null};
  const legacy:Manifest={version:1,entries:{codex:{a:entry},claude:{a:entry},dsh:{b:entry}},targets:{
    codex:{kind:'custom',directory:'C:\\\\Users\\\\hk\\\\.codex\\\\skills',resolved:'C:\\\\Users\\\\hk\\\\.codex\\\\skills'},
    claude:{kind:'custom',directory:'/home/hk/.claude/skills',resolved:'/home/hk/.claude/skills'}}};
  const original=structuredClone(legacy),id=environmentIdentity({host:'host',platform:'win32'}),result=migrateEnvironmentManifest(legacy,id);
  assert.deepEqual(result.assignedAgents,['codex']);assert.deepEqual(result.unassignedAgents,['claude','dsh']);
  assert.deepEqual(result.data.sources,{a:['example/repo'],b:['example/repo']});
  assert.deepEqual(result.data.environments[id.name].entries.codex,{a:entry});assert.deepEqual(legacy,original);
  assert.equal(result.data.unassigned?.entries.claude.a.source,'example/repo');
  assert.equal(result.data.unassigned?.targets.claude.directory,'/home/hk/.claude/skills');
  const linux=migrateEnvironmentManifest(legacy,environmentIdentity({host:'host',platform:'linux'}));
  assert.deepEqual(linux.assignedAgents,['claude']);assert.deepEqual(linux.unassignedAgents,['codex','dsh']);
});


test('separate environments keep distinct agents and target paths in one manifest',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-environment-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(env:string,args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env',env,'--json'])).stdout);
  const apply=async(env:string,args:string[])=>{const preview=await call(env,args);assert.equal(preview.status,'preview');return call(env,[...args,'--apply','--expect',preview.planId]);};
  const windows=path.join(root,'windows-codex'),linux=path.join(root,'linux-claude');await fs.mkdir(windows);await fs.mkdir(linux);
  await apply('office-windows',['target','codex','--path',windows]);
  await apply('office-wsl',['target','claude','--path',linux]);
  const a=await call('office-windows',['targets']),b=await call('office-wsl',['targets']);
  assert.equal(a.data.targets.codex.directory,windows);assert.equal(a.data.targets.claude,undefined);
  assert.equal(b.data.targets.claude.directory,linux);assert.equal(b.data.targets.codex,undefined);
  const environments=await call('office-windows',['envs']);assert.equal(environments.data.environments.length,2);
  const doc=JSON.parse(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'));
  assert.equal(doc.version,2);assert.deepEqual(Object.keys(doc.environments).sort(),['office-windows','office-wsl']);
});

test('abandoning an accessible agent keeps an independent copy and releases other agents',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-abandon-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env','local','--json'])).stdout);
  const apply=async(args:string[])=>{const view=await call(args);assert.equal(view.status,'preview');return call([...args,'--apply','--expect',view.planId]);};
  const a=path.join(root,'codex'),b=path.join(root,'claude'),source=path.join(root,'source','demo');
  await fs.mkdir(a);await fs.mkdir(b);await fs.mkdir(source,{recursive:true});
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test\n---\none\n');
  await apply(['target','codex','--path',a]);await apply(['target','claude','--path',b]);
  await apply(['install','demo','--source',source,'--agent','codex,claude']);
  const originalStore=await fs.realpath(path.join(b,'demo'));
  const old=await fs.readFile(path.join(b,'demo','SKILL.md'),'utf8');
  const view=await call(['abandon','claude']);assert.equal(view.status,'preview');assert.equal(view.details.independentCopies.length,1);
  assert.equal((await fs.lstat(path.join(b,'demo'))).isSymbolicLink(),true);
  await fs.appendFile(path.join(b,'demo','SKILL.md'),'changed during approval\n');
  await assert.rejects(call(['abandon','claude','--apply','--expect',view.planId]));
  assert.equal((await fs.lstat(path.join(b,'demo'))).isSymbolicLink(),true);
  await fs.writeFile(path.join(b,'demo','SKILL.md'),old);
  const fresh=await call(['abandon','claude']);
  const done=await call(['abandon','claude','--apply','--expect',fresh.planId]);assert.equal(done.status,'applied');
  const {exportBackup}=await import('./backups.mjs'),backupOut=path.join(root,'backup-inspection');
  await exportBackup(root,path.basename(done.details.backup),backupOut,{apply:true});
  const records=JSON.parse(await fs.readFile(path.join(backupOut,'paths.json'),'utf8')) as Array<{path:string;copy?:string}>;
  const candidates=await Promise.all(records.filter(item=>item.copy).map(async item=>({...item,physical:await fs.realpath(item.path)})));
  const saved=candidates.find(item=>item.physical===originalStore);assert.ok(saved?.copy);
  assert.equal(await fs.readFile(path.join(backupOut,saved.copy,'SKILL.md'),'utf8'),old);
  assert.equal((await fs.lstat(path.join(b,'demo'))).isSymbolicLink(),false);
  const doc=JSON.parse(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'));
  assert.equal(doc.environments.local.entries.claude,undefined);assert.equal(doc.abandoned[0].agent,'claude');
  const inventory=await call(['envs']);assert.deepEqual(inventory.data.abandoned,[{environment:'local',agent:'claude'}]);
  await fs.appendFile(path.join(source,'SKILL.md'),'two\n');await apply(['update','demo','--agent','codex']);
  assert.equal(await fs.readFile(path.join(b,'demo','SKILL.md'),'utf8'),old);
  assert.match(await fs.readFile(path.join(a,'demo','SKILL.md'),'utf8'),/two/);
  await apply(['abandon','codex']);
  const final=JSON.parse(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'));
  assert.equal(final.sources.demo,undefined);
  assert.equal(final.abandoned.find((item:{agent:string})=>item.agent==='codex').entries.demo.source,source);
});

test('an agent with only a configured target can be stopped',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-abandon-empty-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env','local','--json'])).stdout);
  const apply=async(args:string[])=>{const view=await call(args);assert.equal(view.status,'preview');return call([...args,'--apply','--expect',view.planId]);};
  const target=path.join(root,'codex');await fs.mkdir(target);
  await apply(['target','codex','--path',target]);await apply(['abandon','codex']);
  const doc=JSON.parse(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'));
  assert.equal(doc.environments.local.targets.codex,undefined);assert.ok((await fs.stat(target)).isDirectory());
});

test('unassigned or explicitly abandoned inaccessible agents do not block updates',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-abandon-remote-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env','local','--json'])).stdout);
  const apply=async(args:string[])=>{const view=await call(args);assert.equal(view.status,'preview');return call([...args,'--apply','--expect',view.planId]);};
  const target=path.join(root,'codex'),source=path.join(root,'source','demo');await fs.mkdir(target);await fs.mkdir(source,{recursive:true});
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test\n---\none\n');
  await apply(['target','codex','--path',target]);await apply(['install','demo','--source',source,'--agent','codex']);
  const file=path.join(root,'skill-manager','manifest.json'),doc=JSON.parse(await fs.readFile(file,'utf8'));
  const entry=structuredClone(doc.environments.local.entries.codex.demo);
  doc.unassigned={entries:{dsh:{demo:entry}},targets:{}};
  doc.environments.remote={identity:{name:'remote',host:'other-machine',platform:'linux'},targets:{claude:{kind:'custom',directory:'/home/user/.claude/skills',resolved:'/home/user/.claude/skills'}},entries:{claude:{demo:entry}}};
  await fs.writeFile(file,JSON.stringify(doc,null,2)+'\n');
  const stopped=await apply(['abandon','claude','--in','remote']);assert.ok(stopped.details.warnings.length);
  await fs.appendFile(path.join(source,'SKILL.md'),'two\n');
  const preview=await call(['update','demo','--agent','codex']);assert.equal(preview.status,'preview');
  assert.ok(preview.lines.some((line:string)=>line.includes('待归属')));
  await call(['update','demo','--agent','codex','--apply','--expect',preview.planId]);
  assert.match(await fs.readFile(path.join(target,'demo','SKILL.md'),'utf8'),/two/);
});

test('legacy migration previews without writing and saves a recoverable full manifest',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-migrate-env-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const dir=path.join(root,'skill-manager');await fs.mkdir(dir);const target=path.join(root,'target');await fs.mkdir(target);
  const legacy:Manifest={version:1,entries:{codex:{demo:{source:'example/repo',ref:null,cli:null,baseline:null}},dsh:{demo:{source:'example/repo',ref:null,cli:null,baseline:null}}},targets:{codex:{kind:'custom',directory:target,resolved:target}}};
  const file=path.join(dir,'manifest.json'),bytes=JSON.stringify(legacy,null,2)+'\n';await fs.writeFile(file,bytes);
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const args=['migrate','--root',root,'--env','migration-test','--json'];
  const call=async(extra:string[]=[])=>JSON.parse((await exec(process.execPath,[cli,...args,...extra])).stdout);
  const preview=await call();assert.equal(preview.status,'preview');assert.equal(await fs.readFile(file,'utf8'),bytes);
  await fs.writeFile(file,bytes+' ');
  await assert.rejects(call(['--apply','--expect',preview.planId]));
  assert.equal(await fs.readFile(file,'utf8'),bytes+' ');
  await fs.writeFile(file,bytes);
  const fresh=await call();
  const applied=await call(['--apply','--expect',fresh.planId]);assert.equal(applied.status,'applied');
  assert.deepEqual(applied.details.assignedAgents,['codex']);assert.deepEqual(applied.details.unassignedAgents,['dsh']);
  const doc=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(doc.version,2);
  assert.equal(doc.environments['migration-test'].entries.codex.demo.source,'example/repo');assert.ok(doc.unassigned.entries.dsh.demo);
  const {exportBackup}=await import('./backups.mjs');const output=path.join(root,'recovered');
  await exportBackup(root,path.basename(applied.details.backup),output,{apply:true});
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(output,'manifest.json'),'utf8')),legacy);
  const dshTarget=path.join(root,'dsh');await fs.mkdir(dshTarget);await fs.writeFile(path.join(dshTarget,'keep.txt'),'untouched');
  const importArgs=['env-import','dsh','--path',dshTarget,'--root',root,'--env','second-system','--json'];
  const invoke=async(extra:string[]=[])=>JSON.parse((await exec(process.execPath,[cli,...importArgs,...extra])).stdout);
  const plan=await invoke();assert.equal(plan.status,'preview');
  const done=await invoke(['--apply','--expect',plan.planId]);assert.equal(done.status,'applied');
  assert.equal(await fs.readFile(path.join(dshTarget,'keep.txt'),'utf8'),'untouched');
  const imported=JSON.parse(await fs.readFile(file,'utf8'));
  assert.equal(imported.environments['second-system'].entries.dsh.demo.source,'example/repo');
  assert.equal(imported.environments['migration-test'].entries.dsh,undefined);
});


test('environments reuse a source but shared writes and cleanup protect other local references',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-env-shared-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(env:string,args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env',env,'--json'])).stdout);
  const apply=async(env:string,args:string[])=>{const preview=await call(env,args);assert.equal(preview.status,'preview');return call(env,[...args,'--apply','--expect',preview.planId]);};
  const a=path.join(root,'agent-a'),b=path.join(root,'agent-b'),source=path.join(root,'source','demo');
  await fs.mkdir(a);await fs.mkdir(b);await fs.mkdir(source,{recursive:true});await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test\n---\none\n');
  await apply('machine-windows',['target','codex','--path',a]);await apply('machine-wsl',['target','claude','--path',b]);
  await apply('machine-windows',['install','demo','--source',source,'--agent','codex']);
  const absent=await call('machine-wsl',['list']);assert.ok(!absent.data.some((x:{name?:string})=>x.name==='demo'));
  await apply('machine-wsl',['install','demo','--agent','claude']);
  assert.equal(await fs.realpath(path.join(a,'demo')),await fs.realpath(path.join(b,'demo')));
  const doc=JSON.parse(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'));assert.deepEqual(doc.sources.demo,[source]);
  await fs.appendFile(path.join(source,'SKILL.md'),'two\n');
  await assert.rejects(call('machine-windows',['update','demo','--agent','codex']), (e:unknown)=>e instanceof Error && 'stdout' in e && typeof e.stdout==='string' && /同机环境/.test(JSON.parse(e.stdout).reason));
  await apply('machine-wsl',['rm','demo','--agent','claude']);
  await assert.rejects(call('machine-wsl',['purge','demo']), (e:unknown)=>e instanceof Error && 'stdout' in e && typeof e.stdout==='string' && /其他环境/.test(JSON.parse(e.stdout).reason));
  const remaining=await call('machine-windows',['list']);assert.ok(remaining.data.some((x:{name?:string;status:string})=>x.name==='demo'&&x.status==='installed'));
  assert.ok((await fs.stat(path.join(a,'demo','SKILL.md'))).isFile());
});


test('a stale environment view cannot overwrite another environment',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-env-race-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const previous=process.env.SKM_ENV;t.after(()=>{if(previous===undefined)delete process.env.SKM_ENV;else process.env.SKM_ENV=previous;});
  const {readManifest,saveManifest}=await import('./skillmgr.mjs');
  process.env.SKM_ENV='first';const stale=await readManifest(root);await saveManifest(root,stale);
  process.env.SKM_ENV='second';const other=await readManifest(root);other.entries.codex={};await saveManifest(root,other);
  process.env.SKM_ENV='first';await assert.rejects(saveManifest(root,stale),/其他环境.*发生变化/);
  const doc=JSON.parse(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'));assert.ok(doc.environments.second);
});


test('an already-broken foreign shared record does not block unrelated local configuration',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-env-broken-peer-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const dir=path.join(root,'skill-manager');await fs.mkdir(dir);
  const foreign={source:'owner/repo',ref:null,cli:null,baseline:null,mode:'shared',sharedKey:'missing-key',sharedDir:'missing'};
  const doc={version:2,sources:{other:['owner/repo']},groups:{},environments:{remote:{identity:{name:'remote',host:'other-machine',platform:'linux'},targets:{},entries:{claude:{other:foreign}}}}};
  await fs.writeFile(path.join(dir,'manifest.json'),JSON.stringify(doc));
  const local=path.join(root,'local');await fs.mkdir(local);
  const {configureTarget}=await import('./skillmgr.mjs');await configureTarget(root,'codex',{directory:local});
  const current=JSON.parse(await fs.readFile(path.join(dir,'manifest.json'),'utf8'));assert.equal(current.environments.remote.entries.claude.other.sharedKey,'missing-key');
});

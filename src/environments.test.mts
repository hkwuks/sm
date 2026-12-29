import {test} from 'node:test';
import assert from 'node:assert/strict';
import {environmentIdentity,migrateEnvironmentManifest,migrateSystemEnvironments,expiredSharedVersions,readLocalEnvironment,writeLocalEnvironment} from './environments.mjs';
import type {Manifest} from './types.mjs';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

test('local environment choices persist independently by root and configuration directory',async t=>{
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-local-env-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const one=path.join(base,'one'),two=path.join(base,'two'),rootA=path.join(base,'shared-a'),rootB=path.join(base,'shared-b');
  assert.equal(await readLocalEnvironment(one,rootA),undefined);
  await writeLocalEnvironment(one,rootA,'office');
  assert.equal(await readLocalEnvironment(one,rootA),'office');
  assert.equal(await readLocalEnvironment(two,rootA),undefined);
  assert.equal(await readLocalEnvironment(one,rootB),undefined);
  await writeLocalEnvironment(one,rootA,'home');
  assert.equal(await readLocalEnvironment(one,rootA),'home');
  await assert.rejects(writeLocalEnvironment(one,rootA,'../bad'),/无效/);
  await assert.rejects(writeLocalEnvironment(path.join(rootA,'config'),rootA,'office'),/共享根目录/);
  assert.equal(await readLocalEnvironment(path.join(rootA,'config'),rootA),undefined);
});

test('local environment storage refuses an environments directory linked into the shared root',async t=>{
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-env-link-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'shared'),config=path.join(base,'local');
  await fs.mkdir(root);await fs.mkdir(config);
  await fs.symlink(root,path.join(config,'environments'),process.platform==='win32'?'junction':'dir');
  await assert.rejects(readLocalEnvironment(config,root),/不安全|共享根目录/);
  await assert.rejects(writeLocalEnvironment(config,root,'office'),/不安全|共享根目录/);
});

test('CLI persists selected environment and allows a one-command override',async t=>{
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-env-cli-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'shared'),config=path.join(base,'config');await fs.mkdir(root);
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const env:NodeJS.ProcessEnv={...process.env,SKILLMGR_CONFIG_HOME:config};delete env.SKM_ENV;
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--json'],{env})).stdout);
  const initial=await call(['envs']);assert.equal(initial.data.active.name,environmentIdentity().name);
  const preview=await call(['env-use','office']);assert.equal(preview.status,'preview');
  assert.equal((await call(['env-use','office','--apply','--expect',preview.planId])).status,'applied');
  assert.equal((await call(['envs'])).data.active.name,'office');
  assert.equal((await call(['envs','--env','temporary'])).data.active.name,'temporary');
  assert.equal((await call(['envs'])).data.active.name,'office');
  const envOverride={...env,SKM_ENV:'override'};
  const result=JSON.parse((await exec(process.execPath,[cli,'envs','--root',root,'--json'],{env:envOverride})).stdout);
  assert.equal(result.data.active.name,'override');
  const priority=JSON.parse((await exec(process.execPath,[cli,'envs','--env','once','--root',root,'--json'],{env:envOverride})).stdout);
  assert.equal(priority.data.active.name,'once');
  await assert.rejects(call(['env-use','other','--source','unexpected']));
  assert.equal((await call(['envs'])).data.active.name,'office');
});

test('retention keeps two newest, all references, and unidentified history',()=>{
  const group=(n:number)=>({directory:'demo-'+n,commit:String(n),baseline:null,skill:'demo',sequence:n});
  const doc={version:2 as const,sources:{},groups:{a:group(1),b:group(2),c:group(3),d:group(4),unknown:{directory:'unknown',commit:null,baseline:null}},environments:{windows:{identity:{name:'windows',host:'',platform:'win32' as const},targets:{},entries:{codex:{demo:{source:'x',ref:null,cli:null,baseline:null,sharedKey:'a',sharedDir:'demo-1'}}}}}};
  assert.deepEqual(expiredSharedVersions(doc,'demo'),['b']);
  doc.environments.windows.entries.codex.demo.sharedKey='b';
  assert.deepEqual(expiredSharedVersions(doc,'demo'),[]);
  doc.groups.d.sequence=3;
  assert.deepEqual(expiredSharedVersions(doc,'demo'),[]);
});

test('system identity does not depend on host or WSL distribution',()=>{
  assert.equal(environmentIdentity({host:'one',platform:'win32'}).name,'windows');
  assert.equal(environmentIdentity({host:'two',platform:'win32'}).name,'windows');
  assert.equal(environmentIdentity({host:'one',platform:'linux',distro:'Ubuntu'}).name,'wsl');
  assert.equal(environmentIdentity({host:'two',platform:'linux',distro:'Debian'}).name,'wsl');
  assert.equal(environmentIdentity({host:'one',platform:'linux',distro:''}).name,'linux');
});

test('system migration preserves records and refuses conflicting registrations',()=>{
  const item={source:'example/repo',ref:'v1',cli:null,baseline:null};
  const state=(name:string,platform:NodeJS.Platform,distro?:string)=>({identity:{name,host:name,platform,...(distro?{distro}:{})},targets:{},entries:{codex:{demo:structuredClone(item)}}});
  const original={version:2 as const,sources:{},groups:{},environments:{a:state('a','win32'),b:state('b','linux','Ubuntu')}};
  const migrated=migrateSystemEnvironments(original);
  assert.deepEqual(Object.keys(migrated.environments).sort(),['windows','wsl']);
  assert.deepEqual(migrated.environments.windows.entries.codex.demo,item);
  assert.equal(migrated.environments.windows.identity.host,undefined);
  const conflicting=structuredClone(original);conflicting.environments.b=state('c','win32');conflicting.environments.b.entries.codex.demo.ref='v2';
  assert.throws(()=>migrateSystemEnvironments(conflicting),/冲突/);
  assert.equal(conflicting.environments.a.entries.codex.demo.ref,'v1');
});

test('hostname manifest migration is previewed and preserves existing skill registrations',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-system-migrate-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const folder=path.join(root,'skill-manager');await fs.mkdir(folder);
  const item={source:'example/repo',ref:null,cli:null,baseline:null};
  const distro=process.platform==='linux' ? process.env.WSL_DISTRO_NAME : undefined;
  const original={version:2,sources:{demo:['example/repo']},groups:{},environments:{'old-host':{identity:{name:'old-host',host:'old-host',platform:process.platform,...(distro?{distro}:{})},targets:{},entries:{codex:{demo:item}}}}};
  const file=path.join(folder,'manifest.json'),bytes=JSON.stringify(original);await fs.writeFile(file,bytes);
  const exec=promisify(execFile),cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url));
  const env={...process.env};delete env.SKM_ENV;
  const call=async(extra:string[])=>JSON.parse((await exec(process.execPath,[cli,'migrate','--root',root,'--json',...extra],{env})).stdout);
  const preview=await call([]);assert.equal(preview.status,'preview');assert.equal(await fs.readFile(file,'utf8'),bytes);
  const applied=await call(['--apply','--expect',preview.planId]);assert.equal(applied.status,'applied');
  const doc=JSON.parse(await fs.readFile(file,'utf8'));
  const name=environmentIdentity().name;assert.deepEqual(doc.environments[name].entries.codex.demo,item);
  assert.equal(doc.environments[name].identity.host,undefined);
});

test('environment names distinguish operating systems and permit an explicit readable name',()=>{
  const a=environmentIdentity({host:'Desktop A',platform:'win32'});
  const b=environmentIdentity({host:'Desktop A',platform:'linux',distro:'Ubuntu 24.04'});
  const c=environmentIdentity({host:'Desktop A',platform:'linux',distro:'Debian'});
  assert.equal(a.name,'windows');assert.equal(b.name,'wsl');assert.equal(b.name,c.name);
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

test('an explicitly declared local skill stays local as its files change',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-declare-local-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env','local','--json'])).stdout);
  const apply=async(args:string[])=>{const preview=await call(args);assert.equal(preview.status,'preview');return call([...args,'--apply','--expect',preview.planId]);};
  const target=path.join(root,'codex');await fs.mkdir(path.join(target,'demo'),{recursive:true});
  await fs.writeFile(path.join(target,'demo','SKILL.md'),'original local content');
  await apply(['target','codex','--path',target]);
  const before=await fs.readFile(path.join(target,'demo','SKILL.md'),'utf8');
  const view=await call(['local','demo','--agent','codex']);assert.equal(view.status,'preview');
  const listBefore=await call(['list']);assert.equal(listBefore.data.find((x:{name:string})=>x.name==='demo').status,'unregistered');
  await call(['local','demo','--agent','codex','--apply','--expect',view.planId]);
  await fs.writeFile(path.join(target,'demo','SKILL.md'),'changed local content');
  let row=(await call(['list'])).data.find((x:{name:string})=>x.name==='demo');
  assert.equal(row.status,'local');assert.equal(row.source,undefined);
  await fs.writeFile(path.join(target,'demo','SKILL.md'),before);
  row=(await call(['list'])).data.find((x:{name:string})=>x.name==='demo');
  assert.equal(row.status,'local');assert.equal(row.source,undefined);
  const checked=await call(['check','demo','--agent','codex']);assert.equal(checked.data[0].result.status,'no-change');
  await assert.rejects(call(['update','demo','--agent','codex']), (error:unknown)=>error instanceof Error && 'stdout' in error && typeof error.stdout==='string' && /绑定.*来源/.test(JSON.parse(error.stdout).reason));
  const doc=JSON.parse(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'));
  assert.equal(doc.sources.demo,undefined);
});

test('declaring shared content local includes other environments and unassigned references',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-local-shared-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env','local','--json'])).stdout);
  const apply=async(args:string[])=>{const preview=await call(args);assert.equal(preview.status,'preview');return call([...args,'--apply','--expect',preview.planId]);};
  const target=path.join(root,'codex'),source=path.join(root,'source','demo');await fs.mkdir(target);await fs.mkdir(source,{recursive:true});
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test\n---\nremote\n');
  await apply(['target','codex','--path',target]);await apply(['install','demo','--source',source,'--agent','codex']);
  const dest=path.join(target,'demo'),canonical=await fs.realpath(dest),original=await fs.readFile(path.join(dest,'SKILL.md'),'utf8');
  await fs.appendFile(path.join(dest,'SKILL.md'),'user changes\n');
  const file=path.join(root,'skill-manager','manifest.json'),doc=JSON.parse(await fs.readFile(file,'utf8'));
  const entry=structuredClone(doc.environments.local.entries.codex.demo);
  doc.unassigned={entries:{dsh:{demo:entry}},targets:{}};
  doc.environments.remote={identity:{name:'remote',host:'other-machine',platform:'linux'},targets:{},entries:{claude:{demo:entry}}};
  await fs.writeFile(file,JSON.stringify(doc,null,2)+'\n');
  const before=await fs.readFile(file,'utf8'),view=await call(['local','demo','--agent','codex']);assert.equal(view.status,'preview');
  assert.deepEqual(view.details.affected.map((x:{environment:string;agent:string})=>`${x.environment}/${x.agent}`).sort(),['local/codex','remote/claude','unassigned/dsh']);
  assert.equal(await fs.readFile(file,'utf8'),before);
  const pending=await fs.readFile(path.join(dest,'SKILL.md'),'utf8');await fs.appendFile(path.join(dest,'SKILL.md'),'changed after preview\n');
  await assert.rejects(call(['local','demo','--agent','codex','--apply','--expect',view.planId]));
  assert.equal(await fs.readFile(file,'utf8'),before);
  await fs.writeFile(path.join(dest,'SKILL.md'),pending);
  const fresh=await call(['local','demo','--agent','codex']);
  await call(['local','demo','--agent','codex','--apply','--expect',fresh.planId]);
  assert.equal(await fs.realpath(dest),canonical);assert.match(await fs.readFile(path.join(dest,'SKILL.md'),'utf8'),/user changes/);
  const after=JSON.parse(await fs.readFile(file,'utf8'));
  for(const record of [after.environments.local.entries.codex.demo,after.environments.remote.entries.claude.demo,after.unassigned.entries.dsh.demo]){
    assert.equal(record.source,null);assert.equal(record.historicalSource,source);
  }
  assert.equal(after.sources.demo,undefined);
  await fs.writeFile(path.join(dest,'SKILL.md'),original);
  const row=(await call(['list'])).data.find((x:{name:string})=>x.name==='demo');assert.equal(row.status,'local');
});

test('binding a local skill requires an explicit choice before replacing different files',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-local-bind-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env','local','--json'])).stdout);
  const blocked=async(args:string[])=>{try{return await call(args);}catch(error){if(error instanceof Error && 'stdout' in error && typeof error.stdout==='string')return JSON.parse(error.stdout);throw error;}};
  const apply=async(args:string[])=>{const preview=await call(args);assert.equal(preview.status,'preview');return call([...args,'--apply','--expect',preview.planId]);};
  const target=path.join(root,'codex'),source=path.join(root,'source','demo');await fs.mkdir(path.join(target,'demo'),{recursive:true});await fs.mkdir(source,{recursive:true});
  await fs.writeFile(path.join(target,'demo','SKILL.md'),'local content');
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test\n---\nremote\n');
  await apply(['target','codex','--path',target]);await apply(['local','demo','--agent','codex']);
  const conflict=await blocked(['bind','demo','--source',source,'--agent','codex']);
  assert.equal(conflict.code,'LOCAL_CHANGES');assert.deepEqual(conflict.choices.map((x:{id:string})=>x.id),['sync','local']);
  assert.equal(await fs.readFile(path.join(target,'demo','SKILL.md'),'utf8'),'local content');
  const args=['bind','demo','--source',source,'--agent','codex','--replace-local'];
  const preview=await call(args);assert.equal(preview.status,'preview');
  const done=await call([...args,'--apply','--expect',preview.planId]);assert.equal(done.status,'applied');
  assert.match(await fs.readFile(path.join(target,'demo','SKILL.md'),'utf8'),/remote/);
  const row=(await call(['list'])).data.find((x:{name:string})=>x.name==='demo');assert.equal(row.status,'installed');assert.equal(row.source,source);
  const {exportBackup}=await import('./backups.mjs'),out=path.join(root,'saved');await exportBackup(root,path.basename(done.details.backup),out,{apply:true});
  const records=JSON.parse(await fs.readFile(path.join(out,'paths.json'),'utf8')) as Array<{path:string;copy?:string}>;
  const saved=records.find(item=>item.copy);assert.ok(saved?.copy);assert.equal(await fs.readFile(path.join(out,saved.copy,'SKILL.md'),'utf8'),'local content');
});

test('binding a shared local skill updates every registered environment atomically',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-bind-shared-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env','local','--json'])).stdout);
  const apply=async(args:string[])=>{const preview=await call(args);assert.equal(preview.status,'preview');return call([...args,'--apply','--expect',preview.planId]);};
  const target=path.join(root,'codex'),source=path.join(root,'source','demo');await fs.mkdir(target);await fs.mkdir(source,{recursive:true});
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test\n---\none\n');
  await apply(['target','codex','--path',target]);await apply(['install','demo','--source',source,'--agent','codex']);
  const file=path.join(root,'skill-manager','manifest.json'),doc=JSON.parse(await fs.readFile(file,'utf8'));
  const entry=structuredClone(doc.environments.local.entries.codex.demo);
  doc.unassigned={entries:{dsh:{demo:entry}},targets:{}};
  doc.environments.remote={identity:{name:'remote',host:'other-machine',platform:'linux'},targets:{},entries:{claude:{demo:entry}}};
  await fs.writeFile(file,JSON.stringify(doc,null,2)+'\n');await apply(['local','demo','--agent','codex']);
  const dest=path.join(target,'demo');await fs.appendFile(path.join(dest,'SKILL.md'),'local\n');await fs.appendFile(path.join(source,'SKILL.md'),'remote\n');
  const args=['bind','demo','--source',source,'--agent','codex','--replace-local'];
  const preview=await call(args);assert.equal(preview.status,'preview');
  assert.deepEqual(preview.details.affected.map((x:{environment:string;agent:string})=>`${x.environment}/${x.agent}`).sort(),['local/codex','remote/claude','unassigned/dsh']);
  await call([...args,'--apply','--expect',preview.planId]);
  assert.match(await fs.readFile(path.join(dest,'SKILL.md'),'utf8'),/remote/);assert.doesNotMatch(await fs.readFile(path.join(dest,'SKILL.md'),'utf8'),/local/);
  const after=JSON.parse(await fs.readFile(file,'utf8'));
  const entries=[after.environments.local.entries.codex.demo,after.environments.remote.entries.claude.demo,after.unassigned.entries.dsh.demo];
  assert.ok(entries.every((x:{source:string})=>x.source===source));assert.equal(new Set(entries.map((x:{sharedKey:string})=>x.sharedKey)).size,1);
});

test('changed remote skills offer structured choices without silently declaring local ownership',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-choice-remote-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env','local','--json'])).stdout);
  const blocked=async(args:string[])=>{try{return await call(args);}catch(error){if(error instanceof Error && 'stdout' in error && typeof error.stdout==='string')return JSON.parse(error.stdout);throw error;}};
  const apply=async(args:string[])=>{const preview=await call(args);assert.equal(preview.status,'preview');return call([...args,'--apply','--expect',preview.planId]);};
  const target=path.join(root,'codex'),source=path.join(root,'source','demo');await fs.mkdir(target);await fs.mkdir(source,{recursive:true});
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test\n---\nremote\n');
  await apply(['target','codex','--path',target]);await apply(['install','demo','--source',source,'--agent','codex']);
  const dest=path.join(target,'demo','SKILL.md'),file=path.join(root,'skill-manager','manifest.json');
  await fs.appendFile(dest,'local edit\n');const before=await fs.readFile(file,'utf8');
  const decision=await blocked(['update','demo','--agent','codex']);
  assert.equal(decision.status,'blocked');assert.equal(decision.code,'LOCAL_CHANGES');
  assert.deepEqual(decision.choices.map((x:{id:string})=>x.id),['sync','local']);
  assert.ok(decision.choices.every((x:{args:string[]})=>Array.isArray(x.args) && !x.args.includes('--apply')));
  const linked=await blocked(['update','demo','--agent','codex','--with-cli','--cli-version','2.0.0']);
  const sync=linked.choices.find((x:{id:string})=>x.id==='sync');assert.ok(sync.args.includes('--with-cli'));assert.ok(sync.args.includes('2.0.0'));
  assert.equal(await fs.readFile(file,'utf8'),before);
  const row=(await call(['list'])).data.find((x:{name:string})=>x.name==='demo');assert.equal(row.status,'modified');assert.equal(row.source,source);
  await apply(['local','demo','--agent','codex']);assert.match(await fs.readFile(dest,'utf8'),/local edit/);
  const local=(await call(['list'])).data.find((x:{name:string})=>x.name==='demo');assert.equal(local.status,'local');
});

test('an installed skill without a known source offers local declaration or a source',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-choice-source-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env','local','--json'])).stdout);
  const blocked=async(args:string[])=>{try{return await call(args);}catch(error){if(error instanceof Error && 'stdout' in error && typeof error.stdout==='string')return JSON.parse(error.stdout);throw error;}};
  const target=path.join(root,'codex');await fs.mkdir(path.join(target,'demo'),{recursive:true});await fs.writeFile(path.join(target,'demo','SKILL.md'),'local');
  const targetPreview=await call(['target','codex','--path',target]);await call(['target','codex','--path',target,'--apply','--expect',targetPreview.planId]);
  const file=path.join(root,'skill-manager','manifest.json'),before=await fs.readFile(file,'utf8');
  const decision=await blocked(['update','demo','--agent','codex']);assert.equal(decision.code,'SOURCE_REQUIRED');
  assert.deepEqual(decision.choices.map((x:{id:string})=>x.id),['local','bind']);
  const installDecision=await blocked(['install','demo','--agent','codex']);assert.equal(installDecision.code,'SOURCE_REQUIRED');
  assert.deepEqual(installDecision.choices.map((x:{id:string})=>x.id),['local','bind']);
  const missing=await blocked(['bind','demo','--source',path.join(root,'missing-source'),'--agent','codex']);
  assert.equal(missing.status,'blocked');assert.notEqual(missing.code,'SOURCE_REQUIRED');
  assert.equal(await fs.readFile(file,'utf8'),before);assert.equal(await fs.readFile(path.join(target,'demo','SKILL.md'),'utf8'),'local');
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
  const oldStore=await fs.realpath(path.join(target,'demo'));
  await fs.writeFile(file,JSON.stringify(doc,null,2)+'\n');
  const stopped=await apply(['abandon','claude','--in','remote']);assert.ok(stopped.details.warnings.length);
  await fs.appendFile(path.join(source,'SKILL.md'),'two\n');
  const preview=await call(['update','demo','--agent','codex']);assert.equal(preview.status,'preview');
  await call(['update','demo','--agent','codex','--apply','--expect',preview.planId]);
  assert.match(await fs.readFile(path.join(target,'demo','SKILL.md'),'utf8'),/two/);
  assert.doesNotMatch(await fs.readFile(path.join(oldStore,'SKILL.md'),'utf8'),/two/);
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
  await apply('machine-windows',['update','demo','--agent','codex']);
  assert.match(await fs.readFile(path.join(a,'demo','SKILL.md'),'utf8'),/two/);
  assert.doesNotMatch(await fs.readFile(path.join(b,'demo','SKILL.md'),'utf8'),/two/);
  await assert.rejects(call('machine-wsl',['purge','demo']), (e:unknown)=>e instanceof Error && 'stdout' in e && typeof e.stdout==='string' && /引用/.test(JSON.parse(e.stdout).reason));
  await apply('machine-wsl',['rm','demo','--agent','claude']);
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
  const previous=process.env.SKM_ENV;delete process.env.SKM_ENV;t.after(()=>{if(previous!==undefined)process.env.SKM_ENV=previous;});
  const dir=path.join(root,'skill-manager');await fs.mkdir(dir);
  const foreign={source:'owner/repo',ref:null,cli:null,baseline:null,mode:'shared',sharedKey:'missing-key',sharedDir:'missing'};
  const doc={version:2,sources:{other:['owner/repo']},groups:{},environments:{remote:{identity:{name:'remote',host:'other-machine',platform:process.platform},targets:{},entries:{claude:{other:foreign}}}}};
  await fs.writeFile(path.join(dir,'manifest.json'),JSON.stringify(doc));
  const local=path.join(root,'local');await fs.mkdir(local);
  const {configureTarget}=await import('./skillmgr.mjs');await configureTarget(root,'codex',{directory:local});
  const current=JSON.parse(await fs.readFile(path.join(dir,'manifest.json'),'utf8'));assert.equal(current.environments.remote.entries.claude.other.sharedKey,'missing-key');
});

test('another machine on the same system does not block local setup or lose its registrations',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-env-foreign-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const previous=process.env.SKM_ENV;delete process.env.SKM_ENV;t.after(()=>{if(previous!==undefined)process.env.SKM_ENV=previous;});
  const manager=path.join(root,'skill-manager'),local=path.join(root,'local'),remoteTarget=path.join(root,'remote');
  await fs.mkdir(manager);await fs.mkdir(local);await fs.mkdir(remoteTarget);
  const entry={source:'owner/repo',ref:null,cli:null,baseline:null,mode:'copy'};
  const remote={identity:{name:'remote',host:'other-machine',platform:process.platform},targets:{claude:{kind:'custom',directory:remoteTarget,resolved:remoteTarget}},entries:{claude:{other:entry}}};
  const original={version:2,sources:{other:['owner/repo']},groups:{},environments:{remote}};
  const file=path.join(manager,'manifest.json');await fs.writeFile(file,JSON.stringify(original));
  const {configureTarget}=await import('./skillmgr.mjs');await configureTarget(root,'codex',{directory:local});
  const result=JSON.parse(await fs.readFile(file,'utf8'));
  assert.deepEqual(result.environments.remote,remote);
  assert.equal(result.environments[environmentIdentity().name].targets.codex.directory,local);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {environmentIdentity,migrateEnvironmentManifest,migrateSystemEnvironments,expiredSharedVersions,readLocalEnvironment,writeLocalEnvironment,writeLocalAvailability,observeSkillMaintenance,maintenanceReminders} from './environments.mjs';
import type {EnvironmentManifest} from './environments.mjs';
import type {Manifest} from './types.mjs';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import crypto from 'node:crypto';

test('migrates the old selection once into an ignored local marker',async t=>{
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-env-migration-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'shared'),config=path.join(base,'config');await fs.mkdir(root);
  const exec=promisify(execFile);await exec('git',['init','-q',root]);
  await fs.writeFile(path.join(root,'.gitignore'),'skill-manager/local/\n');await exec('git',['-C',root,'add','.gitignore']);
  const canonical=await fs.realpath(root),key=crypto.createHash('sha256').update(process.platform==='win32'?canonical.toLowerCase():canonical).digest('hex');
  const old=path.join(config,'environments',key+'.json');await fs.mkdir(path.dirname(old),{recursive:true});await fs.writeFile(old,JSON.stringify({name:'office'}));
  assert.equal(await readLocalEnvironment(config,root),'office');
  const marker=path.join(root,'skill-manager','local','environments.json');assert.ok((await fs.stat(marker)).isFile());
  await assert.rejects(fs.lstat(path.join(root,'skill-manager','local','.gitignore')),{code:'ENOENT'});
  await exec('git',['-C',root,'check-ignore','--quiet',marker]);
  assert.equal((await exec('git',['-C',root,'status','--porcelain','--untracked-files=all','--','skill-manager'])).stdout,'');
  await fs.writeFile(old,JSON.stringify({name:'outdated'}));assert.equal(await readLocalEnvironment(config,root),'office');
  await writeLocalEnvironment(config,root,'new');assert.equal(await readLocalEnvironment(config,root),'new');
  assert.equal(JSON.parse(await fs.readFile(old,'utf8')).name,'outdated');
});

test('preview never migrates a legacy selection before approval',async t=>{
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-env-preview-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'shared'),config=path.join(base,'config');await fs.mkdir(root);
  const canonical=await fs.realpath(root),key=crypto.createHash('sha256').update(process.platform==='win32'?canonical.toLowerCase():canonical).digest('hex');
  const old=path.join(config,'skillmgr','environments',key+'.json');await fs.mkdir(path.dirname(old),{recursive:true});await fs.writeFile(old,JSON.stringify({name:'office'}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile),env:NodeJS.ProcessEnv={...process.env,SKILLMGR_CONFIG_HOME:config};delete env.SKM_ENV;
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--json'],{env})).stdout);
  const platform=environmentIdentity().name,marker=path.join(root,'skill-manager','local','environments.json'),preview=await call(['env-local',platform]);
  assert.equal(preview.status,'preview');assert.equal(await fs.stat(marker).then(()=>true,()=>false),false);
  await call(['env-local',platform,'--apply','--expect',preview.planId]);
  const result=await call(['envs']);assert.equal(result.data.active.name,'office');assert.deepEqual(result.data.local,[platform]);
});

test('local environment choices persist by shared root regardless of configuration directory',async t=>{
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-local-env-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const one=path.join(base,'one'),two=path.join(base,'two'),rootA=path.join(base,'shared-a'),rootB=path.join(base,'shared-b');
  assert.equal(await readLocalEnvironment(one,rootA),undefined);
  await writeLocalEnvironment(one,rootA,'office');
  assert.equal(await readLocalEnvironment(one,rootA),'office');
  assert.equal(await readLocalEnvironment(two,rootA),'office');
  assert.equal(await readLocalEnvironment(one,rootB),undefined);
  await writeLocalEnvironment(one,rootA,'home');
  assert.equal(await readLocalEnvironment(one,rootA),'home');
  await assert.rejects(writeLocalEnvironment(one,rootA,'../bad'),/无效/);
  assert.equal(await readLocalEnvironment(path.join(rootA,'config'),rootA),'home');
});

test('local environment storage refuses linked legacy and new marker directories',async t=>{
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-env-link-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'shared'),config=path.join(base,'local');
  await fs.mkdir(root);await fs.mkdir(config);
  await fs.symlink(root,path.join(config,'environments'),process.platform==='win32'?'junction':'dir');
  await assert.rejects(readLocalEnvironment(config,root),/不安全|共享根目录/);
  const manager=path.join(root,'skill-manager');await fs.mkdir(manager);
  await fs.symlink(config,path.join(manager,'local'),process.platform==='win32'?'junction':'dir');
  await assert.rejects(writeLocalEnvironment(config,root,'office'),/不安全/);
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

test('local environment inventory persists without changing shared registrations',async t=>{
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-env-local-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'shared'),config=path.join(base,'config'),manager=path.join(root,'skill-manager');await fs.mkdir(manager,{recursive:true});
  const manifest=path.join(manager,'manifest.json'),original=JSON.stringify({version:2,sources:{},groups:{},environments:{wsl:{identity:{name:'wsl',platform:'linux'},targets:{},entries:{codex:{}}}}});await fs.writeFile(manifest,original);
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile),env:NodeJS.ProcessEnv={...process.env,SKILLMGR_CONFIG_HOME:config};delete env.SKM_ENV;
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--json'],{env})).stdout);
  assert.equal((await call(['envs'])).data.local,null);
  const preview=await call(['env-local','windows']);assert.equal(preview.status,'preview');
  assert.equal((await call(['envs'])).data.local,null);
  assert.equal((await call(['env-local','windows','--apply','--expect',preview.planId])).status,'applied');
  const info=(await call(['envs'])).data;assert.deepEqual(info.local,['windows']);assert.equal(info.environments[0].identity.name,'wsl');
  assert.equal(await fs.readFile(manifest,'utf8'),original);
  await assert.rejects(call(['env-use','wsl']));
  assert.equal(await fs.readFile(manifest,'utf8'),original);
  const both=await call(['env-local','windows,wsl']);await call(['env-local','windows,wsl','--apply','--expect',both.planId]);
  assert.deepEqual((await call(['envs'])).data.local,['windows','wsl']);assert.equal(await fs.readFile(manifest,'utf8'),original);
});

test('a marked platform permits a custom environment name on that platform',async t=>{
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-env-custom-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'shared'),config=path.join(base,'config');await fs.mkdir(root);
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile),env:NodeJS.ProcessEnv={...process.env,SKILLMGR_CONFIG_HOME:config};delete env.SKM_ENV;
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--json'],{env})).stdout);
  const platform=environmentIdentity().name,local=await call(['env-local',platform]);await call(['env-local',platform,'--apply','--expect',local.planId]);
  const selected=await call(['env-use','office']);assert.equal(selected.status,'preview');
  await call(['env-use','office','--apply','--expect',selected.planId]);
  const target=path.join(root,'target');await fs.mkdir(target);
  const preview=await call(['target','codex','--path',target]);assert.equal(preview.status,'preview');
  assert.equal((await call(['envs'])).data.active.name,'office');
});

test('a shared marker keeps platform default selections separate across processes',async t=>{
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-env-platforms-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'shared'),config=path.join(base,'config');await fs.mkdir(root);
  const moduleUrl=new URL('./environments.mjs',import.meta.url).href,exec=promisify(execFile),other=environmentIdentity().name==='wsl'?'windows':'wsl';
  const simulated=other==='wsl'?'linux':'win32';
  const script=`Object.defineProperty(process,'platform',{value:${JSON.stringify(simulated)}});process.env.WSL_DISTRO_NAME='test';const m=await import(${JSON.stringify(moduleUrl)});await m.writeLocalEnvironment(${JSON.stringify(config)},${JSON.stringify(root)},'other-office');`;
  await writeLocalEnvironment(config,root,'current-office');await exec(process.execPath,['--input-type=module','-e',script]);
  assert.equal(await readLocalEnvironment(config,root),'current-office');
  const marker=JSON.parse(await fs.readFile(path.join(root,'skill-manager','local','environments.json'),'utf8'));
  assert.equal(marker.selections[other],'other-office');assert.equal(marker.selections[environmentIdentity().name],'current-office');
});

test('concurrent local marker changes do not overwrite the successful selection',async t=>{
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-env-concurrent-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'shared'),config=path.join(base,'config');await fs.mkdir(root);
  await writeLocalEnvironment(config,root,'office');
  const results=await Promise.allSettled([writeLocalAvailability(root,['windows'],null),writeLocalAvailability(root,['windows','wsl'],null)]);
  assert.equal(results.filter(item=>item.status==='fulfilled').length,1);assert.equal(results.filter(item=>item.status==='rejected').length,1);
  const dir=path.join(root,'skill-manager','local'),marker=JSON.parse(await fs.readFile(path.join(dir,'environments.json'),'utf8'));
  assert.ok([JSON.stringify(['windows']),JSON.stringify(['windows','wsl'])].includes(JSON.stringify(marker.enabled)));
  assert.equal(await readLocalEnvironment(config,root),'office');assert.equal((await fs.readdir(dir)).some(name=>name==='.lock'||name.startsWith('.env-')),false);
});

test('retention keeps two newest, all references, and unidentified history',()=>{
  const group=(n:number)=>({directory:'demo-'+n,commit:String(n),baseline:null,skill:'demo',sequence:n});
  const doc={version:2 as const,sources:{},groups:{a:group(1),b:group(2),c:group(3),d:group(4),unknown:{directory:'unknown',commit:null,baseline:null}},environments:{windows:{identity:{name:'windows',host:'',platform:'win32' as const},targets:{},entries:{codex:{demo:{source:'x',ref:null,cli:null,baseline:null,sharedKey:'a',sharedDir:'demo-1'}}}}}};
  assert.deepEqual(expiredSharedVersions(doc,'demo'),[]);
  doc.environments.windows.entries.codex.demo.sharedKey='b';
  assert.deepEqual(expiredSharedVersions(doc,'demo'),[]);
  doc.groups.d.sequence=3;
  assert.deepEqual(expiredSharedVersions(doc,'demo'),[]);
});

test('retention waits until every bound platform advances two actual versions',()=>{
  const group=(n:number)=>({directory:'demo-'+n,commit:String(n),baseline:null,skill:'demo',sequence:n});
  const item=(key:string)=>({source:'x',ref:null,cli:null,baseline:null,mode:'shared' as const,sharedKey:key,sharedDir:'demo-'+({a:1,b:2,c:3,d:4}[key as 'a'|'b'|'c'|'d'])});
  const doc={version:2 as const,sources:{},groups:{a:group(1),b:group(2),c:group(3),d:group(4)},environments:{windows:{identity:{name:'windows',platform:'win32' as const},targets:{},entries:{codex:{demo:item('d')}}},wsl:{identity:{name:'wsl',platform:'linux' as const},targets:{},entries:{claude:{demo:item('b')}}}}};
  assert.deepEqual(expiredSharedVersions(doc,'demo'),[]);
  doc.environments.wsl.entries.claude.demo=item('c');
  assert.deepEqual(expiredSharedVersions(doc,'demo'),['a']);
  doc.environments.wsl.entries.claude.demo=item('d');
  assert.deepEqual(expiredSharedVersions(doc,'demo'),['b','a']);
  doc.environments.wsl.entries.claude.demo=item('missing');
  assert.deepEqual(expiredSharedVersions(doc,'demo'),[]);
});

test('maintenance reminders use calendar months and never rebind a stale platform',()=>{
  const item={source:'x',ref:null,cli:null,baseline:null};
  const doc={version:2 as const,sources:{},groups:{},environments:{windows:{identity:{name:'windows',platform:'win32' as const},targets:{},entries:{codex:{demo:item}}},wsl:{identity:{name:'wsl',platform:'linux' as const},targets:{},entries:{claude:{demo:structuredClone(item)}}}}};
  const prior=structuredClone(doc.environments.wsl.entries);
  observeSkillMaintenance(doc,['demo'],'windows','2026-01-31T12:00:00.000Z');
  assert.deepEqual(maintenanceReminders(doc,'2026-04-30T11:59:59.000Z'),[]);
  assert.deepEqual(maintenanceReminders(doc,'2026-04-30T12:00:00.000Z').map(item=>item.environment).sort(),['windows','wsl']);
  observeSkillMaintenance(doc,['demo'],'windows','2026-05-01T12:00:00.000Z');
  assert.deepEqual(maintenanceReminders(doc,'2026-05-01T12:00:00.000Z').map(item=>item.environment),['wsl']);
  assert.deepEqual(doc.environments.wsl.entries,prior);
});

test('maintenance records reject unsafe skill names',()=>{
  const doc:EnvironmentManifest={version:2,sources:{},groups:{},environments:{local:{identity:{name:'local',platform:process.platform},targets:{},entries:{codex:JSON.parse('{"__proto__":{"source":"x"}}')}}}};
  assert.throws(()=>observeSkillMaintenance(doc,['__proto__'],'local','2026-01-01T00:00:00.000Z'),/无效/);
  assert.equal(Object.hasOwn(Object.prototype,'observed'),false);
});

test('confirming a skill refreshes only current platform maintenance and reports stale peers',async t=>{
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-env-confirm-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'shared'),config=path.join(base,'config'),manager=path.join(root,'skill-manager');await fs.mkdir(manager,{recursive:true});
  const current=environmentIdentity(),other={name:current.name==='wsl'?'windows':'wsl',platform:process.platform==='win32'?'linux':'win32'};
  const item={source:'x',ref:null,cli:null,baseline:null},old='2020-01-01T00:00:00.000Z';
  const manifest=path.join(manager,'manifest.json'),original={version:2,sources:{},groups:{},environments:{[current.name]:{identity:current,targets:{},entries:{codex:{demo:item}},maintenance:{demo:{observed:old,maintained:old}}},[other.name]:{identity:other,targets:{},entries:{claude:{demo:item}},maintenance:{demo:{observed:old,maintained:old}}}}};await fs.writeFile(manifest,JSON.stringify(original));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile),env:NodeJS.ProcessEnv={...process.env,SKILLMGR_CONFIG_HOME:config};delete env.SKM_ENV;
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--json'],{env})).stdout);
  const preview=await call(['env-confirm','demo']);assert.equal(preview.status,'preview');
  assert.equal((await call(['env-confirm','demo','--apply','--expect',preview.planId])).status,'applied');
  const next=JSON.parse(await fs.readFile(manifest,'utf8'));
  assert.notEqual(next.environments[current.name].maintenance.demo.maintained,old);
  assert.deepEqual(next.environments[other.name],original.environments[other.name]);
  assert.deepEqual((await call(['envs'])).data.reminders.map((r:{environment:string})=>r.environment),[other.name]);
});

test('first environment observation records an initial time once without changing bindings',async t=>{
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-env-observe-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'shared'),config=path.join(base,'config'),manager=path.join(root,'skill-manager');await fs.mkdir(manager,{recursive:true});
  const current=environmentIdentity(),item={source:'x',ref:null,cli:null,baseline:null},manifest=path.join(manager,'manifest.json');
  const initial={version:2,sources:{},groups:{},environments:{[current.name]:{identity:current,targets:{},entries:{codex:{demo:item}}}}};await fs.writeFile(manifest,JSON.stringify(initial));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile),env:NodeJS.ProcessEnv={...process.env,SKILLMGR_CONFIG_HOME:config};delete env.SKM_ENV;
  const call=async()=>JSON.parse((await exec(process.execPath,[cli,'envs','--root',root,'--json'],{env})).stdout);
  await call();const seen=JSON.parse(await fs.readFile(manifest,'utf8'));assert.ok(seen.environments[current.name].maintenance.demo.observed);
  assert.equal(seen.environments[current.name].maintenance.demo.maintained,undefined);
  assert.deepEqual(seen.environments[current.name].entries,initial.environments[current.name].entries);
  seen.environments[current.name].maintenance.demo.observed='2020-01-01T00:00:00.000Z';await fs.writeFile(manifest,JSON.stringify(seen));
  const again=await call();assert.equal(again.data.reminders[0].skill,'demo');
  assert.equal(JSON.parse(await fs.readFile(manifest,'utf8')).environments[current.name].maintenance.demo.observed,'2020-01-01T00:00:00.000Z');
});

test('a successful update records maintenance without rebinding another platform',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-maint-update-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env','local','--json'])).stdout);
  const apply=async(args:string[])=>{const preview=await call(args);assert.equal(preview.status,'preview');return call([...args,'--apply','--expect',preview.planId]);};
  const target=path.join(root,'codex'),source=path.join(root,'source','demo');await fs.mkdir(target);await fs.mkdir(source,{recursive:true});
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test\n---\none\n');
  await apply(['target','codex','--path',target]);await apply(['install','demo','--source',source,'--agent','codex']);
  const file=path.join(root,'skill-manager','manifest.json'),doc=JSON.parse(await fs.readFile(file,'utf8'));
  assert.ok(doc.environments.local.maintenance.demo.maintained);
  const entry=structuredClone(doc.environments.local.entries.codex.demo);
  doc.environments.remote={identity:{name:'remote',platform:process.platform==='win32'?'linux':'win32'},targets:{},entries:{claude:{demo:entry}}};
  await fs.writeFile(file,JSON.stringify(doc));await fs.appendFile(path.join(source,'SKILL.md'),'two\n');
  await apply(['update','demo','--agent','codex']);
  const next=JSON.parse(await fs.readFile(file,'utf8'));
  assert.ok(next.environments.local.maintenance.demo.maintained);
  assert.ok(next.environments.remote.maintenance.demo.observed);
  assert.equal(next.environments.remote.maintenance.demo.maintained,undefined);
  assert.deepEqual(next.environments.remote.entries.claude.demo,entry);
});

test('successive updates retain versions needed by a slower platform and its link',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-platform-versions-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(platform:string,args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env',platform,'--json'])).stdout);
  const apply=async(platform:string,args:string[])=>{const preview=await call(platform,args);assert.equal(preview.status,'preview');return call(platform,[...args,'--apply','--expect',preview.planId]);};
  const one=path.join(root,'one'),two=path.join(root,'two'),source=path.join(root,'source','demo');await fs.mkdir(one);await fs.mkdir(two);await fs.mkdir(source,{recursive:true});
  const write=async(version:number)=>fs.writeFile(path.join(source,'SKILL.md'),`---\nname: demo\ndescription: test\n---\nversion ${version}\n`);
  await write(1);await apply('first',['target','codex','--path',one]);await apply('first',['install','demo','--source',source,'--agent','codex']);
  await apply('second',['target','claude','--path',two]);await apply('second',['install','demo','--source',source,'--agent','claude']);
  const foreignLink=path.join(two,'demo'),oldTarget=await fs.realpath(foreignLink),paths=[oldTarget];
  const foreignMiddle=path.join(root,'skill-manager','local','remote-platform','demo');await fs.mkdir(path.dirname(foreignMiddle),{recursive:true});await fs.symlink(oldTarget,foreignMiddle,process.platform==='win32'?'junction':'dir');await fs.unlink(foreignLink);await fs.symlink(foreignMiddle,foreignLink,process.platform==='win32'?'junction':'dir');
  for(const version of [2,3,4]){await write(version);await apply('first',['update','demo','--agent','codex']);paths.push(await fs.realpath(path.join(one,'demo')));}
  assert.equal(await fs.realpath(foreignLink),oldTarget);assert.match(await fs.readFile(path.join(foreignLink,'SKILL.md'),'utf8'),/version 1/);
  for(const item of paths)assert.ok((await fs.stat(item)).isDirectory());
});

test('same-agent registrations sharing a platform update together',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-same-agent-env-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(env:string,args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env',env,'--json'])).stdout);
  const apply=async(env:string,args:string[])=>{const preview=await call(env,args);assert.equal(preview.status,'preview');return call(env,[...args,'--apply','--expect',preview.planId]);};
  const one=path.join(root,'one'),two=path.join(root,'two'),source=path.join(root,'source','demo');await fs.mkdir(one);await fs.mkdir(two);await fs.mkdir(source,{recursive:true});
  const file=path.join(source,'SKILL.md');await fs.writeFile(file,'---\nname: demo\ndescription: test\n---\none\n');
  for(const [env,dest] of [['first',one],['second',two]]){await apply(env,['target','codex','--path',dest]);await apply(env,['install','demo','--source',source,'--agent','codex']);}
  await fs.appendFile(file,'two\n');await apply('first',['update','demo','--agent','codex']);
  assert.match(await fs.readFile(path.join(one,'demo','SKILL.md'),'utf8'),/two/);assert.match(await fs.readFile(path.join(two,'demo','SKILL.md'),'utf8'),/two/);
  await fs.appendFile(file,'three\n');await apply('second',['update','demo','--agent','codex']);
  assert.match(await fs.readFile(path.join(one,'demo','SKILL.md'),'utf8'),/three/);assert.match(await fs.readFile(path.join(two,'demo','SKILL.md'),'utf8'),/three/);
});

test('environments sharing a platform link keep all registrations in sync',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-shared-platform-env-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(env:string,args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env',env,'--json'])).stdout);
  const apply=async(env:string,args:string[])=>{const preview=await call(env,args);assert.equal(preview.status,'preview');return call(env,[...args,'--apply','--expect',preview.planId]);};
  const source=path.join(root,'source','demo');await fs.mkdir(source,{recursive:true});const file=path.join(source,'SKILL.md');await fs.writeFile(file,'---\nname: demo\ndescription: test\n---\none\n');
  for(const env of ['first','second']){const dest=path.join(root,env);await fs.mkdir(dest);await apply(env,['target','codex','--path',dest]);await apply(env,['install','demo','--source',source,'--agent','codex']);}
  await fs.appendFile(file,'two\n');await apply('first',['update','demo','--agent','codex']);
  for(const env of ['first','second'])assert.match(await fs.readFile(path.join(root,env,'demo','SKILL.md'),'utf8'),/two/);
  const manifest=JSON.parse(await fs.readFile(path.join(root,'skill-manager','manifest.json'),'utf8'));
  assert.equal(manifest.environments.first.entries.codex.demo.sharedKey,manifest.environments.second.entries.codex.demo.sharedKey);
  const rows=await call('second',['list']);assert.ok(rows.data.some((row:{name?:string;status:string})=>row.name==='demo' && row.status==='installed'));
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

test('system migration preserves maintenance history and rejects conflicting histories',()=>{
  const a={identity:{name:'old-a',platform:'win32' as const},targets:{},entries:{},maintenance:{demo:{observed:'2025-01-01T00:00:00.000Z'}}};
  const doc:EnvironmentManifest={version:2,sources:{},groups:{},environments:{a}};
  assert.deepEqual(migrateSystemEnvironments(doc).environments.windows.maintenance,a.maintenance);
  doc.environments.b={...structuredClone(a),identity:{name:'old-b',platform:'win32'},maintenance:{demo:{observed:'2025-02-01T00:00:00.000Z'}}};
  assert.throws(()=>migrateSystemEnvironments(doc),/维护记录.*冲突/);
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

test('declaring shared content local leaves other environments and unassigned references unchanged',async t=>{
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
  assert.deepEqual(view.details.affected.map((x:{environment:string;agent:string})=>`${x.environment}/${x.agent}`),['local/codex']);
  assert.equal(await fs.readFile(file,'utf8'),before);
  const pending=await fs.readFile(path.join(dest,'SKILL.md'),'utf8');await fs.appendFile(path.join(dest,'SKILL.md'),'changed after preview\n');
  await assert.rejects(call(['local','demo','--agent','codex','--apply','--expect',view.planId]));
  assert.equal(await fs.readFile(file,'utf8'),before);
  await fs.writeFile(path.join(dest,'SKILL.md'),pending);
  const fresh=await call(['local','demo','--agent','codex']);
  await call(['local','demo','--agent','codex','--apply','--expect',fresh.planId]);
  assert.notEqual(await fs.realpath(dest),canonical);assert.match(await fs.readFile(path.join(dest,'SKILL.md'),'utf8'),/user changes/);
  await fs.appendFile(path.join(dest,'SKILL.md'),'private change\n');assert.equal(await fs.readFile(path.join(canonical,'SKILL.md'),'utf8'),pending);
  const after=JSON.parse(await fs.readFile(file,'utf8'));
  assert.equal(after.environments.local.entries.codex.demo.source,null);assert.equal(after.environments.local.entries.codex.demo.historicalSource,source);
  assert.deepEqual(after.environments.remote.entries.claude.demo,entry);assert.deepEqual(after.unassigned.entries.dsh.demo,entry);
  assert.deepEqual(after.sources.demo,[source]);
  await fs.writeFile(path.join(dest,'SKILL.md'),original);
  const row=(await call(['list'])).data.find((x:{name:string})=>x.name==='demo');assert.equal(row.status,'local');
  await fs.appendFile(path.join(source,'SKILL.md'),'new remote\n');
  await apply(['bind','demo','--source',source,'--agent','codex','--replace-local']);
  assert.match(await fs.readFile(path.join(dest,'SKILL.md'),'utf8'),/new remote/);
  assert.equal(await fs.readFile(path.join(canonical,'SKILL.md'),'utf8'),pending);
  const rebound=JSON.parse(await fs.readFile(file,'utf8'));
  assert.deepEqual(rebound.environments.remote.entries.claude.demo,entry);assert.deepEqual(rebound.unassigned.entries.dsh.demo,entry);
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

test('binding a shared local skill forks the selected platform and preserves other bindings',async t=>{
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
  const legacy=JSON.parse(await fs.readFile(file,'utf8')),sharedLocal=structuredClone(legacy.environments.local.entries.codex.demo);
  legacy.environments.remote.entries.claude.demo=structuredClone(sharedLocal);legacy.unassigned.entries.dsh.demo=structuredClone(sharedLocal);
  delete legacy.sources.demo;
  await fs.writeFile(file,JSON.stringify(legacy));
  const dest=path.join(target,'demo'),oldStore=await fs.realpath(dest);await fs.appendFile(path.join(dest,'SKILL.md'),'local\n');await fs.appendFile(path.join(source,'SKILL.md'),'remote\n');
  const oldContent=await fs.readFile(path.join(oldStore,'SKILL.md'),'utf8');
  const {bindRemote}=await import('./skillmgr.mjs'),previousEnv=process.env.SKM_ENV;process.env.SKM_ENV='local';
  t.after(()=>{if(previousEnv===undefined)delete process.env.SKM_ENV;else process.env.SKM_ENV=previousEnv;});
  const beforeFailure=JSON.parse(await fs.readFile(file,'utf8'));
  await assert.rejects(bindRemote(root,'demo',source,['codex'],{apply:true,replaceLocal:true,log:()=>{},fetch:async()=>({dir:source,commit:null}),save:async(_r,value)=>{await fs.writeFile(file,JSON.stringify(value,null,2)+'\n');throw Error('injected fork failure');}}),/injected fork failure/);
  assert.equal(await fs.realpath(dest),oldStore);assert.equal(await fs.readFile(path.join(oldStore,'SKILL.md'),'utf8'),oldContent);
  assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')),beforeFailure);
  const args=['bind','demo','--source',source,'--agent','codex','--replace-local'];
  const preview=await call(args);assert.equal(preview.status,'preview');
  assert.deepEqual(preview.details.affected.map((x:{environment:string;agent:string})=>`${x.environment}/${x.agent}`),['local/codex']);
  await call([...args,'--apply','--expect',preview.planId]);
  assert.match(await fs.readFile(path.join(dest,'SKILL.md'),'utf8'),/remote/);assert.doesNotMatch(await fs.readFile(path.join(dest,'SKILL.md'),'utf8'),/local/);
  const after=JSON.parse(await fs.readFile(file,'utf8'));
  assert.equal(after.environments.local.entries.codex.demo.source,source);
  assert.deepEqual(after.environments.remote.entries.claude.demo,sharedLocal);assert.deepEqual(after.unassigned.entries.dsh.demo,sharedLocal);
  assert.notEqual(await fs.realpath(dest),oldStore);assert.equal(await fs.readFile(path.join(oldStore,'SKILL.md'),'utf8'),oldContent);
});

test('forking a shared group rejects inconsistent directory bindings without changing either skill',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-fork-corrupt-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[cli,...args,'--root',root,'--env','local','--json'])).stdout);
  const apply=async(args:string[])=>{const preview=await call(args);assert.equal(preview.status,'preview');return call([...args,'--apply','--expect',preview.planId]);};
  const a=path.join(root,'a'),b=path.join(root,'b'),source=path.join(root,'source','demo');await fs.mkdir(a);await fs.mkdir(b);await fs.mkdir(source,{recursive:true});
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: demo\ndescription: test\n---\noriginal\n');
  await apply(['target','codex','--path',a]);await apply(['target','claude','--path',b]);await apply(['install','demo','--source',source,'--agent','codex,claude']);
  const file=path.join(root,'skill-manager','manifest.json'),doc=JSON.parse(await fs.readFile(file,'utf8'));
  const store=path.join(root,'skill-manager','store'),wrong=path.join(store,'wrong-version');await fs.mkdir(wrong);await fs.writeFile(path.join(wrong,'SKILL.md'),'different content');
  await fs.unlink(path.join(b,'demo'));await fs.symlink(wrong,path.join(b,'demo'),process.platform==='win32'?'junction':'dir');
  doc.environments.local.entries.claude.demo.sharedDir='wrong-version';doc.environments.remote={identity:{name:'remote',platform:'linux'},targets:{},entries:{dsh:{demo:structuredClone(doc.environments.local.entries.codex.demo)}}};
  await fs.writeFile(file,JSON.stringify(doc));const before=await fs.readFile(file,'utf8');
  await assert.rejects(call(['local','demo','--agent','codex,claude']));
  assert.equal(await fs.readFile(file,'utf8'),before);assert.equal(await fs.readFile(path.join(wrong,'SKILL.md'),'utf8'),'different content');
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
  assert.match(await fs.readFile(path.join(b,'demo','SKILL.md'),'utf8'),/two/);
  assert.ok((await call('machine-wsl',['list'])).data.some((x:{name?:string;status:string})=>x.name==='demo' && x.status==='installed'));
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

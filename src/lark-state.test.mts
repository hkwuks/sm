import { test } from 'node:test';
import assert from 'node:assert/strict';

interface Evidence { version:string; official:string[]; managed:Array<{name:string; source:string; ref:string; commit:string; actual:string; upstream:string}>; commit:string }
import { planLarkState } from './lark-state.mjs';
const hash='a'.repeat(40);
const evidence=():Evidence=>({version:'1.0.101',official:['lark-meeting','lark-doc','lark-mail'],commit:hash,managed:[{name:'lark-doc',source:'larksuite/cli',ref:'v1.0.101',commit:hash,actual:'snapshot',upstream:'snapshot'}]});
const prior=():unknown=>({version:'1.0.78',layout:'separate',official_skills:['lark-doc'],updated_skills:['lark-doc'],added_official_skills:[],skipped_deleted_skills:[],updated_at:'2026-01-01T00:00:00Z'});
const plan=async(before:unknown, item:Evidence,updated:string[]=[]) => planLarkState({before,evidence:item,updated,now:'2026-12-14T00:00:00Z'});

test('repair records official catalogue without claiming uninstalled skills were updated',async()=>{
  const result=await plan(prior(),evidence());
  assert.equal(result.version,'1.0.101');
  assert.deepEqual(result.official_skills,['lark-doc','lark-mail','lark-meeting']);
  assert.deepEqual(result.updated_skills,[]);
  assert.deepEqual(result.added_official_skills,[]);
  assert.deepEqual(result.skipped_deleted_skills,[]);
  assert.equal(result.source_identity,'official');
});
test('only verified managed skills can be recorded as updated',async()=>{
  const result=await plan(prior(),evidence(),['lark-doc']);
  assert.deepEqual(result.updated_skills,['lark-doc']);
  await assert.rejects(plan(prior(),evidence(),['lark-mail']));
});
test('rejects different sources, versions, commits, modified content and unknown names',async()=>{
  for (const alter of [
    (v:Evidence)=>{v.managed[0].source='other/cli';},
    (v:Evidence)=>{v.managed[0].ref='v1.0.100';},
    (v:Evidence)=>{v.managed[0].commit='b'.repeat(40);},
    (v:Evidence)=>{v.managed[0].actual='modified';},
    (v:Evidence)=>{v.managed[0].name='unknown';},
    (v:Evidence)=>{v.managed=[];},
  ]) { const item=evidence();alter(item);await assert.rejects(plan(prior(),item)); }
});
test('rejects malformed or foreign previous states instead of overwriting them',async()=>{
  for (const state of [{version:1},{...prior() as object,official_skills:'bad'},{...prior() as object,source_identity:'foreign'},{...prior() as object,layout:'unknown'}]) await assert.rejects(plan(state,evidence()));
});
test('allows creating state only with verified evidence and rejects unsafe catalogue names',async()=>{
  assert.equal((await plan(null,evidence())).version,'1.0.101');
  const item=evidence();item.official.push('../escape');await assert.rejects(plan(null,item));
});

test('Lark state effect captures exact bytes, rejects stale writes and restores on rollback',async()=>{
  const fs=await import('node:fs/promises'), path=await import('node:path'), os=await import('node:os');
  const {captureLarkStateFile,writeLarkStateFile,restoreLarkStateFile}=await import('./lark-state.mjs');
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sm-lark-state-test-'));
  try {
    const file=path.join(dir,'skills-state.json'), original=Buffer.from('{"original":true}\n');
    await fs.writeFile(file,original);
    const captured=await captureLarkStateFile(file);
    await fs.writeFile(file,'{"independent":true}\n');
    await assert.rejects(writeLarkStateFile(captured,Buffer.from('{"new":true}\n')),/变化/);
    await fs.writeFile(file,original);
    const next=Buffer.from('{"new":true}\n');
    const written=await writeLarkStateFile(captured,next);
    assert.deepEqual(await fs.readFile(file),next);
    await restoreLarkStateFile(written);
    assert.deepEqual(await fs.readFile(file),original);
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});
test('Lark state effect refuses symlinks',async t=>{
  const fs=await import('node:fs/promises'), path=await import('node:path'), os=await import('node:os');
  const {captureLarkStateFile}=await import('./lark-state.mjs');
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sm-lark-state-test-'));
  try {
    const file=path.join(dir,'skills-state.json'),target=path.join(dir,'target');await fs.writeFile(target,'target');
    try {await fs.symlink(target,file,'file');} catch(error) {
      if(error instanceof Error && 'code' in error && error.code==='EPERM' && process.platform==='win32')return t.skip('Windows file symlink privilege unavailable');
      throw error;
    }
    await assert.rejects(captureLarkStateFile(file),/链接/);
  } finally {await fs.rm(dir,{recursive:true,force:true});}
});
test('Lark rollback does not overwrite a later external change',async()=>{
  const fs=await import('node:fs/promises'), path=await import('node:path'), os=await import('node:os');
  const {captureLarkStateFile,writeLarkStateFile,restoreLarkStateFile}=await import('./lark-state.mjs');
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sm-lark-state-test-'));
  try {
    const file=path.join(dir,'skills-state.json'),captured=await captureLarkStateFile(file);
    const written=await writeLarkStateFile(captured,Buffer.from('new'));
    await fs.writeFile(file,'external');
    await assert.rejects(restoreLarkStateFile(written),/变化/);
    assert.equal(await fs.readFile(file,'utf8'),'external');
  } finally {await fs.rm(dir,{recursive:true,force:true});}
});

test('an exact Lark state can be included in the deduplicated recovery backup',async()=>{
  const fs=await import('node:fs/promises'), path=await import('node:path'), os=await import('node:os');
  const {createBackup,exportBackup}=await import('./backups.mjs');
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'sm-lark-backup-test-'));
  try {
    const data=Buffer.from('{"version":"1.0.78"}\n');
    const backup=await createBackup(root,{version:1,entries:{}},[],'lark-state',[{name:'lark-state.json',bytes:data}]);
    const dest=path.join(root,'exported');
    await exportBackup(root,path.basename(backup),dest,{apply:true});
    assert.deepEqual(await fs.readFile(path.join(dest,'lark-state.json')),data);
    await assert.rejects(createBackup(root,{version:1,entries:{}},[],'lark-state',[{name:'../escape',bytes:data}]));
  } finally {await fs.rm(root,{recursive:true,force:true});}
});

test('missing Lark config directories are created only on apply and removed on rollback',async()=>{
  const fs=await import('node:fs/promises'),path=await import('node:path'),os=await import('node:os');
  const {captureLarkStateFile,writeLarkStateFile,restoreLarkStateFile}=await import('./lark-state.mjs');
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-lark-absent-test-'));
  try {
    const config=path.join(base,'missing','.lark-cli'),file=path.join(config,'skills-state.json');
    const captured=await captureLarkStateFile(file);
    assert.equal(captured.bytes,null);assert.equal(await fs.stat(config).then(()=>true,()=>false),false);
    const written=await writeLarkStateFile(captured,Buffer.from('{"version":"1.0.0"}\n'));
    assert.equal(await fs.readFile(file,'utf8'),'{"version":"1.0.0"}\n');
    await restoreLarkStateFile(written);
    assert.equal(await fs.stat(path.join(base,'missing')).then(()=>true,()=>false),false);
  } finally {await fs.rm(base,{recursive:true,force:true});}
});

test('rollback preserves files another process added to a newly created config ancestor',async()=>{
  const fs=await import('node:fs/promises'),path=await import('node:path'),os=await import('node:os');
  const {captureLarkStateFile,writeLarkStateFile,restoreLarkStateFile}=await import('./lark-state.mjs');
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-lark-preserve-test-'));
  try {
    const ancestor=path.join(base,'missing'),file=path.join(ancestor,'.lark-cli','skills-state.json');
    const written=await writeLarkStateFile(await captureLarkStateFile(file),Buffer.from('new'));
    await fs.writeFile(path.join(ancestor,'other-file'),'independent');
    await assert.rejects(restoreLarkStateFile(written));
    assert.equal(await fs.readFile(path.join(ancestor,'other-file'),'utf8'),'independent');
    assert.equal(await fs.stat(file).then(()=>true,()=>false),false);
  } finally {await fs.rm(base,{recursive:true,force:true});}
});

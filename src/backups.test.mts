import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createBackup, listBackups, exportBackup, compactBackups, removeBackup, garbageCollectBackups, markVersionBackupComplete, stageVersionBackups, planVersionBackups, protectedBackupTargets, inspectLegacyBackupMigration } from './backups.mjs';

async function fixture(t:TestContext) {
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-backup-test-'));
  t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'root');await fs.mkdir(root);
  return {base,root,store:path.join(root,'skill-manager','backup-objects')};
}
const manifest={version:1 as const,entries:{}};

test('legacy migration inspection verifies shared objects without changing existing backups',async t=>{
  const {base,root,store}=await fixture(t),source=path.join(base,'source');
  await fs.mkdir(source);await fs.writeFile(path.join(source,'SKILL.md'),'shared bytes');
  const one=await createBackup(root,manifest,[source],'one');
  const two=await createBackup(root,manifest,[source],'two');
  const before=(await fs.readdir(store)).sort();
  const plan=await inspectLegacyBackupMigration(root);
  assert.equal(plan.records.length,2);
  assert.ok(plan.sharedObjects>0);
  assert.deepEqual((await fs.readdir(store)).sort(),before);
  assert.ok(await fs.stat(one));assert.ok(await fs.stat(two));
  await fs.writeFile(path.join(one,'user-note.txt'),'preserve');
  const changed=await inspectLegacyBackupMigration(root);
  assert.notEqual(changed.records.find(x=>x.name===path.basename(one))?.fingerprint,plan.records.find(x=>x.name===path.basename(one))?.fingerprint);
  const index=JSON.parse(await fs.readFile(path.join(one,'backup-index.json'),'utf8'));
  const item=index.files.find((x:{path:string})=>x.path==='item-1/SKILL.md');
  await fs.writeFile(path.join(store,item.hash+'.gz'),'corrupt');
  await assert.rejects(inspectLegacyBackupMigration(root));
  assert.ok(await fs.stat(one));assert.ok(await fs.stat(two));
});

test('migration identifies a reusable store version only while its contents match',async t=>{
  const {root}=await fixture(t),dir=path.join(root,'skill-manager','store','demo-v1'),key='a'.repeat(64);
  await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'SKILL.md'),'version one');
  const data={version:1 as const,entries:{},groups:{[key]:{directory:'demo-v1',skill:'demo',commit:null,baseline:null}}};
  await createBackup(root,data,[dir],'update-demo',[{name:'skill-versions.json',bytes:Buffer.from(JSON.stringify([key]))}]);
  const before=await inspectLegacyBackupMigration(root);
  assert.deepEqual(before.records[0].reusableVersions,[{key,directory:'demo-v1',item:'item-1'}]);
  await fs.writeFile(path.join(dir,'SKILL.md'),'local edit');
  const after=await inspectLegacyBackupMigration(root);
  assert.deepEqual(after.records[0].reusableVersions,[]);
});

test('new backup contents and records are held in store without a compressed object directory',async t=>{
  const {base,root}=await fixture(t),source=path.join(base,'source');
  await fs.mkdir(source);await fs.writeFile(path.join(source,'SKILL.md'),'retained skill');
  const backup=await createBackup(root,manifest,[source],'update-demo');
  const store=path.join(root,'skill-manager','store');
  assert.ok(path.relative(store,backup) && !path.relative(store,backup).startsWith('..'));
  await assert.rejects(fs.stat(path.join(root,'skill-manager','backup-objects')),{code:'ENOENT'});
  await assert.rejects(fs.stat(path.join(root,'skill-manager','backups')),{code:'ENOENT'});
  const out=path.join(base,'export');await exportBackup(root,path.basename(backup),out,{apply:true});
  assert.equal(await fs.readFile(path.join(out,'item-1','SKILL.md'),'utf8'),'retained skill');
});

test('version backup cleanup preserves referenced, failed and unclassified backups',async t=>{
  const {root,store}=await fixture(t),old='a'.repeat(64),live='b'.repeat(64);
  const make=async(keys:string[])=>createBackup(root,manifest,[],'version',[{name:'skill-versions.json',bytes:Buffer.from(JSON.stringify(keys))}]);
  const expired=await make([old]),shared=await make([old,live]),failed=await make([old]),extra=await make([old]),unknown=await createBackup(root,manifest,[],'unknown');
  const preexisting=path.join(store,'e'.repeat(64)+'.gz');await fs.writeFile(preexisting,'existing orphan');
  await markVersionBackupComplete(root,expired);await markVersionBackupComplete(root,shared);
  await markVersionBackupComplete(root,extra);await fs.writeFile(path.join(extra,'user-note.txt'),'keep');
  const plan=await planVersionBackups(root,new Set([live]));
  assert.deepEqual(plan.map(item=>item.name),[path.basename(expired)]);
  const staged=await stageVersionBackups(root,new Set([live]),plan);
  await staged.rollback();
  assert.ok((await listBackups(root)).some(row=>row.name===path.basename(expired)));
  const committed=await stageVersionBackups(root,new Set([live]),plan);
  await committed.commit();
  const remaining=new Set((await listBackups(root)).map(row=>row.name));
  assert.equal(remaining.has(path.basename(expired)),false);
  for(const kept of [shared,failed,extra,unknown])assert.equal(remaining.has(path.basename(kept)),true);
  assert.equal(await fs.readFile(path.join(extra,'user-note.txt'),'utf8'),'keep');
  assert.equal(await fs.readFile(preexisting,'utf8'),'existing orphan');
  await exportBackup(root,path.basename(shared),path.join(root,'restore'),{apply:true});
});

test('unclassified manifest-only backups protect their recorded versions',async t=>{
  const {root}=await fixture(t);
  await createBackup(root,{version:1,entries:{},groups:{key:{directory:'demo-v1',commit:null,baseline:null}}},[],'legacy-manifest');
  assert.deepEqual(await protectedBackupTargets(root),['demo-v1']);
});

test('unicode paths are preserved by backup and export', async t=>{
  const {base,root}=await fixture(t), source=path.join(base,'中文源目录');
  const child=path.join(source,'技能文件夹'); await fs.mkdir(child,{recursive:true});
  await fs.writeFile(path.join(child,'说明.md'),'skill content');
  const original=await fs.stat(path.join(child,'说明.md'));
  const backup=await createBackup(root,manifest,[source],'unicode');
  const out=path.join(base,'中文导出目录'); await exportBackup(root,path.basename(backup),out,{apply:true});
  const restored=path.join(out,'item-1','技能文件夹','说明.md');
  assert.equal(await fs.readFile(restored,'utf8'),'skill content');
  if(process.platform==='win32') assert.ok(Math.abs((await fs.stat(restored)).birthtimeMs-original.birthtimeMs)<2);
});

test('unicode paths do not hide Windows alternate streams', {skip:process.platform!=='win32'}, async t=>{
  const {base,root}=await fixture(t),source=path.join(base,'中文附加流');
  await fs.mkdir(source);const file=path.join(source,'说明.txt');await fs.writeFile(file,'body');
  await fs.writeFile(file+':Zone.Identifier','[ZoneTransfer]\r\nZoneId=3\r\n');
  await assert.rejects(createBackup(root,manifest,[source],'unicode-stream'),/附加数据流/);
  assert.equal(await fs.readFile(file+':Zone.Identifier','utf8'),'[ZoneTransfer]\r\nZoneId=3\r\n');
});

test('identical content is deduplicated, independently restorable, and corrupted objects are rejected',async t=>{
  const {base,root,store}=await fixture(t),source=path.join(base,'source');
  await fs.mkdir(source);await fs.mkdir(path.join(source,'empty'));await fs.writeFile(path.join(source,'SKILL.md'),'original skill');
  const first=await createBackup(root,manifest,[source],'one');
  const objectsBefore=await fs.readdir(store);
  const second=await createBackup(root,manifest,[source],'two');
  assert.deepEqual(await fs.readdir(store),objectsBefore);
  await fs.writeFile(path.join(source,'SKILL.md'),'modified live file');
  const rows=await listBackups(root);assert.equal(rows.length,2);assert.ok(rows.every(x=>x.format==='deduplicated'));
  await removeBackup(root,path.basename(first),{apply:true});
  const out=path.join(base,'export');await exportBackup(root,path.basename(second),out,{apply:true});
  assert.equal(await fs.readFile(path.join(out,'item-1','SKILL.md'),'utf8'),'original skill');
  assert.ok((await fs.stat(path.join(out,'item-1','empty'))).isDirectory());
  const index=JSON.parse(await fs.readFile(path.join(second,'backup-index.json'),'utf8'));
  const skill=index.files.find((x:{path:string})=>x.path==='item-1/SKILL.md');
  await fs.writeFile(path.join(store,skill.hash+'.gz'),'corrupted');
  await assert.rejects(exportBackup(root,path.basename(second),path.join(base,'corrupt-export'),{apply:true}));
  await assert.rejects(fs.lstat(path.join(base,'corrupt-export')),{code:'ENOENT'});
});

test('legacy compaction preserves every file and independent restore, and GC only removes unreferenced objects',async t=>{
  const {base,root,store}=await fixture(t),parent=path.join(root,'skill-manager','backups');
  for(const name of ['old-one','old-two']){
    const dir=path.join(parent,name);await fs.mkdir(path.join(dir,'item-1','empty'),{recursive:true});
    await fs.writeFile(path.join(dir,'item-1','SKILL.md'),'same content');
    await fs.utimes(path.join(dir,'item-1','SKILL.md'),1600000000,1600000000);
    await fs.writeFile(path.join(dir,'manifest.json'),'manifest '+name);
    await fs.writeFile(path.join(dir,'paths.json'),'[]');
  }
  const originalBirthtime=(await fs.stat(path.join(parent,'old-two','item-1','SKILL.md'))).birthtimeMs;
  const preview=await compactBackups(root,{apply:false});assert.equal(preview.backups,2);assert.ok(preview.uniqueBytes<preview.bytes);
  assert.equal((await listBackups(root))[0].format,'legacy');
  await compactBackups(root,{apply:true});assert.ok((await listBackups(root)).every(x=>x.format==='deduplicated'));
  const out=path.join(base,'old-export');await exportBackup(root,'old-two',out,{apply:true});
  assert.equal(await fs.readFile(path.join(out,'item-1','SKILL.md'),'utf8'),'same content');
  assert.ok(Math.abs((await fs.stat(path.join(out,'item-1','SKILL.md'))).mtimeMs-1600000000000)<2);
  if(process.platform==='win32')assert.ok(Math.abs((await fs.stat(path.join(out,'item-1','SKILL.md'))).birthtimeMs-originalBirthtime)<2);
  assert.equal(await fs.readFile(path.join(out,'manifest.json'),'utf8'),'manifest old-two');
  assert.ok((await fs.stat(path.join(out,'item-1','empty'))).isDirectory());
  const before=await fs.readdir(store);await removeBackup(root,'old-one',{apply:true});
  const gc=await garbageCollectBackups(root,{apply:false});assert.ok(gc.objects>0);assert.deepEqual(await fs.readdir(store),before);
  await garbageCollectBackups(root,{apply:true});assert.ok((await fs.readdir(store)).length<before.length);
  const again=path.join(base,'again');await exportBackup(root,'old-two',again,{apply:true});
  assert.equal(await fs.readFile(path.join(again,'item-1','SKILL.md'),'utf8'),'same content');
  await assert.rejects(exportBackup(root,'old-two',again,{apply:true}),/已存在/);
});

test('unsafe backup paths and incomplete operations stop export and garbage collection',async t=>{
  const {base,root,store}=await fixture(t),source=path.join(base,'source');await fs.mkdir(source);await fs.writeFile(path.join(source,'SKILL.md'),'x');
  const backup=await createBackup(root,manifest,[source],'one');
  const indexPath=path.join(backup,'backup-index.json'),index=JSON.parse(await fs.readFile(indexPath,'utf8'));
  index.files[0].path='../escape';await fs.writeFile(indexPath,JSON.stringify(index));
  await assert.rejects(exportBackup(root,path.basename(backup),path.join(base,'out'),{apply:true}),/无效的备份内部路径/);
  await assert.rejects(garbageCollectBackups(root,{apply:true}),/无效的备份内部路径/);
  assert.ok((await fs.readdir(store)).length>0);
});

test('exports cannot be written inside backup storage',async t=>{
  const {base,root}=await fixture(t),source=path.join(base,'source');await fs.mkdir(source);await fs.writeFile(path.join(source,'SKILL.md'),'x');
  const backup=await createBackup(root,manifest,[source],'one');
  await assert.rejects(exportBackup(root,path.basename(backup),path.join(root,'skill-manager','backups','nested'),{apply:true}),/不能位于备份存储内部/);
  await assert.rejects(exportBackup(root,path.basename(backup),path.join(root,'skill-manager','backup-objects','nested'),{apply:true}),/不能位于备份存储内部/);
});



test('backup CLI refuses stale previews and exports a compacted legacy backup',async t=>{
  const {base,root}=await fixture(t),backup=path.join(root,'skill-manager','backups','legacy');
  await fs.mkdir(backup,{recursive:true});await fs.writeFile(path.join(backup,'data.txt'),'before');
  const exe=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)), exec=promisify(execFile);
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[exe,...args,'--root',root,'--json'])).stdout);
  const first=await call(['backup-compact']);assert.equal(first.status,'preview');
  await fs.writeFile(path.join(backup,'data.txt'),'after');
  await assert.rejects(call(['backup-compact','--apply','--expect',first.planId]));
  assert.equal(await fs.readFile(path.join(backup,'data.txt'),'utf8'),'after');
  const fresh=await call(['backup-compact']);assert.equal(fresh.status,'preview');
  const applied=await call(['backup-compact','--apply','--expect',fresh.planId]);assert.equal(applied.status,'applied');
  const target=path.join(base,'exported'),view=await call(['backup-export','legacy','--path',target]);assert.equal(view.status,'preview');
  await call(['backup-export','legacy','--path',target,'--apply','--expect',view.planId]);
  assert.equal(await fs.readFile(path.join(target,'data.txt'),'utf8'),'after');
  await assert.rejects(call(['backup-compact','--path',target]));
});


test('NTFS alternate streams are retained by skipping legacy backups and rejecting lossy new backups', {skip:process.platform!=='win32'}, async t=>{
  const {base,root}=await fixture(t),parent=path.join(root,'skill-manager','backups');
  const special=path.join(parent,'with-stream'),normal=path.join(parent,'normal');
  await fs.mkdir(special,{recursive:true});await fs.mkdir(normal,{recursive:true});
  const file=path.join(special,'file');await fs.writeFile(file,'body');await fs.writeFile(file+':Zone.Identifier','[ZoneTransfer]\r\nZoneId=3\r\n');
  await fs.writeFile(path.join(normal,'file'),'body');
  const view=await compactBackups(root,{apply:false});
  assert.equal(view.backups,1);assert.deepEqual(view.skipped.map(x=>x.name),['with-stream']);
  await compactBackups(root,{apply:true});
  assert.equal(await fs.readFile(file+':Zone.Identifier','utf8'),'[ZoneTransfer]\r\nZoneId=3\r\n');
  assert.equal((await listBackups(root)).find(x=>x.name==='normal')?.format,'deduplicated');
  await assert.rejects(createBackup(root,manifest,[special],'unsafe'),/附加数据流/);
  await assert.rejects(exportBackup(root,'with-stream',path.join(base,'out'),{apply:true}),/附加数据流/);
});

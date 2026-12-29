import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import {writeFileSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import type {Manifest} from './types.mjs';
import { createBackup, listBackups, backupExists, exportBackup, removeBackup, garbageCollectBackups, markVersionBackupComplete, stageVersionBackups, planVersionBackups, protectedBackupTargets, inspectLegacyBackupMigration, migrateVerifiedBackups } from './backups.mjs';

async function fixture(t:TestContext) {
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'sm-backup-test-'));
  t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const root=path.join(base,'root');await fs.mkdir(root);
  return {base,root,store:path.join(root,'skill-manager','backup-objects')};
}
const manifest={version:1 as const,entries:{}};

// Produce the prior on-disk format for migration tests without shipping a legacy writer.
async function legacyFixture(root:string,data:Manifest,paths:string[],label:string,extras:Array<{name:string;bytes:Buffer}>=[]) {
  const parent=path.join(root,'skill-manager','backups'),objects=path.join(root,'skill-manager','backup-objects');
  await fs.mkdir(parent,{recursive:true});await fs.mkdir(objects,{recursive:true});
  const dir=path.join(parent,label+'-'+randomUUID());await fs.mkdir(dir);
  const now=Date.now(),dirs:Array<{path:string;mode:number;mtimeMs:number;birthtimeMs:number}>=[],files:Array<{path:string;hash:string;size:number;mode:number;mtimeMs:number;birthtimeMs:number}>=[];
  async function add(name:string,bytes:Buffer,mode=0o600,mtimeMs=now,birthtimeMs=now) {
    const digest=createHash('sha256').update(bytes).digest('hex');files.push({path:name,hash:digest,size:bytes.length,mode,mtimeMs,birthtimeMs});
    try {await fs.writeFile(path.join(objects,digest+'.gz'),gzipSync(bytes),{flag:'wx'});}catch(error){if(!(error instanceof Error && 'code' in error && error.code==='EEXIST'))throw error;}
  }
  async function walk(actual:string,relative:string) {
    const stat=await fs.lstat(actual);dirs.push({path:relative,mode:stat.mode&0o777,mtimeMs:stat.mtimeMs,birthtimeMs:stat.birthtimeMs});
    for(const child of await fs.readdir(actual,{withFileTypes:true})) {
      const file=path.join(actual,child.name),name=relative+'/'+child.name,info=await fs.lstat(file);
      if(info.isDirectory())await walk(file,name);
      else if(info.isFile())await add(name,await fs.readFile(file),info.mode&0o777,info.mtimeMs,info.birthtimeMs);
      else throw Error('unsupported fixture');
    }
  }
  const records:Array<{path:string;kind:string;target?:string;copy?:string}>=[];
  await add('manifest.json',Buffer.from(JSON.stringify(data,null,2)+'\n'));
  for(const extra of extras)await add(extra.name,extra.bytes);
  for(const original of paths) {
    const stat=await fs.lstat(original);
    if(stat.isSymbolicLink()){records.push({path:original,kind:'link',target:await fs.readlink(original)});continue;}
    const copy='item-'+(records.length+1);await walk(original,copy);records.push({path:original,kind:'directory',copy});
  }
  await add('paths.json',Buffer.from(JSON.stringify(records,null,2)+'\n'));
  dirs.sort((a,b)=>a.path.localeCompare(b.path));files.sort((a,b)=>a.path.localeCompare(b.path));
  await fs.writeFile(path.join(dir,'backup-index.json'),JSON.stringify({format:'sm-backup',version:1,rootMode:0o700,rootMtimeMs:now,rootBirthtimeMs:now,dirs,files},null,2)+'\n');
  return dir;
}

test('legacy migration inspection verifies shared objects without changing existing backups',async t=>{
  const {base,root,store}=await fixture(t),source=path.join(base,'source');
  await fs.mkdir(source);await fs.writeFile(path.join(source,'SKILL.md'),'shared bytes');
  const one=await legacyFixture(root,manifest,[source],'one');
  const two=await legacyFixture(root,manifest,[source],'two');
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

test('migration converts link-only backups into plain information without losing shared data',async t=>{
  const {base,root}=await fixture(t),target=path.join(base,'skill'),link=path.join(base,'link');
  await fs.mkdir(target);await fs.writeFile(path.join(target,'SKILL.md'),'skill');
  await fs.symlink(target,link,process.platform==='win32'?'junction':'dir');
  const first=await legacyFixture(root,manifest,[link],'update-demo');
  const second=await legacyFixture(root,manifest,[link],'update-demo');
  await markVersionBackupComplete(root,first);
  const view=await migrateVerifiedBackups(root,{apply:false});assert.equal(view.migrated.length,2);
  assert.ok(await fs.stat(path.join(first,'backup-index.json')));
  await migrateVerifiedBackups(root,{apply:true});
  await assert.rejects(fs.stat(path.join(first,'backup-index.json')),{code:'ENOENT'});
  assert.equal(await backupExists(root,path.basename(first)),true);
  const catalog=JSON.parse(await fs.readFile(path.join(root,'skill-manager','backups','backup-info.json'),'utf8'));
  assert.equal(catalog.records[path.basename(first)].committed,true);
  const info=JSON.parse(Buffer.from(catalog.records[path.basename(first)].files['paths.json'],'base64').toString('utf8'));
  assert.equal(info[0].kind,'link');
  assert.ok((await listBackups(root)).every(row=>row.format==='catalog'));
  const out=path.join(base,'restore');await exportBackup(root,path.basename(second),out,{apply:true});
  assert.equal(JSON.parse(await fs.readFile(path.join(out,'paths.json'),'utf8'))[0].kind,'link');
  assert.equal((await fs.readdir(path.join(root,'skill-manager','backup-objects'))).length,0);
});

test('migration keeps compressed objects still used by a non-migrated backup',async t=>{
  const {base,root}=await fixture(t),target=path.join(base,'skill'),link=path.join(base,'link');
  await fs.mkdir(target);await fs.writeFile(path.join(target,'SKILL.md'),'skill');
  await fs.symlink(target,link,process.platform==='win32'?'junction':'dir');
  await legacyFixture(root,manifest,[link],'update-link');
  const pending=await legacyFixture(root,manifest,[target],'update-copy');
  const result=await migrateVerifiedBackups(root,{apply:true});assert.equal(result.migrated.length,1);
  const out=path.join(base,'restore-copy');await exportBackup(root,path.basename(pending),out,{apply:true});
  assert.equal(await fs.readFile(path.join(out,'item-1','SKILL.md'),'utf8'),'skill');
});

test('migration preserves original backup when extra information conflicts',async t=>{
  const {base,root,store}=await fixture(t),target=path.join(base,'skill'),link=path.join(base,'link');
  await fs.mkdir(target);await fs.symlink(target,link,process.platform==='win32'?'junction':'dir');
  const backup=await legacyFixture(root,manifest,[link],'update-demo');
  await fs.writeFile(path.join(backup,'manifest.json'),'user content');
  const before=(await fs.readdir(store)).sort();
  await assert.rejects(migrateVerifiedBackups(root,{apply:true}),/名称冲突/);
  assert.equal(await fs.readFile(path.join(backup,'manifest.json'),'utf8'),'user content');
  assert.ok((await fs.stat(path.join(backup,'backup-index.json'))).isFile());
  assert.deepEqual((await fs.readdir(store)).sort(),before);
});

test('migration refuses stale preview without deleting the original',async t=>{
  const {base,root}=await fixture(t),target=path.join(base,'skill'),link=path.join(base,'link');
  await fs.mkdir(target);await fs.symlink(target,link,process.platform==='win32'?'junction':'dir');
  const backup=await legacyFixture(root,manifest,[link],'update-demo');
  await assert.rejects(migrateVerifiedBackups(root,{apply:true,review:()=>writeFileSync(path.join(backup,'new-note'),'preserve')}),/预览后发生变化/);
  assert.equal(await fs.readFile(path.join(backup,'new-note'),'utf8'),'preserve');
  assert.ok((await fs.stat(path.join(backup,'backup-index.json'))).isFile());
});

test('migration reuses an identical stored skill version and preserves export',async t=>{
  const {base,root}=await fixture(t),dir=path.join(root,'skill-manager','store','demo-v1'),key='c'.repeat(64);
  await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'SKILL.md'),'original skill');
  const data={version:1 as const,entries:{},groups:{[key]:{directory:'demo-v1',skill:'demo',commit:null,baseline:null}}};
  const backup=await legacyFixture(root,data,[dir],'update-demo',[{name:'skill-versions.json',bytes:Buffer.from(JSON.stringify([key]))}]);
  const result=await migrateVerifiedBackups(root,{apply:true});assert.deepEqual(result.migrated,[path.basename(backup)]);
  assert.ok((await protectedBackupTargets(root)).includes('demo-v1'));
  await assert.rejects(fs.stat(path.join(backup,'item-1')),{code:'ENOENT'});
  const output=path.join(base,'store-restore');await exportBackup(root,path.basename(backup),output,{apply:true});
  assert.equal(await fs.readFile(path.join(output,'item-1','SKILL.md'),'utf8'),'original skill');
  await fs.writeFile(path.join(dir,'SKILL.md'),'changed');
  await assert.rejects(exportBackup(root,path.basename(backup),path.join(base,'unsafe-restore'),{apply:true}));
});

test('migration preserves a unique old skill version in store without replacing local edits',async t=>{
  const {base,root}=await fixture(t),dir=path.join(root,'skill-manager','store','demo-v1'),key='d'.repeat(64);
  await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'SKILL.md'),'old skill');
  const data={version:1 as const,entries:{},groups:{[key]:{directory:'demo-v1',skill:'demo',commit:null,baseline:null}}};
  const backup=await legacyFixture(root,data,[dir],'update-demo',[{name:'skill-versions.json',bytes:Buffer.from(JSON.stringify([key]))}]);
  await fs.writeFile(path.join(dir,'SKILL.md'),'local edit');
  const result=await migrateVerifiedBackups(root,{apply:true});assert.deepEqual(result.migrated,[path.basename(backup)]);
  assert.equal(await fs.readFile(path.join(dir,'SKILL.md'),'utf8'),'local edit');
  const out=path.join(base,'restore-old');await exportBackup(root,path.basename(backup),out,{apply:true});
  assert.equal(await fs.readFile(path.join(out,'item-1','SKILL.md'),'utf8'),'old skill');
});

test('migration restores unique versions for multiple skills in one transaction',async t=>{
  const {base,root}=await fixture(t),store=path.join(root,'skill-manager','store');
  const one=path.join(store,'alpha-v1'),two=path.join(store,'beta-v1'),a='a'.repeat(64),b='b'.repeat(64);
  await fs.mkdir(one,{recursive:true});await fs.mkdir(two,{recursive:true});
  await fs.writeFile(path.join(one,'SKILL.md'),'old alpha');await fs.writeFile(path.join(two,'SKILL.md'),'old beta');
  const data={version:1 as const,entries:{},groups:{[a]:{directory:'alpha-v1',skill:'alpha',commit:null,baseline:null},[b]:{directory:'beta-v1',skill:'beta',commit:null,baseline:null}}};
  const backup=await legacyFixture(root,data,[one,two],'sync-cli-demo',[{name:'skill-versions.json',bytes:Buffer.from(JSON.stringify([a,b]))}]);
  await fs.writeFile(path.join(one,'SKILL.md'),'modified alpha');await fs.writeFile(path.join(two,'SKILL.md'),'modified beta');
  const result=await migrateVerifiedBackups(root,{apply:true});assert.deepEqual(result.migrated,[path.basename(backup)]);
  const out=path.join(base,'restored-multi');await exportBackup(root,path.basename(backup),out,{apply:true});
  assert.equal(await fs.readFile(path.join(out,'item-1','SKILL.md'),'utf8'),'old alpha');
  assert.equal(await fs.readFile(path.join(out,'item-2','SKILL.md'),'utf8'),'old beta');
  assert.equal(await fs.readFile(path.join(one,'SKILL.md'),'utf8'),'modified alpha');
  assert.equal(await fs.readFile(path.join(two,'SKILL.md'),'utf8'),'modified beta');
});

test('committed migrated backup information expires with its associated version',async t=>{
  const {root}=await fixture(t),dir=path.join(root,'skill-manager','store','demo-v1'),key='f'.repeat(64);
  await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'SKILL.md'),'old skill');
  const data={version:1 as const,entries:{},groups:{[key]:{directory:'demo-v1',skill:'demo',commit:null,baseline:null}}};
  const backup=await legacyFixture(root,data,[dir],'update-demo',[{name:'skill-versions.json',bytes:Buffer.from(JSON.stringify([key]))}]);
  await markVersionBackupComplete(root,backup);await migrateVerifiedBackups(root,{apply:true});
  assert.deepEqual(await protectedBackupTargets(root),[]);
  const planned=await planVersionBackups(root,new Set());
  assert.ok(planned.some(item=>item.name===path.basename(backup)));
  const staged=await stageVersionBackups(root,new Set(),planned);await staged.rollback();
  assert.equal(await backupExists(root,path.basename(backup)),true);
  const again=await stageVersionBackups(root,new Set(),planned);await again.commit();
  assert.equal(await backupExists(root,path.basename(backup)),false);
  assert.equal(await fs.readFile(path.join(dir,'SKILL.md'),'utf8'),'old skill');
});

test('migration refuses changed store versions after preview and keeps the compressed source',async t=>{
  const {root}=await fixture(t),dir=path.join(root,'skill-manager','store','demo-v1'),key='e'.repeat(64);
  await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'SKILL.md'),'old skill');
  const data={version:1 as const,entries:{},groups:{[key]:{directory:'demo-v1',skill:'demo',commit:null,baseline:null}}};
  const backup=await legacyFixture(root,data,[dir],'update-demo',[{name:'skill-versions.json',bytes:Buffer.from(JSON.stringify([key]))}]);
  await assert.rejects(migrateVerifiedBackups(root,{apply:true,review:()=>writeFileSync(path.join(dir,'SKILL.md'),'changed')}),/store 版本在迁移期间变化/);
  assert.equal(await fs.readFile(path.join(dir,'SKILL.md'),'utf8'),'changed');
  assert.ok((await fs.stat(path.join(backup,'backup-index.json'))).isFile());
});

test('backup migration CLI previews and applies the exact verified migration',async t=>{
  const {base,root}=await fixture(t),target=path.join(base,'skill'),link=path.join(base,'link');
  await fs.mkdir(target);await fs.symlink(target,link,process.platform==='win32'?'junction':'dir');
  const backup=await legacyFixture(root,manifest,[link],'update-demo');
  const exe=fileURLToPath(new URL('./skillmgr.mjs',import.meta.url)),exec=promisify(execFile);
  const call=async(args:string[])=>JSON.parse((await exec(process.execPath,[exe,'backup-migrate','--root',root,'--json',...args])).stdout);
  const preview=await call([]);assert.equal(preview.status,'preview');
  assert.ok((await fs.stat(path.join(backup,'backup-index.json'))).isFile());
  const done=await call(['--apply','--expect',preview.planId]);assert.equal(done.status,'applied');
  await assert.rejects(fs.stat(path.join(backup,'backup-index.json')),{code:'ENOENT'});
});

test('migration identifies a reusable store version only while its contents match',async t=>{
  const {root}=await fixture(t),dir=path.join(root,'skill-manager','store','demo-v1'),key='a'.repeat(64);
  await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'SKILL.md'),'version one');
  const data={version:1 as const,entries:{},groups:{[key]:{directory:'demo-v1',skill:'demo',commit:null,baseline:null}}};
  await legacyFixture(root,data,[dir],'update-demo',[{name:'skill-versions.json',bytes:Buffer.from(JSON.stringify([key]))}]);
  const before=await inspectLegacyBackupMigration(root);
  assert.deepEqual(before.records[0].reusableVersions,[{key,directory:'demo-v1',item:'item-1'}]);
  await fs.writeFile(path.join(dir,'SKILL.md'),'local edit');
  const after=await inspectLegacyBackupMigration(root);
  assert.deepEqual(after.records[0].reusableVersions,[]);
});

test('migration also reuses matching store versions from uncompressed legacy backups',async t=>{
  const {root}=await fixture(t),dir=path.join(root,'skill-manager','store','demo-v1'),key='b'.repeat(64);
  const old=path.join(root,'skill-manager','backups','old-demo');
  await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'SKILL.md'),'original');
  await fs.mkdir(path.join(old,'item-1'),{recursive:true});await fs.copyFile(path.join(dir,'SKILL.md'),path.join(old,'item-1','SKILL.md'));
  await fs.writeFile(path.join(old,'manifest.json'),JSON.stringify({version:1,entries:{},groups:{[key]:{directory:'demo-v1',skill:'demo',commit:null,baseline:null}}}));
  await fs.writeFile(path.join(old,'skill-versions.json'),JSON.stringify([key]));
  await fs.writeFile(path.join(old,'paths.json'),JSON.stringify([{path:dir,kind:'directory',copy:'item-1'}]));
  const plan=await inspectLegacyBackupMigration(root);
  assert.deepEqual(plan.records[0].reusableVersions,[{key,directory:'demo-v1',item:'item-1'}]);
  await fs.writeFile(path.join(dir,'SKILL.md'),'changed');
  assert.deepEqual((await inspectLegacyBackupMigration(root)).records[0].reusableVersions,[]);
  const result=await migrateVerifiedBackups(root,{apply:true});assert.deepEqual(result.migrated,['old-demo']);
  const out=path.join(root,'restored-legacy');await exportBackup(root,'old-demo',out,{apply:true});
  assert.equal(await fs.readFile(path.join(out,'item-1','SKILL.md'),'utf8'),'original');
  assert.equal(await fs.readFile(path.join(dir,'SKILL.md'),'utf8'),'changed');
});

test('migration safely resumes when identical catalog and legacy records coexist',async t=>{
  const {base,root}=await fixture(t),old=path.join(root,'skill-manager','backups','old-demo');
  await fs.mkdir(old,{recursive:true});
  await fs.writeFile(path.join(old,'manifest.json'),JSON.stringify(manifest));
  await fs.writeFile(path.join(old,'paths.json'),'[]');
  const script=`import fs from 'node:fs/promises'; import {syncBuiltinESMExports} from 'node:module'; const rename=fs.rename; fs.rename=async (from,to)=>{if(from===process.argv[2])process.exit(77);return rename(from,to)}; syncBuiltinESMExports(); const {migrateVerifiedBackups}=await import(process.argv[3]); await migrateVerifiedBackups(process.argv[1],{apply:true});`;
  await assert.rejects(promisify(execFile)(process.execPath,['--input-type=module','-e',script,root,old,new URL('./backups.mjs',import.meta.url).href]),{code:77});
  assert.deepEqual((await migrateVerifiedBackups(root,{apply:true})).migrated,['old-demo']);
  await assert.rejects(fs.stat(old),{code:'ENOENT'});
  await exportBackup(root,'old-demo',path.join(base,'restored'),{apply:true});
});

test('new backup records stay in backups and skill contents stay in store without compression',async t=>{
  const {base,root}=await fixture(t),source=path.join(base,'source');
  await fs.mkdir(source);await fs.writeFile(path.join(source,'SKILL.md'),'retained skill');
  const backup=await createBackup(root,manifest,[source],'update-demo');
  const store=path.join(root,'skill-manager','store');
  assert.ok((await listBackups(root)).some(record=>record.name===backup));
  await assert.rejects(fs.stat(path.join(root,'skill-manager','backup-objects')),{code:'ENOENT'});
  assert.ok((await fs.stat(store)).isDirectory());
  const out=path.join(base,'export');await exportBackup(root,path.basename(backup),out,{apply:true});
  assert.equal(await fs.readFile(path.join(out,'item-1','SKILL.md'),'utf8'),'retained skill');
});

test('new backups reuse identical skill content across different item positions',async t=>{
  const {base,root}=await fixture(t),one=path.join(base,'one','demo'),two=path.join(base,'two','demo');
  await fs.mkdir(one,{recursive:true});await fs.mkdir(two,{recursive:true});
  await fs.writeFile(path.join(one,'SKILL.md'),'same skill');await fs.writeFile(path.join(two,'SKILL.md'),'same skill');
  const backup=await createBackup(root,manifest,[one,two],'update-demo');
  const catalog=JSON.parse(await fs.readFile(path.join(root,'skill-manager','backups','backup-info.json'),'utf8'));
  const info=catalog.records[path.basename(backup)].stored;
  assert.equal(info.refs.length,2);assert.equal(info.refs[0].directory,info.refs[1].directory);
  assert.equal((await fs.readdir(path.join(root,'skill-manager','store'))).length,1);
});

test('backup never reuses an excluded directory even when its generated name collides',async t=>{
  const {base,root}=await fixture(t),bytes=Buffer.from('retained');
  const shape={dirs:[''],files:[{path:'/SKILL.md',hash:createHash('sha256').update(bytes).digest('hex'),size:bytes.length}]};
  const name='x'.repeat(80)+'-'+createHash('sha256').update(JSON.stringify(shape)).digest('hex').slice(0,12);
  const original=path.join(root,'skill-manager','store',name);await fs.mkdir(original,{recursive:true});await fs.writeFile(path.join(original,'SKILL.md'),bytes);
  const data={...manifest,groups:{key:{directory:name,commit:null,baseline:null}}};
  const backup=await createBackup(root,data,[original],'purge-test',[],[name]);
  const catalog=JSON.parse(await fs.readFile(path.join(root,'skill-manager','backups','backup-info.json'),'utf8'));
  assert.notEqual(catalog.records[backup].stored.refs[0].directory,name);
  await fs.rename(original,path.join(base,'removed'));
  const out=path.join(base,'out');await exportBackup(root,backup,out,{apply:true});
  assert.deepEqual(await fs.readFile(path.join(out,'item-1','SKILL.md')),bytes);
});

test('backup information for repeated versions is consolidated instead of scattered',async t=>{
  const {base,root}=await fixture(t),source=path.join(base,'demo');await fs.mkdir(source);
  for(const version of ['one','two','three']) {
    await fs.writeFile(path.join(source,'SKILL.md'),version);
    await createBackup(root,manifest,[source],'update-demo');
  }
  const entries=await fs.readdir(path.join(root,'skill-manager','backups'),{withFileTypes:true});
  assert.equal(entries.length,1);
  assert.ok(entries[0].isFile());
});

test('consolidated backup metadata is rejected if required recovery information is missing',async t=>{
  const {base,root}=await fixture(t),source=path.join(base,'demo');await fs.mkdir(source);await fs.writeFile(path.join(source,'SKILL.md'),'skill');
  const backup=await createBackup(root,manifest,[source],'update-demo');
  const file=path.join(root,'skill-manager','backups','backup-info.json'),catalog=JSON.parse(await fs.readFile(file,'utf8'));
  delete catalog.records[path.basename(backup)].files['paths.json'];await fs.writeFile(file,JSON.stringify(catalog));
  await assert.rejects(listBackups(root),/缺少|缺失/);
  await assert.rejects(exportBackup(root,path.basename(backup),path.join(base,'out'),{apply:true}),/缺少|缺失/);
});

test('version backup cleanup preserves referenced, failed and unclassified backups',async t=>{
  const {root,store}=await fixture(t),old='a'.repeat(64),live='b'.repeat(64);
  const make=async(keys:string[])=>legacyFixture(root,manifest,[],'version',[{name:'skill-versions.json',bytes:Buffer.from(JSON.stringify(keys))}]);
  const expired=await make([old]),shared=await make([old,live]),failed=await make([old]),extra=await make([old]),unknown=await legacyFixture(root,manifest,[],'unknown');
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
  const first=await legacyFixture(root,manifest,[source],'one');
  const objectsBefore=await fs.readdir(store);
  const second=await legacyFixture(root,manifest,[source],'two');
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

test('unsafe backup paths and incomplete operations stop export and garbage collection',async t=>{
  const {base,root,store}=await fixture(t),source=path.join(base,'source');await fs.mkdir(source);await fs.writeFile(path.join(source,'SKILL.md'),'x');
  const backup=await legacyFixture(root,manifest,[source],'one');
  const indexPath=path.join(backup,'backup-index.json'),index=JSON.parse(await fs.readFile(indexPath,'utf8'));
  index.files[0].path='../escape';await fs.writeFile(indexPath,JSON.stringify(index));
  await assert.rejects(exportBackup(root,path.basename(backup),path.join(base,'out'),{apply:true}),/无效的备份内部路径/);
  await assert.rejects(garbageCollectBackups(root,{apply:true}),/无效的备份内部路径/);
  assert.ok((await fs.readdir(store)).length>0);
});

test('exports cannot be written inside backup storage',async t=>{
  const {base,root}=await fixture(t),source=path.join(base,'source');await fs.mkdir(source);await fs.writeFile(path.join(source,'SKILL.md'),'x');
  const backup=await legacyFixture(root,manifest,[source],'one');
  await assert.rejects(exportBackup(root,path.basename(backup),path.join(root,'skill-manager','backups','nested'),{apply:true}),/不能位于备份存储内部/);
  await assert.rejects(exportBackup(root,path.basename(backup),path.join(root,'skill-manager','backup-objects','nested'),{apply:true}),/不能位于备份存储内部/);
});



test('NTFS alternate streams prevent lossy migration and new backups', {skip:process.platform!=='win32'}, async t=>{
  const {base,root}=await fixture(t),parent=path.join(root,'skill-manager','backups');
  const special=path.join(parent,'with-stream'),normal=path.join(parent,'normal');
  await fs.mkdir(special,{recursive:true});await fs.mkdir(normal,{recursive:true});
  const file=path.join(special,'file');await fs.writeFile(file,'body');await fs.writeFile(file+':Zone.Identifier','[ZoneTransfer]\r\nZoneId=3\r\n');
  await fs.writeFile(path.join(normal,'file'),'body');
  await assert.rejects(inspectLegacyBackupMigration(root),/附加数据流/);
  assert.equal(await fs.readFile(file+':Zone.Identifier','utf8'),'[ZoneTransfer]\r\nZoneId=3\r\n');
  assert.equal((await listBackups(root)).find(x=>x.name==='normal')?.format,'legacy');
  await assert.rejects(createBackup(root,manifest,[special],'unsafe'),/附加数据流/);
  await assert.rejects(exportBackup(root,'with-stream',path.join(base,'out'),{apply:true}),/附加数据流/);
});

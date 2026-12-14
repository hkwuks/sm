import {test} from 'node:test';
import assert from 'node:assert/strict';
import {globalCliPackages,installArguments,sameInstallation} from './cli-packages.mjs';
import type {CliInstallation} from './cli-packages.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const trackedEnv=['PATH','npm_config_prefix','npm_config_global_folder','npm_config_registry','npm_config_userconfig','npm_config_cache','YARN_CACHE_FOLDER','BUN_INSTALL_GLOBAL_DIR','BUN_INSTALL_BIN','BUN_INSTALL_CACHE_DIR','BUN_CONFIG_REGISTRY','NPM_CONFIG_USERCONFIG','XDG_CONFIG_HOME','PNPM_CONFIG_GLOBAL_DIR','PNPM_CONFIG_GLOBAL_BIN_DIR','PNPM_CONFIG_STORE_DIR','PNPM_HOME'];
function saveEnvironment() {return new Map(trackedEnv.map(name=>[name,process.env[name]]));}
function restoreEnvironment(values:Map<string,string|undefined>) {for(const [name,value] of values) {if(value===undefined)delete process.env[name];else process.env[name]=value;}}
async function assertFixture(installation:CliInstallation,root:string) {
  const fs=await import('node:fs/promises');
  const physicalRoot=await fs.realpath(root);
  const projectTemp=await fs.realpath(fileURLToPath(new URL('../.tmp/',import.meta.url)));
  const fixtureRelative=path.relative(projectTemp,physicalRoot);
  if(!fixtureRelative || path.isAbsolute(fixtureRelative) || fixtureRelative==='..' || fixtureRelative.startsWith('..'+path.sep))throw Error('测试夹具必须位于项目临时目录');
  for(const target of [installation.binDirectory,installation.packageDirectory]) {
    const physical=await fs.realpath(target),relative=path.relative(physicalRoot,physical);
    if(!relative || path.isAbsolute(relative) || relative==='..' || relative.startsWith('..'+path.sep)) throw Error('测试拒绝操作工作树以外的全局安装');
  }
}
async function installFixture(installation:CliInstallation,release:import('./cli-packages.mjs').CliRelease,root:string) {
  const actual=await globalCliPackages.locate(installation.packageName,installation.bin);
  await assertFixture(actual,root);
  if(!sameInstallation(actual,installation))throw Error('测试期间包管理器归属发生变化');
  await globalCliPackages.install(actual,release);
}

const sample={manager:'yarn',command:'yarn',packageName:'cowsay',bin:'cowsay',version:'1.5.0',binPath:'/bin/cowsay',binDirectory:'/bin',packageDirectory:'/pkg',registry:'https://registry.yarnpkg.com/'} as unknown as CliInstallation;
test('Yarn Classic uses its global add operation',()=>assert.deepEqual(installArguments(sample,'1.6.0'),['global','add','cowsay@1.6.0']));
test('isolated Yarn Classic identifies its actual global package and upgrades and rolls back',async(t)=>{
  const root=process.env.SM_TEST_YARN_ROOT, tools=process.env.SM_TEST_YARN_TOOLS;
  if (!root || !tools) return t.skip('set SM_TEST_YARN_ROOT and SM_TEST_YARN_TOOLS for actual isolated Yarn acceptance');
  const originalPath=process.env.PATH;
  const original=saveEnvironment();
  try {
    process.env.npm_config_prefix=path.join(root,'prefix');
    process.env.npm_config_global_folder=path.join(root,'global');
    process.env.YARN_CACHE_FOLDER=path.join(root,'cache');
    process.env.PATH=[path.join(root,'prefix','bin'),tools,originalPath].join(path.delimiter);
    const installation=await globalCliPackages.locate('cowsay','cowsay');
    await assertFixture(installation,root);
    assert.equal(installation.manager,'yarn');
    assert.equal(installation.version,'1.5.0');
    const upgrade=await globalCliPackages.release(installation,'1.6.0');
    const rollback=await globalCliPackages.release(installation,'1.5.0');
    try {
      await installFixture(installation,upgrade,root);
      assert.equal((await globalCliPackages.locate('cowsay','cowsay')).version,'1.6.0');
    } finally { await installFixture(installation,rollback,root); }
    assert.equal((await globalCliPackages.locate('cowsay','cowsay')).version,'1.5.0');
  } finally {restoreEnvironment(original);}
});


test('Bun uses its global add operation',()=>{
  const installation={...sample,manager:'bun'} as unknown as CliInstallation;
  assert.deepEqual(installArguments(installation,'1.6.0'),['add','--global','cowsay@1.6.0']);
});
test('isolated Bun identifies its actual global package and upgrades and rolls back',async(t)=>{
  const root=process.env.SM_TEST_BUN_ROOT, tools=process.env.SM_TEST_BUN_TOOLS;
  if (!root || !tools) return t.skip('set SM_TEST_BUN_ROOT and SM_TEST_BUN_TOOLS for actual isolated Bun acceptance');
  const originalPath=process.env.PATH, original=saveEnvironment();
  try {
    process.env.BUN_INSTALL_GLOBAL_DIR=path.join(root,'global');
    process.env.BUN_INSTALL_BIN=path.join(root,'bin');
    process.env.BUN_INSTALL_CACHE_DIR=path.join(root,'cache');
    process.env.BUN_CONFIG_REGISTRY='https://registry.npmjs.org/';
    process.env.NPM_CONFIG_USERCONFIG=path.join(root,'empty-npmrc');
    process.env.PATH=[path.join(root,'bin'),tools,originalPath].join(path.delimiter);
    const installation=await globalCliPackages.locate('cowsay','cowsay');
    await assertFixture(installation,root);
    assert.equal(installation.manager,'bun');
    assert.equal(installation.version,'1.5.0');
    const upgrade=await globalCliPackages.release(installation,'1.6.0');
    const rollback=await globalCliPackages.release(installation,'1.5.0');
    try {
      await installFixture(installation,upgrade,root);
      assert.equal((await globalCliPackages.locate('cowsay','cowsay')).version,'1.6.0');
    } finally { await installFixture(installation,rollback,root); }
    assert.equal((await globalCliPackages.locate('cowsay','cowsay')).version,'1.5.0');
  } finally {restoreEnvironment(original);}
});

test('isolated Bun handles a scoped CLI and blocks unverified scoped registry settings',async(t)=>{
  const root=process.env.SM_TEST_BUN_SCOPED_ROOT, tools=process.env.SM_TEST_BUN_TOOLS;
  if (!root || !tools) return t.skip('set SM_TEST_BUN_SCOPED_ROOT and SM_TEST_BUN_TOOLS for scoped Bun acceptance');
  const fs=await import('node:fs/promises');
  const originalPath=process.env.PATH, original=saveEnvironment();
  try {
    process.env.BUN_INSTALL_GLOBAL_DIR=path.join(root,'global');
    process.env.BUN_INSTALL_BIN=path.join(root,'bin');
    process.env.BUN_INSTALL_CACHE_DIR=path.join(root,'cache');
    process.env.BUN_CONFIG_REGISTRY='https://registry.npmjs.org/';
    process.env.NPM_CONFIG_USERCONFIG=path.join(root,'fixture-npmrc');
    process.env.PATH=[path.join(root,'bin'),tools,originalPath].join(path.delimiter);
    const installation=await globalCliPackages.locate('@hkwuks/sm','sm');
    await assertFixture(installation,root);
    assert.equal(installation.manager,'bun');assert.equal(installation.version,'0.0.7');
    const upgrade=await globalCliPackages.release(installation,'0.0.8');
    const rollback=await globalCliPackages.release(installation,'0.0.7');
    try {await installFixture(installation,upgrade,root);assert.equal((await globalCliPackages.locate('@hkwuks/sm','sm')).version,'0.0.8');}
    finally {await installFixture(installation,rollback,root);}
    assert.equal((await globalCliPackages.locate('@hkwuks/sm','sm')).version,'0.0.7');
    await fs.writeFile(process.env.NPM_CONFIG_USERCONFIG,'@hkwuks:registry=https://registry.npmjs.org/ # comment\n');
    assert.equal((await globalCliPackages.locate('@hkwuks/sm','sm')).registry,'https://registry.npmjs.org/');
    await fs.writeFile(process.env.NPM_CONFIG_USERCONFIG,'@hkwuks:registry=https://example.invalid/\n');
    await assert.rejects(globalCliPackages.locate('@hkwuks/sm','sm'),/作用域 registry/);
    await fs.unlink(process.env.NPM_CONFIG_USERCONFIG);
    process.env.XDG_CONFIG_HOME=root;
    const bunfig=path.join(root,'.bunfig.toml');
    await fs.writeFile(bunfig,'[install.scopes]\n"@hkwuks" = { url = "https://registry.npmjs.org/", token = "fixture-secret" }\n');
    const configured=await globalCliPackages.locate('@hkwuks/sm','sm');
    assert.equal(configured.registry,'https://registry.npmjs.org/');
    assert.doesNotMatch(JSON.stringify(configured),/fixture-secret/);
    await fs.unlink(bunfig);
  } finally {restoreEnvironment(original);}
});

test('isolated Yarn Classic upgrades and restores a scoped CLI',async(t)=>{
  const root=process.env.SM_TEST_YARN_SCOPED_ROOT, tools=process.env.SM_TEST_YARN_TOOLS;
  if (!root || !tools) return t.skip('set SM_TEST_YARN_SCOPED_ROOT and SM_TEST_YARN_TOOLS for scoped Yarn acceptance');
  const originalPath=process.env.PATH, original=saveEnvironment();
  try {
    process.env.npm_config_prefix=path.join(root,'prefix');
    process.env.npm_config_global_folder=path.join(root,'global');
    process.env.npm_config_registry='https://registry.npmjs.org/';
    process.env.npm_config_userconfig=path.join(root,'empty-npmrc');
    process.env.YARN_CACHE_FOLDER=path.join(root,'cache');
    process.env.PATH=[path.join(root,'prefix','bin'),tools,originalPath].join(path.delimiter);
    const installation=await globalCliPackages.locate('@hkwuks/sm','sm');
    await assertFixture(installation,root);
    assert.equal(installation.manager,'yarn');assert.equal(installation.version,'0.0.7');
    const upgrade=await globalCliPackages.release(installation,'0.0.8');
    const rollback=await globalCliPackages.release(installation,'0.0.7');
    try {await installFixture(installation,upgrade,root);assert.equal((await globalCliPackages.locate('@hkwuks/sm','sm')).version,'0.0.8');}
    finally {await installFixture(installation,rollback,root);}
    assert.equal((await globalCliPackages.locate('@hkwuks/sm','sm')).version,'0.0.7');
  } finally {restoreEnvironment(original);}
});

for(const manager of ['npm','pnpm'] as const) test('isolated '+manager+' upgrades and restores a scoped CLI',async(t)=>{
  const root=process.env[manager==='npm'?'SM_TEST_NPM_SCOPED_ROOT':'SM_TEST_PNPM_SCOPED_ROOT'];
  if(!root)return t.skip('set isolated '+manager+' fixture path');
  const originalPath=process.env.PATH,original=saveEnvironment();
  try {
    const bin=manager==='npm' ? path.join(root,'prefix',...(process.platform==='win32'?[]:['bin'])) : path.join(root,'bin');
    process.env.PATH=[bin,...(manager==='pnpm' && process.env.SM_TEST_PNPM_TOOLS?[process.env.SM_TEST_PNPM_TOOLS]:[]),originalPath].join(path.delimiter);
    process.env.npm_config_registry='https://registry.npmjs.org/';
    process.env.npm_config_userconfig=path.join(root,'empty-npmrc');
    process.env.npm_config_cache=path.join(root,'cache');
    if(manager==='npm')process.env.npm_config_prefix=path.join(root,'prefix');
    else {
      process.env.PNPM_CONFIG_GLOBAL_DIR=path.join(root,'global');
      process.env.PNPM_CONFIG_GLOBAL_BIN_DIR=bin;
      process.env.PNPM_CONFIG_STORE_DIR=path.join(root,'store');
      process.env.PNPM_HOME=bin;
    }
    const installation=await globalCliPackages.locate('@hkwuks/sm','sm');
    await assertFixture(installation,root);
    assert.equal(installation.manager,manager);assert.equal(installation.version,'0.0.7');
    const upgrade=await globalCliPackages.release(installation,'0.0.8');
    const rollback=await globalCliPackages.release(installation,'0.0.7');
    try {await installFixture(installation,upgrade,root);assert.equal((await globalCliPackages.locate('@hkwuks/sm','sm')).version,'0.0.8');}
    finally {await installFixture(installation,rollback,root);}
    assert.equal((await globalCliPackages.locate('@hkwuks/sm','sm')).version,'0.0.7');
  } finally {restoreEnvironment(original);}
});

test('Yarn 2+ temporary execution is not treated as a persistent global installation',async()=>{
  const fs=await import('node:fs/promises'),os=await import('node:os');
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sm-modern-yarn-test-'));
  const originalPath=process.env.PATH;
  try {
    const extension=process.platform==='win32'?'.cmd':'';
    const yarn=path.join(dir,'yarn'+extension),bin=path.join(dir,'fixture-tool'+extension);
    await fs.writeFile(yarn,process.platform==='win32'?'@echo 4.1.0\r\n':'#!/bin/sh\nprintf "4.1.0\\n"\n',{mode:0o755});
    await fs.writeFile(bin,process.platform==='win32'?'@echo fixture\r\n':'#!/bin/sh\nprintf "fixture\\n"\n',{mode:0o755});
    process.env.PATH=[dir,originalPath].join(path.delimiter);
    await assert.rejects(globalCliPackages.locate('fixture-tool','fixture-tool'),/仅支持 Yarn Classic/);
  } finally {if(originalPath===undefined)delete process.env.PATH;else process.env.PATH=originalPath;await fs.rm(dir,{recursive:true,force:true});}
});

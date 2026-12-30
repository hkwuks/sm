import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {pluginVersionStatus} from './plugin-versions.mjs';

test('reports a verified installed Claude plugin version without blocking on unknown data',async t=>{
  const home=await fs.mkdtemp(path.join(os.tmpdir(),'sm-plugin-test-'));t.after(()=>fs.rm(home,{recursive:true,force:true}));
  const install=path.join(home,'plugin'),manifest=path.join(install,'.claude-plugin');
  await fs.mkdir(manifest,{recursive:true});await fs.mkdir(path.join(install,'skills','demo'),{recursive:true});
  await fs.writeFile(path.join(manifest,'plugin.json'),JSON.stringify({name:'demo-plugin',repository:'https://github.com/example/demo.git'}));
  await fs.writeFile(path.join(install,'skills','demo','SKILL.md'),'---\nname: demo\n---\n');
  const registry=path.join(home,'.claude','plugins');await fs.mkdir(registry,{recursive:true});
  await fs.writeFile(path.join(registry,'installed_plugins.json'),JSON.stringify({version:2,plugins:{'demo-plugin@example':[{installPath:install,version:'1.2.3'}]}}));
  assert.equal((await pluginVersionStatus('claude','demo',{source:'example/demo',ref:'v1.2.3'},home)).status,'match');
  assert.equal((await pluginVersionStatus('claude','demo',{source:'example/demo',ref:'v1.2.4'},home)).status,'mismatch');
  assert.equal((await pluginVersionStatus('claude','demo',{source:'example/demo',ref:'main'},home)).status,'unknown');
  assert.equal((await pluginVersionStatus('claude','demo',{source:'other/demo',ref:'v1.2.3'},home)).status,'unknown');
  assert.equal((await pluginVersionStatus('codex','demo',{source:'example/demo',ref:'v1.2.3'},home,async()=>({installed:[]}))).status,'unknown');
  await fs.writeFile(path.join(registry,'installed_plugins.json'),'{broken');
  assert.equal((await pluginVersionStatus('claude','demo',{source:'example/demo',ref:'v1.2.3'},home)).status,'unknown');
});


test('Codex plugin status uses the installed plugin list and verified repository',async t=>{
  const home=await fs.mkdtemp(path.join(os.tmpdir(),'sm-codex-plugin-test-'));t.after(()=>fs.rm(home,{recursive:true,force:true}));
  const skill=path.join(home,'.codex','plugins','cache','example','demo-plugin','1.2.3','skills','demo');await fs.mkdir(skill,{recursive:true});await fs.writeFile(path.join(skill,'SKILL.md'),'---\nname: demo\n---\n');
  const load=async()=>({installed:[{name:'demo-plugin',marketplaceName:'example',version:'1.2.3',installed:true,enabled:true,source:{source:'git',url:'https://github.com/example/demo.git'}}]});
  assert.equal((await pluginVersionStatus('codex','demo',{source:'example/demo',ref:'v1.2.3'},home,load)).status,'match');
  assert.equal((await pluginVersionStatus('codex','demo',{source:'example/demo',ref:'v1.2.4'},home,load)).status,'mismatch');
  assert.equal((await pluginVersionStatus('codex','demo',{source:'example/demo',ref:'v1.2.3'},home,async()=>({installed:[]}))).status,'unknown');
  assert.equal((await pluginVersionStatus('codex','demo',{source:'example/demo',ref:'v1.2.3'},home,async()=>{throw Error('offline');})).status,'unknown');
});

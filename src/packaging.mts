import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const expectedTar: string = manifest.overrides.skills.tar;
const exec = promisify(execFile);

function installedPackages(from: string) {
  const skillsFile = createRequire(from).resolve('skills/package.json');
  const skillsRequire = createRequire(skillsFile);
  return { skillsFile, tarFile: skillsRequire.resolve('tar/package.json') };
}

async function prepareBundle() {
  const { skillsFile, tarFile } = installedPackages(path.join(root, 'package.json'));
  const expectedSkills = path.join('node_modules', 'skills', 'package.json');
  if (path.relative(root, await realpath(skillsFile)) !== expectedSkills) {
    throw new Error('Expected a local npm installation of skills. Run npm ci before packing.');
  }
  const skills = JSON.parse(await readFile(skillsFile, 'utf8'));
  const tar = JSON.parse(await readFile(tarFile, 'utf8'));
  if (skills.version !== manifest.dependencies.skills || tar.version !== expectedTar) {
    throw new Error('Unexpected skills or tar version. Run npm ci before packing.');
  }
  if (skills.dependencies.tar === expectedTar) return;
  if (skills.dependencies.tar !== '^7.5.22') throw new Error('Unexpected upstream tar range. Review the bundle patch.');

  // Upstream #2965 changes the tar range without changing the skills runtime.
  // Remove this patch and the bundle once a fixed upstream package is adopted.
  skills.dependencies.tar = expectedTar;
  const pending = skillsFile + '.sm-' + randomUUID();
  try {
    await writeFile(pending, JSON.stringify(skills, null, 2) + '\n', { flag: 'wx' });
    await rename(pending, skillsFile);
  } finally {
    await rm(pending, { force: true });
  }
}

function assertInside(directory: string, file: string) {
  const relative = path.relative(directory, file);
  if (!relative || path.isAbsolute(relative) || relative.split(path.sep)[0] === '..') {
    throw new Error('Package resolved outside the isolated consumer: ' + file);
  }
}

async function verifyPackage(archive?: string) {
  const npmCli = process.env.npm_execpath;
  if (!npmCli) throw new Error('Run this check via npm run verify:package.');
  const temp = path.join(root, '.tmp');
  await mkdir(temp, { recursive: true });
  if (path.relative(root, await realpath(temp)) !== '.tmp') throw new Error('Unexpected package verification directory.');
  const scratch = await mkdtemp(path.join(temp, 'verify-package-'));
  try {
    const env = { ...process.env, npm_config_cache: path.join(scratch, 'npm-cache') };
    const npm = (args: string[], cwd: string) => exec(process.execPath, [npmCli, ...args], { cwd, env });
    const packed = archive
      ? path.resolve(archive)
      : path.join(scratch, (await npm(['pack', '--silent', '--pack-destination', scratch], root)).stdout.trim());
    for (const manager of ['npm', 'pnpm']) {
      const directory = path.join(scratch, manager);
      await mkdir(directory);
      await writeFile(path.join(directory, 'package.json'), JSON.stringify({ name: 'sm-package-check', private: true }));
      const args = manager === 'npm'
        ? ['install', packed, '--ignore-scripts', '--no-audit', '--no-fund']
        : ['exec', '--yes', '--package=pnpm@12.16.1', '--', 'pnpm', 'add', packed, '--ignore-scripts', '--store-dir', path.join(scratch, 'pnpm-store')];
      await npm(args, directory);
      const installed = path.join(directory, 'node_modules', '@hkwuks', 'sm');
      const cli = path.join(installed, 'dist', 'skillmgr.mjs');
      const installedManifest = JSON.parse(await readFile(path.join(installed, 'package.json'), 'utf8'));
      assert.equal(Object.hasOwn(installedManifest.dependencies, '@modelcontextprotocol/server'), false);
      await assert.rejects(access(path.join(installed, 'dist', 'host.mjs')), { code: 'ENOENT' });
      const { skillsFile, tarFile } = installedPackages(cli);
      assertInside(directory, await realpath(skillsFile));
      assertInside(directory, await realpath(tarFile));
      const skills = JSON.parse(await readFile(skillsFile, 'utf8'));
      const tar = JSON.parse(await readFile(tarFile, 'utf8'));
      if (tar.version !== expectedTar || skills.dependencies.tar !== expectedTar) {
        throw new Error(manager + ' installed tar ' + tar.version + ' (skills declares ' + skills.dependencies.tar + '), expected ' + expectedTar);
      }
      const help = await exec(process.execPath, [cli, '--help'], { cwd: directory, env });
      assert.doesNotMatch(help.stdout, /\bsm apply\b/);
      assert.match(help.stdout,/\bsm map-cli\b/);
      assert.match(help.stdout,/--with-cli/);
      const version = await exec(process.execPath, [cli, '--version'], { cwd: directory, env });
      if (version.stdout.trim() !== manifest.version) throw Error('Packaged CLI did not report its version.');
      const configHome = path.join(directory, 'config');
      const runCli = (args: string[]) => exec(process.execPath, [cli, ...args], {
        cwd: directory,
        env: { ...env, SKILLMGR_CONFIG_HOME: configHome },
      });
      const preview = await runCli(['init', '--root', directory, '--json']);
      const result = JSON.parse(preview.stdout);
      assert.equal(result.status, 'preview');
      assert.equal(Object.hasOwn(result, 'receipt'), false);
      await assert.rejects(runCli(['init', '--root', directory, '--apply']), /真实交互式终端/);
      await assert.rejects(access(configHome), { code: 'ENOENT' });
      const source = path.join(directory, 'source', 'sm-pack-check');
      const target = path.join(directory, 'codex', 'skills', 'sm-pack-check');
      const skill = '---\nname: sm-pack-check\ndescription: Isolated packaging fixture\n---\n';
      for (const folder of [source,target]) {
        await mkdir(folder,{recursive:true});
        await writeFile(path.join(folder,'SKILL.md'),skill);
      }
      const adopt = ['adopt','sm-pack-check','--source',source,'--agent','codex','--root',directory,'--json'];
      const proposed = JSON.parse((await runCli(adopt)).stdout);
      assert.equal(proposed.status,'preview');
      assert.equal(JSON.parse((await runCli([...adopt,'--apply','--expect',proposed.planId])).stdout).status,'applied');
      const share = ['share','sm-pack-check','--agent','codex','--root',directory,'--json'];
      const shared = JSON.parse((await runCli(share)).stdout);
      assert.equal(shared.status,'preview');
      assert.equal(JSON.parse((await runCli([...share,'--apply','--expect',shared.planId])).stdout).status,'applied');
      assert.equal(await realpath(target),await realpath(path.join(directory,'skill-manager','store','sm-pack-check')));
      for (const agent of ['claude','dsh']) await mkdir(path.join(directory,agent,'skills'),{recursive:true});
      const extra = ['install','sm-pack-check','--source',source,'--agent','claude,dsh','--root',directory,'--json'];
      const installation = JSON.parse((await runCli(extra)).stdout);
      assert.equal(installation.status,'preview');
      assert.equal(JSON.parse((await runCli([...extra,'--apply','--expect',installation.planId])).stdout).status,'applied');
      assert.equal(await realpath(path.join(directory,'claude','skills','sm-pack-check')),await realpath(target));
      assert.equal(await realpath(path.join(directory,'dsh','skills','sm-pack-check')),await realpath(target));
      console.log(manager + ': packaged CLI uses tar ' + tar.version + ' and verified direct adoption, sharing and batch installation');
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

switch (process.argv[2]) {
  case 'prepare':
    await prepareBundle();
    break;
  case 'verify':
    await verifyPackage(process.argv[3]);
    break;
  default:
    throw new Error('Expected prepare or verify.');
}

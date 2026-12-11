import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { getSupportedAgents } from 'skills';
import type { AgentDefinition } from './types.mjs';

const norm = (p: string) => process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p);
export async function externalLocks(directory: string, env: NodeJS.ProcessEnv = process.env, home = os.homedir(), definitions: readonly AgentDefinition[] = getSupportedAgents()) {
  const candidate = path.resolve(directory), list = new Set<string>();
  for (const definition of definitions) {
    if (definition.globalSkillsDir && norm(definition.globalSkillsDir) === norm(candidate)) {
      list.add(env.XDG_STATE_HOME ? path.join(env.XDG_STATE_HOME,'skills','.skill-lock.json') : path.join(home,'.agents','.skill-lock.json'));
    }
    if (!definition.projectSkillsDir) continue;
    const rel = path.normalize(definition.projectSkillsDir), suffix = path.sep + rel;
    const testCandidate = process.platform === 'win32' ? candidate.toLowerCase() : candidate;
    const testSuffix = process.platform === 'win32' ? suffix.toLowerCase() : suffix;
    if (testCandidate.endsWith(testSuffix)) {
      const project = candidate.slice(0, candidate.length - suffix.length);
      if (project) list.add(path.join(project, 'skills-lock.json'));
    }
  }
  return [...list];
}
export async function assertNotExternallyManaged(directory: string, name: string, env?: NodeJS.ProcessEnv, home?: string, definitions?: readonly AgentDefinition[]) {
  for (const file of await externalLocks(directory, env, home, definitions)) {
    let text;
    try { text = await fs.readFile(file,'utf8'); }
    catch (err) { if (err instanceof Error && 'code' in err && err.code === 'ENOENT') continue; throw Error(`无法读取其他管理器的锁文件: ${file}`); }
    let lock;
    try { lock = JSON.parse(text); } catch { throw Error(`其他管理器的锁文件无效，拒绝修改: ${file}`); }
    if (!lock || !lock.skills || typeof lock.skills !== 'object' || Array.isArray(lock.skills)) throw Error(`其他管理器的锁文件格式未知，拒绝修改: ${file}`);
    if (Object.hasOwn(lock.skills,name)) throw Error(`该 skill 已由 npx skills 跟踪，拒绝接管: ${file}`);
  }
}

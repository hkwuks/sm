import * as fs from 'node:fs/promises';
import path from 'node:path';
import { getSupportedAgents } from 'skills';
import type { AgentDefinition, TargetOptions, TargetRecord } from './types.mjs';

const samePath = (a: string, b: string) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
const aliases: Record<string,string> = {claude: 'claude-code'};

// Resolve links in the existing prefix without creating directories.
export async function resolvedDirectory(input: string) {
  if (!path.isAbsolute(input)) throw Error('安装目录必须是绝对路径');
  let cursor = path.resolve(input); const tail: string[] = [];
  while (true) {
    try {
      const actual = await fs.realpath(cursor);
      const info = await fs.stat(actual);
      if (!info.isDirectory()) throw Error(`安装路径的父级不是目录: ${cursor}`);
      return path.resolve(actual, ...tail.reverse());
    } catch (err) {
      if (!(err instanceof Error && 'code' in err && err.code === 'ENOENT')) throw err;
      const parent = path.dirname(cursor);
      if (parent === cursor) throw Error(`无法解析目录: ${input}`);
      tail.push(path.basename(cursor)); cursor = parent;
    }
  }
}

export function defaultDirectory(agent: string, scope: string, project?: string | null, available: readonly AgentDefinition[] = getSupportedAgents()) {
  const id = aliases[agent] ?? agent;
  const definition = available.find(x => x.id === id);
  if (!definition) throw Error(`Vercel 不支持该 Agent 的默认目录: ${agent}，请使用自定义目录`);
  if (scope === 'global') {
    if (!definition.globalSkillsDir) throw Error(`${agent} 没有全局默认目录`);
    return path.resolve(definition.globalSkillsDir);
  }
  if (scope !== 'project') throw Error('scope 必须是 project 或 global');
  if (!project || !path.isAbsolute(project)) throw Error('项目模式需要绝对项目路径');
  return path.resolve(project, definition.projectSkillsDir);
}

export async function targetRecord(agent: string, {directory, scope, project}: TargetOptions): Promise<TargetRecord> {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(agent) || ['constructor','prototype','__proto__'].includes(agent)) throw Error('无效的 Agent 名称');
  if (directory && scope || !directory && !scope) throw Error('请选择自定义目录或默认范围之一');
  const input = directory ? path.resolve(directory) : defaultDirectory(agent, scope ?? '', project);
  if (directory && !path.isAbsolute(directory)) throw Error('安装目录必须是绝对路径');
  return {kind: directory ? 'custom' : 'default', directory: input, resolved: await resolvedDirectory(input), ...(scope ? {scope} : {}), ...(scope === 'project' && project ? {project: path.resolve(project)} : {})};
}

export async function verifyTarget(record: TargetRecord) {
  const actual = await resolvedDirectory(record.directory);
  if (!samePath(actual, record.resolved)) throw Error(`安装目录的链接目标已改变，请重新检查: ${record.directory}`);
  return actual;
}

export function nestedPaths(a: string, b: string) {
  const left = process.platform === 'win32' ? path.resolve(a).toLowerCase() : path.resolve(a);
  const right = process.platform === 'win32' ? path.resolve(b).toLowerCase() : path.resolve(b);
  if (left === right) return false;
  const inside = (parent: string, child: string) => {
    const rel = path.relative(parent, child);
    return rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
  };
  return Boolean(inside(left, right) || inside(right, left));
}
export async function overlappingTargets(records: Record<string, TargetRecord>) {
  const entries: Array<{agent:string; directory:string}> = [];
  for (const [agent, record] of Object.entries(records)) entries.push({agent, directory: await verifyTarget(record)});
  const result: string[][] = [];
  for (let i=0;i<entries.length;i++) for (let j=i+1;j<entries.length;j++) {
    const a=entries[i], b=entries[j];
    if (samePath(a.directory,b.directory)) result.push([a.agent,b.agent,a.directory]);
  }
  return result;
}

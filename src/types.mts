export interface AgentDefinition {
  readonly id: string;
  readonly projectSkillsDir: string;
  readonly globalSkillsDir: string | null;
}
export interface TargetOptions { directory?: string; scope?: string; project?: string }
export interface TargetRecord {
  kind: 'custom' | 'default';
  directory: string;
  resolved: string;
  scope?: string;
  project?: string;
}
export type Snapshot = Record<string, string>;
export interface CliRequirement { name: string; version: string }
export interface SkillEntry {
  source: string | null;
  ref: string | null;
  cli: CliRequirement | null;
  baseline: Snapshot | null;
  mode?: 'shared' | 'copy';
  sharedKey?: string;
  sharedDir?: string;
  sharedVariant?: string;
  commit?: string | null;
  cliTakeover?: boolean;
  upstreamBaseline?: Snapshot;
  localChanges?: boolean;
  historicalSource?: string;
  historicalRef?: string | null;
}
export interface SharedGroup { baseline: Snapshot | null; commit: string | null; directory: string; skill?:string; sequence?:number; preserve?:boolean }
export interface CliMapping {
  name: string;
  source: string;
  packageName: string;
  bin: string;
  version: string;
  ref: string;
  commit: string;
}
export interface Manifest {
  version: 1;
  entries: Record<string, Record<string, SkillEntry>>;
  targets?: Record<string, TargetRecord>;
  groups?: Record<string, SharedGroup>;
  cliMappings?: CliMapping[];
  revision?: string | null;
}
export interface ChangeOptions {
  review?: (state: Record<string, unknown>) => void;
  apply?: boolean;
  details?: boolean;
  log?: Log;
}
export interface RegisterOptions extends ChangeOptions {
  ref?: string;
  cli?: string;
  cliVersion?: string;
  mode?: 'shared' | 'copy';
  getVersion?: VersionReader;
}
export type VersionReader = (cli: string) => Promise<string>;
export interface StageResult { dir: string; commit: string | null }
export type FetchSkill = (entry: SkillEntry, name: string, stage: string) => Promise<StageResult>;
export interface UpdateOptions extends ChangeOptions {
  replaceLocal?: boolean;
  getVersion?: VersionReader;
  confirm?: () => Promise<boolean>;
  save?: (root: string, data: Manifest) => Promise<void>;
  fetch?: FetchSkill;
}
export type Log = (text: string) => void;
export type Ask = (prompt: string) => Promise<string>;

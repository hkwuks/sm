<div align="center">

# sm

### Manage agent skills without losing control of where they live.

**Shared when you want it. Independent when you need it. Review before every update.**

[![npm version](https://img.shields.io/npm/v/%40hkwuks%2Fsm?style=for-the-badge&logo=npm)](https://www.npmjs.com/package/@hkwuks/sm)
[![npm downloads](https://img.shields.io/npm/dm/%40hkwuks%2Fsm?style=for-the-badge&logo=npm)](https://www.npmjs.com/package/@hkwuks/sm)
[![Node.js 22.20+](https://img.shields.io/badge/Node.js-22.20%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Powered by skills](https://img.shields.io/badge/source-Vercel%20skills-111111?style=for-the-badge)](https://github.com/vercel-labs/skills)

[Get started](#get-started) · [How it works](#how-it-works) · [Commands](#commands) · [CLI versions](#skills-tied-to-a-cli) · [中文](README.zh-CN.md)

</div>

`sm` manages skills for multiple coding agents without replacing their skills directories with one shared directory. Choose a target for each agent, register a source, inspect changes, and apply only the updates you want.

## Why sm?

- **Per-agent targets.** Use an Agent user directory, a custom directory, or a supported Vercel `skills` project/global default. A custom target must also be configured in the agent itself.
- **Shared or independent.** Share one copy with links by default, or select an independent copy for an agent. Agents that use the same physical directory cannot have independent versions there.
- **Preview first.** Registering a source does not modify an installed skill. Updates show a diff and require confirmation before writing.
- **Protect local work.** Unknown baselines, local changes, conflicting targets, changed link destinations, and skills tracked by Vercel lockfiles prevent automatic takeover or overwrite.
- **Respect CLI ownership.** Skills tied to a CLI can be bound to a verified CLI version and Git ref; known CLI-managed skills require explicit takeover with a verified version and ref.

## Get started

Requires Node.js **22.20 or newer** and access to npm:

```sh
npm install -g @hkwuks/sm
sm init --root /absolute/path/to/your/config --apply
sm
```

On Windows, use a path such as `D:\MySkills` for `--root`. If PowerShell blocks scripts, run `sm.cmd` or `skillmgr.cmd`. The three installed commands, `sm`, `sk`, and `skillmgr`, share the same interface.

> [!NOTE]
> Version 0.0.2 uses readable shared-store paths. Back up your state root before switching between 0.0.1 and newer versions.

`init` records the state root without changing skills. The configuration is stored under `%APPDATA%\skillmgr\config.json` on Windows. An existing different configuration is not overwritten. Use `SKILLMGR_ROOT` or `--root` for a temporary override; `--root` takes precedence.

## How it works

```text
  Agent targets               sm state root              Source
  ┌───────────────┐          ┌──────────────┐          ┌──────────────┐
  │ Codex skills  │─┐        │ manifest     │          │ Git / local  │
  │ Claude skills │─┼───────▶│ shared store │◀─────────│ via skills   │
  │ Other agents  │─┘        └──────────────┘          └──────────────┘
  └───────────────┘                │
                          preview → confirm → apply
```

Configure targets with commands. The manifest and shared store live in `skill-manager/` under the state root. Shared versions use a verified version or commit suffix, such as `store/sm-v1.2.3`. Agent targets can point to different directories; shared links and independent copies are chosen per registered skill. If multiple agents resolve to the same physical directory, sm reports that overlap. Shared update reports cover registered references and may not include external links.

```sh
sm target codex --apply  # user default: ~/.codex/skills
sm target codex --path /absolute/path/to/codex/skills --apply
sm target claude --apply  # user default: ~/.claude/skills
sm target codex --scope global --apply  # Vercel user default: ~/.agents/skills
sm target codex --scope project --project /absolute/path/to/project --apply
# Existing managed skills: preview first, then confirm a backed-up migration
sm target codex --path /new/path/to/codex/skills
sm target codex --path /new/path/to/codex/skills --apply
```

New targets default to each Agent’s user directory: Codex `~/.codex/skills`, Claude Code `~/.claude/skills`, and OpenCode `~/.config/opencode/skills`. The `CODEX_HOME` and `XDG_CONFIG_HOME` environment variables override the Codex and OpenCode base directories. Existing configured targets remain unchanged. For other agents, sm uses the user directory from the Vercel `skills` API when it is available and unique. If multiple agents have the same default path, configure `--path` or explicitly choose `--scope global`. The explicit `global` and `project` scopes use Vercel defaults, which may differ from sm’s user default. Run `sm agents --json` to see the sm default in `defaultSkillsDir` and the Vercel global default in `globalSkillsDir`. For a target with a symlink or Windows junction, sm records its resolved path and stops if that destination changes.

## Environments

Windows, WSL and Linux have separate Agent targets, installed entries and CLI bindings. The default environment is based on the operating system, not the machine or WSL distribution. Sources and the shared store are common to environments in the same state root. An Agent present in one environment is not automatically installed in another. Git synchronization is managed by the user.

Use `sm env-local windows --json` to preview marking only Windows as locally used, or `sm env-local windows,wsl --json` when both are used. Apply the exact preview with `--apply --expect PLAN_ID --json`, or confirm `--apply` interactively. The list identifies system platforms, not custom environment names: for example, a Windows environment named `office` is usable when `windows` is marked. The list is local to this checkout and does not remove other environments' shared registrations. A configured list restricts maintenance to marked platforms.

Use `sm env-use NAME --json` to preview the persistent default selection for the current platform. Selection priority is `--env`, `SKM_ENV`, the local selection, then the system default. The local list and selections are stored in `skill-manager/local/environments.json`, which the repository owner must exclude using their own Git ignore rules. sm does not create or modify Git ignore files; forcing an add can still include them. The previous selection is migrated once and its old file is left intact. Separate Git checkouts have separate local markers; Windows and WSL sharing one physical checkout share the list but keep separate platform selections. Shared installs and conversions create a `skill-manager/local/<platform>/<skill>` intermediary for the current platform. An update changes that intermediary for all Agents already sharing the skill on this platform; installing or removing it affects only the selected Agents. Other platforms keep their own versions. If a managed link points through the expected intermediary to a missing registered store directory, an update can preview and restore it from the verified source. Changed or unverifiable links remain blocked.

```sh
sm envs --json
sm env-local windows --json               # preview local availability; apply the exact preview
sm env-confirm NAME --json                # preview confirming maintenance of a skill
sm migrate --json                         # preview a version 1 manifest migration
sm migrate --apply                        # back up and migrate the current environment
sm env-import dsh --path /absolute/path --json  # preview importing an unassigned legacy agent
```

Migration keeps old entries whose paths do not match the current platform as unassigned, including their original target paths. Importing only records the chosen path and entries; it does not install skills. The full previous manifest is saved in a backup. Version 1 clients cannot use the migrated manifest. Separate repository checkouts have separate files; Git synchronization remains the user's responsibility.

Updates keep the two newest tracked versions and retain older versions until every environment bound to the skill has advanced at least two tracked versions beyond them. Referenced, modified and unidentified versions remain protected. Maintenance timestamps are recorded per environment and skill in the shared manifest. The first `sm envs` observation initializes missing timestamps in that manifest; successful installation, update, local declaration, binding or `sm env-confirm` refreshes the current environment. After three UTC calendar months, `sm envs` and relevant update previews remind you; they do not delete or rebind a stale environment. The other platform maintains itself. Update previews list version and backup cleanup candidates; changed candidates require a new preview.

Plugin version status is informational: Codex and Claude Code are compared only when an installed plugin, its repository, its skill and a version-like tracking ref can be verified. Other Agents or ambiguous data report unknown. Matching version labels do not prove compatibility; a mismatch or unknown result does not block installation or updates.

## Commands

The table covers every command. `NAME` is a skill name, `SOURCE` is a source, and `AGENTS` is a comma-separated list of agent IDs (for example, `codex,claude`). Square brackets mark optional arguments. Write commands preview by default; add `--apply` to review and confirm in a terminal. See the agent workflow below for non-interactive writes.

| Command | Purpose |
| --- | --- |
| `sm` | Show common commands grouped by purpose |
| `sm help` / `sm -h` / `sm --help` | Show the full command reference |
| `sm --version` (`-v`) | Show the version |
| `sm init --root PATH` | Configure the state root |
| `sm agents` / `sm detect` | List supported agents / detect installed agents |
| `sm find QUERY` | Search skills.sh |
| `sm targets` / `sm target AGENT [--path PATH \| --scope user\|global \| --scope project --project PATH] [--preserve-local]` | Inspect targets / configure or migrate a target |
| `sm list` (`ls`) | List skills and management status |
| `sm add-source NAME SOURCE --agent AGENT [--mode shared\|copy] [--ref REF] [--cli CLI --cli-version VERSION]` (`add`) | Register a source without installing |
| `sm install NAME --agent AGENTS [--source SOURCE] [--mode shared\|copy] [--ref REF] [--cli CLI --cli-version VERSION] [--takeover]` | Install a registered skill, or register and install from a source |
| `sm check [NAME] [--agent AGENT]` (`c`) | Check registered skills for updates |
| `sm diff NAME --agent AGENT` | Preview a skill update |
| `sm update NAME --agent AGENTS [--replace-local] [--with-cli [--cli-version VERSION]]` (`up`) | Preview an explicit batch update |
| `sm remove NAME --agent AGENTS` (`rm`) | Preview removal from selected agents |
| `sm purge SHARED_DIRECTORY` | Preview cleanup of orphaned shared files |
| `sm adopt NAME --source SOURCE --agent AGENTS [--ref REF] [--baseline-ref COMMIT] [--cli CLI --cli-version VERSION] [--takeover] [--preserve-local]` | Verify and register an existing installation |
| `sm share NAME --agent AGENTS` | Convert compatible installations to shared links |
| `sm local NAME --agent AGENTS` | Declare installed content local |
| `sm bind NAME --source SOURCE --agent AGENTS [--ref REF] [--cli CLI --cli-version VERSION] [--replace-local]` | Bind local content to a verified source |
| `sm envs` / `sm migrate` / `sm env-import AGENT [--path PATH]` | Inspect environments / migrate a version 1 manifest / import an unassigned agent |
| `sm env-local PLATFORMS` / `sm env-use NAME` / `sm env-confirm NAME` | Set local platform list / select a default / confirm current-platform maintenance |
| `sm abandon AGENT [--in ENVIRONMENT\|unassigned]` | Stop managing an agent while preserving installed files where possible |
| `sm backups` / `sm backup-export NAME --path DIRECTORY` | List backups / export one into a new directory |
| `sm backup-migrate` / `sm backup-rm NAME` / `sm backup-gc` | Migrate verified legacy backups / remove a record / collect unreferenced objects |
| `sm map-cli NAME --source SOURCE --package PACKAGE --bin BIN --cli-version VERSION --ref REF` | Register a verified CLI-to-skill version mapping |
| `sm sync-cli BIN --source SOURCE --package PACKAGE --agent AGENTS --cli-version VERSION --ref REF [--replace-local]` | Synchronize a CLI and its registered shared skills |
| `sm sync lark` | Reconcile the local status of managed Lark skills |

Common options: `--json` emits structured output; `--root PATH` temporarily selects the state root; `--env NAME` selects an environment (also via `SKM_ENV`); `--apply --expect PLAN_ID --json` applies the exact preview after host approval. `--ref` selects a Git tracking ref and `--mode` selects shared links or independent copies. Command-specific options apply only where shown above; `add`, `diff`, `update`, and `remove` report missing required arguments and show usage.

Use `sm install -h` or `sm install --help` for that command’s purpose, arguments, and an example; the same help options work with other commands and aliases. Unknown commands report an error. Running `sm` alone shows common commands grouped by purpose.

For example, after registering the `sm` skill, check for updates and review and confirm an update when needed:

```sh
sm check sm --agent codex
sm update sm --agent codex --apply
```

For scripting or explicit selection:

```sh
sm add-source <skill> <source> --agent codex --mode copy --apply
sm diff <skill> --agent codex
sm update <skill> --agent codex --apply
sm rm <skill> --agent codex
sm rm <skill> --agent codex --apply
```

A source registration records a baseline only when the entire existing file tree matches the source. Shared updates affect all links to that shared content; the displayed list only includes references registered with sm. Vercel lockfiles are not modified or synchronized with sm. Removal applies to the selected registered agents. If another configured agent uses the same physical path, sm keeps that path. After the last reference is removed, shared files can be reviewed and cleaned up separately. Modified or unverifiable content stops the batch.

`sm list --json` reports a remote skill changed from its baseline as `modified`; it does not silently change ownership. An unknown baseline is reported as `unknown-baseline`. Python `__pycache__`, `.pyc`, and `.pyo` files are ignored when comparing skill content. When an update finds changes, choose whether to sync the remote content (with a backup) or keep the files and declare them local. An installed skill without a known source can likewise be declared local or bound to a source you specify.

```sh
sm local NAME --agent 'codex,claude' --json
sm bind NAME --source OWNER/REPO --agent 'codex,claude' --json
```

These commands preview changes. Apply the chosen preview using the approval flow below, or use `--apply` in a terminal to review and confirm. Declaring or binding affects the selected agents in the current environment. When other registrations share the same stored content, sm forks the selected links into a separate stored version rather than modifying the other registrations. A local skill has no active remote source; a previous source remains as `historicalSource`, and `sm check` skips remote checks for it. Binding verifies the source first. If its content differs, choose whether to keep the local files or preview binding with `--replace-local`; replacement backs up the files. Network or authentication errors do not establish that a skill is local.

For agents, a blocked JSON preview may include `code: "LOCAL_CHANGES"` with `sync` and `local` choices, or `code: "SOURCE_REQUIRED"` with `local` and `bind` choices. Ask the user, collect any `requiredInputs`, then preview the selected `args` before requesting approval. Terminal output lists follow-up commands; preview the chosen command, then add `--apply` and confirm.

To move managed files with unknown baselines or local edits without changing their contents, preview `sm target AGENT --path PATH --preserve-local --json`. Apply the same command after approval. sm retains the original baseline and backs up the moved contents.

## Agent and scripted use

Writing commands preview by default. Add `--json` for the affected targets, status, and preview digest. Installation, update, and removal accept a comma-separated list of agents.

```sh
sm install NAME --source OWNER/REPO --agent 'codex,claude' --json
sm update NAME --agent 'codex,claude' --json
sm rm NAME --agent 'codex,claude' --json
```

`install --source` records the source and installs the files in one operation. To install an already registered skill, omit `--source`. Use `add-source` to register a source separately.

For an approved host write, repeat the preview with the same arguments and add `--apply --expect PLAN_ID --json` using its `planId`. In a terminal, use `--apply` to review and confirm the batch there. If a target, source revision, installed file, or ownership changes, request a fresh preview. Use `sm purge DIRECTORY` to preview orphaned shared files and confirm that operation separately.

## Adopt and share existing skills

Use the direct commands to manage skills you already have. Each command previews the full Agent selection by default.

```sh
sm adopt NAME --source OWNER/REPO --agent 'codex,claude' --json
sm share NAME --agent 'codex,claude' --json
```

`adopt` verifies the full local file tree against the source, then records or corrects its baseline while keeping the installed files in place. Pass `--baseline-ref COMMIT` to verify an older installed revision and `--ref REF` to set the revision to track. An existing CLI binding can be carried forward with a verified ref, or set explicitly with `--cli` and `--cli-version`.

`share` uses compatible, verified installations to create or reuse one shared directory. Compatibility covers the source, tracking ref, installed revision, CLI binding, and complete file tree. sm backs up the affected copies before switching their links and rolls back a failed batch. Use `sm list --json` to verify sources, refs, commits, bound CLIs, and the shared paths.

Run the same command with `--apply` in your own terminal to confirm the entire batch once. After the host has approved the exact write command, an agent can repeat the same arguments with `--apply --expect PLAN_ID --json`, using the `planId` from the preview. Configure the host to require approval for the write and to protect the managed directories. The digest binds the approved proposal to the actual state. If the target, content, configuration, or verified source changes, request a fresh preview.

## Update multiple skills with one CLI

For registered shared skills tied to the same CLI, `sync-cli` previews and updates them together. CLI-owned skills still require explicit takeover. If the CLI is already at the target version, it is not reinstalled. Supply the verified package, exact CLI version and upstream Git ref; select the intended Agents when only syncing skills, or every affected Agent when upgrading the CLI. Add `--replace-local` only when the user has chosen to replace preserved local differences. sm backs up all affected shared content and attempts to restore both files and CLI if an update fails.

```sh
sm sync-cli lark-cli --source larksuite/cli --package @larksuite/cli --agent 'codex,claude' --cli-version 1.0.101 --ref v1.0.101 --replace-local --json
```

## Backups

sm retains skill versions in `skill-manager/store/` and consolidates recovery information in `skill-manager/backups/backup-info.json`; new backups are not compressed. Use a backup name to export the original `manifest.json`, `paths.json` and files to a new directory. File permissions and modification times are restored where supported. Original creation times are recorded in the index; portable export cannot set them on every platform.

```sh
sm backups --json
sm backup-export BACKUP_NAME --path /absolute/new-directory --json
sm backup-migrate --json
sm backup-rm BACKUP_NAME --json
sm backup-gc --json
```

`backup-migrate` previews verified old compressed records and migrates supported records without compressing new backups. Records that cannot be safely classified are reported and retained. `backup-rm` removes only the selected record; `backup-gc` separately previews and removes unreferenced legacy objects after checking all records. Update backups are associated with their versions; referenced, modified, failed and unclassified data remain protected. Interrupted migration or cleanup leaves temporary entries for inspection; do not discard them without checking.

Explicit shared-directory cleanup refuses existing backup references and keeps a separately stored, recoverable snapshot for its own backup. Do not delete historical backups merely to bypass that protection.

## Skills tied to a CLI

Some skills must match a specific CLI version. Do not assume a version in `SKILL.md` proves that relationship.

- `lark-*` and `agent-browser` are external by default. For a new installation, `sm install NAME --source OWNER/REPO --agent AGENTS --takeover --ref REF --cli CLI --cli-version VERSION --json` explicitly requests takeover. To take over an existing skill, use `sm adopt NAME --source SOURCE --agent AGENTS --takeover --ref VERIFIED_REF --cli CLI --cli-version VERSION --json`. The CLI and version must match the installed tool.
- When the local tree differs from the verified upstream snapshot, `--preserve-local` records both and preserves the local files. Such entries cannot be updated or removed by default. To replace the preserved differences with upstream content, preview `sm update NAME --agent AGENTS --replace-local --json`; the applied batch backs up the original. The recorded commit identifies the upstream comparison snapshot, not an assertion that a locally modified tree is identical to that commit. Sharing identical preserved copies is supported.
- For `agent-browser`, manage the discovery entry only; the matching runtime instructions remain available through `agent-browser skills get core`. Running `lark-cli update` separately can change managed files; inspect for conflicts before updating with sm.
- For other skills declaring `metadata.requires.bins`, provide the verified CLI name, exact version, and matching upstream Git ref. sm checks the installed CLI version during registration, checks, and updates. Multiple declared CLIs are not supported by this general update path.

```sh
sm add-source <skill> <source> --agent codex --ref <git-ref> --cli <cli-name> --cli-version <exact-version> --apply
```

The CLI-to-ref relationship comes from an upstream declaration or an explicitly registered mapping. CLI dependencies mentioned only in prose cannot be detected automatically.

### Reconcile Lark's skill status

When sm manages Lark skills, it verifies the installed CLI, upstream commit, shared links and complete managed skill contents before reconciling Lark's local status. Installation, update and CLI group synchronization include the status change when the managed skills agree. If they do not, sm explains why it cannot update the status; it does not install unselected skills.

```sh
sm sync lark --json
sm sync lark --apply
```

Use the first command to preview a status-only repair. A host-approved agent can repeat it with `--apply --expect PLAN_ID --json`; a terminal user can review and confirm with `--apply`. sm keeps the exact previous status in its deduplicated backup. The active environment's Lark configuration is used, including `LARKSUITE_CLI_CONFIG_DIR`. Avoid running `lark-cli update` as a status repair: it can change or add skills. Preview resolves the installed native binary without running a package wrapper; if the entry or binary cannot be verified, it stops rather than downloading or repairing the CLI.

### Upgrade a CLI and its skill together

If the CLI was updated separately, `sm update` selects the verified mapping for the installed CLI and updates the skill and its binding without reinstalling the CLI. All Agents already sharing that skill on the current platform follow the same version; no additional Agents are installed. If no matching mapping is available, verify and register one first. A verified mapping for the same CLI version can be revised with `sm map-cli` after reviewing its preview.

`sm update NAME --agent 'codex,claude' --json` includes `cliUpgrade` when sm verifies a matching global CLI and a newer mapped release. Add `--with-cli` to include it in the approval. Use `--cli-version VERSION` with `--with-cli` to select a particular mapped version.

```sh
sm map-cli NAME --source OWNER/REPO --package @scope/cli --bin tool --cli-version 2.0.0 --ref v2.0.0 --apply
sm update NAME --agent 'codex,claude' --with-cli --json
sm update NAME --agent 'codex,claude' --with-cli --apply
```

A maintainer can put `sm-cli-versions.json` next to `SKILL.md` in the tracked repository's default branch. The document has `version: 1`, `package`, `bin`, and a `versions` array. Each entry contains the exact CLI `version`, skill Git `ref`, and full Git `commit`. Map the version to a verified skill commit before adding the declaration.

sm checks the global npm, pnpm, Yarn Classic (v1), or Bun package providing the executable on PATH, the registry metadata, and other skills bound to that command. Review the exact upgrade and recovery commands in the preview. If the skill write fails, sm attempts to restore the previous package version under the same approval and reports the final CLI and skill states. Project dependencies and lifecycle script side effects are outside this recovery scope. Yarn 2+ does not provide a persistent global install; ambiguous ownership or registry configuration blocks automatic upgrades rather than guessing. On Windows, Bun shim format v5 is verified; unknown formats and registry settings that cannot be resolved safely are rejected.

> [!WARNING]
> The published package bundles `skills` with the patched `tar` version verified by the package checks.

## Data protection and recovery

sm does not traverse symlinks or junctions inside a skill. A directory lock prevents concurrent writes, and failed writes attempt to restore the old directory. Batch changes and migrations save recovery information under `skill-manager/backups/` and retain skill contents in `skill-manager/store/`; these can contain private data. A crash or power loss may leave `.skillmgr-old-*`, `.skillmgr-new-*`, `.sm-old-*`, `.sm-new-*`, `.sm-rm-*`, `.sm-move-*`, `.sm-batch-*`, or `.skillmgr-lock`: first ensure no operation is running, then inspect the backup and retained paths before recovering anything. System directories, plugin caches, and unregistered skills are not automatically taken over. Do not put source credentials in URLs.

## Agent skill

The repository includes the `skills/sm/` skill and its supporting references for agents that use the CLI. After configuring your sm state root and Codex target, preview and confirm the installation:

```sh
sm install sm --source hkwuks/sm --agent codex --apply
```

Replace `codex` with your configured agent. The skill is maintained in this repository and is not included in the npm package.
## Develop

```sh
npm ci
npm run typecheck
npm test
npm pack --dry-run
```

See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_STYLE.md](CODE_STYLE.md), and [RELEASE.md](RELEASE.md). To uninstall the published package, run `npm uninstall -g @hkwuks/sm`.

Windows backups containing NTFS alternate data streams are left untouched during compaction; creating or exporting a backup that would lose those streams is blocked.

`sm list --json` exits with code 2 when a configured or registered agent is unavailable; the JSON still contains the available results and an `unavailable` row. Unconfigured agents with no detected directory are omitted.

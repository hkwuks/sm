<div align="center">

# sm

### Manage agent skills without losing control of where they live.

**Shared when you want it. Independent when you need it. Review before every update.**

[![Node.js 22.20+](https://img.shields.io/badge/Node.js-22.20%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Powered by skills](https://img.shields.io/badge/source-Vercel%20skills-111111?style=for-the-badge)](https://github.com/vercel-labs/skills)

[Get started](#get-started) · [How it works](#how-it-works) · [Commands](#commands) · [CLI versions](#skills-tied-to-a-cli) · [中文](README.zh-CN.md)

</div>

`sm` manages skills for multiple coding agents without replacing their skills directories with one shared directory. Choose a target for each agent, register a source, inspect changes, and apply only the updates you want.

## Why sm?

- **Per-agent targets.** Use a custom directory or a supported Vercel `skills` project/global default. A custom target must also be configured in the agent itself.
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

Choose targets from the menu or configure them directly. The manifest and shared store live in `skill-manager/` under the state root. Shared content uses readable directories such as `store/sm`; another source or version with the same name gets a unique suffix such as `store/sm-2`. Agent targets can point to different directories; shared links and independent copies are chosen per registered skill. If multiple agents resolve to the same physical directory, sm reports that overlap. Shared update reports cover registered references and may not include external links.

```sh
sm target codex --path /absolute/path/to/codex/skills --apply
sm target claude --scope global --apply
sm target codex --scope project --project /absolute/path/to/project --apply
# Existing managed skills: preview first, then confirm a backed-up migration
sm target codex --path /new/path/to/codex/skills
sm target codex --path /new/path/to/codex/skills --apply
```

Default paths come from the installed Vercel `skills` API. Run `sm agents` to list supported IDs. For a target with a symlink or Windows junction, sm records its resolved path and stops if that destination changes.

## Commands

| Command | Purpose |
| --- | --- |
| `sm` | Open the interactive menu |
| `sm list` | List skills and their management status |
| `sm add` | Interactively register a source and storage mode |
| `sm check` | Check registered skills for updates |
| `sm diff` | Choose a skill and preview changes |
| `sm up` | Choose a skill, preview, and confirm an update |
| `sm targets` | Show configured agent targets and overlaps |
| `sm agents` | List agent IDs supported by Vercel `skills` |
| `sm detect` | Detect installed agents using the `skills` API |
| `sm find <query>` | Search skills.sh using the `skills` API |
| `sm rm <skill> --agent <agent>` | Preview removal from one agent |

For scripting or explicit selection:

```sh
sm add-source <skill> <source> --agent codex --mode copy --apply
sm diff <skill> --agent codex
sm update <skill> --agent codex --apply
sm rm <skill> --agent codex
sm rm <skill> --agent codex --apply
```

A source registration records a baseline only when the entire existing file tree matches the source. Shared updates affect all links to that shared content; the displayed list only includes references registered with sm. Vercel lockfiles are not modified or synchronized with sm. Removal applies to the selected registered agents. If another configured agent uses the same physical path, sm keeps that path. After the last reference is removed, shared files can be reviewed and cleaned up separately. Modified or unverifiable content stops the batch.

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

For explicitly adopted CLI-owned shared skills, `sync-cli` previews and updates every registered skill bound to the named CLI together. Supply the verified package, exact CLI version and upstream Git ref; select every affected Agent. Add `--replace-local` only when the user has chosen to replace preserved local differences. sm backs up all affected shared content and attempts to restore both files and CLI if an update fails.

```sh
sm sync-cli lark-cli --source larksuite/cli --package @larksuite/cli --agent 'codex,claude' --cli-version 1.0.101 --ref v1.0.101 --replace-local --json
```

## Skills tied to a CLI

Some skills must match a specific CLI version. Do not assume a version in `SKILL.md` proves that relationship.

- `lark-*` and `agent-browser` are external by default. To take over an existing skill, use `sm adopt NAME --source SOURCE --agent AGENTS --takeover --ref VERIFIED_REF --cli CLI --cli-version VERSION --json`. The CLI and version must match the installed tool.
- When the local tree differs from the verified upstream snapshot, `--preserve-local` records both and preserves the local files. Such entries cannot be updated or removed by default. To replace the preserved differences with upstream content, preview `sm update NAME --agent AGENTS --replace-local --json`; the applied batch backs up the original. The recorded commit identifies the upstream comparison snapshot, not an assertion that a locally modified tree is identical to that commit. Sharing identical preserved copies is supported.
- For `agent-browser`, manage the discovery entry only; the matching runtime instructions remain available through `agent-browser skills get core`. Running `lark-cli update` separately can change managed files; inspect for conflicts before updating with sm.
- For other skills declaring `metadata.requires.bins`, provide the verified CLI name, exact version, and matching upstream Git ref. sm checks the installed CLI version during registration, checks, and updates. Multiple declared CLIs are not supported by this general update path.

```sh
sm add-source <skill> <source> --agent codex --ref <git-ref> --cli <cli-name> --cli-version <exact-version> --apply
```

The CLI-to-ref relationship comes from an upstream declaration or an explicitly registered mapping. CLI dependencies mentioned only in prose cannot be detected automatically.

### Upgrade a CLI and its skill together

`sm update NAME --agent 'codex,claude' --json` includes `cliUpgrade` when sm verifies a matching global CLI and a newer mapped release. Add `--with-cli` to include it in the approval. Use `--cli-version VERSION` with `--with-cli` to select a particular mapped version.

```sh
sm map-cli NAME --source OWNER/REPO --package @scope/cli --bin tool --cli-version 2.0.0 --ref v2.0.0 --apply
sm update NAME --agent 'codex,claude' --with-cli --json
sm update NAME --agent 'codex,claude' --with-cli --apply
```

A maintainer can put `sm-cli-versions.json` next to `SKILL.md` in the tracked repository's default branch. The document has `version: 1`, `package`, `bin`, and a `versions` array. Each entry contains the exact CLI `version`, skill Git `ref`, and full Git `commit`. Map the version to a verified skill commit before adding the declaration.

sm checks the global npm or pnpm package providing the executable on PATH, the registry metadata, and other skills bound to that command. Review the exact upgrade and recovery commands in the preview. If the skill write fails, sm attempts to restore the previous package version under the same approval and reports the final CLI and skill states. Project dependencies and lifecycle script side effects are outside this recovery scope.

> [!WARNING]
> The current `skills@1.10.1` dependency uses a `tar` version with high-severity security advisories. Use trusted sources and review the upstream fix status before installing skills.

## Data protection and recovery

sm does not traverse symlinks or junctions inside a skill. A directory lock prevents concurrent writes, and failed writes attempt to restore the old directory. Batch changes and migrations save the manifest, original paths, link targets and directory contents under `skill-manager/backups/`; these backups can contain private data. A crash or power loss may leave `.skillmgr-old-*`, `.skillmgr-new-*`, `.sm-old-*`, `.sm-new-*`, `.sm-rm-*`, `.sm-move-*`, `.sm-batch-*`, or `.skillmgr-lock`: first ensure no operation is running, then inspect the backup and retained paths before recovering anything. System directories, plugin caches, and unregistered skills are not automatically taken over. Do not put source credentials in URLs.

## Agent skill

The repository includes a standalone `skills/sm/SKILL.md` for agents that use the CLI. After configuring your sm state root and Codex target, preview and confirm the installation:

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

# Changelog

## Unreleased

## 0.0.18 — 2026-12-30

- Recover verified shared skill links when their registered store content is missing, while rejecting redirected or unsafe links.

## 0.0.17 — 2026-12-30

- Create one shared intermediary per platform and skill, migrate legacy direct links during updates, preserve per-Agent installation scope, and synchronize already-installed shared Agents.
- Leave Git ignore files to the repository owner instead of creating a local ignore file.
- Report verified Codex and Claude plugin version labels as informational status without blocking skill updates.

The repository skill is installed separately and is not included in the npm package. Real WSL host validation remains outstanding.

## 0.0.16 — 2026-12-29

- Persist the local environment list and platform selections inside the ignored shared-root marker, migrating the previous selection once.
- Keep other platforms' bindings and links unchanged during local declarations and source rebinding; retain older versions until all bound platforms have advanced two versions.
- Record per-platform skill maintenance, remind after three calendar months without automatically replacing or deleting another platform's version, and retain recoverable backups during explicit shared cleanup.

The repository skill is installed separately and is not included in the npm package. Real WSL host validation remains outstanding. Referenced or modified versions remain protected and can exceed the default retention count.

## 0.0.15 — 2026-12-29

- Persist the selected local environment outside the shared configuration, with per-invocation overrides and system-default fallback.
- Retain skill versions in the shared store and consolidate recovery information in the backup directory without creating compressed backups.
- Preserve referenced and locally modified versions, retain two versions by default, and migrate verifiable legacy backups without losing recovery data.

The repository skill is installed separately and is not included in the npm package. Real WSL host validation remains outstanding. Legacy backups that cannot be safely migrated remain in place.

## 0.0.14 — 2026-12-27

- Identify Windows, WSL, and Linux environments without binding registrations to individual machines.
- Retain two skill versions by default, protect referenced or modified versions, and align operation backup retention with retained versions.
- Preserve shared storage and agent links across versioned updates; legacy registrations remain recoverable through migration.

Unclassified backups and modified or referenced versions are retained for safety and can exceed the default retention count.

## 0.0.13 — 2026-12-25

- Synchronize skills with a separately upgraded CLI using a verified target mapping, without reinstalling the CLI.
- Keep shared skill versions in separate directories; update only selected agents and reuse matching shared content.
- Improve update previews, CLI group synchronization, mapping revisions and regression coverage.

The repository skill is installed separately and is not included in the npm package. Real WSL host validation remains outstanding.


## 0.0.12 — 2026-12-16

- Show grouped common commands and exit when running `sm` without arguments, instead of opening a numbered menu.
- Remove numbered menus; incomplete commands report missing arguments and usage, and conflicts show explicit follow-up commands.
- Preserve previews, terminal confirmation, backups, JSON choices, and command-specific help. Update the English and Chinese READMEs and repository skill.

Behavior change: interactive command menus are removed; use the documented commands and arguments. The repository skill is installed separately and is not included in the npm package. Real WSL host validation remains outstanding.

## 0.0.11 — 2026-12-16

- Add `sm help` and `-h` as global help entry points while preserving the default interactive menu.
- Show command-specific usage, option descriptions and examples for `-h` and `--help`; reject unknown commands.
- Update the English and Chinese READMEs and the repository sm skill with the new help workflow.

The repository skill is installed separately and is not included in the npm package. Real WSL host validation remains outstanding.

## 0.0.10 — 2026-12-16

- Complete the CLI help with supported commands, aliases, arguments and version-binding requirements.
- Expand English and Chinese command references and reorganize the repository sm skill around user workflows.
- Add regression coverage for command and option discovery in CLI help.

The repository skill is installed separately and is not included in the npm package. Real WSL host validation remains outstanding.

## 0.0.9 — 2026-12-14

- Reconcile Lark's skill state after verified installs, updates and CLI-linked operations; add `sm sync lark` for state-only repair, with backup and rollback.
- Support verified global CLI upgrades through npm, pnpm, Yarn Classic and Bun, while rejecting ambiguous ownership and temporary Yarn 2+ execution.
- Protect partial selections, unavailable agents, local modifications and stale previews without installing unselected skills.

Real WSL host validation remains to be completed on the target machine. CLI package-manager lifecycle scripts may affect files outside sm's rollback boundary.

## 0.0.8 — 2026-12-14

- Ask whether to sync or explicitly declare a modified skill local; offer structured Agent choices and equivalent terminal choices. Declare unknown-source installations local or bind them to a verified source later.
- Apply local ownership to all registered references sharing the same content, including other environments. Preserve historical sources, back up replacements, and restore files and manifest on binding failure.
- Allow abandoned or unassigned agents to stop blocking unrelated updates, while preserving accessible content and warning about inaccessible links.
- Preserve Windows backup paths containing non-ASCII characters and update the English, Chinese and project skill documentation.

WSL host validation remains to be completed on the target machine. Older sm versions do not understand explicitly declared local skill entries; upgrade each environment before managing the same manifest.

## 0.0.7 — 2026-12-13

- Partition agent targets, installed skills, and CLI bindings by environment while sharing source information and local skill content. Explicitly preview and back up migration from the version 1 manifest; retain unassigned agents for later import.
- Default to each agent's user-level skills directory, including `~/.codex/skills` for Codex, with explicit Vercel and custom targets still available.
- Deduplicate and compress backup content with independently restorable records and previewable export, compaction, removal, and cleanup. Preserve legacy backups containing NTFS alternate data streams.
- Isolate unavailable agents where safe, report partial JSON inventory through exit status, and preserve another environment's skill version during CLI-linked updates.

Breaking change: version 2 manifests require the new sm version. Older sm versions cannot read them. WSL host validation remains to be completed on the target machine.

## 0.0.6 — 2026-12-13

- Explicitly adopt CLI-owned Lark and agent-browser skills while preserving and identifying local changes; share compatible copies and detect later external modifications.
- Preview an explicit replacement of preserved local differences, with backups and rollback.
- Synchronize all selected shared skills bound to one verified npm or pnpm CLI in one batch, protecting other consumers and restoring prior state after failures.
- Clarify PowerShell multi-agent arguments and update the project skill instructions.

## 0.0.5 — 2026-12-13

- Add `sm target --preserve-local` to migrate managed skills with unknown baselines or local edits after explicit preview and backup, while retaining their existing update protections.
- Keep destination collision, ownership, stale-plan and missing shared-store checks in place, with rollback coverage for migration failures.

## 0.0.4 — 2026-12-13

- Adopt existing skills in place after verifying their full contents against an upstream source. A historical baseline can be verified separately from the ref to track.
- Move compatible copies across agents to one readable shared directory. sm backs up the copies, verifies the links, and rolls back a failed batch.
- Preview management commands directly as JSON and apply with the matching digest after host approval, or confirm the batch in a terminal. The old `sm plan` entry point has been removed.
- Install from a source in one operation, and install, update or remove a batch of agents with backups and rollback.
- Optionally upgrade a global npm or pnpm CLI with its skill when a verified package-to-Git mapping exists.
- Include source refs, installed commits, CLI bindings, and resolved shared paths in the JSON inventory.

## 0.0.3 — 2026-12-12

- Preview skill installations, updates, removals, target migrations, and other management operations with `sm plan … --json`.
- Apply changes directly from your terminal, for example with `sm update NAME --agent AGENT --apply`. sm shows the current diff and checks the state again after confirmation.
- Use the same confirmation flow from the interactive menu. Cleaning up the last shared copy requires a separate confirmation.
- Update the English and Chinese READMEs and the project skill with the CLI workflow.

## 0.0.2 — 2026-12-12

- Add `sm rm` with a preview, backups, and separate confirmation before removing the last known shared copy.
- Preview and migrate managed skills when an agent's target directory changes, while preserving local edits and files managed outside sm.
- Add `sm find` and `sm detect`. Show registered skills that are missing from their target.
- Use readable shared-store paths and document removal and migration in the project skill.
- Bundle `tar@8.1.7` with `skills` until Vercel publishes the fixed dependency. Verify the actual archive with npm and pnpm before publishing.

## 0.0.1 — 2026-12-11

- Add a CLI for managing agent skills in shared or independent directories.
- Support custom and Vercel default targets, update previews, local-change protection, and CLI version bindings.
- Provide English and Chinese documentation and npm installation.

Known limitation: `npm audit --omit=dev` reports high-severity advisories in the `tar` dependency used by `skills@1.10.1`. The upstream fix has not yet been published to npm. Use trusted skill sources and follow the upstream fix status.

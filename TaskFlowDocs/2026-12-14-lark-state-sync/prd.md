# Synchronize Lark skill state and support four CLI package managers
> Task version: v1
> Status: in_progress

## Goal

Keep Lark's own skill state consistent with verified sm-managed Lark skills and the active CLI. Support safe linked CLI upgrades for npm, pnpm, Yarn and Bun users.

## Task Kind

- Kind: defect

## Background / Confirmed Facts

- Windows `lark-cli` is 1.0.101; sm manages 25 official Lark skills for each of Codex and Claude at `larksuite/cli` tag `v1.0.101`, commit `ed1250820a5838b150a94488a8ecde50a0bdf009`. A full isolated comparison found all 25 shared trees identical to the tag.
- `~/.lark-cli/skills-state.json` still says 1.0.78 and contains 27 historical names. Lark reads this state to form the notice; sm does not currently update it.
- Existing linked upgrades support npm and pnpm only. The user requests npm, pnpm, Yarn and Bun. Yarn Classic supports global installations; Yarn 2+ removed `yarn global`, and `yarn dlx` is temporary. Bun permits custom global and bin directories.
- Completed task TF-20261212-12cdb1 covers npm/pnpm mapping and rollback, explicitly excluding external-tool-owned skills. This related task extends its result.

## Requirements

1. For sm-managed Lark install, update and CLI-linked synchronization, verify actual skill trees, active CLI version, upstream mapping and environment before reconciling Lark's state. Provide a short direct state-only repair command.
2. Check currently sm-managed installed Lark skills in the active environment. Do not add other skills or infer that unmanaged or abandoned Agents are synchronized. If managed evidence conflicts or is unavailable, do not write misleading state and report why.
3. State reconciliation is independent of CLI installation method; resolve Lark's configuration override and current OS. Do not read unrelated credentials.
4. Detect the actual global CLI owner for npm, pnpm, Yarn Classic and Bun; verify path, package, executable, exact version and registry, then use that same manager for an explicitly approved upgrade. Do not guess unknown, ambiguous or ephemeral ownership.
5. Preview all state, file and CLI effects using the existing JSON/digest and terminal protocol. On state write failure after mutation attempt rollback of files, manifest, CLI and state; report final state and restoration failures.
6. Preserve local-change, multi-environment, shared-reference, user selection and no-auto-install protections. Keep backups recoverable and deduplicated.
7. After isolated verification, use the corrected CLI to preview and repair this machine's 1.0.78 state against its verified 1.0.101 installation; preserve the original and verify the actual notice. Do not publish, upgrade global sm, or modify real skill contents.

## Acceptance Criteria

- Verify this machine's 25 skills and CLI before repair; afterward Lark reports aligned 1.0.101 state with no skill changes or unexpected installs.
- Exercise four real isolated global-manager installs, ownership, exact-version upgrade and failures on supported platforms; do not treat Yarn 2+ temporary execution as global installation.
- Partial selections, untracked skills, modified files, unknown baselines, mismatched CLI, malformed state, changed paths and stale previews never produce a false current state.
- Test rollback before and after persisted state writes; previews and cancellations are read-only. Windows and WSL/Linux use their own Lark state; abandoned Agents do not block unrelated work.

## External Facts

- Depends on external facts: yes
- Source: https://github.com/larksuite/cli/blob/v1.0.101/internal/skillscheck/check.go
- What it settled: The version notice compares the CLI version with stored state.
- Source: https://github.com/larksuite/cli/blob/v1.0.101/internal/skillscheck/state.go
- What it settled: The state fields and skill lists have explicit meanings.
- Source: https://raw.githubusercontent.com/larksuite/cli/v1.0.101/scripts/run.js
- What it settled: The npm wrapper may restore or download a binary even for a version query; preview must not execute it.
- Source: https://raw.githubusercontent.com/larksuite/cli/v1.0.101/package.json
- What it settled: The official npm package declares its wrapper as the bin entry.
- Source: https://github.com/larksuite/cli/blob/v1.0.101/internal/core/workspace.go
- What it settled: `LARKSUITE_CLI_CONFIG_DIR` overrides `~/.lark-cli`.
- Source: https://classic.yarnpkg.com/en/docs/cli/global/
- What it settled: Yarn Classic exposes global installation, bin and directory commands.
- Source: https://yarnpkg.com/migration/guide
- What it settled: Yarn 2+ removed global installation; `dlx` is temporary.
- Source: https://bun.com/docs/pm/cli/add
- What it settled: Bun global installation locations may be configured.
- Source: https://bun.com/docs/pm/cli/pm
- What it settled: Bun exposes global bin and list commands.
- Source: https://bun.com/docs/pm/npmrc
- What it settled: Registry and scoped settings come from npmrc, bunfig and environment in a defined order; conflicting or unsupported values must stop safely.
- Source: https://gist.github.com/Randomblock1/c3476d59e660de7ec849f9041079199a
- What it settled: The Windows Bun v5 shim layout can be checked against its target; actual Bun 1.4.5 fixtures corroborated the layout.
- Source: https://docs.npmjs.com/cli/v11/configuring-npm/folders/
- What it settled: npm global package and executable locations vary by platform.
- Source: https://pnpm.io/cli/bin
- What it settled: pnpm exposes its effective global executable directory.

## In Scope

Lark state adapter and direct repair; transaction integration; npm/pnpm/Yarn Classic/Bun global CLI ownership and linked upgrades; tests, CI prerequisites, bilingual docs and project-local sm skill.

## Out of Scope

Background upgrades, guessed ownership, Yarn 2+ `dlx` as an installed global CLI, unknown third-party state formats, user-global sm upgrade, publication, unrelated Agents and real WSL host changes.

## Risks / Deferred Items

- Lark state affects later native sync planning: preserve field semantics and do not mark unverified skills updated.
- State, binary, sm manifest and files can change concurrently. CLI lifecycle scripts can have effects outside the rollback boundary.
- Only npm and pnpm are installed on this host; use isolated Yarn Classic and Bun runtimes instead of modifying the user's global setup.

## Open Questions

- None after the user's choices; resolve routine implementation details within these boundaries.

## Capability Contributions

- [PRD] `agent-skills:debugging-and-error-recovery` | prd.md#Requirements | Reproduced the notice and compared all 25 installed skill trees to the immutable upstream tag.

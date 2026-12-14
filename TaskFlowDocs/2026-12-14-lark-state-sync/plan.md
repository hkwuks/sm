# Plan — Lark state reconciliation and four package managers
> Task version: v1
> Status: in_progress

## Spec Pointers

- `spec.md`

## Reference Pointers

- `prd.md#External Facts`, `spec.md#Interfaces, Data Flow, and Contracts`, `CONTRIBUTING.md`, `CODE_STYLE.md`, `.github/pull_request_template.md`.

## Repository Asset Checks

- CI: uses | .github/workflows/ci.yml | Run Windows and Ubuntu typecheck, tests and installed-package verification; add pinned isolated Yarn Classic/Bun test prerequisites if required.

## Related Tasks

- TF-20261212-12cdb1, `TaskFlowDocs/achieved/2026-12-13-cli-skill-upgrade/`: completed npm/pnpm CLI mapping and rollback. This task adds Lark's state and extends manager ownership; the old task excluded externally managed skill state.

## Skills / Tools Used

- [PRD] Declared `agent-skills:debugging-and-error-recovery`: reproduce actual notice and verify installed trees.
- [Spec] Declared `agent-skills:source-driven-development`: map official Lark, Yarn and Bun contracts to the design.
- [Plan] Declared `agent-skills:planning-and-task-breakdown`: order the state, manager, transaction and real-machine validation steps.
- [Test] Declared `agent-skills:test-driven-development`: write failing behavior and recovery tests before implementation.
- [Review] Invoked `agent-skills:code-review-and-quality`: examined state evidence, rollback, manager ownership and platform-specific paths.

## Capability Contributions

- [PRD] `agent-skills:debugging-and-error-recovery` | prd.md#Requirements | Reproduced the notice and compared all 25 managed skills against the verified upstream tag.
- [Spec] `agent-skills:source-driven-development` | spec.md#Interfaces, Data Flow, and Contracts | Mapped Lark state and four package managers to safe path, source and transaction checks.
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Steps | Ordered ownership, state adapter, transactional integration and installed-package verification.
- [Test] `agent-skills:test-driven-development` | plan.md#Step 1 — Lark state and manager evidence | Requires failing behavior tests before each implementation and real isolated package-manager fixtures.
- [Review] `agent-skills:code-review-and-quality` | plan.md#Verification / Review | Found and fixed missing or unavailable Lark registrations blocking installed agents; added regression tests.

## Preconditions

- User chose automatic Lark state checks for install, update and CLI-linked operations, plus a status-only repair; verify currently managed skills without adding others; on write failure attempt rollback and report final state.
- User clarified that users may not use pnpm and chose npm, pnpm, Yarn and Bun. Yarn Classic global installs are supported; Yarn 2+ `dlx` is not a persistent global installation.
- Obtain approval for this plan before implementation. Real state repair is limited to the current Windows environment and follows isolated verification and a fresh preview.

## Plan Review

- Verdict: sound
- Coverage: The four package managers, Lark state schema, no-added-skills scope, manager-neutral repair, partial failure recovery and actual Windows state are covered; Yarn 2+ and real WSL limitations are explicit.
- Verifiability: Each step has an isolated fixture or actual installed-package check, including no-op/stale previews, full state and file rollback, PATH ownership and four real package managers.
- Layer ownership: The package manager adapter verifies actual ownership; the Lark adapter verifies status evidence; sm's existing transaction controls writes and rollback. Tests assert outcomes rather than masking failures.

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-14 19:02 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

Verify ownership and Lark evidence first, integrate transactional state changes second, then validate the packaged tool before repairing the current Windows state.

### Step 1 — Lark state and manager evidence

- Goal: Verify Lark status paths, source/CLI/skill evidence and four-manager global ownership in isolated environments.
- Dependencies: None.
- Files: `src/cli-packages.mts`, focused Lark adapter, types and tests.
- Implementation checklist:
  - [x] Add failing tests for Lark state validation, partial selections, malformed paths and source/version disagreement, then implement read-only reconciliation planning.
  - [x] Add real isolated Yarn Classic and Bun ownership/upgrade tests alongside npm/pnpm; implement manager-specific detection, registry lookup, exact install and rollback without assuming default paths.
  - [x] Verify Yarn 2+ `dlx`, manual or ambiguous installs cannot trigger an incorrectly attributed upgrade; status evidence remains manager-independent.
- Acceptance: All four supported global managers are verified and previewable; Lark state previews are based only on actual managed content and official evidence.
- Verification: Focused tests on Windows and Ubuntu with isolated package-manager roots, including custom paths and PATH shadowing.
- Rollback: Revert adapter changes; no real user state is touched.
- Status: done

### Step 2 — Transactional state repair and updates

- Goal: Add `sm sync lark` and reconcile state within approved Lark install, update and CLI-linked transactions.
- Dependencies: Step 1.
- Files: `src/skillmgr.mts`, state adapter, types and tests.
- Implementation checklist:
  - [x] Add direct read-only/JSON/terminal preview and approved apply, using exact state/file/CLI identity and digest; no-op operations offer state repair.
  - [x] Integrate state updates only after all relevant managed Lark entries match; do not install missing skills or touch other environments.
  - [x] Back up state; inject failures before and after persisted state writes and verify restoration of state, skill files, manifest and CLI; report any failed rollback.
- Acceptance: Approved changes reconcile state truthfully; modified skills, changed links, stale previews or failed writes never silently mark state current.
- Verification: Focused CLI and transaction tests with simulated partial state and concurrent changes.
- Rollback: Revert this step and use the captured state and sm backups for recovery.
- Status: done

### Step 3 — Documentation and packaged verification

- Goal: Deliver discoverable commands and prove shipped CLI behavior for all supported managers.
- Dependencies: Steps 1–2.
- Files: English/Chinese README, `skills/sm/SKILL.md`, package file list, tests and CI.
- Implementation checklist:
  - [x] Document state-only repair, state validation, failure recovery, four manager support and Yarn 2+/manual-install limitations.
  - [x] Run strict typecheck, full suite, package verification and informational audit; exercise actual npm/pnpm/Yarn Classic/Bun global upgrades in isolated roots on Windows and Ubuntu CI.
- Acceptance: Published package contains the adapter, Agent guidance matches terminal behavior, and tests use real isolated manager installations.
- Verification: `npm ci`, `npm run typecheck`, `npm test`, `npm run verify:package`, `npm audit` and exact-head CI.
- Rollback: Revert code/docs; remove only verified project-local test fixtures.
- Status: done

### Step 4 — Repair this machine and hand off

- Goal: Use the verified built sm to repair the currently stale Lark state without reinstalling skills.
- Dependencies: Steps 1–3 and a fresh preview.
- Files: Existing Windows Lark state and recoverable backup only; no real skill content changes.
- Implementation checklist:
  - [x] Reverify CLI 1.0.101, 25 managed skills, sources, links and official state; preview exact state changes and backup with the built CLI.
  - [x] Apply the approved preview, then verify Lark's actual `--check --json` and sm inventory; confirm no skill links or contents changed.
  - [x] Record tests, platform limitations and actual result; prepare an authorized PR handoff without merging or publishing unless requested.
- Acceptance: The Windows state is truthful and current, the notice is resolved, and the previous state can be restored.
- Verification: Actual CLI status and before/after snapshots; WSL real-host validation remains deferred.
- Rollback: Restore the backed-up state only after checking it has not been independently changed.
- Status: done

## Checkpoints

- After Step 1, review actual package/bin attribution and state evidence. After Step 2, prove rollback and stale-preview protections. Before Step 4, check the exact built package and present its real preview.

## Verification / Review

- 2026-12-14 Step 4: Real Lark state is 1.0.101 and in sync; verified backup, 50 links and 526 unchanged files.

- 2026-12-14 Step 3: Exact-head CI 49291371660 passed on Windows and Ubuntu including package verification.

- 2026-12-14 Step 1: Four real isolated managers passed on Windows and Ubuntu CI; Yarn 2+ is rejected.

- 2026-12-14 Step 2: Windows: state-only, install, update and linked CLI rollback tests pass; no-op update offers state repair

- Read-only Windows investigation: CLI 1.0.101; stale state 1.0.78 with 27 old names; 25 current skills for each of Codex and Claude; all 25 shared trees match official tag `v1.0.101` / commit `ed1250820a5838b150a94488a8ecde50a0bdf009` byte-for-byte, ignoring runtime caches.
- Official Lark CLI supports an embedded JSON skill list and a `LARKSUITE_CLI_CONFIG_DIR` override. The installed host has npm and pnpm but not Yarn or Bun; use isolated runtimes for the latter.

- Implementation progress: Lark state-only reconciliation and install, update and CLI-group transaction integration are implemented, including first-install takeover, no-op state repair, exact backup and rollback. Official source and CLI catalogues must match. Missing config directories are created only on apply and removed on rollback if still empty.
- Windows verification: full suite 127 passed, one Windows file-symlink case skipped for missing privilege; after subsequent focused changes, Bun registry tests and the no-op Lark update test passed. Real isolated npm, pnpm, Yarn Classic and Bun scoped package upgrades and rollbacks passed. Bun custom npmrc and bunfig scopes are verified where unambiguous; unsupported combinations fail closed. npm and pnpm packaged installs passed; informational audit found zero vulnerabilities.
- Incident: an early pnpm fixture set PNPM_HOME without overriding user-configured global paths and temporarily downgraded the user's global sm from 0.0.8 to 0.0.7. Restored with pnpm to 0.0.8 and verified. All subsequent fixture setup validates both effective global paths; tests verify real paths lie under the project .tmp before every install or rollback.
- Review found that a missing or unavailable Lark registration with old metadata could block installed agents. The check now excludes missing or unavailable targets before comparing their source and version; focused state-only and installation tests pass.
- Review found that the Lark npm wrapper may restore or download a binary even for version checks. All Lark observation and linked version checks now resolve and fingerprint the native executable without running the wrapper; fake mutating-wrapper tests and actual npm, pnpm, Yarn and Bun installations passed on Windows. A later full Windows suite passed 129 tests with one symlink-privilege skip; subsequent shim comment parsing changes were covered by a focused regression and rechecked against all four real installation layouts. The final exact-head CI remains required.
- Exact-head CI on 8ffdd4d135dab42c47991c60b2c59cb738646a70 passed on Windows and Ubuntu, including isolated npm, pnpm, Yarn Classic and Bun upgrades and rollback, package verification and informational audit: https://github.com/hkwuks/sm/actions/runs/49291371660. The first Ubuntu run exposed pnpm's `$basedir_abs` shell shim; the manager ownership check and read-only Lark resolver were corrected and the POSIX regression now passes on Ubuntu. These test fixtures are owned by the CLI packaging layer; no existing expectations were weakened.
- Local `npm run typecheck` passed. `npm test` passed 123, failed 0, skipped 7 when manager fixtures and Windows file symlink privilege were not enabled; the separately configured real manager tests all passed in CI.
- Windows state repair: built sm previewed and applied 1.0.78 to 1.0.101 for 25 verified skills in Codex and Claude. Native `lark-cli update --check --json` reported `in_sync: true`, 25 official skills. Before and after snapshots confirmed 50 links, 25 stores, 526 files and the manifest unchanged. Backup `sync-lark-2026-12-14T13-00-31-898Z-d51e33c2-6578-4178-b44a-7d2a6cf1b41a` contains the original state, whose decompressed SHA-256 matches `6655b60eb42364f4801cd837ec06ce8d406a88d1cc180fe17a6e3171adba3be9`.
- Remaining limitation: WSL real-host acceptance remains deferred to the user's other machine. No npm package has been published and the global sm remains 0.0.8.

## Change Log

- v1: Added Lark state integration and expanded linked CLI upgrade support per user choices.
- v1 work revision: Added first-install takeover, missing-directory rollback, real four-manager fixtures and safeguards after the pnpm isolation incident.

## Follow-ups

- Real WSL validation must occur on its target machine. Publishing and globally upgrading sm require separate explicit requests.

## Version History

- v1 — planning.

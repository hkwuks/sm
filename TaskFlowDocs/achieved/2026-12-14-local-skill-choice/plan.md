# Plan — Explicit local skill decisions
> Task version: v1
> Status: completed

## Spec Pointers

- `spec.md`

## Reference Pointers

- `prd.md#Requirements` and `spec.md#Interfaces, Data Flow, and Contracts` define the ownership, choice and source-binding contracts.
- `CONTRIBUTING.md`, `CODE_STYLE.md`, `.github/pull_request_template.md`, and `.github/workflows/ci.yml` govern review and verification.

## Related Tasks

- Follow-up to draft PR #16 on `fix/agent-isolation-local-status`; task worktree branch `fix/sm-local-decision` starts at its commit `7604bdd`.

## Skills / Tools Used

- [PRD] Declared `agent-skills:api-and-interface-design` — purpose: define user and Agent contracts; outcome: explicit ownership and failure boundaries; incorporated: PRD requirements.
- [Spec] Declared `agent-skills:api-and-interface-design` — purpose: specify CLI and JSON interfaces; outcome: actionable structured decisions; incorporated: spec interfaces.
- [Plan] Declared `agent-skills:planning-and-task-breakdown` — purpose: order implementable steps; outcome: focused checkpoints and rollback; incorporated: plan steps.
- [Test] Declared `agent-skills:test-driven-development` — purpose: validate behavior before implementation; outcome: failing tests precede each change; incorporated: step verification.
- TaskFlow Git worktree entry and task commands manage this plan; project worktree lives at `.worktrees/sm-local-decision`.

## Capability Contributions

- [PRD] `agent-skills:api-and-interface-design` | prd.md#Requirements | Split ownership, shared effects, source failures and Agent/terminal behavior into verifiable contracts.
- [Spec] `agent-skills:api-and-interface-design` | spec.md#Interfaces, Data Flow, and Contracts | Defined direct commands, structured choices, error semantics and read-only versus approved-write boundaries.
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Steps | Ordered ownership, decision UX and binding implementation with focused verification and rollback checkpoints.
- [Test] `agent-skills:test-driven-development` | plan.md#Step 1 — Explicit local ownership | Requires failing behavior tests for shared ownership and recovery before implementation.

## Preconditions

- Confirmed choices: all references to the same shared skill become local together; source-unknown installed files can be registered locally and rebound later; Agent JSON and terminal choices both work.
- Implement only after the user reviews this v1 plan and approval is recorded. Never change the user's installed skills or Agent config during development.

## Plan Review

- Verdict: sound
- Coverage: Explicit ownership, shared references, missing or unavailable sources, rebind, terminal/Agent choices and current PR boundaries are each represented in a step and acceptance criterion.
- Verifiability: Each step requires behavior-level checks, including mutation-free preview, declined/stale choices, backup recovery and cross-platform packaged CLI tests.
- Layer ownership: Tests assert observable filesystem, manifest and command behavior rather than changing a consumer or expected result to conceal an implementation failure.

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-14 10:16 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

Deliver the ownership model first, then the decision and binding flows, and finish with documentation, package verification and PR handoff.

### Step 1 — Explicit local ownership

- Goal: Add explicit persistent local declaration for existing independent skills and all references to a shared group, preserving history and files.
- Dependencies: None.
- Files: `src/types.mts`, `src/environments.mts`, `src/skillmgr.mts`, relevant test files.
- Implementation checklist:
  - [x] Implement direct local declaration, safe manifest/group updates and fail-closed representation for old clients.
  - [x] Test local declarations for independent/shared skills, other environments, missing baselines, subsequent edits and rollback.
- Acceptance: No read-only operation declares local or resumes remote tracking; a declared local skill remains local despite later content changes.
- Verification: TypeScript check and focused Node tests with isolated state roots.
- Rollback: Revert this step's commit and restore any test fixture from its disposable project-local directory.
- Status: done

### Step 2 — Decisions and remote binding

- Goal: Provide matching JSON and terminal decisions for remote conflicts and unknown sources; implement explicit verified remote binding.
- Dependencies: Step 1.
- Files: `src/skillmgr.mts`, `src/skillmgr.test.mts`, `src/environments.test.mts`.
- Implementation checklist:
  - [x] Return structured choices and offer the equivalent terminal selection, preserving read-only previews and approval protections.
  - [x] Bind local independent/shared content to a verified source; require a separate explicit choice and backup to replace differing files.
  - [x] Test no source, inaccessible/private source, cancellation, stale decisions, shared scope, CLI bindings and replacement recovery.
- Acceptance: No failed fetch is mistaken for proof of local ownership; selected actions use one coherent preview/approval and never partially modify shared state.
- Verification: Focused CLI JSON and terminal tests, plus failure and recovery fixtures.
- Rollback: Revert this step's commit; no real user skill/config is touched.
- Status: done

### Step 3 — Documentation and packaged CLI

- Goal: Make English, Chinese and project skill instructions describe the final commands and choice contract.
- Dependencies: Steps 1 and 2.
- Files: `README.md`, `README.zh-CN.md`, `skills/sm/SKILL.md`, `src/packaging.mts`.
- Implementation checklist:
  - [x] Document local declaration, historical source, remote rebind and Agent/terminal decisions.
  - [x] Verify the real npm and pnpm installed packages using isolated fixtures.
- Acceptance: Both installation methods expose the same behavior, and docs do not tell Agents to edit the manifest or installed skill directories.
- Verification: `npm run verify:package` in an isolated project-local checkout; inspect npm and pnpm results.
- Rollback: Revert this step's commit and remove only verified temporary fixtures.
- Status: done

### Step 4 — Full verification and PR handoff

- Goal: Run complete checks, capture limitations and prepare the follow-up for PR #16.
- Dependencies: Steps 1–3.
- Files: TaskFlow records and PR description; no unrelated files.
- Implementation checklist:
  - [x] Run `npm run typecheck`, `npm test`, package verification and informational `npm audit` with project-local temporary/cache paths.
  - [x] Record Windows checks, pending Ubuntu CI, real-host limitations and acceptance; prepare the existing PR update after TaskFlow archival.
- Acceptance: Required local checks pass and the PR handoff accurately states WSL and CI status. After the update, observe CI for the exact PR head before any merge.
- Verification: Reproducible local command results; GitHub Actions links to be checked on the updated PR.
- Rollback: Leave the existing PR branch unchanged if verification or TaskFlow handoff fails.
- Status: done

## Checkpoints

- After Steps 1 and 2, run focused group, source and user-choice tests before changing documentation.
- After Step 3, verify the installed packages; after Step 4, present results for user acceptance before completing the TaskFlow task.

## Verification / Review

- 2026-12-14 Step 4: Windows typecheck, 106 tests, npm/pnpm package verification and audit passed; exact-head CI follows PR push

- 2026-12-14 Step 3: npm and pnpm packaged CLI checks passed

- 2026-12-14 Step 2: Focused Windows decision, source, rollback and backup tests passed

- 2026-12-14 Step 1: Focused Windows declaration and shared ownership tests passed.
- 2026-12-14 Step 2: Focused Windows tests passed for JSON and terminal decisions, unknown and unavailable sources, cancellation, shared binding, CLI mapping, and restore after both pre-write and post-write failures. Declaration backups were exported and checked against the original remote manifest. Full-suite and package verification follow.
- 2026-12-14 Step 3: `npm run verify:package` passed for real npm and pnpm installations, including user defaults, shared installation, declaration and rebind; bundled tar 8.1.7 verified for both. English, Chinese and project skill instructions updated.
- 2026-12-14 Step 4: `npm run typecheck` passed; `npm test` passed 106 tests on Windows; `npm audit --json` reported zero vulnerabilities; `git diff --check` passed. WSL host testing remains a follow-up.
- Test expectation changes are owned by inventory and package-verification tests: the approved contract changes an unconfirmed modification from `local` to `modified`; a subsequent explicit declaration is then checked as `local`. These changes do not alter installed user skills.
- PR handoff ordering: TaskFlow requires user acceptance and archival before the task commit and push. CI on the updated PR head cannot exist until after that push; it remains a required post-push check before any merge. The existing PR's successful CI only covers the earlier `7604bdd` head.
- User accepted the local implementation and the post-push CI sequence on 2026-12-14. PR draft passed `repo-rules assets check pr`.

- Baseline PR #16 Windows and Ubuntu CI passed at `7604bdd` before this follow-up.
- Step 1: focused TypeScript build and five independent/shared declaration, stale-preview, local sharing/removal, remote conflict and CLI takeover tests passed on Windows. Old clients receive a null active source for declared-local entries, preventing remote fetch through their source validator.

## Change Log

- v1: Scoped the user's explicit local ownership and Agent/terminal decision requirements.
- v1: Implemented and checked explicit local ownership; no real user state was changed.
- v1: Clarified that exact-head CI is observed after archival and push, before merge; the user accepted this handoff order.

## Follow-ups

- Real WSL validation remains on the target WSL machine. Publishing and upgrading the user's CLI require a separate explicit request.

## Version History

- v1 — planning.

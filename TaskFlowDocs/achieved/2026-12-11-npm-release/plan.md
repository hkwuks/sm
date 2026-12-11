# Plan — Separate security audit from CI gates
> Task version: v2
> Status: completed

## Spec Pointers
- spec.md

## Reference Pointers
- .github/workflows/ci.yml, .github/workflows/publish.yml, CONTRIBUTING.md, RELEASE.md.
- https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax

## Related Tasks
- v1 published npm 0.0.1; high-severity tar upgrade remains a follow-up.

## Skills / Tools Used
- [PRD] Unaided — considered: requirements elicitation; user explicitly chose non-blocking reporting.
- [Spec] Unaided — considered: architecture and design; separate audit from required jobs.
- [Plan] Unaided — considered: work breakdown; reviewed coverage and trade-offs.
- [Test] Unaided — considered: testing strategy.

## Preconditions
- User explicitly agreed to the separate, non-blocking audit plan.

## Plan Review
- Verdict: sound
- Coverage: AC1 and AC2 steps 1 and 2; AC3 step 2; AC4 all steps.
- Verifiability: real CI must show successful platform checks and a visible failing audit warning.
- Layer ownership: workflows report security separately; product and dependencies are unchanged.

## Version Inheritance

- Replaced scope: v1 delivered the 0.0.1 package, repository documents and initial workflows; v2 addresses the user's new direction to separate non-blocking security reporting. The first release was manual, and end-to-end trusted publishing remains unverified and is a follow-up.
- prd.md:18 | revised | spec.md#Interfaces, Data Flow, and Contracts | Keep the Release trigger, OIDC, tag and main checks; audit reporting is non-blocking as requested.
- prd.md:20 | revised | prd.md#Requirements | Keep PR build and test checks; GitHub private-branch protection remains unavailable on the current plan.
- prd.md:21 | retained | prd.md#Out of Scope
- spec.md:16 | retained | spec.md#Invariants and Compatibility
- plan.md:74 | deferred | Verify a future trusted GitHub Release when a new version is explicitly requested.
## Approval
- Status: approved
- Approved by: user
- Approved at: 2026-12-11 18:36 +0800
- Approved version: v2
- Approved scope: PRD / Spec / Plan

## Steps

### Step 1 — Separate audit reporting
- Goal: make the audit visible and non-blocking in CI and publishing.
- Dependencies: user approval.
- Files: workflows, CONTRIBUTING.md, RELEASE.md.
- Implementation checklist:
  - [x] Move audit to separate jobs and produce warning/summary on failure.
  - [x] Keep build, tests, packing and release checks mandatory.
  - [x] Update documentation and record dependency upgrade as a follow-up.
- Acceptance: AC1 and AC2.
- Verification: inspect YAML and evaluate failure-path behavior.
- Rollback: revert the workflow/documentation changes.
- Status: done

### Step 2 — Verify CI
- Goal: confirm real GitHub behavior.
- Dependencies: Step 1.
- Files: task verification records.
- Implementation checklist:
  - [x] Run local checks and inspect GitHub Actions for both platforms and the audit report.
  - [x] Preserve installed package and skill data.
- Acceptance: AC3 and AC4.
- Verification: npm test, workflow checks and GitHub Actions.
- Rollback: revert on the branch.
- Status: done

## Checkpoints
Do not publish a new npm version or modify the installed pnpm package.

## Verification / Review
- Previous run: platform tests and packaging succeeded; audit reported high-severity tar findings.
- Local workflow structure checks: mandatory jobs retain failing behavior; audit job logs failures and emits warning and summary without blocking.
- npm run typecheck and npm test: passed; 27 tests.
- Lockfile-only npm audit: detected 2 high findings, including tar, without installing dependencies (exit 1 as expected).
- GitHub Actions run 48765648450: overall success; Windows and Linux typecheck, 27 tests and pack passed; informational audit emitted the expected warning and retained the failing audit log.

## Change Log
- v2: User approved separating non-blocking audit reporting and tracking dependency upgrade independently.

## Follow-ups
Separate Todo TF-20261211-7c0232 tracks the tar dependency; the already published 0.0.1 remains affected until a future release.

## Version History
- v1 — npm 0.0.1 published; archived prior task materials in old/v1.
- v2 — separate non-blocking security report.

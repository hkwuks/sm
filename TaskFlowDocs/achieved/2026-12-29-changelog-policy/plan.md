# Plan — Require changelog updates for user-visible changes and every release, and restor
> Task version: v1
> Status: completed

No spec required — small, self-contained task.

## Reference Pointers

## Related Tasks

## Skills / Tools Used

- [PRD] Declared `agent-skills:documentation-and-adrs`: define the policy and correct historical drift.
- [Plan] Declared `agent-skills:documentation-and-adrs`: verify historical notes and rule consistency.
- [Test] Unaided — documentation-only change; considered: testing strategy; checked: available skills catalog; reject: TDD is unnecessary for factual documentation checks.

## Capability Contributions

- [PRD] `agent-skills:documentation-and-adrs` | prd.md#Requirements | define changelog responsibilities.
- [Plan] `agent-skills:documentation-and-adrs` | plan.md#Step 1 — Implement and verify | verify historical notes and rule consistency.

## Preconditions

- User requested the rule and correction during release work. Routed repository-docs/index.md, LICENSE, CONTRIBUTING.md, CODE_STYLE.md and RELEASE.md.

## Plan Review

- Verdict: sound
- Coverage: policy, historical correction, verification.
- Verifiability: compare entries against the published release and inspect the diff.
- Layer ownership: contribution and release documents own their respective rules.

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-29 13:46 +0800
- Approved version: v1
- Approved scope: PRD / Plan

## Steps

### Step 1 — Implement and verify

- Goal: require changelog maintenance and restore missing release notes.
- Dependencies: verified 0.0.14 GitHub Release and merged PR #27.
- Files: CONTRIBUTING.md, RELEASE.md, CHANGELOG.md.
- Implementation checklist:
  - [x] Implement the approved change.
  - [x] Run focused verification.
- Acceptance: both rules require entries and historical notes match published facts.
- Verification: inspect diff, version entries, and git diff --check.
- Rollback: revert the documentation commit.
- Status: done

## Checkpoints

## Verification / Review

- Compared 0.0.14 entry against the GitHub release published 2026-12-27 and merged PR #27; both policies now require changelog maintenance.
- `git diff --check` passed; reviewed version and lockfile entries for 0.0.15. Documentation-only changes need no new behavioral test.

## Change Log

## Follow-ups

## Version History

- v1 — planning.

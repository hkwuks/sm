# Plan — Project skill for sm
> Task version: v1
> Status: completed

## Spec Pointers
- spec.md

## Reference Pointers
- README.md, README.zh-CN.md, CONTRIBUTING.md, CODE_STYLE.md, src/skillmgr.mts and src/ownership.mts.
- Skill creator instructions and local Vercel skills CLI documentation.

## Related Tasks
- TF-20261211-7c0232 tracks the separate tar dependency vulnerability.

## Skills / Tools Used
- [PRD] Unaided — considered: requirements elicitation; user chose scope, location and language.
- [Spec] Unaided — considered: architecture and design; agent instructions delegate execution to sm.
- [Plan] Unaided — considered: work breakdown; reviewed coverage and verification.
- [Test] Unaided — considered: testing strategy.
- skill-creator — skill structure, naming and validation.

## Preconditions
- User requested the skill and explicitly chose sm usage, repository-only placement and English instructions.

## Plan Review
- Verdict: sound
- Coverage: AC1 and AC2 Step 1; AC3 and AC4 Step 2.
- Verifiability: local skill validation and isolated CLI/discovery checks cover documented behavior.
- Layer ownership: the skill instructs; the unchanged sm CLI enforces data and confirmation protections.

## Approval
- Status: approved
- Approved by: user
- Approved at: 2026-12-11 22:36 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

### Step 1 — Create repository skill
- Goal: provide concise, accurate agent guidance for sm.
- Dependencies: user-confirmed scope and task approval.
- Files: skills/sm/SKILL.md.
- Implementation checklist:
  - [x] Describe applicable requests and actual CLI commands.
  - [x] Cover preview, shared effects, CLI ownership and interactive confirmation.
- Acceptance: AC1 and AC2.
- Verification: skill validator and focused behavioral checks.
- Rollback: revert the skill file.
- Status: done

### Step 2 — Document and verify
- Goal: make the skill discoverable while keeping npm packaging unchanged.
- Dependencies: Step 1.
- Files: README.md, README.zh-CN.md, RELEASE.md, TaskFlowDocs.
- Implementation checklist:
  - [x] Document repository discovery in English and Chinese.
  - [x] Verify discovery, package exclusion, and unchanged user configuration.
- Acceptance: AC3 and AC4.
- Verification: isolated skills discovery, npm pack, git status and CLI fixture checks.
- Rollback: revert documentation and skill changes.
- Status: done

## Checkpoints
Do not install the new skill into agent configurations or publish npm.

## Verification / Review
- `quick_validate.py skills/sm`: passed with isolated PyYAML dependency.
- Vercel skills CLI `add <local-repository> --list`: discovered exactly one skill, sm; an isolated project installation also succeeded.
- Isolated CLI fixture: registration and diff did not install; non-TTY apply rejected; interactive yes applied successfully.
- `npm pack --dry-run --ignore-scripts --json`: repository skill excluded.
- `npm run typecheck` and `npm test`: passed; 27 tests.
- GitHub Actions run 48805734887: Windows and Linux checks passed; existing dependency audit remains informational and reports the tracked tar advisory.
- No agent configuration or existing skill directories were modified.

## Reopen Context
- Todo source: TF-20261211-637871, user correction on 2026-12-11.
- Reason: The README tells users to install sm's own skill with another manager; use sm itself instead.

## Change Log
- 2026-12-11 reopen — retrieved achieved task `2026-12-11-sm-skill` for new work; re-approval required before core changes
- v1: User selected sm usage, repository-only placement and English instructions.
- v1: User made the repository public and requested merge; updated discovery and release wording to match.

## Follow-ups
None.

## Version History
- v1 — planning.

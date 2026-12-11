# Plan — Project skill for sm
> Task version: v2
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
- [Plan] Declared `agent-skills:planning-and-task-breakdown` — sequenced CLI self-install documentation, skill guidance and focused validation; invoked by reading the local skill.
- [Test] Unaided — considered: testing strategy.
- skill-creator — skill structure, naming and validation.

## Preconditions
- User requested the skill and explicitly chose sm usage, repository-only placement and English instructions.

## Plan Review
- Verdict: sound
- Coverage: AC1 and AC2 Steps 1 and 4; AC3 and AC4 Steps 2 and 3.
- Verifiability: local skill validation and isolated CLI/discovery checks cover documented behavior.
- Layer ownership: the skill instructs; the unchanged sm CLI enforces data and confirmation protections.

## Approval
- Status: approved
- Approved by: user
- Approved at: 2026-12-11 23:47 +0800
- Approved version: v2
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

### Step 3 — Document installation using sm
- Goal: use the project CLI to install its own skill.
- Dependencies: existing skill and configured sm targets.
- Files: README.md, README.zh-CN.md.
- Implementation checklist:
  - [x] Document source registration, preview and confirmed application in both languages, including the configured-target prerequisite.
  - [x] Verify the public source and interactive installation in an isolated fixture without changing a real Agent target.
- Acceptance: AC3 and AC4.
- Verification: exercise real sm commands; inspect documentation and git diff.
- Rollback: revert the documentation changes.
- Status: done
### Step 4 — Correct skill usage guidance
- Goal: fix review findings while retaining accurate safety and ownership instructions.
- Dependencies: user-requested improvement and current plan approval.
- Files: skills/sm/SKILL.md.
- Implementation checklist:
  - [x] Distinguish registration from updates to registered skills and improve discovery wording.
  - [x] State the limit of shared reference visibility and distinguish detected CLI metadata from verified version binding.
- Acceptance: AC1 and AC2.
- Verification: validate frontmatter; trace commands and constraints to current CLI; exercise a new registration and an existing registration separately in isolated fixtures.
- Rollback: revert the project skill change.
- Status: done
## Checkpoints
Do not install the new skill into agent configurations or publish npm.

## Verification / Review
- v2: Updated both READMEs to use sm for self-installation and clarified target configuration prerequisites.
- v2: Improved skill discovery and distinguished first registration from existing updates, registered shared references from unknown external links, and detected CLI metadata from verified version bindings.
- v2: Parsed frontmatter with the project yaml dependency; package-based Windows fixture registered the project skill and installed it for two targets in a shared readable directory. Existing registration check returned matching content.
- v2: Global migration retained the public default-branch skill; updated instructions remain in the project until the repository change is merged.
- `quick_validate.py skills/sm`: passed with isolated PyYAML dependency.
- Vercel skills CLI `add <local-repository> --list`: discovered exactly one skill, sm; an isolated project installation also succeeded.
- Isolated CLI fixture: registration and diff did not install; non-TTY apply rejected; interactive yes applied successfully.
- `npm pack --dry-run --ignore-scripts --json`: repository skill excluded.
- `npm run typecheck` and `npm test`: passed; 27 tests.
- GitHub Actions run 48805734887: Windows and Linux checks passed; existing dependency audit remains informational and reports the tracked tar advisory.
- No agent configuration or existing skill directories were modified.

## Reopen Context
- Todo source: TF-20261211-637871, user correction on 2026-12-11.
- Reason: Correct self-install documentation and user-requested skill review findings; shared-store layout is a separate deliverable awaiting scope decisions.

## Change Log
- 2026-12-11 reopen — retrieved achieved task `2026-12-11-sm-skill` for new work; re-approval required before core changes
- v2 planning: User requested correction of skill review findings; keep real agent configuration untouched during development.
- v1: User selected sm usage, repository-only placement and English instructions.
- v1: User made the repository public and requested merge; updated discovery and release wording to match.

## Follow-ups
None.

## Version History
- v1 — planning.

## Version Inheritance
- prd.md:5 | retained | prd.md#Goal
- prd.md:16 | retained | prd.md#Requirements
- prd.md:17 | retained | prd.md#Requirements
- prd.md:18 | retained | prd.md#Requirements
- prd.md:19 | retained | prd.md#Requirements
- prd.md:20 | revised | prd.md#Requirements | Install with sm itself.
- prd.md:22 | retained | prd.md#Acceptance Criteria
- prd.md:23 | retained | prd.md#Acceptance Criteria
- prd.md:24 | retained | prd.md#Acceptance Criteria
- prd.md:25 | revised | prd.md#Acceptance Criteria | Verify installation with sm.
- prd.md:26 | retained | prd.md#Acceptance Criteria
- prd.md:32 | retained | prd.md#In Scope
- prd.md:35 | retained | prd.md#Out of Scope
- prd.md:38 | retained | prd.md#Risks / Deferred Items
- spec.md:4 | retained | spec.md#Objective and Success Criteria
- spec.md:7 | retained | spec.md#Architecture Boundaries and Responsibilities
- spec.md:10 | retained | spec.md#Project Structure / Affected Files
- spec.md:13 | retained | spec.md#Interfaces, Data Flow, and Contracts
- spec.md:16 | retained | spec.md#Invariants and Compatibility
- spec.md:19 | revised | spec.md#Validation and Error Semantics | Exercise sm installation.
- spec.md:22 | retained | spec.md#Code and Test Constraints
- spec.md:25 | revised | spec.md#Design Decisions and Alternatives | Use sm for installation.
- plan.md:40 | retained | plan.md#Step 1 — Create repository skill
- plan.md:45 | retained | plan.md#Step 1 — Create repository skill
- plan.md:46 | retained | plan.md#Step 1 — Create repository skill
- plan.md:47 | retained | plan.md#Step 1 — Create repository skill
- plan.md:52 | retained | plan.md#Step 2 — Document and verify
- plan.md:57 | revised | plan.md#Step 3 — Document installation using sm | Correct installation instructions.
- plan.md:58 | retained | plan.md#Step 2 — Document and verify
- plan.md:59 | retained | plan.md#Step 2 — Document and verify
## Capability Contributions
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Step 4 — Correct skill usage guidance | Sequence guidance changes and isolated verification.

## PR Review
- Changes are delivered with the readable shared storage task in draft PR https://github.com/hkwuks/sm/pull/6, using `.github/pull_request_template.md`.
- Confirm the PR checks and user acceptance before completing this task.
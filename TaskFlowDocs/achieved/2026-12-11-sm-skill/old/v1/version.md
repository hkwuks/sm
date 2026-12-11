# Archived Version v1 — Plan — Project skill for sm
> Task: 2026-12-11-sm-skill
> Version: v1
> Status: superseded
> Archived: 2026-12-11 22:58 +0800
> Superseded by: v2
> Archive mode: file

## Change Summary
v2 replaces the external installation recommendation with sm itself, preserving the repository-only skill, safety requirements and bilingual documentation.

## Archived Materials
- prd.md
- spec.md

## Restore
Read the archived v1 core docs from a new temporary restore root. Do not overwrite the current task root.

## Inheritance Baseline

- prd.md:5 | ## Goal
- prd.md:16 | ## Requirements
- prd.md:17 | - Add a discoverable standalone skill under skills/sm without changing agent configuration.
- prd.md:18 | - Guide source registration, per-agent targets, preview and authorized application using real sm commands and current CLI limits.
- prd.md:19 | - Preserve local edits, CLI-owned skills, version bindings and shared-update impact.
- prd.md:20 | - Document repository installation/discovery without adding the skill to the npm package.
- prd.md:22 | ## Acceptance Criteria
- prd.md:23 | - AC1: Skill frontmatter and instructions accurately describe when and how to use sm.
- prd.md:24 | - AC2: Preview, shared effects, CLI version bindings and interactive confirmation match the real implementation.
- prd.md:25 | - AC3: Skill is discoverable from the repository and referenced from English/Chinese READMEs; npm pack excludes it.
- prd.md:26 | - AC4: No existing agent configuration, installed skill or user data is modified.
- prd.md:32 | ## In Scope
- prd.md:35 | ## Out of Scope
- prd.md:38 | ## Risks / Deferred Items
- spec.md:4 | ## Objective and Success Criteria
- spec.md:7 | ## Architecture Boundaries and Responsibilities
- spec.md:10 | ## Project Structure / Affected Files
- spec.md:13 | ## Interfaces, Data Flow, and Contracts
- spec.md:16 | ## Invariants and Compatibility
- spec.md:19 | ## Validation and Error Semantics
- spec.md:22 | ## Code and Test Constraints
- spec.md:25 | ## Design Decisions and Alternatives
- plan.md:40 | ### Step 1 — Create repository skill [done]
- plan.md:45 |   - [x] Describe applicable requests and actual CLI commands.
- plan.md:46 |   - [x] Cover preview, shared effects, CLI ownership and interactive confirmation.
- plan.md:47 | - Acceptance: AC1 and AC2.
- plan.md:52 | ### Step 2 — Document and verify [done]
- plan.md:57 |   - [x] Document repository discovery in English and Chinese.
- plan.md:58 |   - [x] Verify discovery, package exclusion, and unchanged user configuration.
- plan.md:59 | - Acceptance: AC3 and AC4.

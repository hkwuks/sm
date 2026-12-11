# Project skill for sm
> Task version: v2
> Status: completed

## Goal
Create a repository-only English skill that helps agents use the sm CLI to manage agent skills.

## Task Kind
- Kind: capability

## Background / Confirmed Facts
- The user chose guidance for using sm, repository-only distribution, and English instructions.
- `sm` tracks per-agent targets, shared/copy modes, source registration and previews; applying changes requires terminal confirmation.
- The tar dependency advisory is tracked separately as TF-20261211-7c0232.

## Requirements
- Add a discoverable standalone skill under skills/sm without changing agent configuration.
- Guide new registration and existing updates separately, per-agent targets, preview and authorized application using real sm commands and current CLI limits.
- Preserve local edits, CLI-owned skills, version bindings and shared-update impact; distinguish registered references from unknown external links.
- Document installation using sm itself, without adding the skill to the npm package.

## Acceptance Criteria
- AC1: Skill frontmatter covers explicit sm requests and requests to manage skills with the user's configured manager; instructions distinguish new and registered skills.
- AC2: Preview, shared effects and incomplete reference visibility, declared CLI metadata versus verified version relationships, and interactive confirmation match the real implementation.
- AC3: English and Chinese READMEs document registration, preview and installation using sm; an isolated installation succeeds and npm pack excludes the skill.
- AC4: No existing agent configuration, installed skill or user data is modified.

## External Facts
- Depends on external facts: no
- Why not: CLI commands and safety checks are verified against `src/skillmgr.mts` and `src/ownership.mts`; the skill is a repository artifact.

## In Scope
Repository skill, documentation, isolated validation and TaskFlow records.

## Out of Scope
Installing or changing agent skills, npm publication, modifying the CLI or its dependencies.

## Risks / Deferred Items
The CLI requires an interactive terminal to confirm writes; the skill must not promise unattended application or bypass checks.

## Open Questions
None.

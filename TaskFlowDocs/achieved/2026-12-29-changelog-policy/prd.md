# Require changelog updates for user-visible changes and every release, and restor
> Task version: v1
> Status: completed

## Goal

Require changelog updates for user-visible changes and every release, and restore missing 0.0.14 notes

## Task Kind

- Kind: internal

## Background / Confirmed Facts

Release 0.0.14 omitted CHANGELOG.md; the published release notes establish its changes and date.

## Requirements

- Record user-visible changes with their PR, and require a dated changelog entry before publishing each version.
- Restore the missing 0.0.14 entry from the published release notes.

## Acceptance Criteria

- Contribution and release rules require changelog maintenance; versions 0.0.14 and 0.0.15 have accurate entries.

## External Facts

- Depends on external facts: yes
- Why: GitHub release v0.0.14 and merged PR #27 establish the actual release date and changes.
- Source: https://github.com/hkwuks/sm/releases/tag/v0.0.14
- What it settled: The release date and published change summary.
- Source: https://github.com/hkwuks/sm/pull/27
- What it settled: The merged behavior underlying the 0.0.14 release.

## In Scope

Repository documentation and changelog.

## Out of Scope

Product behavior and CI changes.

## Risks / Deferred Items

Historical notes must match verified published facts.

## Open Questions

None; user requested this rule and correction.

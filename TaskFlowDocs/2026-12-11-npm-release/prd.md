# Separate security audit from CI gates
> Task version: v2
> Status: in_progress

## Goal
Follow the user's approved direction: keep dependency security reporting visible but non-blocking, while build, type checks, tests and packing remain required.

## Task Kind
- Kind: capability

## Background / Confirmed Facts
- Windows and Linux CI failed solely on npm audit because skills 1.10.1 depends on vulnerable tar 7.
- The user explicitly approved reporting the audit separately and non-blocking, and tracking dependency upgrades separately.
- The current installed npm package is 0.0.1; this task does not change or publish it.

## Requirements
- Separate the npm security audit from build and test jobs; keep audit logs and visible warning/summary on failure.
- Apply the same non-blocking audit behavior to release publishing so that the reporting policy is consistent.
- Preserve strict typecheck, tests, packaging, release tag/main checks, and permissions as required gates.
- Record the unresolved tar vulnerability as a separate follow-up without claiming a fix.

## Acceptance Criteria
- AC1: Build, typecheck, tests and pack failures still fail CI.
- AC2: An audit failure generates a visible warning and summary but does not fail CI or prevent publishing.
- AC3: Workflow syntax and real GitHub Actions results are verified, including the known failing audit.
- AC4: Existing installed package and skill data remain untouched; no npm release is performed.

## External Facts
- Depends on external facts: yes
- Source: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax
- What it settled: job and step continue-on-error behavior and outcome conditions.

## In Scope
CI and release workflow audit reporting, release documentation and verification.

## Out of Scope
Dependency upgrade, bundled upstream code, npm release or modification of user skill data.

## Risks / Deferred Items
The high-severity tar advisory remains in installed 0.0.1 and must be tracked separately. Non-blocking audit reports do not fix vulnerabilities.

## Open Questions
None.

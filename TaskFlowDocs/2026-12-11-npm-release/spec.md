# Spec — Separate security audit from CI gates
> Task version: v2

## Objective and Success Criteria
Report npm audit separately without blocking the requested CI and release flows; do not change product behavior or dependency versions.

## Architecture Boundaries and Responsibilities
Each workflow gets a separate non-blocking security job. The job runs npm audit against the lockfile and records failure as a visible warning and job summary. Build/test and release jobs remain independent and retain all their existing mandatory checks.

## Project Structure / Affected Files
.github/workflows/ci.yml, .github/workflows/publish.yml, CONTRIBUTING.md, RELEASE.md and task records.

## Interfaces, Data Flow, and Contracts
npm audit exit status is represented in workflow logs and summary. A failure does not block CI or publishing. Release triggers, OIDC and version/main checks remain unchanged.

## Invariants and Compatibility
No compatibility code, package dependency changes, publication, user installation changes or skill data changes.

## Validation and Error Semantics
Verify YAML structure and expected audit/failure paths locally; run GitHub CI and confirm Linux/Windows verification succeeds and the failing audit remains visible. An audit job setup failure is also non-blocking and visible in job logs.

## Code and Test Constraints
Do not alter existing test expectations or hide audit output.

## Design Decisions and Alternatives
The user selected reporting separately rather than immediately bundling a patched upstream dependency. The unresolved high-severity finding remains a separate follow-up.

## Open Questions
None.

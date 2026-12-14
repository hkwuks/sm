## Problem and change

An abandoned or unassigned agent could block unrelated updates, and a modified skill was automatically shown as local without the user's decision. Windows backup commands also had trouble with non-ASCII paths.

- Let users abandon an agent's registration while keeping accessible shared content as an independent backed-up copy. Unassigned references do not block other agents; warn when an inaccessible reference may still see shared updates.
- Show remote modifications as `modified`. Return structured choices to agents and offer equivalent terminal choices to sync or declare local. Register an unknown-source installation as local, or bind it to a verified source later. A shared declaration covers all registered references to the same content, including other environments.
- Preserve and verify backups before replacing files or changing tracking; restore files and manifest after a failed binding. Ignore Python runtime caches and keep network and authentication errors distinct from unknown ownership.
- Fix Windows PowerShell backup encoding and update the English, Chinese and project skill instructions.

## Verification

- `npm run typecheck`: passed on Windows.
- `npm test`: 106 tests passed on Windows, including decisions, shared references, cancellation, backup export and injected failures.
- `npm run verify:package`: passed using npm and pnpm in isolated directories; both installed packages contain tar 8.1.7 and exercised local declaration and remote binding.
- `npm audit --json`: zero reported vulnerabilities. `git diff --check`: passed.
- GitHub Actions on the updated PR head: pending; review Windows and Ubuntu results before merge.

## Task and limitations

- TaskFlow: `TaskFlowDocs/achieved/2026-12-14-local-skill-choice/` after acceptance and archival.
- WSL has not been validated on the user's target WSL machine.
- Host approval and terminal choices are covered by automated tests; this change has not yet been installed into the user's real configuration.

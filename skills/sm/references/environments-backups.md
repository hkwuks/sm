# Environments and backups

- Use `sm envs --json` to inspect environment-scoped agents. Defaults identify Windows, WSL and Linux, not machines. Do not infer that an agent is installed in another environment.
- Use `sm env-use NAME --json` to preview a persistent local environment selection; apply the exact preview using `--apply --expect PLAN_ID --json`. The local selection is scoped to the shared root and stored outside it. A temporary `--env` or `SKM_ENV` takes priority.

- For a version 1 or hostname-based state root, preview `sm migrate --json`; migration backs up the full manifest. Version 1 migration retains foreign or unknown agents as unassigned; conflicting system registrations stop without overwriting. Use `sm env-import AGENT --path ABSOLUTE_PATH --json` to preview importing one without changing skill files.

- When the user stops managing an agent, preview `sm abandon AGENT --json`; add `--in ENVIRONMENT` for another environment or `--in unassigned` for legacy entries. Accessible managed links become independent copies; unavailable or shared targets are left untouched with a warning. Present warnings and the backup before applying. Unassigned legacy records do not block skill updates, but old links may still see changes; explicit abandonment is needed before clearing referenced shared content.

- Shared content is local to the state root; do not perform Git synchronization. Updates preserve versions referenced by other environments. For shared skills and independent copies, the newest two tracked versions and any referenced, modified or unidentified versions remain in the store. Show version and backup cleanup candidates from the update preview; request a fresh preview if they change.

## Backups

- Use `sm backups --json` to list backup records. To inspect or recover files, preview `sm backup-export NAME --path ABSOLUTE_NEW_DIRECTORY --json` and apply the approved operation. Export verifies content hashes and recreates the original backup files; it does not overwrite existing destinations.
- `sm backup-compact --json` previews conversion of legacy backups to verified, compressed, content-deduplicated records. Apply only when the user requests it. Each record remains separately recoverable.
- Use `sm backup-rm NAME --json` to preview removing a specific backup record. Use `sm backup-gc --json` separately to preview removal of unreferenced objects; never remove objects still referenced by another record. Update backups follow the old versions they save; failed and unidentified backups and their linked targets remain. If the current backup expires immediately, the result reports `backupExpired`.

- On Windows, compaction skips legacy backups with NTFS alternate data streams; do not delete or export them through a format that drops those streams.

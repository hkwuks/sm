# Environments and backups

- Use `sm envs --json` to inspect registered environments, the local availability list and maintenance reminders. Defaults identify Windows, WSL and Linux, not machines; a shared registration alone does not mean the environment is used locally. The first observation initializes missing per-platform skill timestamps in the shared manifest.
- Use `sm env-local windows --json` to preview marking only Windows as locally used, or `sm env-local windows,wsl --json` for both. Mark system platforms, not custom environment names: a Windows environment named `office` works when `windows` is marked. Use `sm env-use NAME --json` to preview a persistent default selection for the current platform. Apply each exact preview using `--apply --expect PLAN_ID --json`. The ignored `skill-manager/local/environments.json` holds the local list and selections; previous selections migrate once. `--env` and `SKM_ENV` take priority over the default, but maintenance is limited to marked platforms when a list exists.
- Successful installation, update, local declaration or binding refreshes the current platform's skill maintenance time. Use `sm env-confirm NAME --json` to explicitly confirm it. After three UTC calendar months `envs` and relevant update previews remind about stale platforms; do not delete or rebind their versions on that basis.

- For a version 1 or hostname-based state root, preview `sm migrate --json`; migration backs up the full manifest. Version 1 migration retains foreign or unknown agents as unassigned; conflicting system registrations stop without overwriting. Use `sm env-import AGENT --path ABSOLUTE_PATH --json` to preview importing one without changing skill files.

- When the user stops managing an agent, preview `sm abandon AGENT --json`; add `--in ENVIRONMENT` for another environment or `--in unassigned` for legacy entries. Accessible managed links become independent copies; unavailable or shared targets are left untouched with a warning. Present warnings and the backup before applying. Unassigned legacy records do not block skill updates, but old links may still see changes; explicit abandonment is needed before clearing referenced shared content.

- Shared content is local to the state root; do not perform Git synchronization. Keep the newest two tracked versions and protect older ones until every bound environment has advanced at least two tracked versions; referenced, modified or unidentified versions remain. Show version and backup cleanup candidates from the update preview; request a fresh preview if they change.

## Backups

- Use `sm backups --json` to list backup records. To inspect or recover files, preview `sm backup-export NAME --path ABSOLUTE_NEW_DIRECTORY --json` and apply the approved operation. Export verifies content hashes and recreates the original backup files; it does not overwrite existing destinations.
- `sm backup-migrate --json` previews verified conversion of supported old compressed backups. Preserve and report records that cannot be safely classified. New backups do not use compression.
- Use `sm backup-rm NAME --json` to preview removing a specific backup record. Use `sm backup-gc --json` separately to preview removal of unreferenced objects; never remove objects still referenced by another record. Update backups follow the old versions they save; failed and unidentified backups and their linked targets remain. If the current backup expires immediately, the result reports `backupExpired`.
- A shared-directory purge is blocked while any existing backup references it; its own backup is stored separately and remains recoverable. Do not delete historical backups merely to bypass that protection.

- On Windows, migration refuses legacy backups with NTFS alternate data streams; do not delete or export them through a format that drops those streams.

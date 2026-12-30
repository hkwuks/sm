# Existing installations and local changes

- Use `sm adopt NAME --source OWNER/REPO --agent AGENTS --json` to verify the complete installed tree before recording its source and baseline. Use `--baseline-ref COMMIT` for a verified historical snapshot and `--ref REF` for tracking. Keep the user's current installation when the expected source or snapshot is uncertain.

- Use `sm share NAME --agent AGENTS --json` to preview a batch of compatible links. Give the exact affected agents and shared directory. A conflicting source, version, ownership, or installed tree blocks the batch.

- When a registered shared store directory is missing, preview `sm update NAME --agent AGENTS --json`; a verified managed link chain can be restored from the registered source. Redirected links, inaccessible paths and unverifiable CLI mappings still block the operation.

- Do not bypass an unknown baseline, local changes, a changed link target, a shared-store conflict, or a Vercel `skills` lock. Explain the conflict and let the user choose how to proceed.

- `sm list --json` reports a changed remote installation as `modified`; this alone does not declare it local. `unknown-baseline` means the content cannot be verified. Ignore Python runtime caches when assessing changes. A blocked preview may return `LOCAL_CHANGES` choices (`sync` or `local`) or `SOURCE_REQUIRED` choices (`local` or `bind`). Explain the choices and ask the user in the current conversation; collect any `requiredInputs`, then preview the chosen `args` and approve that exact preview. Never treat authentication or network failure as proof that a skill is local.

- Use `sm local NAME --agent AGENTS --json` to preview an explicit local declaration. Only selected agents in the current environment change; when other registrations share the original store, the selected links move to a separate stored copy and other registrations remain unchanged. The former remote appears as `historicalSource`, and `sm check` skips remote checks. Use `sm bind NAME --source OWNER/REPO --agent AGENTS --json` to verify and bind a source later. If content differs, ask whether to keep it or use `--replace-local`; replacement requires a fresh preview and backs up the files.

- To remove registered references, use `sm rm NAME --agent 'A,B' --json` and follow the approval flow. Shared content stays in place; use `sm purge DIRECTORY --json` for a separately approved cleanup. If multiple agents use the same physical target, the target remains visible to them.
- Existing backup references prevent purging their stored directory. Preserve backup records unless the user explicitly requests their removal; do not delete them to bypass this check.

- For a configured agent with managed skills, `sm target <agent> --path <new-path> --json` previews a migration. If the user explicitly asks to preserve local modifications or an unknown baseline during migration, add `--preserve-local` to the preview and approved command. The files move unchanged and the original baseline is retained. Use `sm target <agent> --path <new-path> --apply` in a terminal to review and confirm. sm backs up the managed data during migration. Keep unregistered data and other agents intact. Backups under `skill-manager/backups/` contain private paths and possibly skill contents.

- sm has no unattended-update command. Do not invent flags or edit its manifest or skill directories to work around a rejected operation.

- `sm list --json` returns exit code 2 for partial results when a configured or registered agent is unavailable; inspect the JSON output for the affected agent.

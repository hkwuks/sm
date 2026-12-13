---
name: sm
description: Use the sm CLI to install, inspect, update, migrate, and remove agent skills while preserving per-agent settings and local edits. Use when the user asks for sm or their sm-based skill manager to manage, check, or update skills.
---

# Manage skills with sm

Use `sm` for requests to manage agent skills with this CLI. Respond in the user's language. Run `sm --help` when the installed version or available options are uncertain; do not assume this skill and the installed CLI have matching versions.

## Inspect before changing

- Check `sm targets` and `sm list` to see configured targets and existing skills. Use `sm agents` for supported Vercel agent IDs. Do not assume every agent uses a separate physical directory.
- Use the user's configured state root. If needed, pass `--root <absolute-path>`; Preview initialization with `sm init --root <absolute-path> --json`. Run `sm init --root <absolute-path> --apply` in a terminal to review and confirm initialization. Do not initialize or change targets without an appropriate request.
- Use `sm target <agent> ... --json` with `--path <absolute-path>`, `--scope global`, or `--scope project --project <absolute-project-path>`. A custom directory must also be configured in the agent itself.

## Approve changes

1. Identify the skill name, source, target agent, and storage mode. Verify the source and omit credentials from its URL.
2. Preview the direct operation with `--json`. Use `sm install NAME --source OWNER/REPO --agent 'A,B' --json` to register and install a new skill in one batch. Use `add-source` for registration only. Installation, update, and removal accept explicit comma-separated agent IDs.
3. Present the actual targets, versions, file changes, affected references, and any blocked reason. For a host-approved write, repeat the same arguments with `--apply --expect PLAN_ID --json` using the preview's `planId`. In a terminal, add `--apply` to review and confirm the batch. Use absolute paths where needed.
4. When local or upstream state changes during confirmation, rerun the operation to review the current diff. After an approved operation, use `sm list --json` or `sm targets --json` to verify the result.

The last shared reference and the shared files are separate actions. Default to keeping shared files. Preview `purge <shared-directory>` and seek separate approval only when the user authorizes removing the orphaned content.

Shared mode is the default. It stores one copy for compatible registrations and links agents to it; an update can affect several agents. The displayed affected agents are registered references, not necessarily every external link. Use `--mode copy` when the user needs an independent copy. Agents pointed at the same physical directory cannot keep separate versions there.

## Adopt or share existing installations

- Use `sm adopt NAME --source OWNER/REPO --agent AGENTS --json` to verify the complete installed tree before recording its source and baseline. Use `--baseline-ref COMMIT` for a verified historical snapshot and `--ref REF` for tracking. Keep the user's current installation when the expected source or snapshot is uncertain.
- Use `sm share NAME --agent AGENTS --json` to preview a batch of compatible links. Give the exact affected agents and shared directory. A conflicting source, version, ownership, or installed tree blocks the batch.
- In hosts that require approval for the exact write, obtain that approval once and repeat the same command with `--apply --expect PLAN_ID --json` using the preview's `planId`. Keep the managed directories protected by the host's permission policy. When host approval is unavailable, report the preview or give the exact command for the user's own terminal. A terminal user can add `--apply` and confirm the batch there.
- From `sm list --json`, verify the recorded source, tracking ref, installed commit, CLI binding, and actual shared path after success.

## Preserve ownership and local changes

- Do not bypass an unknown baseline, local changes, a changed link target, a shared-store conflict, or a Vercel `skills` lock. Explain the conflict and let the user choose how to proceed.
- `lark-*` and `agent-browser` remain externally managed unless the user explicitly requests takeover. Use `adopt --takeover` only with the correct `--cli`, installed `--cli-version`, and verified matching `--ref`. If local files differ, `--preserve-local` keeps both snapshots; updating or removing the entry remains blocked by default. If the user explicitly chooses to replace the preserved differences, preview `sm update NAME --agent AGENTS --replace-local --json`, then apply the approved preview; sm backs up the original content. For agent-browser, keep the dynamic CLI-provided guide; take over only its discovery entry. Running lark-cli update separately may modify managed files.
- sm detects `metadata.requires.bins` in frontmatter, but does not automatically detect CLI dependencies mentioned only in prose. For a detected dependency, it requires `--cli <name> --cli-version <exact-version> --ref <verified-git-ref>`; a dependency alone does not establish a version relationship. Obtain that relationship from upstream documentation or the maintainer; if it cannot be verified, explain the limitation and stop rather than inventing a mapping. sm checks the installed CLI version and uses verified maps. Multiple declared CLIs require separate ownership and version checks.
- If `sm update NAME --agent 'A,B' --json` reports a `cliUpgrade`, present it as optional. After the user chooses it, preview again with `--with-cli` and optional `--cli-version VERSION`. Use the new digest to request the exact write. A skill-only update leaves the CLI version unchanged.
- When several explicitly adopted shared skills use the same CLI, use `sm sync-cli BIN --source SOURCE --package PACKAGE --agent AGENTS --cli-version VERSION --ref REF --json` to preview all registered consumers together. Include every affected Agent. Add `--replace-local` only when the user authorizes replacement; the command backs up shared files and attempts CLI and file rollback on failure.
- Verify package and bin ownership for a global npm or pnpm CLI. Use `sm map-cli NAME --source SOURCE --package PACKAGE --bin BIN --cli-version VERSION --ref REF --json` for a user-verified mapping. Inspect the reported CLI and skill states after any linked failure.
- To remove registered references, use `sm rm NAME --agent 'A,B' --json` and follow the approval flow. Shared content stays in place; use `sm purge DIRECTORY --json` for a separately approved cleanup. If multiple agents use the same physical target, the target remains visible to them.
- For a configured agent with managed skills, `sm target <agent> --path <new-path> --json` previews a migration. If the user explicitly asks to preserve local modifications or an unknown baseline during migration, add `--preserve-local` to the preview and approved command. The files move unchanged and the original baseline is retained. Use `sm target <agent> --path <new-path> --apply` in a terminal to review and confirm. sm backs up the managed data during migration. Keep unregistered data and other agents intact. Backups under `skill-manager/backups/` contain private paths and possibly skill contents.
- sm has no unattended-update command. Do not invent flags or edit its manifest or skill directories to work around a rejected operation.

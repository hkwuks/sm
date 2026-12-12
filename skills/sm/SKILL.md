---
name: sm
description: Use the sm CLI to install, inspect, update, migrate, and remove agent skills while preserving per-agent settings and local edits. Use when the user asks for sm or their sm-based skill manager to manage, check, or update skills.
---

# Manage skills with sm

Use `sm` for requests to manage agent skills with this CLI. Respond in the user's language. Run `sm --help` when the installed version or available options are uncertain; do not assume this skill and the installed CLI have matching versions.

## Inspect before changing

- Check `sm targets` and `sm list` to see configured targets and existing skills. Use `sm agents` for supported Vercel agent IDs. Do not assume every agent uses a separate physical directory.
- Use the user's configured state root. If needed, pass `--root <absolute-path>`; Preview initialization with `sm plan init --root <absolute-path> --json`. Run `sm init --root <absolute-path>` in a terminal to review and confirm initialization. Do not initialize or change targets without an appropriate request.
- Use `sm plan target <agent> ... --json` with `--path <absolute-path>`, `--scope global`, or `--scope project --project <absolute-project-path>`. A custom directory must also be configured in the agent itself.

## Approve changes

1. Identify the skill name, source, target agent, and storage mode. Verify the source and omit credentials from its URL.
2. Use `sm plan` with the desired operation and `--json`. Operations include `init`, `target`, `add-source`, `install`, `update`, `rm`, and `purge`. Registration establishes a source and may establish a baseline. The separate install operation writes the files.
3. Present the actual target, version, file changes, shared references, and any blocked reason. Give the user the exact command and arguments for their own terminal. For example, `sm update NAME --agent AGENT --apply` shows the current diff and prompts for confirmation. Use absolute paths where needed to preserve the target and source.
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
- `lark-*` and `agent-browser` are treated as CLI-managed by sm and cannot be registered or updated through this general flow. Follow the relevant CLI's documented workflow when requested; do not invent a generic override.
- sm detects `metadata.requires.bins` in frontmatter, but does not automatically detect CLI dependencies mentioned only in prose. For a detected dependency, it requires `--cli <name> --cli-version <exact-version> --ref <verified-git-ref>`; a dependency alone does not establish a version relationship. Obtain that relationship from upstream documentation or the maintainer; if it cannot be verified, explain the limitation and stop rather than inventing a mapping. sm checks the installed CLI version but does not infer the mapping or update the CLI. Multiple declared CLIs are not supported by the general update path.
- To remove a registered skill for one agent, preview with `sm plan rm <skill> --agent <agent> --json` and follow the same terminal confirmation flow. The last known shared reference triggers a separate question about deleting shared content; default to retaining it. If multiple agents use the same physical target, the target remains visible to them.
- For a configured agent with managed skills, `sm plan target <agent> --path <new-path> --json` previews a migration. Use `sm target <agent> --path <new-path> --apply` in a terminal to review and confirm. sm backs up the managed data during migration. Keep unregistered data and other agents intact. Backups under `skill-manager/backups/` contain private paths and possibly skill contents.
- sm has no unattended-update command. Do not invent flags or edit its manifest or skill directories to work around a rejected operation.

---
name: sm
description: Use the sm CLI to install, inspect, update, migrate, and remove agent skills while preserving per-agent settings and local edits. Use when the user asks for sm or their sm-based skill manager to manage, check, or update skills.
---

# Manage skills with sm

Use `sm` for requests to manage agent skills with this CLI. Respond in the user's language. Run `sm --help` when the installed version or available options are uncertain; do not assume this skill and the installed CLI have matching versions.

## Inspect before changing

- Check `sm targets` and `sm list` to see configured targets and existing skills. Use `sm agents` for supported Vercel agent IDs. Do not assume every agent uses a separate physical directory.
- Use the user's configured state root. If needed, pass `--root <absolute-path>`; `sm init --root <absolute-path>` creates a persistent configuration and refuses to replace a different one. Do not initialize or change targets without an appropriate request.
- Configure a target with `sm target <agent> --path <absolute-path>`, `sm target <agent> --scope global`, or `sm target <agent> --scope project --project <absolute-project-path>`. A custom directory must also be configured in the agent itself.

## Register, preview, then apply

1. Identify the skill name, source, target agent, and desired storage mode. Verify the source and do not put credentials in its URL.
2. For an unregistered skill, register with `sm add-source <skill> <source> --agent <agent> [--mode shared|copy]`. Registration records the source and may establish a baseline; it does **not** install or update the skill. For an already registered skill, skip registration and proceed to checking and preview.
3. Use `sm check [skill] [--agent <agent>]` to check registered sources and `sm diff <skill> --agent <agent>` to inspect a specific update. Explain the changes, destination, and affected agents before applying them.
4. Apply only an authorized update with `sm update <skill> --agent <agent> --apply`. The CLI requires an interactive terminal and asks for `yes`; it has no unattended confirmation flag. If an interactive terminal is unavailable, provide the user the command instead of bypassing confirmation.

Shared mode is the default. It stores one copy for compatible registrations and links agents to it; an update can affect several agents. The displayed affected agents are registered references, not necessarily every external link. Use `--mode copy` when the user needs an independent copy. Agents pointed at the same physical directory cannot keep separate versions there.

## Preserve ownership and local changes

- Do not bypass an unknown baseline, local changes, a changed link target, a shared-store conflict, or a Vercel `skills` lock. Explain the conflict and let the user choose how to proceed.
- `lark-*` and `agent-browser` are treated as CLI-managed by sm and cannot be registered or updated through this general flow. Follow the relevant CLI's documented workflow when requested; do not invent a generic override.
- sm detects `metadata.requires.bins` in frontmatter, but does not automatically detect CLI dependencies mentioned only in prose. For a detected dependency, it requires `--cli <name> --cli-version <exact-version> --ref <verified-git-ref>`; a dependency alone does not establish a version relationship. Obtain that relationship from upstream documentation or the maintainer; if it cannot be verified, explain the limitation and stop rather than inventing a mapping. sm checks the installed CLI version but does not infer the mapping or update the CLI. Multiple declared CLIs are not supported by the general update path.
- To remove a registered skill for one agent, preview with `sm rm <skill> --agent <agent>`, then use `--apply` only when authorized. The last known shared reference triggers a separate question about deleting shared content; default to retaining it. If multiple agents use the same physical target, the target remains visible to them.
- For a configured agent with managed skills, `sm target <agent> --path <new-path>` previews a migration; add `--apply` to confirm and back up the managed data. Keep unregistered data and other agents intact. Backups under `skill-manager/backups/` contain private paths and possibly skill contents.
- sm has no unattended-update command. Do not invent flags or edit its manifest or skill directories to work around a rejected operation.

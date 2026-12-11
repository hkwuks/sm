---
name: sm
description: Use the sm CLI to inspect agent skill targets, register skill sources, preview changes, and apply authorized updates while preserving per-agent settings and local edits. Use when the user asks to manage skills with sm.
---

# Manage skills with sm

Use `sm` for requests to manage agent skills with this CLI. Respond in the user's language. Run `sm --help` when the installed version or available options are uncertain; do not assume this skill and the installed CLI have matching versions.

## Inspect before changing

- Check `sm targets` and `sm list` to see configured targets and existing skills. Use `sm agents` for supported Vercel agent IDs. Do not assume every agent uses a separate physical directory.
- Use the user's configured state root. If needed, pass `--root <absolute-path>`; `sm init --root <absolute-path>` creates a persistent configuration and refuses to replace a different one. Do not initialize or change targets without an appropriate request.
- Configure a target with `sm target <agent> --path <absolute-path>`, `sm target <agent> --scope global`, or `sm target <agent> --scope project --project <absolute-project-path>`. A custom directory must also be configured in the agent itself.

## Register, preview, then apply

1. Identify the skill name, source, target agent, and desired storage mode. Verify the source and do not put credentials in its URL.
2. Register with `sm add-source <skill> <source> --agent <agent> [--mode shared|copy]`. Registration records the source and may establish a baseline; it does **not** install or update the skill.
3. Use `sm check [skill] [--agent <agent>]` to check registered sources and `sm diff <skill> --agent <agent>` to inspect a specific update. Explain the changes, destination, and affected agents before applying them.
4. Apply only an authorized update with `sm update <skill> --agent <agent> --apply`. The CLI requires an interactive terminal and asks for `yes`; it has no unattended confirmation flag. If an interactive terminal is unavailable, provide the user the command instead of bypassing confirmation.

Shared mode is the default. It stores one copy for compatible registrations and links agents to it; an update can affect several agents. Use `--mode copy` when the user needs an independent copy. Agents pointed at the same physical directory cannot keep separate versions there.

## Preserve ownership and local changes

- Do not bypass an unknown baseline, local changes, a changed link target, a shared-store conflict, or a Vercel `skills` lock. Explain the conflict and let the user choose how to proceed.
- `lark-*` and `agent-browser` are treated as CLI-managed by sm and cannot be registered or updated through this general flow. Follow the relevant CLI's documented workflow when requested; do not invent a generic override.
- When a skill declares a CLI dependency, bind it using `--cli <name> --cli-version <exact-version> --ref <verified-git-ref>`. Obtain the CLI/ref relationship from the upstream maintainer or documentation; sm checks the installed CLI version but does not infer the mapping or update the CLI. Multiple declared CLIs are not supported by the general update path.
- sm does not offer a general remove or unattended-update command. Do not invent flags or edit its manifest or skill directories to work around a rejected operation.

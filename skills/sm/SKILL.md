---
name: sm
description: Manage coding-agent skills with the sm CLI, including discovery, installation, updates, existing installations, targets, environments, backups, and CLI-linked skills. Use when the user asks to manage skills with sm or their sm-based skill manager.
---

# Manage agent skills with sm

Use sm to manage skill sources and installations across coding agents while keeping per-agent target directories. It can share a single stored copy through links or keep independent copies. It can also adopt existing installations, detect changes, preserve local work, manage backups and environments, and coordinate skills tied to CLI versions. Respond in the user's language.

The installed CLI can differ from this skill: use `sm help`, `sm -h`, or `sm --help` for the overall command reference; use `sm install -h` or `sm install --help` for a specific command. Unknown commands return an error. `sm`, `sk`, and `skillmgr` are aliases; on Windows use `sm.cmd` if PowerShell blocks script execution.

## Choose the operation

| User intent | Command or next step |
| --- | --- |
| Find a skill or agent | `sm find QUERY --json`, `sm agents --json`, or `sm detect --json` |
| Inspect installed skills or targets | `sm list --json`, `sm targets --json`; `sm check [NAME] [--agent AGENT] --json` checks registered remote skills |
| Set up sm or an agent target | Preview `sm init --root ABSOLUTE_PATH --json` or `sm target AGENT --path ABSOLUTE_PATH --json`; `--scope user`, `global`, or `project --project PATH` are alternatives to a custom path |
| Install a skill | `sm install NAME --source SOURCE --agent 'A,B' --json` registers and installs; omit `--source` for an existing registration. `sm add-source NAME SOURCE --agent AGENT --json` only registers the source |
| Inspect or update | `sm diff NAME --agent AGENT --json` previews the update; `sm update NAME --agent 'A,B' --json` previews a batch. Add `--with-cli` only when the user chooses an offered CLI upgrade |
| Remove | `sm rm NAME --agent 'A,B' --json` removes selected registrations/installations. `sm purge SHARED_DIRECTORY --json` separately previews orphaned shared-file cleanup |
| Adopt, share, or resolve local changes | Read [ownership.md](references/ownership.md) for `adopt`, `share`, `local`, `bind`, target migration and conflicts |
| Manage multiple environments or backups | Read [environments-backups.md](references/environments-backups.md) for `envs`, `env-local`, `env-use`, `env-confirm`, `migrate`, `env-import`, `abandon`, and backup commands |
| Manage CLI-dependent skills or Lark status | Read [cli-integrations.md](references/cli-integrations.md) for takeover, verified version mappings, `sync-cli`, and `sync lark` |

Bare `sm` shows common commands grouped by purpose. Use explicit arguments; missing required arguments report usage and an error. For automated work use JSON. `ls` aliases `list`, `c` aliases `check`, and `up` and `rm` alias `update` and `remove`.

## Inspect and apply

1. Inspect targets and installed entries; determine the requested skill, source, agent IDs, and storage mode. Use the configured root, or `--root ABSOLUTE_PATH` for an explicit override; `--env NAME` selects an environment. Do not initialize or change targets without an appropriate request. Verify the source and keep credentials out of URLs.
2. Shared mode is the default: compatible registrations link to one stored copy, so a change can affect multiple agents, including references not listed by sm. Use `--mode copy` for independent copies. Agents using the same physical target cannot maintain separate versions there. A custom target must also be configured in the agent itself. Use `sm agents --json` to inspect agent defaults; Vercel global defaults can differ from sm user defaults.
3. Write commands preview by default. Run the exact operation with `--json`; inspect the status, targets, file changes, versions, affected references, and warnings. Present choices when a preview is blocked or the user's intent is ambiguous. Do not bypass conflicts or change files or manifests directly to work around them.
4. For a host-approved write, repeat the same arguments with `--apply --expect PLAN_ID --json`, using the preview's `planId`. A terminal user may use `--apply` and confirm interactively. If state changes, preview again. Verify the resulting entries or targets with `sm list --json` or `sm targets --json`.

Removing the last reference does not automatically remove the shared files. Keep them unless the user requests cleanup, then preview `purge` separately. Backups may contain private paths and skill contents.

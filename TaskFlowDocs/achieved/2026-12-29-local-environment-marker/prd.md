# Store local environment and agent availability next to shared skills without com
> Task version: v4
> Status: completed

## Goal

Store local environment and agent availability next to shared skills without committing it to Git

## Task Kind

- Kind: capability

## Background / Confirmed Facts

- The current `env-use` choice persists across sessions in a local user-configuration file and is not in Git; it stores only one default environment, not an explicit inventory of which environments or agents are used locally.
- The user requests a separate local marker alongside the shared skill location, excluded from Git; shared registration must not be mistaken for local use.
- Windows, WSL and other machines can share synchronized registration data; a registration alone is not proof that the current machine uses it.
- The user specifies platform links are local personal-repository configuration; sm creates and maintains platform intermediates without managing Git ignore files. A shared writable physical directory can be maintained without the other platform's Agent process running.
- A platform maintenance event is a successful maintenance or confirmation of that skill; old registrations with no timestamp start their three-month observation period when first observed.
- The user clarified that different platforms may use different versions and only the current platform is maintained. Three months of inactivity triggers a reminder only: never automatically delete or rebind another platform's version; its own platform performs maintenance. Agents within one platform use the same version.

## Requirements

- Persist local availability independently of shared registrations, without machine hardware fingerprints or committing marker contents to Git.
- Preserve the `env-use` command and its explicit override behavior.
- Migrate the existing default environment selection once into the new location; afterward use the new location.
- Store the marker inside `skill-manager` beside its other state. Git ignore rules belong to the user's repository; sm must not create or modify them.
- Evaluate the two-version retention policy against marked platform bindings and protect any version still used by another platform.
- A platform unmaintained for three calendar months causes a reminder, not automatic deletion or rebinding. Maintenance of that platform belongs to the platform itself.
- Keep local marker and per-platform intermediate links out of Git through user-managed repository rules. Do not require Agent-category directories for normal all-agent use.
- Preserve backups and other registrations outside these explicitly requested retention rules.
- A skill name normally denotes one source and content; do not create alternate per-Agent versions for name collisions. Retain two same-named skills only when the user explicitly requests it, by renaming one.

- Repair a verified managed dangling link when its registered store directory is missing using normal preview, source and CLI checks; do not overwrite changed or unverifiable links.

## Acceptance Criteria

- The marker survives separate CLI processes and new conversations, and normal Git status/add do not include it.
- A local no-WSL designation does not delete shared WSL records or misidentify another machine.
- Explicit configuration and override behavior is testable on Windows and WSL/Linux.
- Version ordering, calendar-month inactivity reminders, and protection of other platforms are covered by deterministic tests.
- Shared installations and conversions use one stable intermediary per skill and platform. All already-installed Agents sharing that intermediary observe the same version, while install, removal and registration affect only selected Agents. Other platforms keep independent bindings.
- Compare a skill and the corresponding installed Agent plugin only when identity and comparable versions are supported by evidence; report match, mismatch, or unknown without blocking skill operations.
- Preserve CLI version verification and verify the target after synchronization; do not reject a skill update merely because the previously recorded CLI version differs from the actual pre-update version.

- A verified dangling Agent-to-platform-to-registered-store chain can be previewed and safely repaired; reject redirected links, unexpected filesystem errors, concurrent changes and conflicting installations.

## External Facts

- Depends on external facts: no
- Why not: v4 repairs the failure reproduced in `src/skillmgr.mts` and the local filesystem; the v3 links below are historical references.
- Claude Code exposes installed plugin versions through its plugin list: https://code.claude.com/docs/en/plugins/install
- Codex plugin cache location does not itself prove enablement; plugin configuration determines enablement: https://developers.openai.com/plugins/build/plugins
- Codex exposes installed plugin metadata through `codex plugin list --json`: https://github.com/openai/codex/blob/main/codex-rs/cli/src/plugin_cmd.rs

## In Scope

Local marker storage, per-platform intermediate-link update behavior, command behavior, documentation, and tests. Selection versus availability are separate concepts.

## Out of Scope

Hardware fingerprinting, Git synchronization or Git ignore-file management, and automatic removal of foreign registrations.

## Risks / Deferred Items

Files inside a Git checkout can be deliberately force-added despite ignore rules; ordinary Git operations must ignore local marker contents. Shared version deletion can affect other machines.

## Open Questions

- The marker and platform links live under skill-manager/local; the repository owner maintains Git ignore rules.

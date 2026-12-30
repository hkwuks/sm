# Spec — Store local environment and agent availability next to shared skills without com
> Task version: v4

## Objective and Success Criteria

Design a persistent local availability marker alongside shared skills without placing its contents in Git. Keep default environment selection distinct from local availability and shared registrations.

## Architecture Boundaries and Responsibilities

The local marker records machine-local user intent, not machine identity. The synchronized manifest remains authoritative for shared registrations. Backup and cross-environment protections remain intact unless explicitly changed by the user.

Platform-specific links reside in the user's local configuration; sm creates intermediates for shared installations and conversions and maintains them when updating a skill and does not manage Git ignore files. Two-level links keep the Agent path stable, but their middle link still becomes invalid if its version target is removed without being repointed; this was reproduced in an isolated Windows/WSL check. On a shared writable physical store the intermediate link can be maintained without the other Agent process running. Git-synchronized but physically separate checkouts do not share ignored local links.

An isolated test showed that a cross-platform version fork rewrites a per-skill Agent link to the concrete version directory; v2 must keep the Agent link stable and update the local platform intermediary. A second isolated test showed that mapping the whole Agent skills directory to a platform-specific directory outside `skill-manager` leaves that parent link stable while ordinary sm updates change its contained skill link. Actual agent directories can contain unmanaged items, so no migration may be performed without preserving them and verifying the layout.

Verify each existing link against the expected Agent, platform and registered store paths before treating a missing terminal directory as recoverable. Only confirmed missing paths qualify; permissions, redirection, unsafe parents and other errors remain failures. Retain race checks, transaction rollback, CLI mapping verification and platform isolation.

## Project Structure / Affected Files

Expected: src/environments.mts, CLI handling in src/skillmgr.mts, tests, bilingual README and project sm skill guidance. Exact layout is subject to the user's location choice.

## Interfaces, Data Flow, and Contracts

`env-use` remains supported for default selection. The existing selection is migrated once to the new ignored location below `skill-manager`, then only that new location is used. The local availability marker must distinguish an unconfigured marker from an explicitly absent environment. Agents sharing a skill on the same platform use one stable intermediary and the same version; installation and registration remain per-Agent. Different platforms may differ and are maintained only from their own platform.

Retention needs per-skill, per-platform maintenance evidence and ordered version history; the current implementation records version sequence but has no per-platform maintenance timestamp. A successful maintenance or confirmation refreshes that skill's time; legacy unknown times begin at first observation. The user chose synchronized platform/skill maintenance records, calendar months, and reminders only after three months: no stale-platform automatic deletion or rebinding.

## Invariants and Compatibility

No machine fingerprints. No silent deletion of shared registrations or backups. Preserve existing default selection through a verified one-time transition if the storage location changes; do not retain unrequested permanent compatibility layers.

## Validation and Error Semantics

Validate marker paths and reject unsafe links or malformed data. Test atomic writes, concurrent access, separate processes, Git ignore behavior, and shared-store references. A forced Git add can override ignore rules and must not be presented as impossible.

## Code and Test Constraints

Use isolated temporary roots and Git repositories; do not alter actual user configuration while developing.

## Design Decisions and Alternatives

The user selected `skill-manager/local/<platform>/<skill>` as the single platform intermediary for each shared skill and repository-owned Git ignore rules. Do not create Agent-specific intermediary variants. Plugin version comparisons are informational and must distinguish verified match, mismatch and unknown. A skill name normally refers to one source; only explicitly requested same-name coexistence may rename one. Existing CLI verification must protect the verified target state without blocking updates solely due to stale pre-update registration. Marker contents and local links stay out of Git. Metadata must not introduce machine fingerprints.

The proposed local file is `skill-manager/local/environments.json`. Git ignore rules are supplied by the repository owner; sm must not create or edit any ignore file. It records locally enabled environment names and each platform's current `env-use` selection. Existing selections migrate once from the current user-config location; do not remove the old file. A command to set the enabled list and `envs` output exposing it make the marking persistent and reviewable. An explicitly absent platform is not treated as locally usable; an unconfigured marker remains distinguishable and does not erase shared registration.

The synchronized manifest records per-environment, per-skill maintenance time without a machine identifier. Successful maintenance or explicit confirmation updates that skill's time. First observation establishes the initial timestamp for older registrations; after three calendar months the relevant information is reported as a reminder only. Never automatically change another platform's links or delete its referenced store version. Ordered version history and existing references govern eligibility for retention cleanup, with retained backup metadata and contents kept recoverable.

## Open Questions

Git ignore-file management is outside sm's scope. The marker path and one-time migration are recorded above.

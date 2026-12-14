# Spec — Lark state reconciliation and CLI package ownership
> Task version: v1

## Objective and Success Criteria

Reconcile Lark's local notice state only from verified managed content, and upgrade a CLI using its actual package manager. State repair does not require any specific installation method.

## Architecture Boundaries and Responsibilities

- The Lark adapter resolves `LARKSUITE_CLI_CONFIG_DIR` or the current OS user's `.lark-cli`, validates state, source/tag/commit, active CLI and skill snapshots, then prepares a recoverable before/after state. It resolves the official package wrapper without executing it, verifies the native binary and fingerprints the entry chain; unsupported or missing binaries fail read-only.
- The existing sm transaction owns skill files, links, manifest and digest. Lark state is a transaction participant; package-manager execution remains separately verified.
- Package adapters own executable discovery, installed global package/bin matching, registry metadata, exact-version install and rollback.

## Project Structure / Affected Files

- `src/skillmgr.mts`, `src/cli-packages.mts`, focused Lark adapter, types, package file list and relevant TypeScript tests.
- `.github/workflows/ci.yml` if needed for isolated manager-runtime tests; English/Chinese READMEs and `skills/sm/SKILL.md`.

## Interfaces, Data Flow, and Contracts

- `sm sync lark --json` previews a state-only repair for currently managed Lark skills in the active environment. Host applies with `--apply --expect PLAN_ID --json`; terminal users review and confirm with `--apply`. No plan file or MCP.
- Lark install, update and `sync-cli` include the verified state effect in the same preview and digest. A no-op skill update with stale state offers explicit state repair. A new CLI-owned skill requires explicit `install --takeover` with a verified source, CLI, version and ref.
- Verify `larksuite/cli` provenance, immutable commit/ref, active CLI version, actual snapshots, shared links and official skill index. The official index describes availability, not installation; never claim unmanaged or absent skills were installed or updated.
- Follow the upstream state schema: `version`, `source_identity`, `layout`, `official_skills`, `updated_skills`, `added_official_skills`, `skipped_deleted_skills`, `updated_at`. State-only reconciliation must not fabricate a native CLI update event. Unsupported/malformed state stops safely; preview shows before/after without credentials.
- Honor `LARKSUITE_CLI_CONFIG_DIR` and OS user-home defaults; pin and validate paths, link safety, exact bytes and CLI identity in the approval. Never infer another environment's state.
- Extend global ownership discovery for Yarn Classic (`yarn global dir`, `yarn global bin`) and Bun (`bun pm bin -g`, effective installed package/config). Verify package, binary, exact version, registry and custom locations. Yarn 2+ `dlx`, manual installations and ambiguous managers cannot trigger an automatic package update, but verified state repair remains available.
- Use `npm install --global`, `pnpm add --global`, `yarn global add` or `bun add --global` only after approved preview, with verified target and rollback versions. Never fall back to another manager or log registry secrets.

## Invariants and Compatibility

- Existing npm/pnpm mapping, independent agents, shared-link safety and direct commands remain valid. Lark reconciliation cannot change unrelated skills or Agent state.
- Back up and atomically update the Lark state; recheck snapshots before commit. If state is absent, create only after complete verification and explicit approval. Malformed, changed or unsupported state fails safely.
- Preserve intentional partial installations; official catalogue metadata is not proof of installation. Abandoned/unassigned Agents do not block unrelated work.
- On failure after mutation, attempt safe restoration of state, skill files, manifest and CLI where applicable; report actual outcomes, including any non-restorable lifecycle effects.

## Validation and Error Semantics

- Distinguish missing CLI, unsupported manager, ambiguous PATH, unverified source/version, modified skills, stale approval, unsafe state path, write failure and rollback failure. Do not infer ownership from network errors.
- JSON and terminal previews show affected paths, old/new version, manager and backup. Secrets never appear in logs. Official CLI-provided index and immutable source verify the state to be written.

## Code and Test Constraints

- Strict TypeScript; no unnecessary compatibility layer, blocking logging or real user state changes during development.
- Cover persisted-write rollback, intentional partial installs, unavailable Agents, stale digests, changed links, malformed/missing state, custom directories, ownership shadowing and isolated npm/pnpm/Yarn Classic/Bun installations.
- Verify Windows and Ubuntu; WSL real-host acceptance remains deferred. The real 1.0.78 → 1.0.101 repair follows isolated validation.

## Design Decisions and Alternatives

Do not invoke `lark-cli update --force`: it may add or rewrite skills outside sm's selected set. Do not invent a Yarn 2+ global upgrade. Keep original state recoverable and do not publish without a separate request.

## Open Questions

- None after user decisions.

## Capability Contributions

- [Spec] `agent-skills:source-driven-development` | spec.md#Interfaces, Data Flow, and Contracts | Mapped actual Lark state fields and manager global ownership to transaction and verification boundaries.

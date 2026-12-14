# Spec — Let users explicitly declare and rebind local skills with agent-friendly choices
> Task version: v1

## Objective and Success Criteria

Apply the ownership decisions in `prd.md` to the existing direct-command and shared-store implementation. A local skill is a user decision, not a transient inference from a file comparison.

## Architecture Boundaries and Responsibilities

- Manifest ownership records the decision; the inventory reports declared ownership and separately reports a remote-content conflict requiring a decision. No background observer or write occurs during list, check or preview.
- A shared group's ownership changes atomically for all registered references to the same key across environment and unassigned records. Enumerate affected references in the preview; unknown external links are not claimed to be discoverable.
- The CLI adapts one decision model to interactive terminals and structured JSON. Agent hosts ask the user in the current conversation; sm does not add an MCP service or a plan file.

## Project Structure / Affected Files

- `src/types.mts`, `src/environments.mts`, and `src/skillmgr.mts`: ownership model, decisions, direct commands, atomic transitions and safe failure.
- `src/skillmgr.test.mts`, `src/environments.test.mts`, and `src/packaging.mts`: behavioral, multi-environment, terminal/JSON and packaged CLI tests.
- `README.md`, `README.zh-CN.md`, `skills/sm/SKILL.md`: matching user and Agent guidance. Do not edit installed Agent skill directories.

## Interfaces, Data Flow, and Contracts

- `sm local NAME --agent AGENTS` declares installed content local. Comma-separated agents are accepted. When any selected entry is shared, all registered references to its shared group are included. Unregistered independent directories can be declared local without changing files. Previous remote source/ref remain historical metadata.
- `sm bind NAME --source SOURCE --agent AGENTS` explicitly verifies a source and binds a declared-local skill. When content differs, present keep-local versus replace-with-remote; replacement is a separately explicit choice, backs up original content, and applies to the whole affected shared group. Identical content may be rebound without replacing files.
- Existing `sm update NAME --agent AGENTS --replace-local` is the explicit remote replacement path for a changed remote-tracked skill. Default update never replaces a conflicting local change without a user decision.
- In JSON, return a stable existing blocked status with a machine-readable decision code and `choices`: each choice has an ID, human-readable description, argument array and required input names where applicable. Choice responses contain no apply authorization. The host asks the user, previews the selected action and obtains the appropriate host approval.
- In a real terminal, `--apply` presents the same concrete options and affected targets; the user's selection confirms the displayed action. A missing source may require entering it before the resulting action is previewed. A bare direct command remains a read-only preview.
- Local ownership must not be silently reclassified as remote merely because file bytes later match a previous baseline. A genuinely missing source can be declared local or supplied by the user; fetch/authentication/network errors remain errors and never prove the source is absent.

## Invariants and Compatibility

- Preserve existing v2 manifests and remote entries without a separate compatibility shim or unrelated migration. Newly declared local records must fail safely if opened by an older client: historical source must not be usable as an active remote target by that client.
- A user's local edits remain local until an explicit remote bind; normal update and CLI-group sync do not fetch or replace declared-local content.
- Group identity, every registered shared reference and stored group data must remain coherent after declaring local or binding remote, including inaccessible environments and pending records. A local decision does not change files or links.
- Retain existing unassigned-agent behavior and current CLI-to-skill version checks; do not change an unrelated skill, Agent, or real user configuration.

## Validation and Error Semantics

- Validate skill names, agent IDs, verified targets and source input. Detect stale manifest or file snapshots before applying, and preserve recovery backups on failure.
- A missing or ambiguous remote source, unavailable private source and failed fetch are distinguishable. Never label a skill local solely because a remote fetch failed.
- An unknown baseline is not evidence of remote equality; require user choice. Python `__pycache__`, `.pyc` and `.pyo` entries do not constitute a conflict.

## Code and Test Constraints

- TypeScript strict mode; no compatibility adapters, extra dependencies, blocking logging, user-directory writes or hidden mutation during a read-only command.
- Cover independent/shared ownership, multi-environment references, repeated edits, source binding, declined/stale decisions, rollback, cache exclusion, terminal selection, JSON choices, unavailable source and npm/pnpm installed package behavior.

## Design Decisions and Alternatives

- Use explicit direct commands and structured choices rather than persisted approval-plan files or MCP.
- Keep provenance as history rather than presenting it as an active remote source. Use fail-closed active-source representation for older clients rather than adding a compatibility layer.

## Open Questions

- None for the approved requirements. Concrete data representation is an implementation detail subject to the invariants above.

## Capability Contributions

- [Spec] `agent-skills:api-and-interface-design` | spec.md#Interfaces, Data Flow, and Contracts | Defined direct commands, structured choices, error semantics and read-only versus approved-write boundaries.

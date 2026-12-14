# Explicit local skill decisions
> Task version: v1
> Status: completed

## Goal

Let users decide whether a changed or source-unknown skill remains local or follows a verified remote source, through equivalent Agent and terminal flows.

## Task Kind

- Kind: capability

## Background / Confirmed Facts

- Draft PR #16 reports local status from a live baseline comparison; it does not record an explicit user decision.
- The user wants local ownership declared by the user. For one shared skill, choosing local applies to all registered agents sharing that content.
- Existing local files without a known source should be managed without changing them, and can later be explicitly bound to a remote.
- Agents need structured choices for the current conversation; terminals need direct choices without a layered menu.
- The existing manifest shares source and group records across environments; targets and CLI bindings remain environment-specific.

## Requirements

1. Changes to a remote-tracked skill present the options to synchronize remote content or declare the content local. The user decides; listing and preview never silently declare ownership.
2. A user-declared local skill remains local until explicitly rebound. Preserve historical remote information when known, but do not use it as an active update source.
3. For shared content, declaring local affects every registered reference to that shared group, including other environments and pending records, and previews all known affected references.
4. A source-unknown installed skill can be explicitly declared local while retaining its existing files. An explicitly declared local skill can later bind to a verified remote source; a difference requires an explicit choice before replacement.
5. Distinguish unknown source from transport, authentication, or private-repository errors. Do not infer local ownership from a failed fetch.
6. Provide structured choice information and executable argument arrays for Agents; terminal users can make the same choices directly. Preserve read-only previews and explicit approval of mutations.
7. Ignore common Python runtime caches when identifying differences. Preserve existing CLI version safeguards and backups.

## Acceptance Criteria

- Explicit local declaration and later remote rebind work for both independently installed skills and shared groups; local files, links, and prior source history remain available until an explicitly approved replacement.
- Merely listing, checking, failed fetching, declining a choice, or reverting bytes never writes ownership decisions or silently resumes tracking.
- A remote mismatch and an unknown source produce clear structured choices; the terminal flow presents the equivalent actions and user-visible effects, without requiring a plan file or an MCP server.
- Concurrent changes or stale approvals prevent the entire affected group from being partially rewritten; affected content is backed up before any replacement.
- Existing valid current manifest entries continue to function without compatibility shims or unrelated migration; WSL actual-host acceptance remains deferred to its machine.

## External Facts

- Depends on external facts: no
- Why not: Ownership semantics are specified by the user, and current CLI and manifest contracts are established in `src/skillmgr.mts` and `src/types.mts`.

## In Scope

- Existing PR #16 follow-up: decision presentation, local declaration, remote rebind, shared references, tests and bilingual/project skill documentation.

## Out of Scope

- Publishing or upgrading the installed CLI; modifying real Agent configuration or skill data; designing a synchronization service; changing unrelated CLI version policy.

## Risks / Deferred Items

- A shared group may include inaccessible or unassigned references: enumerate known registrations and never claim to discover unregistered external links.
- WSL real-host validation is deferred; automated platform tests and Windows packaged CLI coverage are required.

## Open Questions

- None for the confirmed scope. Exact command spelling and metadata fields are proposed in `spec.md` for review.

## Capability Contributions

- [PRD] `agent-skills:api-and-interface-design` | prd.md#Requirements | Split ownership, shared effects, source failures and Agent/terminal behavior into verifiable contracts.

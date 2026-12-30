# Archived Version v1 — Plan — Store local environment and agent availability next to shared skills without com
> Task: 2026-12-29-local-environment-marker
> Version: v1
> Status: superseded
> Archived: 2026-12-29 23:47 +0800
> Superseded by: v2
> Archive mode: file

## Change Summary
Maintain existing per-platform intermediate links during updates, preserve selected-Agent isolation, and move Git ignore responsibility to the repository owner. Retain local marker, environment isolation, retention, and rollback requirements.

## Archived Materials
- prd.md
- spec.md

## Restore
Read the archived v1 core docs from a new temporary restore root. Do not overwrite the current task root.

## Inheritance Baseline

- prd.md:5 | ## Goal
- prd.md:22 | ## Requirements
- prd.md:24 | - Persist local availability independently of shared registrations, without machine hardware fingerprints or committing marker contents to Git.
- prd.md:25 | - Preserve the `env-use` command and its explicit override behavior.
- prd.md:26 | - Migrate the existing default environment selection once into the new location; afterward use the new location.
- prd.md:27 | - Store the marker inside `skill-manager` beside its other state, with Git ignore rules; do not require a hidden directory or platform/Agent directory hierarchy.
- prd.md:28 | - Evaluate the two-version retention policy against marked platform bindings and protect any version still used by another platform.
- prd.md:29 | - A platform unmaintained for three calendar months causes a reminder, not automatic deletion or rebinding. Maintenance of that platform belongs to the platform itself.
- prd.md:30 | - Keep the user's personal configuration layout simple: no mandatory hidden-directory format, Windows/WSL prefix, or Agent-category directory. Local marker and platform links must not be committed to Git.
- prd.md:31 | - Preserve backups and other registrations outside these explicitly requested retention rules.
- prd.md:33 | ## Acceptance Criteria
- prd.md:35 | - The marker survives separate CLI processes and new conversations, and normal Git status/add do not include it.
- prd.md:36 | - A local no-WSL designation does not delete shared WSL records or misidentify another machine.
- prd.md:37 | - Explicit configuration and override behavior is testable on Windows and WSL/Linux.
- prd.md:38 | - Version ordering, calendar-month inactivity reminders, and protection of other platforms are covered by deterministic tests.
- prd.md:39 | - The per-platform link layout remains an independently managed local configuration, and another platform's Agent link does not need to be rebuilt when its platform link target changes.
- prd.md:46 | ## In Scope
- prd.md:50 | ## Out of Scope
- prd.md:54 | ## Risks / Deferred Items
- spec.md:4 | ## Objective and Success Criteria
- spec.md:8 | ## Architecture Boundaries and Responsibilities
- spec.md:16 | ## Project Structure / Affected Files
- spec.md:20 | ## Interfaces, Data Flow, and Contracts
- spec.md:26 | ## Invariants and Compatibility
- spec.md:30 | ## Validation and Error Semantics
- spec.md:34 | ## Code and Test Constraints
- spec.md:38 | ## Design Decisions and Alternatives
- plan.md:50 | ### Step 1 — Implement and verify [done]
- plan.md:56 |   - [x] 在 `skill-manager` 内实现独立的本机环境标记，并验证 Git 默认忽略标记。
- plan.md:57 |   - [x] 保持 `env-use` 可用，将旧默认选择一次迁移到新位置；维护时仅按本机标记及当前平台处理，不改写其他平台登记。
- plan.md:58 |   - [x] 按 skill 和平台记录维护时间；超过三个自然月仅提醒，不自动替换或删除其他平台绑定。
- plan.md:59 |   - [x] 按实际版本顺序和所有平台引用保护仍在使用的版本与备份。
- plan.md:60 |   - [x] 测试单平台、双平台、不同版本、长时间未维护及跨进程行为。
- plan.md:61 | - Acceptance: persistent local-only availability with existing CLI selection preserved.

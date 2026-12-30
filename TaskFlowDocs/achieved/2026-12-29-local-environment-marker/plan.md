# Plan — Store local environment and agent availability next to shared skills without com
> Task version: v4
> Status: completed

## Spec Pointers

- `spec.md`

## Reference Pointers

## Related Tasks

- Backup cleanup safety: TF-20261229-6c984d, developed in `.worktrees/purge-backup-recovery`; its tested source and regression tests are included here for integrated verification.

## Skills / Tools Used

- [PRD] Declared `agent-skills:spec-driven-development` — identify the distinction between local availability, default selection and synchronized registrations.
- [Spec] Declared `agent-skills:api-and-interface-design` — clarify storage and command contracts before implementation.
- [Plan] Declared `agent-skills:planning-and-task-breakdown` — define dependent verification steps.
- [Test] Declared `agent-skills:test-driven-development` — require cross-process and Git ignore regression tests.

## Capability Contributions

- [PRD] `agent-skills:spec-driven-development` | prd.md#Requirements | identifies independent availability and storage requirements.
- [Spec] `agent-skills:api-and-interface-design` | spec.md#Interfaces, Data Flow, and Contracts | distinguishes selection, availability, and synchronized state.
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Step 2 — Preserve platform intermediates and stop Git ignore writes | orders implementation and verification.
- [Test] `agent-skills:test-driven-development` | plan.md#Step 2 — Preserve platform intermediates and stop Git ignore writes | requires cross-process and Git ignore checks.

## Preconditions

User selected a local non-Git marker inside `skill-manager`; foreign-platform inactivity produces reminders only, without deletion or rebinding. Routed repository-docs/index.md, LICENSE, CONTRIBUTING.md, CODE_STYLE.md and CHANGELOG.md.

## Version Inheritance

- Retain v3 contracts; v4 adds verified missing-target recovery without changing platform isolation or CLI verification.

- prd.md:5 | retained | prd.md#Goal
- prd.md:22 | retained | prd.md#Requirements
- prd.md:24 | retained | prd.md#Requirements
- prd.md:25 | retained | prd.md#Requirements
- prd.md:26 | retained | prd.md#Requirements
- prd.md:27 | revised | prd.md#Requirements | Platform intermediates are maintained by sm; Git ignore files are owned by the repository.
- prd.md:28 | retained | prd.md#Requirements
- prd.md:29 | retained | prd.md#Requirements
- prd.md:30 | revised | prd.md#Requirements | Platform intermediates are maintained by sm; Git ignore files are owned by the repository.
- prd.md:31 | retained | prd.md#Requirements
- prd.md:33 | retained | prd.md#Acceptance Criteria
- prd.md:35 | retained | prd.md#Acceptance Criteria
- prd.md:36 | retained | prd.md#Acceptance Criteria
- prd.md:37 | retained | prd.md#Acceptance Criteria
- prd.md:38 | retained | prd.md#Acceptance Criteria
- prd.md:39 | revised | prd.md#Acceptance Criteria | Platform intermediates are maintained by sm; Git ignore files are owned by the repository.
- prd.md:46 | revised | prd.md#In Scope | Platform intermediates are maintained by sm; Git ignore files are owned by the repository.
- prd.md:50 | revised | prd.md#Out of Scope | Platform intermediates are maintained by sm; Git ignore files are owned by the repository.
- prd.md:54 | retained | prd.md#Risks / Deferred Items
- spec.md:4 | retained | spec.md#Architecture Boundaries and Responsibilities
- spec.md:8 | revised | spec.md#Architecture Boundaries and Responsibilities | Platform intermediates are maintained by sm; Git ignore files are owned by the repository.
- spec.md:16 | retained | spec.md#Project Structure / Affected Files
- spec.md:20 | retained | spec.md#Interfaces, Data Flow, and Contracts
- spec.md:26 | retained | spec.md#Invariants and Compatibility
- spec.md:30 | retained | spec.md#Validation and Error Semantics
- spec.md:34 | retained | spec.md#Code and Test Constraints
- spec.md:38 | revised | spec.md#Design Decisions and Alternatives | Platform intermediates are maintained by sm; Git ignore files are owned by the repository.
- plan.md:50 | retained | plan.md#Verification / Review
- plan.md:56 | retained | plan.md#Verification / Review
- plan.md:57 | retained | plan.md#Verification / Review
- plan.md:58 | retained | plan.md#Verification / Review
- plan.md:59 | retained | plan.md#Verification / Review
- plan.md:60 | retained | plan.md#Verification / Review
- plan.md:61 | retained | plan.md#Verification / Review

## Plan Review

- Verdict: sound
- v4 scope: retain v3 behavior and safely recover verified dangling shared links while rejecting redirected or unverifiable paths.
- Coverage: storage, identity, CLI selection, local availability, per-platform versions, two-version retention and three-month reminders.
- Verifiability: isolated Git and CLI cross-process tests.
- Layer ownership: local marker never changes shared registration on its own; synced per-skill maintenance records support reminders without changing other platforms' bindings.

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-30 15:12 +0800
- Approved version: v4
- Approved scope: PRD / Spec / Plan

## Steps

### Step 5 - Recover verified dangling shared links

- Goal: repair missing registered store content through normal update preview and apply without weakening ownership checks.
- Scope: shared update callers, link verification, safe transactional recovery, CLI-linked behavior and peer registrations.
- Verification: failing-first tests for missing targets, redirects, permissions, peer agents, other platforms and rollback; typecheck, full suite and package checks.
- Rollback: revert source while preserving user installations and retained versions.
- Status: done

### Step 4 - Unify platform versions and report plugin compatibility

- Goal: one stable intermediate per shared skill and platform while preserving per-Agent installation and registration.
- Scope: remove Agent-specific link splitting; preserve other-platform versions; verify CLI target synchronization; report evidence-based Agent-plugin match, mismatch or unknown without blocking.
- Verification: integration tests for selected installs, shared updates, cross-platform isolation, plugin ambiguity, stale CLI registration, rollback, full suite, typecheck and isolated packages.
- Status: done

### Step 3 — Create platform intermediates for new shared skills

- Goal: ensure new shared installations and transitions create the current platform intermediary rather than linking directly to the store.
- Scope: audit creation and migration entry points, protect existing links and other platforms, and verify rollback.
- Verification: isolated marked-platform installation and sharing tests, platform isolation and failure rollback, followed by applicable full checks.
- Status: done

### Step 2 — Preserve platform intermediates and stop Git ignore writes

- Goal: keep Agent links stable through per-platform intermediate updates and stop sm managing ignore files.
- Scope: shared updates, fork and rollback, selected Agent isolation, marker write, tests, bilingual documentation and changelog.
- Verification: isolated Windows/WSL-shaped fixtures, targeted tests, full suite, typecheck and package verification.
- Rollback: revert code without changing the user local marker or configuration.
- Status: done


### Step 1 — Implement and verify

- Goal: implement the user-confirmed local marker without altering shared registrations.
- Dependencies: confirm a simple local-file/link representation; three-month inactivity now produces a reminder only. The platform links live in local configuration and are maintained by sm as clarified in Step 2 and Step 3.
- Files: environment module, CLI, tests, documentation and changelog.
- Implementation checklist:
  - [x] 在 `skill-manager` 内实现独立的本机环境标记，并验证 Git 默认忽略标记。
  - [x] 保持 `env-use` 可用，将旧默认选择一次迁移到新位置；维护时仅按本机标记及当前平台处理，不改写其他平台登记。
  - [x] 按 skill 和平台记录维护时间；超过三个自然月仅提醒，不自动替换或删除其他平台绑定。
  - [x] 按实际版本顺序和所有平台引用保护仍在使用的版本与备份。
  - [x] 测试单平台、双平台、不同版本、长时间未维护及跨进程行为。
- Acceptance: persistent local-only availability with existing CLI selection preserved.
- Verification: focused tests, real Git ignore check, full tests, typecheck, package checks and audit.
- Rollback: revert code while preserving local marker and existing state.
- Status: done
- v1 evidence remains valid for marker selection, isolation and retention; v2 must retest the revised intermediary and ignore-file behavior.

## 仓库规则执行

- CONTRIBUTING.md: 在本工作区执行 npm ci、typecheck、完整测试和隔离安装包验证；记录 audit，更新中英文 README 与 CHANGELOG。
- CODE_STYLE.md: 保持严格 TypeScript 类型、验证路径和链接，保留用户数据并测试失败及恢复路径。
- LICENSE: GNU AGPL-3.0; the existing tracked license was read and is unchanged. Correct the routing index to reflect its presence.

## PR 资料与核验

- 目标：`hkwuks/sm` 的 `main`；2026-12-29 查询的远端主分支与本工作区基线一致。推送前再次检查远端分支，避免覆盖已有工作。
- 模板：`.github/pull_request_template.md`。`Problem and change` 说明本机标记、跨平台版本及备份保护；`Verification` 列出命令、结果和不可用的真实环境；`Task and limitations` 链接本任务并说明 WSL 验证限制。
- CI：`.github/workflows/ci.yml` 在 Windows 和 Ubuntu 验证类型、真实包管理器夹具、完整测试及隔离安装包；不修改 CI 配置。提交前另按相同夹具运行本机测试。
- 个人标记和用户专属登记只保留在 Git 忽略的本机会话记录，不进入 PR。

## Checkpoints

## Verification / Review

- 2026-12-30 Step 5: Verified dangling-link recovery, CLI mapping, rollback and cross-platform isolation; full tests, typecheck and package checks passed

- 2026-12-30 Step 5: `npm test` passed 222 of 223 tests, with one Windows file-symlink privilege skip, using rebuilt isolated npm, pnpm, Yarn and Bun fixtures. The first sandboxed full run had six package-manager failures, including registry connection refusals/timeouts and an unrecognized pnpm fixture; fixture setup and the full run succeeded with registry access. `npm run typecheck` and npm/pnpm `npm run verify:package` passed. `npm audit --audit-level=high` exited 0, reporting two moderate tar advisories. `npm ci` was not rerun. No actual WSL host or permission-denial simulation was exercised.
- Step 5 review: verified missing registered targets recover only through the recorded direct or platform-intermediate link; redirects and link changes after preview reject, other-platform records remain unchanged, failure rolls back, and CLI-linked recovery still requires the actual-version mapping. Eight new tests cover these behaviors; existing fixture expectations were not changed to obtain a pass.

- 2026-12-30 PR review: `npm test` passed 214 of 215 tests, with the Windows file-symlink privilege test skipped. The new legacy-link regression was observed failing before the fix and passing afterward; it covers missing intermediaries, unchanged content and a new version. `npm run typecheck`, `npm run build`, and isolated npm/pnpm `npm run verify:package` passed. `npm ci` was not repeated locally; CI runs it on Windows and Ubuntu. The dependency audit remains informational with one moderate tar finding.
- Review checked changed filesystem transaction paths and tests against same-platform sharing, cross-platform retention, rollback and CLI version requirements; legacy direct links are converted only after their existing targets are verified.

- 2026-12-30 Step 4: `npm test` passed 212 of 213 tests, with one Windows file-symlink privilege skip; `npm run typecheck` and isolated npm/pnpm `npm run verify:package` passed. A subsequent targeted integration test verified a plugin version mismatch is visible in preview and does not block updating. `npm audit --audit-level=high` exited 0 and reports one moderate tar vulnerability (GHSA-4fq2-59rh-c7cw and GHSA-q375-c72j-q2hj).
- Existing per-Agent independent-version and same-OS logical-environment expectations were revised to the approved single intermediary per physical platform; the tests still check per-Agent installation, foreign-platform protection, retention, and rollback. No intermediate expected output was changed to bypass a failing product contract.
- No real WSL host run was performed. Version metadata was aligned to the already released 0.0.16; the branch incorporates the locally known `origin/main`; refresh its remote state before a future PR. No release or installation was performed.

- 2026-12-30 Step 4: Full suite: 212 passed, 1 Windows symlink privilege skip; targeted plugin mismatch passes; typecheck and npm/pnpm package verification pass; audit: one moderate tar finding.

- 2026-12-30 Step 4: Implement platform-wide shared versions, informational plugin status and CLI target validation

- 2026-12-30 Step 3: Full suite, cross-environment regression, typecheck and npm/pnpm package link verification passed; audit reports one moderate tar advisory

- 2026-12-30 Step 3: full suite 205 tests: 204 passed, 1 skipped; same-Agent cross-environment CLI test passed separately; TypeScript typecheck and npm/pnpm isolated package verification with two-level link assertions passed. npm audit reports one moderate tar advisory (GHSA-4fq2-59rh-c7cw). WSL host execution was not performed.

- 2026-12-30 Step 3: Cover new shared installs, sharing conversions, target moves, other platform isolation and rollback

- 2026-12-30 Step 2: full suite 197 tests: 196 passed, 1 skipped; typecheck passed; npm audit: 0 vulnerabilities. Newly installed shared skills still need platform intermediary creation (Step 3). npm and pnpm package verification passed.

- 2026-12-30 Step 2: Regression fixes and full suite passed; new installation intermediary creation tracked separately in Step 3

- 2026-12-30 Step 2: Implement and verify platform intermediary maintenance and repository-owned Git ignore rules

- 2026-12-29 Step 1: Full suite 193: 186 passed, 7 skipped; concurrent marker test passed; npm and pnpm package verification passed.

- 针对性测试覆盖本地标记和 Git 忽略、单次迁移及只读预览、自定义环境名称、模拟双平台跨进程、自然月提醒、跨平台版本保留、声明本地和绑定分支的隔离与故障回滚。
- 最终 `npm test`：193 项，186 通过、0 失败、7 项因缺少对应包管理器隔离环境而跳过。之后新增的并发标记写入针对性测试单独通过。
- `npm run typecheck` 和 `git diff --check` 通过；`npm run verify:package` 的 npm 和 pnpm 隔离安装验证均通过；`npm audit --audit-level=high`：0 个漏洞。
- 经用户授权验证本机标记写入与 Git 忽略规则，保留旧选择文件并保持共享登记不变；实际本机标记和用户配置不记录在可提交文件中。已发布版本不读取新标记，需后续发布并更新。
- 只读核对发现部分旧目录仍受备份或其他环境的登记引用；按已确认的保护策略未删除，具体本机信息留在本地会话记录中。
- 双平台默认选择已用独立进程模拟验证；未安装或启动 WSL 内的 sm，因此尚无真实 WSL CLI 验证。
- 原 Lark 测试对维护操作后清单字节完全不变的断言已按新需求调整：允许维护时间更新，但仍要求其余清单保持不变。

## Change Log
- 2026-12-30 reopen — retrieved achieved task `2026-12-29-local-environment-marker` for new work; re-approval required before core changes

- Work revision: corrected the repository document routing index after confirming the tracked LICENSE exists.

- Work revision: review identified legacy direct-to-store links that need migration during an in-place update; add a regression and fix the shared update path.

- Work revision: merged the locally known `origin/main`; resolved the changelog conflict by retaining both the released 0.0.16 record and the new Unreleased entries.

- Work revision: same skill name normally has one source; only explicitly requested coexistence renames one; plugin identity and version must be evidence-based.

- Work revision: create platform intermediates for shared installs and conversions, and preserve them on target migration; Git ignore rules remain repository-owned.

- 增加本机平台标记与自定义环境名称区分，避免将 `office` 等名称误判为未标记平台。
- 发现原有本地声明和来源绑定会连带改动其他环境；对仍共享的版本进行安全分支，保持其他平台内容、链接和登记，覆盖失败回滚。
- 对选中共享组的目录登记进行一致性校验，防止异常登记使不同内容被错误合并。

## Follow-ups

## Version History

- v1 — planning.

### v2 -> v3

- Previous Git commit: 8b81d2ca80411e504ba34c5daca2cf5741aa1902
- Reason: user clarified that a platform intermediary is shared, not split by Agent, and requested informational installed-Agent-plugin version status plus the existing post-update CLI synchronization rule.
- Changes: one current platform version per shared skill, while per-Agent installation and registration remain independent; add evidence-based plugin match/mismatch/unknown and preserve necessary CLI verification.
- Retained: platform isolation, no hardware identity, user-owned Git ignore, two-version retention, other-platform protection and three-month reminders.
- Verification impact: prior per-Agent-version tests must be replaced with shared-version and selected-installation tests; add plugin uncertainty and stale CLI registration coverage. Prior source checkpoint: 2185d93; v2 task checkpoint: 8b81d2c.

### v3 -> v4

- Previous Git commit: 7dbc5148a249d3de6e47fec73e911b72165c7cc1
- Reason: the user requested fixing rejection of a verified managed link with a missing registered store target.
- Changes: support transactional recovery after verifying the link chain and safe source.
- Retained: platform isolation, CLI version mapping, user data protection and rollback.
- Verification: reproduce the reported failure and test safety guards, rollback and the complete repository checks.

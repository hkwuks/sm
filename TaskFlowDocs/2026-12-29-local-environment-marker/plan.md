# Plan — Store local environment and agent availability next to shared skills without com
> Task version: v1
> Status: checking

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
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Step 1 — Implement and verify | orders confirmation, design and verification.
- [Test] `agent-skills:test-driven-development` | plan.md#Step 1 — Implement and verify | requires cross-process and Git ignore checks.

## Preconditions

User selected a local non-Git marker inside `skill-manager`; foreign-platform inactivity produces reminders only, without deletion or rebinding. Routed repository-docs/index.md, LICENSE, CONTRIBUTING.md, CODE_STYLE.md and CHANGELOG.md.

## Plan Review

- Verdict: sound
- Coverage: storage, identity, CLI selection, local availability, per-platform versions, two-version retention and three-month reminders.
- Verifiability: isolated Git and CLI cross-process tests.
- Layer ownership: local marker never changes shared registration on its own; synced per-skill maintenance records support reminders without changing other platforms' bindings.

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-29 17:34 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

### Step 1 — Implement and verify

- Goal: implement the user-confirmed local marker without altering shared registrations.
- Dependencies: confirm a simple local-file/link representation; three-month inactivity now produces a reminder only. Platform links belong to the user's personal configuration rather than sm.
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

## 仓库规则执行

- CONTRIBUTING.md: 在本工作区执行 npm ci、typecheck、完整测试和隔离安装包验证；记录 audit，更新中英文 README 与 CHANGELOG。
- CODE_STYLE.md: 保持严格 TypeScript 类型、验证路径和链接，保留用户数据并测试失败及恢复路径。
- LICENSE: 路由索引标记缺失，不添加或修改许可文件。

## PR 资料与核验

- 目标：`hkwuks/sm` 的 `main`；2026-12-29 查询的远端主分支与本工作区基线一致。推送前再次检查远端分支，避免覆盖已有工作。
- 模板：`.github/pull_request_template.md`。`Problem and change` 说明本机标记、跨平台版本及备份保护；`Verification` 列出命令、结果和不可用的真实环境；`Task and limitations` 链接本任务并说明 WSL 验证限制。
- CI：`.github/workflows/ci.yml` 在 Windows 和 Ubuntu 验证类型、真实包管理器夹具、完整测试及隔离安装包；不修改 CI 配置。提交前另按相同夹具运行本机测试。
- 个人标记和用户专属登记只保留在 Git 忽略的本机会话记录，不进入 PR。

## Checkpoints

## Verification / Review

- 2026-12-29 Step 1: Full suite 193: 186 passed, 7 skipped; concurrent marker test passed; npm and pnpm package verification passed.

- 针对性测试覆盖本地标记和 Git 忽略、单次迁移及只读预览、自定义环境名称、模拟双平台跨进程、自然月提醒、跨平台版本保留、声明本地和绑定分支的隔离与故障回滚。
- 最终 `npm test`：193 项，186 通过、0 失败、7 项因缺少对应包管理器隔离环境而跳过。之后新增的并发标记写入针对性测试单独通过。
- `npm run typecheck` 和 `git diff --check` 通过；`npm run verify:package` 的 npm 和 pnpm 隔离安装验证均通过；`npm audit --audit-level=high`：0 个漏洞。
- 经用户授权验证本机标记写入与 Git 忽略规则，保留旧选择文件并保持共享登记不变；实际本机标记和用户配置不记录在可提交文件中。已发布版本不读取新标记，需后续发布并更新。
- 只读核对发现部分旧目录仍受备份或其他环境的登记引用；按已确认的保护策略未删除，具体本机信息留在本地会话记录中。
- 双平台默认选择已用独立进程模拟验证；未安装或启动 WSL 内的 sm，因此尚无真实 WSL CLI 验证。
- 原 Lark 测试对维护操作后清单字节完全不变的断言已按新需求调整：允许维护时间更新，但仍要求其余清单保持不变。

## Change Log

- 增加本机平台标记与自定义环境名称区分，避免将 `office` 等名称误判为未标记平台。
- 发现原有本地声明和来源绑定会连带改动其他环境；对仍共享的版本进行安全分支，保持其他平台内容、链接和登记，覆盖失败回滚。
- 对选中共享组的目录登记进行一致性校验，防止异常登记使不同内容被错误合并。

## Follow-ups

## Version History

- v1 — planning.

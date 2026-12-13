# Plan — 恢复各 Agent 默认 skills 目录
> Task version: v1
> Status: in_progress

## Spec Pointers

- `prd.md`、`spec.md`

## Reference Pointers

- `src/skillmgr.mts` 中 configureTarget 和备份事务。
- `CONTRIBUTING.md`、`CODE_STYLE.md`。

## Related Tasks

- TF-20261212-c81248 跟踪实际配置迁移。

## Skills / Tools Used

- [PRD] Declared `spec-driven-development` 将用户要求和现有阻碍映射到验收。
- [Spec] Declared `api-and-interface-design` 用显式参数和摘要保护迁移选择。
- [Plan] Declared `planning-and-task-breakdown` 分离代码验证和真实配置迁移。
- [Test] Declared `test-driven-development` 先覆盖未知基线与本地修改，再实现。

## Capability Contributions

- [PRD] `spec-driven-development` | prd.md#Acceptance Criteria | 约束备份、内容保留与恢复。
- [Spec] `api-and-interface-design` | spec.md#Interfaces, Data Flow, and Contracts | 约束新参数和原有路径行为。
- [Plan] `planning-and-task-breakdown` | plan.md#Step 1 — 改造迁移 | 先构建可验证迁移事务。
- [Test] `test-driven-development` | plan.md#Step 2 — 验证与执行 | 要求故障回滚和真实数据前后核对。

## Preconditions

- 用户已明确授权先备份并迁移其现有 skills。
- 真实数据先验证范围与备份。

## Plan Review

- Verdict: sound
- Coverage: 保留修改、备份、恢复、真实迁移和隔离核对均有步骤。
- Verifiability: 测试精确文件快照、基线、链接、备份与恢复。
- Layer ownership: sm 负责已管理对象，迁移前后核对完整目录。

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-13 15:08 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

### Step 1 — 改造迁移

- Goal: 增加显式保留本地内容的安全迁移。
- Dependencies: 已发布 0.0.4。
- Files: `src/skillmgr.mts`、`src/skillmgr.test.mts`。
- Implementation checklist:
  - [x] 覆盖未知基线和本地修改，原样迁移并保留备份。
  - [x] 复核预览、授权、路径冲突和失败恢复。
- Acceptance: 测试验证内容未丢失且基线未被重置。
- Verification: typecheck、相关单元和 CLI 测试。
- Rollback: 回退本工作树的功能提交。
- Status: done

### Step 2 — 验证与执行

- Goal: 验证安装包并迁移用户指定目录。
- Dependencies: Step 1。
- Files: 双语文档、项目 skill 和真实配置目录。
- Implementation checklist:
  - [x] 隔离目录复验未知基线、原链接和未登记内容。
  - [ ] 备份真实数据并逐 Agent 迁移验证。
- Acceptance: 完整内容可读取，路径可发现，原副本可从备份恢复。
- Verification: 真实内容快照、链接、默认路径和 sm list。
- Rollback: 用备份恢复目录及原清单。
- Status: pending

## Verification / Review

- 2026-12-13 Step 1: 64 tests and backup-derived isolated migration passed.

- Windows 实际迁移：Codex、Claude、OpenCode 的已管理项已迁至默认目录；未管理内容已保留。根据迁移前清单核对文件，哈希均一致；逐 skill 共享链接指向对应共享目录。OpenCode 1.19.6 隔离测试证实禁用外部发现会同时禁用项目级 .agents 和 .claude skills，保留 .opencode skills。用户确认 DSH 在本机未安装，迁移暂缓。

- 64 项测试通过。使用真实备份生成隔离夹具，Codex 的 21 个受管条目迁移后逐文件、基线和链接核对通过。真实备份含四个 Agent 目录、共享库和清单。

- PR 验证：`npm ci --no-audit --no-fund`、`npm run typecheck`、`npm test`（64 passed）、`npm run verify:package`（隔离 npm/pnpm 安装通过）和 `npm audit --audit-level=high`（0 漏洞）通过。反转保留修改判断后，新增迁移测试按预期失败；恢复源码后重新构建。

## Change Log

- 因 sm 0.0.4 在未知基线阻止用户要求的保留式迁移，登记本任务。

## Follow-ups

- WSL 目标机器单独验收。

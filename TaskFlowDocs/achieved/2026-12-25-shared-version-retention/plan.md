# Plan — 环境与共享版本管理

> Task version: v1
> Status: completed

## Spec Pointers
- `spec.md`

## Reference Pointers

## Related Tasks
- 已归档的 CLI 与 skill 升级任务提供已有事务与版本映射行为。

## Skills / Tools Used
- [PRD] Declared `agent-skills:debugging-and-error-recovery`
- [Spec] Declared `agent-skills:debugging-and-error-recovery`
- [Plan] Declared `agent-skills:planning-and-task-breakdown`
- [Test] Declared `agent-skills:test-driven-development`

## Capability Contributions
- [PRD] `agent-skills:debugging-and-error-recovery` | prd.md#Requirements | 根据根因明确环境、版本和数据保护要求。
- [Spec] `agent-skills:debugging-and-error-recovery` | spec.md#Interfaces, Data Flow, and Contracts | 确定旧清单迁移与引用保护。
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Step 1 — 环境及已有登记 | 分解环境与迁移实现和验证。
- [Test] `agent-skills:test-driven-development` | spec.md#Code and Test Constraints | 在隔离目录先复现再验证。

## Preconditions
用户已同意系统身份、保留两个版本以及成功后清理的原则。

## Plan Review
- Verdict: sound
- Coverage: 覆盖环境、旧数据迁移、版本目录、备份记录清理及回滚。
- Verifiability: 隔离目录覆盖旧清单、多系统引用、本地修改与失败。
- Layer ownership: 环境模块负责身份，管理模块负责引用及事务。

## Approval
- Status: approved
- Approved by: user
- Approved at: 2026-12-25 18:06 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

### Step 1 — 环境及已有登记
- Goal: 移除机器绑定并保全旧记录。
- Dependencies: 无。
- Files: src/environments.mts、src/skillmgr.mts 和测试。
- Implementation checklist:
  - [x] 测试环境识别、迁移及冲突。
  - [x] 实现系统识别、一次性迁移并去除主机拦截。
- Acceptance: 原有记录可安全访问，冲突不覆盖。
- Verification: 聚焦环境测试。
- Rollback: 保留原清单。
- Status: done

### Step 2 — 共享版本与清理
- Goal: 采用可追溯目录并安全保留两个版本。
- Dependencies: Step 1。
- Files: src/skillmgr.mts、src/backups.mts、相关类型和测试。
- Implementation checklist:
  - [x] 测试跨系统引用、多版本、本地修改、失败、多 skill 备份及共享去重对象。
  - [x] 实现共享与独立副本的版本化存储、备份与版本关联、安全清理与恢复；无法可靠归属的历史备份保留。
- Acceptance: 默认两个版本；引用中及无法核验的数据保留。
- Verification: 聚焦共享更新和恢复测试。
- Rollback: 保留历史版本和事务恢复所需状态。
- Status: done

### Step 3 — 文档和最终验证
- Goal: 覆盖所有调用、测试和文档。
- Dependencies: Step 2。
- Files: README.md、README.zh-CN.md 和测试。
- Implementation checklist:
  - [x] 更新双语文档及受影响测试。
  - [x] 运行类型、全量测试、包验证与隔离包测试。
- Acceptance: 回归与失败场景通过，记录限制。
- Verification: npm run typecheck、npm test、npm run verify:package。
- Rollback: 撤销工作树修改，不触及用户配置。
- Status: done

## Checkpoints

## Verification / Review

- `npm run typecheck`：通过。
- `npm test`：153 项，146 通过、7 项因外部工具环境缺失跳过；0 失败。
- 更新清理预览与状态变化、四版本淘汰、未分类备份及其链接保护、多 skill 备份、失败回滚、共享及独立副本的本地修改保护均有聚焦测试。
- `npm run verify:package`：通过 npm 和 pnpm 隔离安装及 CLI 验证；首次沙箱内执行因 registry EACCES 失败，联网重试通过。
- `npm audit --audit-level=high`：0 vulnerabilities；`git diff --check`：通过，只有 Git 换行提示。
- 真实跨系统隔离测试：WSL Ubuntu 使用项目临时目录中经 Node.js 官方 SHA-256 校验的 Node 22.20；Windows 与 WSL 共用临时 store，Windows 更新后 WSL 保持旧版本，WSL 随后更新后 Windows 保持自己的版本，store 保留两版并清理过期备份。测试目录和临时 Node 已删除。
- 既有测试变更：数字目录后缀替换为提交标识；跨环境更新不再期待主机名拦截，而验证旧链接内容不变；更新预览按实际新增版本目录和链接数量验证。上述断言归属于环境、存储和预览契约的变更。
- 本地与无法验证的内容保守保留：包含空目录、未登记文件、未知或失败备份及其引用的版本可能超过两版。

## Change Log

- 用户补充：操作备份跟随保留版本，版本过期后清理相关记录和不再引用的对象。
- 独立副本的更新也在 store 记录版本；含本地修改的历史副本标为保留。

## Follow-ups

## Version History
- v1 — planning.

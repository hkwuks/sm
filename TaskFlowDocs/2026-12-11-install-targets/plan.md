# Plan — 安装目标
> Task version: v1
> Status: completed

## Spec Pointers
- spec.md

## Reference Pointers
- TaskFlowDocs/repository-docs/index.md：无仓库规则文件，README 用于设计与使用说明。
- https://github.com/vercel-labs/skills/blob/main/docs/agents.md

## Related Tasks
- 从用户已有工具初始版本延续。

## Skills / Tools Used
- [PRD] Unaided — no capability applied to this phase; considered: requirements elicitation
- [Spec] Unaided — no capability applied to this phase; considered: architecture and design
- [Plan] Unaided — no capability applied to this phase; considered: work breakdown
- [Test] Unaided — no capability applied to this phase; considered: testing strategy

## Preconditions
- 用户选择仓库 sm、目录两种都支持、默认共享可选独立。
- 用户旧数据与备份均未上传。

## Plan Review
- Verdict: sound
- Coverage: AC1 步骤1；AC2 与 AC3 步骤2；AC4 步骤2和3；AC5 步骤3。
- Verifiability: 测试自定义、默认路径、共享及独立行为，检查哈希、CLI 约束和外部对象，验收时以真实用户数据只读比对。
- Layer ownership: 测试用隔离数据和真实文件行为，不修改既有断言绕过。

## Approval
- Status: approved
- Approved by: user
- Approved at: 2026-12-11 14:56 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

### Step 1 — 配置安装目录
- Goal: 自定义路径与 Vercel 默认项目/全局目录。
- Dependencies: 基础 CLI 和官方 API。
- Files: skillmgr.mjs、测试。
- Implementation checklist:
  - [x] 提供配置与读取，并显示最终目录和重叠。
  - [x] 测试自定义、默认及真实路径重叠。
- Acceptance: AC1。
- Verification: Node 自动测试与模拟 junction。
- Rollback: 回到初始提交。
- Status: done

### Step 2 — 共享和独立安装
- Goal: 共享链接为默认，独立副本可选。
- Dependencies: Step 1。
- Files: skillmgr.mjs、测试。
- Implementation checklist:
  - [x] 实现来源一致性、关联记录和事务式更新。
  - [x] 测试共享引用、独立版本、未知内容、本地更改和失败恢复。
- Acceptance: AC2–AC4。
- Verification: 隔离数据真实文件树集成测试。
- Rollback: 不改已安装程序和真实 skill。
- Status: done

### Step 3 — 文档和交付
- Goal: 更新文档、完整验证和私有仓库交付。
- Dependencies: Step 2。
- Files: README、测试、代码。
- Implementation checklist:
  - [x] 执行 Windows 测试、真实目录只读对比和备份校验。
  - [x] 审核提交文件并发布到私有仓库开发分支。
- Acceptance: AC5，且 AC1–AC4 不回退。
- Verification: npm test、隔离实测和 git diff 检查。
- Rollback: 保留初始 main 和用户备份。
- Status: done

## Checkpoints
- 已创建并验证私有仓库；初始 main 仅包含程序。

## Verification / Review
- 代码已推送私有仓库 feature/install-targets；草稿 PR：https://github.com/hkwuks/sm/pull/1。
- Node 测试 26 项通过：自定义与默认路径、Windows junction、物理路径重合、嵌套拒绝、复制与共享传播、版本约束、本地修改、链接篡改、保存失败回滚和 Vercel 锁文件保护。
- Windows 隔离 npm 包安装成功；项目默认路径与自定义目录指向同一共享文件，完整交互确认流程通过；相同物理路径的其他 Agent 会得到提示。
- 原 LLMConfig skills 与备份比较 changed=0、new=0；未修改原安装的 sk。
- git diff --check 通过；包文件清单仅含程序和说明；未包含用户 skill、配置和凭据。
- 限制：未做断电或操作系统崩溃恢复测试；Vercel 与 sm 锁文件不同步；不能发现未登记的全部外部引用。
- 代码自审覆盖路径边界、链接目标、失败回滚和两类锁文件；功能落在现有 CLI 与两个小模块，后续如扩展应继续拆分大型 CLI 文件。

## Change Log
- 2026-12-11 reopen — retrieved achieved task `2026-12-11-install-targets` for new work; re-approval required before core changes
- v1: 实现目录配置、共享和独立模式；26 项测试及隔离打包验证通过。
- v1: 用户确认默认共享、可选独立及两种目录配置。

## Follow-ups
- 与 Vercel 锁文件双向同步不包含在当前目标。

## Version History
- v1 — planning.

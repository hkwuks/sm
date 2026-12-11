# Plan — TypeScript 转换
> Task version: v1
> Status: completed

## Spec Pointers
- spec.md

## Reference Pointers
- TaskFlowDocs/repository-docs/index.md：README 为现有项目指南，无其他项目规则。
- https://www.typescriptlang.org/docs/handbook/modules/reference

## Related Tasks
- 基于已归档的安装目标任务。

## Skills / Tools Used
- [PRD] Unaided — no capability applied to this phase; considered: requirements elicitation
- [Spec] Unaided — no capability applied to this phase; considered: architecture and design
- [Plan] Unaided — no capability applied to this phase; considered: work breakdown
- [Test] Unaided — no capability applied to this phase; considered: testing strategy

## Preconditions
- 用户确认程序和测试一起迁移，启用严格模式，编译后运行。
- feature/typescript 基于最新 main；不操作真实 skill。

## Plan Review
- Verdict: sound
- Coverage: AC1 步骤1；AC2 步骤1和2；AC3 步骤2；AC4 步骤3。
- Verifiability: 类型检查覆盖源码测试，原测试覆盖业务语义，独立包安装验证入口。
- Layer ownership: 保留现有测试断言并迁移类型，不通过更改预期掩盖回归。

## Approval
- Status: approved
- Approved by: user
- Approved at: 2026-12-11 15:36 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

### Step 1 — 迁移源码与类型
- Goal: strict TypeScript 覆盖程序与测试。
- Dependencies: Node、TypeScript。
- Files: src、tsconfig、package 与测试。
- Implementation checklist:
  - [x] 迁移所有源码和测试，完成严格类型检查。
  - [x] 运行现有行为测试。
- Acceptance: AC1 和 AC2。
- Verification: npm run typecheck 和 npm test。
- Rollback: 保留 main。
- Status: done

### Step 2 — 构建及安装验证
- Goal: 打包的 CLI 入口保持可用。
- Dependencies: Step 1。
- Files: package、README。
- Implementation checklist:
  - [x] 验证包中编译输出及独立安装。
  - [x] 核对备份所含用户文件未变。
- Acceptance: AC3。
- Verification: npm pack、临时前缀安装与 sm --help、list。
- Rollback: 保留已安装版本。
- Status: done

### Step 3 — 交付
- Goal: 提交私有仓库供审阅。
- Dependencies: Step 2。
- Files: 程序、测试、TaskFlowDocs。
- Implementation checklist:
  - [x] 代码审查、记录结果并推送分支。
- Acceptance: AC4。
- Verification: git diff --check 与 PR 状态。
- Rollback: 保留原 main。
- Status: done

## Checkpoints
不改现有安装及真实 skill。

## Verification / Review
- `npm run typecheck`：通过。
- `npm test`：26 项通过，0 项失败。
- `npm pack`：仅包含运行所需的 3 个编译文件、README 和 package.json。
- 临时前缀安装：`sm init`、`sm --help`、`sk list` 和 `skillmgr --help` 通过；未覆盖现有全局安装。
- 实际 GitHub 仓库固定 commit 登记验证通过：`5a37a6329fbad3666c3207392a6a7c0110e92efb`。
- 对比原备份内 2324 个文件：无变更或缺失。
- `git diff --check`：通过。
- 审查变更范围、测试及类型转换：未更改已有测试断言；提交 b56f7f4 已推送，用户确认合并。
- 类型迁移修正来源提交号读取层级；实测验证。

## Change Log
- v1: 用户确认严格 TypeScript 与编译输出。
- v1: 类型检查发现来源提交号读取层级错误，已按固定版本 skills API 修复。

## Follow-ups
无。

## Version History
- v1 — planning.

# Archived Version v1 — Plan — npm 发布与仓库规则
> Task: 2026-12-11-npm-release
> Version: v1
> Status: superseded
> Archived: 2026-12-11 18:26 +0800
> Superseded by: v2
> Archive mode: file

## Change Summary
(Agent: summarize what changed between v1 and v2.)

## Archived Materials
- prd.md
- spec.md

## Restore
Read the archived v1 core docs from a new temporary restore root. Do not overwrite the current task root.

## Inheritance Baseline

- prd.md:5 | ## Goal
- prd.md:16 | ## Requirements
- prd.md:17 | - 使用严格 TypeScript 构建运行包，保留三个命令入口，发布版本 0.0.1。
- prd.md:18 | - 在 GitHub Release 发布事件触发自动检查与 npm 可信发布；版本和标签不符时拒绝发布。
- prd.md:19 | - 添加清晰的贡献、代码和发布规则，保持现有安全约束。
- prd.md:20 | - 创建 PR CI，尽力配置 main 保护；不能支持时如实说明。
- prd.md:21 | - 迁移用户备份及仓库，验证后清理本任务临时目录。
- prd.md:23 | ## Acceptance Criteria
- prd.md:24 | - AC1：`@hkwuks/sm@0.0.1` 包内容经过审查，公开发布并验证真实安装。
- prd.md:25 | - AC2：GitHub Release 可触发受 npm 信任的发布流程，运行结果得到验证。
- prd.md:26 | - AC3：仓库规范与 PR 自动检查就绪；main 保护成功或记录 GitHub 方案限制。
- prd.md:27 | - AC4：项目及备份迁移并校验；不损坏已有 Git 工作树及用户 skill。
- prd.md:36 | ## In Scope
- prd.md:39 | ## Out of Scope
- prd.md:42 | ## Risks / Deferred Items
- spec.md:4 | ## Objective and Success Criteria
- spec.md:7 | ## Architecture Boundaries and Responsibilities
- spec.md:10 | ## Project Structure / Affected Files
- spec.md:13 | ## Interfaces, Data Flow, and Contracts
- spec.md:16 | ## Invariants and Compatibility
- spec.md:19 | ## Validation and Error Semantics
- spec.md:22 | ## Code and Test Constraints
- spec.md:25 | ## Design Decisions and Alternatives
- plan.md:43 | ### Step 1 — 准备包与仓库规范 [done]
- plan.md:48 |   - [x] 更新包名、版本、仓库元数据并审阅打包内容。
- plan.md:49 |   - [x] 开发规范要求 TypeScript strict、npm ci、typecheck、test、PR；发布规范要求标签对应版本和先验证再发布。
- plan.md:50 |   - [x] 完成测试与隔离安装。
- plan.md:51 | - Acceptance: AC1 的准备部分。
- plan.md:56 | ### Step 2 — CI 与自动发布 [pending]
- plan.md:61 |   - [ ] 验证标签与版本，测试失败时阻止发布，配置最小权限。
- plan.md:62 |   - [ ] 核查 GitHub 私有仓库可用的保护功能并记录限制。
- plan.md:63 | - Acceptance: AC2 和 AC3。
- plan.md:68 | ### Step 3 — 合并与发布 [pending]
- plan.md:73 |   - [ ] 依据 TaskFlow 完成并合并 PR，发布首版。
- plan.md:74 |   - [ ] 配置 npm trusted publisher，验证 GitHub Release 自动发布路径。
- plan.md:75 |   - [ ] 核对 npm registry 和安装结果。
- plan.md:76 | - Acceptance: AC1、AC2。

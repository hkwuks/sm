# Archived Version v1 — Plan — sm 帮助入口与命令帮助
> Task: 2026-12-16-cli-help-entry
> Version: v1
> Status: superseded
> Archived: 2026-12-16 21:31 +0800
> Superseded by: v2
> Archive mode: file

## Change Summary
用户更正了默认显示的含义：v1 保留交互菜单，v2 改为 Git 风格命令入口并移除数字选择菜单；保留帮助能力与写入保护。v1 原基线 61effa0 从原工作区现存基线记录转存，并验证为当前 HEAD 的祖先。

## Archived Materials
- prd.md
- plan.md

## Restore
Read the archived v1 core docs from a new temporary restore root. Do not overwrite the current task root.

## Inheritance Baseline

- prd.md:5 | ## Goal
- prd.md:13 | ## Current Behavior
- prd.md:15 | - 直接运行 sm 打开现有交互菜单；sm --help 显示总帮助。
- prd.md:16 | - sm help 和 -h 当前尚未实现；sm install --help 显示总帮助。
- prd.md:18 | ## Requirements
- prd.md:20 | - 直接运行 sm 和既有无参数子命令保持交互行为。
- prd.md:21 | - sm help、sm -h、sm --help 显示相同的总帮助。
- prd.md:22 | - 每个公开命令和已有别名的 -h / --help 显示对应命令的用途、适用参数和示例；多词命令的帮助须清楚。
- prd.md:23 | - 不提供 sm h 或 sm help install 入口。未知命令带帮助参数时清楚报错并返回非零退出状态。
- prd.md:24 | - 帮助查询不依赖已配置的状态根目录，不修改状态或执行写操作。
- prd.md:25 | - 同步更新中英文 README、项目内 skills/sm 及自动化测试。
- prd.md:27 | ## Acceptance Criteria
- prd.md:29 | 1. 三种总帮助入口输出等价，sm 无参数保留原有交互；sm h 和 sm help install 不被当作帮助入口。
- prd.md:30 | 2. 每个公开命令及已有别名的两种帮助选项可用；输出对应命令的用途、参数和示例；未知命令明确失败。
- prd.md:31 | 3. 未初始化状态下帮助查询不改变状态；测试覆盖公开命令、两种标志、别名、未知输入与只读性。
- prd.md:32 | 4. 两份 README 与项目 skill 的说明一致；执行构建、类型检查、测试、包验证和信息性审计并记录限制。
- prd.md:39 | ## In Scope
- prd.md:41 | - 帮助路由和内容、测试、中英文 README、项目 skill 及任务记录。
- prd.md:43 | ## Out of Scope
- prd.md:45 | - 改变交互菜单、管理操作语义、既有别名；增加 sm help COMMAND 或 sm h；发布版本。
- prd.md:47 | ## Risks / Deferred Items
- prd.md:49 | - 帮助与解析逻辑分别维护可能漂移；测试需覆盖命令映射和真实输出。
- plan.md:54 | ### Step 1 — 帮助路由与回归测试 [done]
- plan.md:60 |   - [x] 基于真实 CLI 编写先失败的入口、命令帮助、错误和只读性测试。
- plan.md:61 |   - [x] 实现总帮助、-h 和命令帮助，保留默认交互并验证测试通过。
- plan.md:62 | - Acceptance: 满足 PRD 验收 1–3，管理操作语义不变。
- plan.md:67 | ### Step 2 — 同步文档并验证 [done]
- plan.md:73 |   - [x] 更新帮助入口和命令帮助的说明与示例，保持两种语言一致。
- plan.md:74 |   - [x] 执行构建、类型检查、完整测试、包验证及非阻断审计，审查差异并记录结果。
- plan.md:75 | - Acceptance: 满足 PRD 验收 4，不推广未实现的帮助入口。

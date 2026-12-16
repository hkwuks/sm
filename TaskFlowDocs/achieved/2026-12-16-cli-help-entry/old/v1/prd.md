# sm 帮助入口与命令帮助
> Task version: v1
> Status: completed

## Goal

保留 sm 现有默认交互显示，提供明确的总帮助与命令自身帮助。

## Task Kind

- Kind: capability

## Current Behavior

- 直接运行 sm 打开现有交互菜单；sm --help 显示总帮助。
- sm help 和 -h 当前尚未实现；sm install --help 显示总帮助。

## Requirements

- 直接运行 sm 和既有无参数子命令保持交互行为。
- sm help、sm -h、sm --help 显示相同的总帮助。
- 每个公开命令和已有别名的 -h / --help 显示对应命令的用途、适用参数和示例；多词命令的帮助须清楚。
- 不提供 sm h 或 sm help install 入口。未知命令带帮助参数时清楚报错并返回非零退出状态。
- 帮助查询不依赖已配置的状态根目录，不修改状态或执行写操作。
- 同步更新中英文 README、项目内 skills/sm 及自动化测试。

## Acceptance Criteria

1. 三种总帮助入口输出等价，sm 无参数保留原有交互；sm h 和 sm help install 不被当作帮助入口。
2. 每个公开命令及已有别名的两种帮助选项可用；输出对应命令的用途、参数和示例；未知命令明确失败。
3. 未初始化状态下帮助查询不改变状态；测试覆盖公开命令、两种标志、别名、未知输入与只读性。
4. 两份 README 与项目 skill 的说明一致；执行构建、类型检查、测试、包验证和信息性审计并记录限制。

## External Facts

- Depends on external facts: no
- Why not: CLI 行为由 `src/skillmgr.mts` 和 `src/skillmgr.test.mts` 确定，验证要求由 `package.json` 和 `CONTRIBUTING.md` 确定。

## In Scope

- 帮助路由和内容、测试、中英文 README、项目 skill 及任务记录。

## Out of Scope

- 改变交互菜单、管理操作语义、既有别名；增加 sm help COMMAND 或 sm h；发布版本。

## Risks / Deferred Items

- 帮助与解析逻辑分别维护可能漂移；测试需覆盖命令映射和真实输出。

## Open Questions

- 无；帮助粒度、未知命令处理及文档测试范围已由用户确认。

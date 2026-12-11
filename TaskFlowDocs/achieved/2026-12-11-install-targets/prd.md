# 可配置安装目录与共享模式
> Task version: v2
> Status: completed

## Goal
让 sm 按用户选择安装 skill 到自定义 Agent 目录或 Vercel skills 默认目录，默认共享、可选独立副本。

## Task Kind
- Kind: capability

## Background / Confirmed Facts
新仓库 hkwuks/sm 私有；已有安装器从 Vercel API 暂存，保持预览、本地修改保护及 CLI 版本检查。

## Requirements
- 为 Agent 显式配置自定义目录或选择 Vercel 已支持的项目级、全局默认目录；可逐 Agent 指定。
- 默认共享源文件并在目标创建目录链接，可选择独立复制；共享的修改和更新会影响所有引用者。共享存储路径使用可读的 skill 名称，遇同名不同来源或版本时使用可读且唯一的后缀。
- 扫描物理路径重叠并展示实际影响；不同 Agent 共用 npx 默认路径时不得声称隔离或实现不同版本。
- 尊重已存在的文件、链接与其他管理器的锁文件；未经管理且本地变化不覆盖；用户显式确认更新。
- 保留 CLI 版本关联及已安装版本；设计针对 Windows 链接和故障可恢复的验证。

## Acceptance Criteria
- AC1：支持自定义每个 Agent 目录与 Vercel 项目及全局默认目录；正确显示最终路径。
- AC2：默认为共享链接、可选独立复制；共享目录名称可读且无哈希，来源或版本不同的同名 skill 不冲突；链接目标和版本行为经测试。
- AC3：重复物理路径、现有文件和外部管理的对象不意外覆盖；共享更新前列出已登记受影响引用并说明无法穷举外部引用。
- AC4：预览、基线与本地修改保护、CLI 版本检查、原有 skill 数据不受损。
- AC5：Windows 隔离测试覆盖各种安装模式、同名冲突与恢复；先备份再迁移或重装现有唯一的 sm 共享 skill，并验证原路径可读与管理功能。

## External Facts
- Depends on external facts: yes
- Source: https://github.com/vercel-labs/skills/blob/main/docs/agents.md
- What it settled: Vercel Agent 默认目录按项目/全局不同，多个 Agent 项目级共享 .agents/skills。

## In Scope
Node CLI、配置、测试、使用文档；经用户许可备份并迁移或重装现有 sm 共享 skill。

## Out of Scope
发布 npm、修改其他工具锁文件、迁移其他未授权的真实 skill。

## Risks / Deferred Items
多 Agent 目标同路径不能真正独立；Windows 链接语义和中断恢复必须测试。

## Open Questions
无阻塞项。

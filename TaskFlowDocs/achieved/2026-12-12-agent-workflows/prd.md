# sm 的 CLI 预览与终端确认
> Task version: v3
> Status: completed

## Goal

Agent 可以用 CLI 管理查询和生成变更计划。操作者在自己的终端一次确认具体改动。

## Task Kind

- Kind: capability

## Requirements

- 支持无 TTY 的查询与预览，包括 Agent 和目标发现、搜索、列表、检查和差异。管理操作均可输出结构化 JSON 预览。
- 覆盖初始化、设置或迁移目标、登记来源、安装、更新、删除和清理共享目录。操作者把参数直接传给管理命令或使用 CLI 菜单，在真实终端确认。
- 在终端展示目标物理路径、变更内容、受影响的 Agent、来源与版本及适用的备份信息。审批期间计划变化、过期或用户拒绝时停止写入。
- 移除最后一个共享引用后默认保留实体文件。清理前再确认，并复核引用和本地修改。
- 保留原路径、版本、所有权和回滚保护。包和文档交付纯 CLI。

## Acceptance Criteria

- AC1：无 TTY 的查询和变更预览可解析，预览前后配置、清单及技能目录一致。
- AC2：允许后的文件、路径和清单匹配预览。拒绝或无 TTY 不能写入。检查初始化、目标、登记、安装、更新、删除和清理。
- AC3：包和 CLI 帮助只提供查询、计划及终端应用入口。结构化预览可直接读取。移除读入和应用计划文件的入口，终端可以直接接收操作参数。延续 v2 的纯 CLI 安装包。
- AC4：只移除指定引用。末次引用的清理单独确认，发现新引用或本地变更时停止。
- AC5：计划过期、状态变化、重复应用和并发仍由现有复核和事务机制保护。落盘失败可验证恢复。
- AC6：双语 README、项目 skill 和 CLI 帮助一致。Windows 完成类型、测试、打包和审计。

## External Facts

- Depends on external facts: no
- Why not: CLI 和审批行为由 `src/skillmgr.mts`、`src/skillmgr.test.mts` 及已安装成品的隔离验证确定。

## In Scope

纯 CLI 部署、用户终端审批、单独的共享目录清理、隔离验证和双语文档。

## Out of Scope

发布 npm 版本、改变全局 Agent 配置、操作个人 skills、联动升级 CLI。后者由 TF-20261212-12cdb1 管理。

## Risks / Deferred Items

终端使用当前状态重新生成预览，让用户核对实际变更。保留事务内状态复核和真实终端确认。此次验收在 Windows 运行。

## Open Questions

按用户要求移除计划文件，继续使用参数和终端确认。

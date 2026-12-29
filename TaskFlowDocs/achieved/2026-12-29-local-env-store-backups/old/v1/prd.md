# 本机持久选择环境并将备份统一存入 store，按两版集中管理
> Task version: v1
> Status: in_progress

## Goal

本机持久选择环境并将备份统一存入 store，按两版集中管理版本与备份记录

## Task Kind

- Kind: capability

## Background / Confirmed Facts

- 默认环境按系统类型区分，临时参数无法持久选择；旧备份仍使用独立压缩对象。
- 用户要求本机环境标记不上传 Git、不依赖机器特征；备份集中在 store，版本及信息按两版保留。

## Requirements

- 持久设置、查看和切换本机环境，仍支持临时覆盖；共享配置不得包含本机标记。
- skill 和恢复所需数据统一存入 store，同一 skill 的备份信息集中管理。
- 默认保留两版；仍被引用或含本地修改的旧版本额外保留并提示。未完成或无法确认安全的事务不得删除。
- 将旧备份迁入 store；逐份完成完整性及恢复验证后删除已迁移原记录和不再引用的压缩对象，任何失败保留对应原件。
- 未设置本机标记时按 Windows、WSL 或 Linux 自动选择。

## Acceptance Criteria

- 跨进程验证本机环境选择和不同机器隔离；覆盖默认选择、临时覆盖和错误路径。
- 验证更新、回滚、恢复、跨环境引用、分散记录汇总及两版清理。
- 验证旧数据迁移完整性，异常时保全原始数据。

## External Facts

- Depends on external facts: no
- Why not: 行为取决于用户要求和本项目实现，参见 `src/environments.mts`、`src/backups.mts`、`src/skillmgr.mts` 及 `TaskFlowDocs/achieved/2026-12-25-shared-version-retention/spec.md`。

## In Scope

环境选择、备份与恢复架构、旧数据迁移、测试、CLI 和双语文档。

## Out of Scope

Git 同步、机器硬件识别、未经授权操作真实用户备份。

## Risks / Deferred Items

备份可能包含多个 skill、清单和本地修改，迁移必须可恢复。

## Open Questions

无；三项选择由用户于本次会话明确确认。

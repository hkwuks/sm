# 本机环境与 skill 版本备份
> Task version: v2
> Status: completed

## Goal

本机持久选择环境；skill 版本保存在 store，备份信息集中保存在 backup，均按两版管理，不另存压缩备份。

## Task Kind

- Kind: capability

## Background / Confirmed Facts

- 默认环境按系统类型区分，临时参数无法持久选择；旧备份仍使用独立压缩对象。
- 用户要求本机环境标记不上传 Git、不依赖机器特征；skill 备份版本保存在 store，备份信息文件保存在 backup，同一 skill 的信息集中，按两版保留，不再创建压缩备份。

## Requirements

- 持久设置、查看和切换本机环境，仍支持临时覆盖；共享配置不得包含本机标记。
- skill 备份版本仅存 store；同一 skill 的备份信息在 backup 集中管理，不在 store 存备份信息，也不再创建独立压缩备份。
- 默认保留两版；仍被引用或含本地修改的旧版本额外保留并提示。未完成或无法确认安全的事务不得删除。
- 旧压缩内容若对应已有 store 版本应验证后引用；独有 skill 内容恢复为 store 版本，备份信息转换到 backup；逐份验证完整性和恢复等价后删除对应已迁移的压缩原件及不再引用的对象，失败保留对应原件。
- 未设置本机标记时按 Windows、WSL 或 Linux 自动选择。

## Acceptance Criteria

- 跨进程验证本机环境选择和不同机器隔离；覆盖默认选择、临时覆盖和错误路径。
- 验证更新、回滚、恢复、跨环境引用、backup 信息汇总及两版清理；不得在 store 保存备份信息或重复保存已有 skill 版本，不生成压缩备份。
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

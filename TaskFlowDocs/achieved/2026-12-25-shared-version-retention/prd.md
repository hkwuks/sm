# 环境与共享版本管理

> Task version: v1
> Status: completed

## Goal
修复同步配置中的机器绑定、版本目录命名与版本保留问题。

## Task Kind
- Kind: defect

## Background / Confirmed Facts
环境使用主机名并据此拦截写入；同名共享目录采用数字后缀；备份需手动清理。已有清单使用旧环境名，直接更改身份会使登记不可见。

## Requirements
- 仅识别 Windows、WSL、Linux，不绑定主机或硬件。Git 同步由用户负责。
- 新共享目录使用真实版本；无版本时使用可核实的提交或内容标识，不使用数字计数。
- 默认保留当前版和上一版；仍被引用的版本额外保留。成功更新后清理可确认无引用且超额的版本。
- store 保存版本；操作备份记录跟随相关 skill 保留版本，版本过期且记录不再被保留版本需要时清理记录和无引用备份对象。保留事务失败恢复能力与本地修改；不能可靠归属的历史记录保留。
- 保全并迁移旧登记；不写兼容代码，不更改项目外真实配置。

## Acceptance Criteria
- 同类系统跨机器不因主机信息拦截，Windows 和 WSL 可共用存储且使用不同版本。
- 版本目录可追溯，连续更新验证两个版本、引用保护、本地修改保护及失败不清理。
- 旧登记迁移后可访问；冲突不覆盖数据。
- 操作备份与保留版本关联；多 skill 共用记录须等全部相关版本过期才清理；仍被其他记录引用的去重对象保留。
- 类型检查、全量测试、包验证及隔离包测试通过；中英文文档一致。

## External Facts
- Depends on external facts: no
- Why not: `src/environments.mts`、`src/skillmgr.mts`、`src/backups.mts` 与用户决定确定行为；不实现 Git 同步。

## In Scope
环境、清单迁移、版本命名、保留、安全恢复、测试和文档。

## Out of Scope
Git 同步、更改项目外用户数据、发版或合并。

## Risks / Deferred Items
历史冲突、未经登记的外部链接和无法验证的文件不得自动删除。

## Open Questions
若发现已确定原则无法适用，单独询问。

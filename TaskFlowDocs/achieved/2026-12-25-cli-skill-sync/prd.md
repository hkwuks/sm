# 修复 CLI 已更新时 skill 同步与目标版本核验逻辑
> Task version: v1
> Status: completed

## Goal

让 sm 更新 skill 时依据目标状态检查 CLI 对应关系，而非以旧登记与当前 CLI 不一致为由拦截。

## Task Kind

- Kind: defect

## Background / Confirmed Facts

旧登记在 `src/skillmgr.mts` 的 update、联动升级和批量同步中被当成当前版本前提。

## Requirements

- skill 更新为主要操作；用户未要求时不安装或升级 CLI。
- 读取实际 CLI，依据可信映射或用户核实信息选择目标 skill；旧绑定可落后。
- 更新前展示目标；更新后核实结果并更新登记。不能确定目标关系时说明原因，不编造映射。
- 共享引用、本地更改、来源校验、预览确认和失败恢复仍然有效。
- 检查命令清楚区分旧登记、当前 CLI、目标与冲突。
- 针对之前审查的普通更新、联动、批量同步、映射修订及测试缺口逐项处理；若某场景不适用用户原则，暂停并询问用户。

## Acceptance Criteria

- 旧绑定 0.1.6、实际 CLI 0.1.8 且存在目标映射时，普通更新预览和应用均成功，更新 skill 与绑定但不安装 CLI。
- 同一 CLI 的 skill 修订可被正确核验和更新；缺少或冲突的关系有明确结果。
- 多 Agent 共享、未选引用、本地差异、预览失效、失败回滚均有测试，CLI 不被意外改动。
- check 能报告实际和目标状态；可选联动升级与现有正常行为通过回归测试。

## External Facts

- Depends on external facts: no
- Why not: 需求来自用户，现有行为以 `src/skillmgr.mts` 和测试为准；实际第三方映射作为运行时输入核验。

## In Scope

更新、检查、映射和联动路径及必要文档和测试。

## Out of Scope

发布、修改用户机器已安装 skill 或 CLI。

## Risks / Deferred Items

共享数据和旧登记不能被静默覆盖；用户未明确同意不改动真实安装。

## Open Questions

无；若发现原则不适用的具体场景则询问用户。

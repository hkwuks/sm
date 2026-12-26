# 修复 Ubuntu CI 旧环境拦截

> Task version: v1
> Status: completed

## Goal
修复 PR #27 中 Ubuntu CI 因其他机器的旧环境记录而阻断无关本地操作。

## Task Kind
- Kind: defect

## Background / Confirmed Facts
Ubuntu 测试中 Linux 旧环境的主机字段触发通用前置阻断；Windows 平台不同而未触发。用户已明确同步的其他机器登记不得阻断本地操作。

## Requirements
- 移除依据其他环境主机字段阻断本地操作的条件。
- 不覆盖或删除历史登记；仍可显式预览迁移及处理冲突。
- 同时覆盖同系统的完整和不完整其他机器登记。

## Acceptance Criteria
- Ubuntu 失败测试和同系统无关旧记录回归在 Windows 和 Linux 下通过。
- 保留既有清单，版本一清单仍要求迁移，不覆盖已有安装。
- 相关测试、类型检查和 PR CI 通过。

## External Facts
- Depends on external facts: no
- Why not: CI 失败与实现已在 `src/environments.test.mts` 和 `src/skillmgr.mts` 确认。

## In Scope
当前 PR 的环境选择与回归测试。

## Out of Scope
修改真实用户配置、发版或合并。

## Risks / Deferred Items
旧环境中的条目不会自动出现在新系统环境，需通过已有迁移命令处理。

## Open Questions
无。
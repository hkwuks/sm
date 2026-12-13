# 恢复各 Agent 默认 skills 目录
> Task version: v1
> Status: in_progress

## Goal

在完整预览、备份和验证后，将各 Agent skills 迁回默认位置，并保留原副本中的本地修改、外部管理内容和逐 skill 共享链接。

## Task Kind

- Kind: internal

## Background / Confirmed Facts

- 用户明确要求新版发布后改为上游仓库跟踪及共享链接，再将 skills 恢复到 Agent 默认位置。
- 0.0.4 的 target 遇到未知基线和本地修改时拒绝迁移。未登记条目不在 target 的迁移范围内。
- Codex 和 Claude 目前的原有 skills 整目录是链接，直接配置 Claude 默认路径会解析回原目录并报告没有变化。

## Requirements

- 迁移保留本地原样内容与原登记基线，在明确预览、备份、确认和重新验证后操作。
- 不能覆盖目标目录现有内容。失败时恢复原目录和清单。
- 按 Agent 单独处理系统目录、外部 CLI 管理条目和共享链接，保留备份和恢复信息。

## Acceptance Criteria

- 未知基线和本地修改的 skill 能安全原样迁移，原有登记基线保持原值，后续更新仍受本地修改保护。
- 备份、拒绝、路径冲突、预览变化和提交失败有自动测试。
- 对真实配置逐一预览、备份、迁移和检验。默认路径与 Agent 可见性需按本机情况验证。

## External Facts

- Depends on external facts: no
- Why not: 核心变更和验收基于仓库 `src/skillmgr.mts` 和本机现有配置。

## In Scope

迁移已管理内容时安全保留本地差异，测试真实默认路径和用户原有配置。

## Out of Scope

ECC 清理与未确认来源的强制更换。

## Risks / Deferred Items

Codex 全局 .agents 目录可能也被 OpenCode 扫描，DSH 本机未检测到可执行程序。需避免盲目改变隔离范围。

## Open Questions

无已知需用户决定的实现问题。

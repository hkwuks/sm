# 将 sm 其余管理命令统一为面向 Agent 的直接调用
> Task version: v1
> Status: completed

## Goal

让 Agent 和终端用户通过同一组直接命令安全地管理 skills。首次安装支持一次登记和安装。对明确选择的多个 Agent，一次预览和审批覆盖整批。

## Task Kind

- Kind: capability

## Background / Confirmed Facts

- 已合并的 `adopt`、`share` 支持直接预览和摘要确认。`init`、`target`、`add-source`、`install`、`update`、`rm`、`purge` 仍通过不同 CLI 路径处理写入。
- 当前 `install` 复用更新实现。登记和更新各持有写锁，分别读取并保存清单。批量操作需要统一核对状态并一次提交。
- 用户于 2026-12-13 确认移除 `sm plan`、首次安装接受 `--source`，以及安装、更新、删除支持多个 Agent。
- Windows Codex 自动审查已用于前一任务的隔离验收。目标机 WSL 验收仍独立安排。

## Requirements

- 直接执行管理命令首先预览。带 `--json` 返回单个结构化结果。宿主可审批后按原参数加 `--apply --expect <摘要> --json` 执行。终端用户用 `--apply` 在当前会话确认。
- `sm install NAME --source SOURCE --agent AGENTS` 预览并提交首次登记和文件安装。单独的 `sm add-source` 继续可用。
- `install`、`update`、`rm` 支持逗号分隔的明确 Agent 列表。一次审批应涵盖目标、风险、影响的既有共享引用和备份。
- 保留 CLI 绑定检查、自定义安装目录、可读共享目录、独立副本和本地修改保护。移除引用、清理共享文件各有独立的预览和审批。
- 移除 `sm plan`，同步命令帮助、英语与中文 README、项目仓库里的 sm skill。

## Acceptance Criteria

- AC1：七个管理动作与已有两个直接动作使用同一预览/应用协议。普通终端以原会话确认。移除的入口在帮助和所有使用示例中查无引用。
- AC2：首次安装在通过完整批次核对后才落盘。分别覆盖共享、独立、已有未登记副本、首次写清单失败和重试。
- AC3：多 Agent 的更新只操作一次同一份共享内容，并列出受影响引用。批量删除只移除所选登记，保留未选引用和共享内容。
- AC4：所有目标在写入前重验。冲突、错误摘要、文件变化或拒绝时，无相关清单或 skill 持久变更。受控中途失败恢复副本和原清单，外部变化导致无法覆盖恢复时保留备份并报告相应路径。
- AC5：Windows 的真实终端和 Codex 自动审查夹具通过。成品包用隔离 npm、pnpm 安装验证实际入口，类型检查、测试和发布包检查通过。
- AC6：文档描述每条新命令、显式目标、终端和 Agent 确认方式及清理共享内容时的单独审批。

## External Facts

- Depends on external facts: no
- Why not: 命令、事务和来源适配均可在 `src/skillmgr.mts` 与 `src/packaging.mts` 核对。测试使用可控 Git 来源或夹具。

## In Scope

统一七条管理命令，保留并复用 adopt/share 协议。首次安装、安装/更新/删除的批量事务，双语文档和仓库 skill，Windows 本机与隔离安装包验收。

## Out of Scope

npm 发布、真实 Agent skills 迁移、ECC 清理、CLI 联动升级、MCP 及计划文件机制。目标机 WSL 独立验收。

## Risks / Deferred Items

共享引用和同物理目标的 Agent 都需要纳入预览。内部持久状态写入只有一个终点，避免后一个目标失败先留下部分变更。

## Open Questions

用户已确认三项公开接口选择。实现中的等价写入细节以本规格约束和验收为准。

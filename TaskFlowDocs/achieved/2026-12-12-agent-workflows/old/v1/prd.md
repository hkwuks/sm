# Agent 宿主审批与完整的 sm 管理流程
> Task version: v1
> Status: checking

## Goal

用户在 Claude Code 或 Codex 里发起任何 sm 管理操作，能在该会话看到要改什么、决定是否允许写入，并收到实际结果。没有审批界面的调用可以查询和预览，用户也可以从自己的交互式终端应用同一份计划。

## Task Kind

- Kind: capability

## Background / Confirmed Facts

- `src/skillmgr.mts` 从真实终端读取更新、删除、迁移确认。裸命令和省略必要参数的菜单也需要 TTY。显式 `init`、`add-source` 和无已登记 skill 的目标配置当前存在直接写入路径。
- 当前 TypeScript CLI 同时维护配置、登记清单、独立副本、共享存储和 Agent 目录。共享操作可能影响其他 Agent 或指向同一物理位置的目录。
- 用户确认使用宿主人工审批，最后一个引用的共享内容单独审批。Claude Code／WSL 与 Codex／Windows 都要在真实界面验收。
- Windows 宿主可启动 Ubuntu WSL。当前分别查到 Windows Claude Code 2.1.311、Codex CLI 0.175.0。在 Ubuntu 登录 shell 内未发现原生 `node`，仅发现 Windows 挂载下的运行入口。对话中提及的 `/mnt/f/MyScripts/LLMConfig` 在这台宿主上未发现，验收使用独立测试目录。

## Requirements

- 提供无交互、可解析的查询与预览。显式命令覆盖 Agent 与目标发现、搜索、列表、检查和差异。所有修改均能生成结构化计划。
- 管理操作覆盖初始化、设置或迁移目标、登记或接管来源、安装已登记 skill、更新、删除、清理最后一个共享副本。保留现有终端菜单作为人工入口。实际写入都通过同一个应用流程校验审批及变更状态。
- 审批展示 Agent、源及固定版本、目标物理路径、存储模式、差异、其他受影响的 Agent 和备份位置等适用信息。审批只对显示的动作和内容有效。拒绝、取消、超时、缺少可信通道或计划变动时停止写入。
- 移除最后一个共享引用后，物理共享内容默认保留。只有重新预览并得到独立的明确批准才清理，清理前再次核对引用和本地修改。
- 保留自定义与默认目标、每 Agent 版本独立、可读共享目录、外部所有权、CLI 绑定、本地修改、备份和失败回滚等现有保护。

## Acceptance Criteria

- AC1：无 TTY 的查询和全部写入预览可被机器解析，预览前后的配置、清单及技能目录一致。
- AC2：每种写入都能绑定预览执行。用隔离夹具验证同意后的实际路径、内容、清单和结果，拒绝与不可审批路径不能写入。
- AC3：Claude Code／WSL 和 Codex／Windows 各自用真实宿主界面验收预览、允许及拒绝。记录实际版本、界面显示和夹具前后的文件状态。无可信审批通道只提供预览或真实终端入口。
- AC4：已有其他引用时删除只减少选中的引用。最后一个引用移除后单独审批清理，拒绝时保留文件，批准后只清理批准的副本，期间新增引用时停止。
- AC5：目标、版本、文件、所有权或共享引用在审批期间变动时拒绝应用；过期、重复使用和并发均有验证。典型落盘失败可恢复，备份和未托管文件可核对。
- AC6：两个 README、项目 `skills/sm` 和 CLI 帮助同步。通过类型、测试、正式包验证和仓库审计流程。以独立目录验收，不修改现有个人 skills 配置。

## External Facts

- Depends on external facts: yes
- Source: https://code.claude.com/docs/en/mcp#require-approval-for-a-specific-tool
- What it settled: Claude Code 可对特定 MCP 工具强制请求人确认，官方列出了无应答的非交互调用会被拒绝的条件。实际安装版本和通道边界仍要验收。
- Source: https://developers.openai.com/plugins/build/plugins#configure-installed-server-policy
- What it settled: Codex 的插件 MCP 工具具有独立的审批策略。真实 Windows 宿主能否按要求审批必须实测。
- Source: https://modelcontextprotocol.io/specification/2025-11-25/client/elicitation#user-interaction-model
- What it settled: MCP elicitation 支持向用户请求信息，协议没有规定宿主的人机交互模型。协议响应本身不足以建立人工审批信任。

## In Scope

Agent 可调用的完整查询、预览和管理能力，两种宿主的写入审批，用户终端入口，隔离测试和双语使用文档。

## Out of Scope

发布 npm 版本，升级真实配置目录中的 skill，改写用户的全局 Agent 配置，后台无人值守写入，旧数据格式兼容代码。

## Risks / Deferred Items

宿主能显示提示不代表本地调用来源可信。先在两宿主证明审批与执行通道隔离，再绑定真实修改处理器。若宿主无法提供该边界，保留终端安全路径并记录未通过的宿主验收。审批验收时触发的人工同意与拒绝由本人操作。

## Open Questions

用户侧决策已确定。两宿主可用的审批和调用身份绑定由 Plan Step 1 以运行证据解决。

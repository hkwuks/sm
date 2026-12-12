# Archived Version v2 — Plan — sm 的 CLI 预览与终端确认
> Task: 2026-12-12-agent-workflows
> Version: v2
> Status: superseded
> Archived: 2026-12-12 21:31 +0800
> Superseded by: v3
> Archive mode: file

## Change Summary
v2 在本地检查点 `d4819a0` 交付纯 CLI 和文件交接。用户随后要求删除计划文件。v3 复用既有操作参数和同进程确认。

## Archived Materials
- prd.md
- spec.md
- plan.md

## Restore
Read the archived v2 core docs from a new temporary restore root. Do not overwrite the current task root.

## Inheritance Baseline

- prd.md:5 | ## Goal
- prd.md:13 | ## Requirements
- prd.md:15 | - 支持无 TTY 的查询与预览，包括 Agent 和目标发现、搜索、列表、检查和差异。管理操作均可生成 JSON 计划。
- prd.md:16 | - 覆盖初始化、设置或迁移目标、登记来源、安装、更新、删除和清理共享目录。真实终端和普通 CLI 菜单接到同一执行流程。
- prd.md:17 | - 在终端展示目标物理路径、变更内容、受影响的 Agent、来源与版本及适用的备份信息。审批期间计划变化、过期或用户拒绝时停止写入。
- prd.md:18 | - 移除最后一个共享引用后默认保留实体文件。清理前再确认，并复核引用和本地修改。
- prd.md:19 | - 保留原路径、版本、所有权和回滚保护。包和文档交付纯 CLI。
- prd.md:21 | ## Acceptance Criteria
- prd.md:23 | - AC1：无 TTY 的查询和变更预览可解析，预览前后配置、清单及技能目录一致。
- prd.md:24 | - AC2：允许后的文件、路径和清单匹配预览。拒绝或无 TTY 不能写入。检查初始化、目标、登记、安装、更新、删除和清理。
- prd.md:25 | - AC3：包和 CLI 帮助只提供查询、计划及终端应用入口。MCP 入口、审批服务及其独占依赖全部移除。
- prd.md:26 | - AC4：只移除指定引用。末次引用的清理单独确认，发现新引用或本地变更时停止。
- prd.md:27 | - AC5：计划过期、状态变化、重复应用和并发仍由现有复核和事务机制保护。落盘失败可验证恢复。
- prd.md:28 | - AC6：双语 README、项目 skill 和 CLI 帮助一致。Windows 完成类型、测试、打包和审计。
- prd.md:35 | ## In Scope
- prd.md:39 | ## Out of Scope
- prd.md:43 | ## Risks / Deferred Items
- spec.md:4 | ## Objective and Success Criteria
- spec.md:8 | ## Architecture Boundaries and Responsibilities
- spec.md:12 | ## Project Structure / Affected Files
- spec.md:16 | ## Interfaces, Data Flow, and Contracts
- spec.md:18 | - 使用 `sm plan <命令> --json` 生成可读计划，使用 `sm apply <计划文件>` 复核并确认。普通终端命令和菜单继续可用。
- spec.md:19 | - 保留计划的结构化查询、状态与阻塞原因。绑定动作、目标、Agent、来源、版本、快照、清单和共享关联，渲染真实路径和面向人的变更摘要。
- spec.md:20 | - 引用移除与共享内容清理各有自己的确认及结果。保留备份位置和影响说明。
- spec.md:22 | ## Invariants and Compatibility
- spec.md:26 | ## Validation and Error Semantics
- spec.md:30 | ## Code and Test Constraints
- spec.md:34 | ## Design Decisions and Alternatives
- plan.md:127 | ### Step 1 — 收敛为纯 CLI [done]
- plan.md:133 |   - [x] 移除未发布的宿主入口、独占依赖及专属测试。保留计划、命令行审批、状态复核与回滚。
- plan.md:134 |   - [x] 更新命令帮助、双语 README 和项目 skill。移除工作树里已确认的旧生成模块。
- plan.md:135 | - Acceptance: 当前代码和发布文档只提供 CLI 路径，查询、预览和写入仍可通过原有管理命令进行。
- plan.md:140 | ### Step 2 — 验证 CLI 与真实安装包 [done]
- plan.md:146 |   - [x] 运行 Windows 类型检查与隔离事务测试，覆盖计划变动、无 TTY 拒绝、允许后的真实状态和共享清理。
- plan.md:147 |   - [x] 用 npm 与 pnpm 安装本地成品，验证 CLI 查询、计划、无 TTY 的拒绝和包文件及依赖。记录审计结果。
- plan.md:148 | - Acceptance: AC1–AC6。安装包可以独立使用 CLI，拒绝时目标路径和清单保持一致。

# Spec — 将 sm 其余管理命令统一为面向 Agent 的直接调用
> Task version: v1

## Objective and Success Criteria

调用者可传明确参数获取计划摘要，按同一组参数应用。所有写入命令遵守 PRD AC1–AC6。

## Architecture Boundaries and Responsibilities

- CLI 解析动作、校验参数及预览摘要，并渲染直接文本或 JSON。宿主提供命令和文件系统写入授权。普通终端在应用前确认整批。
- 操作层读取清单、目标物理路径、上游快照、文件所有权和引用，生成变更及状态。批量变更的预览读取同一个清单。每个物理路径和共享组在审批中只出现一次写入，附受影响的 Agent。
- 事务层使用已有写锁、快照、链接校验、原子清单保存和备份。应用时在单一根写锁内重验所有输入，先准备所有更新并备份，接着依次切换目录或链接，最后保存完整清单。用同卷暂存保存原件，恢复按逆序进行。
- 上游文件继续通过当前 skills 通用解析与安装 API 暂存。来源、ref、提交、完整树和 CLI 绑定由现有规则校验。

## Project Structure / Affected Files

`src/skillmgr.mts`、按需要与其直接相关的事务或类型模块、`src/skillmgr.test.mts`、`src/packaging.mts`、双语 README 和仓库 `skills/sm/SKILL.md`。

## Interfaces, Data Flow, and Contracts

- `sm init --root PATH`、`sm target AGENT (--path PATH | --scope global|project …)`、`sm add-source NAME SOURCE --agent AGENT`、`sm install NAME [--source SOURCE] --agent A,B`、`sm update NAME --agent A,B`、`sm rm NAME --agent A,B`、`sm purge SHARED_DIRECTORY` 使用直接入口。源选项沿用可用的 ref、模式和 CLI 版本规则。
- 预览支持 `--json`。输入校验和冲突返回 `blocked`，有变化返回 `preview` 和 `planId`，无变化返回 `no-change`。已经批准的 JSON 应用按原参数加入 `--apply --expect PLAN_ID --json`。终端用户加 `--apply` 查看预览并确认。成功应用用 `applied` 描述写入及备份。删除后的可清理共享内容单独列出，使用 `sm purge` 单独审批。
- `install --source` 创建缺失登记并安装，已有相同登记且文件缺失时允许安装。已安装、来源或配置不符、未管理文件占位时停止该批次，保留现场。
- `update` 在共享物理路径更新实际内容一次，同时列出所有受影响引用。`rm` 按所选引用移除，仍需使用相同物理目标的引用持有者保留文件。目录迁移只针对指定 Agent。
- 预览摘要绑定规范化操作参数、实际路径、来源解析、内容及清单快照。应用阶段拒绝不匹配摘要。保留独立的无参数人用菜单，显式 JSON 命令只返回结果。

## Invariants and Compatibility

清单 v1 和已经安装的数据继续可读。用户明确移除 `sm plan`，当前直接命令成为公开入口。预览和审批期间保持持久状态。跳过已知 CLI 管理目录和其他工具的登记项。保留共享与独立版本选项及人用终端模式。

## Validation and Error Semantics

参数错误、冲突、陈旧摘要和应用失败设置非零退出码及可处理 JSON 结果。恢复会验证当前路径与本次操作写入的类型和内容，再逆序撤销。无法安全恢复时保留原件与备份并报告具体路径。

## Code and Test Constraints

严格 TypeScript。以显式声明的 Git/本地夹具验证双目标安装、更新、删除、失配摘要、共享引用去重、并发复核、阶段注入失败及原清单恢复。使用真实 CLI 和安装包验证入口。

## Design Decisions and Alternatives

统一管理命令的解析和呈现，复用已有来源、快照、目标和所有权检查。通过一次准备并提交批量副作用实现一次审批。依次独立执行原命令会分别写清单，后续目标失败时无法提供完整的批次事务，因此选用统一事务。保留项目原有备份机制，本任务使用参数和摘要在会话中传递预览。

## Open Questions

公开命令选择已确认。可按实现需要决定事务模块的文件边界。

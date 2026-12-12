# Spec — 直接 adopt 与 share
> Task version: v1

## Objective and Success Criteria

一次命令处理一组明确选择的 Agent。按 PRD 的 AC1–AC6 验证边界。

## Architecture Boundaries and Responsibilities

复用已有变更预览、目标保护、共享分组、写锁及备份。宿主对具体写入命令取得授权，sm 负责状态一致性、文件事务和恢复。项目 skill 在具备单次命令审批的宿主执行已批准批次。普通终端在原会话确认。

## Project Structure / Affected Files

src/skillmgr.mts、src/types.mts、src/skillmgr.test.mts、src/packaging.mts。更新两个 README 与仓库内的 sm skill。

## Interfaces, Data Flow, and Contracts

- `sm adopt NAME --source SOURCE --agent A,B [--ref REF] [--baseline-ref COMMIT] [--json]` 在完整内容相符时登记或修正来源。历史基线验证与跟踪 ref 分开。现有独立目录和本地内容保持原状。
- `sm share NAME --agent A,B [--json]` 将已核实的同组副本切到一个可读的共享目录，重用已经逐字节核实的共享内容。保持每个 Agent 的目标选择。
- 同一动作使用 `--apply`。终端显示一批摘要后确认一次。Agent 传 `--apply --expect DIGEST --json`，宿主批准实际参数。摘要绑定作用范围、真实路径、来源解析、快照与清单状态。
- JSON 提供状态、阻塞原因、已登记来源、跟踪 ref、安装提交、绑定 CLI、实际目标和备份。

## Invariants and Compatibility

保留可读取的清单 v1 和已发布的现有命令路径。先准备共享副本并备份，再移动目标并写清单；操作失败时恢复。不同内容、来源、ref、CLI 绑定或其他管理者的目录不得直接合并。现存不兼容的共享引用在首批保持保护。

## Validation and Error Semantics

预览与应用复用同一状态检查。参数无效、目标改变、摘要失配或本地修改均返回可处理结果，无副作用。JSON 只输出结果，终端确认通过同一事务。

## Code and Test Constraints

严格 TypeScript。覆盖历史基线、批量真实链接、确认与拒绝、不同来源或版本、写入失败恢复、无 TTY 命令及本地成品包。

## Design Decisions and Alternatives

采用直接动作。接管确立来源，共享转换布局，更新改变内容。现有 CLI 联动升级保持单独任务。

## Open Questions

实际 Windows 宿主人工审批能力在验收时记录。

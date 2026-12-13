# Spec — 为 sm 增加 npm 和 pnpm 管理的 CLI 与 skill 联动升级
> Task version: v1

## Objective and Success Criteria

一次联动升级有一个写入预览、一组准确参数和可核对的结果。实际包归属、声明映射和本地 skill 状态都验证成功后才应用。

## Architecture Boundaries and Responsibilities

- 包管理器适配负责只读定位、包名和 bin 校验、版本命令，以及应用后读取有效版本。基于真实安装路径和 bin 参数工作。
- skill 继续由现有管理事务负责快照、备份、目标确认和文件提交。共享 key 目前包含 CLI 绑定与 ref，联动时须在同一清单中同步变更共享组和登记引用。
- CLI 解析层复用已合并的直接预览与摘要协议，并明确列出外部包管理器动作和可能的回退步骤。宿主审批真实写入。

## Project Structure / Affected Files

预计涉及 `src/skillmgr.mts`、CLI 包管理适配、`src/types.mts`、测试、双语 README 及仓库 `skills/sm/SKILL.md`。

## Interfaces, Data Flow, and Contracts

- 普通 `sm update NAME --agent A,B --json` 在有核实候选时返回 `cliUpgrade`，保留原绑定和更新行为；显式加 `--with-cli` 才把联动纳入预览。多个候选由 `--cli-version VERSION` 明确选择。JSON 通过原有摘要参数执行，终端通过 `--apply` 确认。
- 摘要绑定当前命令归属、包名、安装位置、CLI 旧版/目标版、对应 skill 内容、引用和后续写入。版本必须为确切值；预览选择同一个实际安装所需的包管理器。
- 候选 Git ref 解析为不可变提交。上游可在已登记来源的 skill 目录中提供 `sm-cli-versions.json`；缺少上游映射时，使用 `sm map-cli NAME --source SOURCE --package PACKAGE --bin BIN --cli-version VERSION --ref REF` 直接预览登记，验证后将映射保存在 v1 清单的可选字段。应用前重新核对 ref、提交、skill 内容和包元数据。
- 映射记录包名、命令名、确切包版本、Git ref 与已验证提交。相同版本的手工与上游映射冲突时说明冲突并停止联动。普通预览仍可展示现有绑定。
- 包归属按实际 PATH 解析的命令匹配包管理器查询和对应 package.json 的 bin。Windows npm shim 和 pnpm 分桶路径分别验证，Unix 链接核对真实入口。目标包限有效 npm 包名，版本使用精确值。首版只修改已证实由 npm 或 pnpm 全局管理的安装。
- 对同一 CLI 下已记录的其它 skill 和共享引用做全量检查。有不兼容旧绑定时显示受影响清单，由用户先纳管或解决冲突。更改共享组的 CLI 绑定与 ref 时，在同一次清单提交中更新引用和共享 key，保留可读的目录身份。

## Invariants and Compatibility

现有 CLI 绑定与普通更新保持可用。已知由其他工具直接维护的 skill 保持原归属。多个重名 executable 或不一致的实际程序时，拒绝改变全局安装。

## Validation and Error Semantics

分别区分命令归属不明、映射缺失、其它绑定冲突、安装失败、skill 写入失败及回退失败。报告重新读取到的 CLI 和 skill 最终状态。

## Code and Test Constraints

严格 TypeScript；使用隔离 npm/pnpm 安装和本地测试 skill。覆盖作用范围、重名和旧绑定、失配摘要、版本检查及受控部分失败。

## Design Decisions and Alternatives

用包管理器机器可读结果加实际 executable 路径校验，预览只读取安装和上游元数据。应用阶段准备并校验完整 skill 事务，确认当前 CLI 仍符合批准的旧状态，然后由实际拥有者安装已批准的确切目标版本。核对包清单与当前命令版本后提交 skill 事务并复查。

如果 CLI 安装失败或其后的 skill 事务失败，复查真实落盘状态。仅在可确认仍是本次操作造成的状态时，使用同一个管理器尝试重装本次预览列出的旧版本；如果其它进程改动安装则停止恢复。回退结果以重新读取的 CLI 和 skill 状态为准。包管理器的生命周期脚本可能有额外副作用，恢复承诺覆盖本次验证的包版本与受管 skill 文件。

## Open Questions

本规格采用上游或手工映射、全局范围和同一审批内尝试回退。随 v1 一起确认。

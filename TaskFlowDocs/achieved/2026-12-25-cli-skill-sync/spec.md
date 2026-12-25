# Spec — CLI 与 skill 目标状态同步
> Task version: v1

## Objective and Success Criteria

使用当前 CLI 和已核实目标 skill 的关系规划 skill 更新；不依赖旧绑定等于当前状态。

## Architecture Boundaries and Responsibilities

保留独立 CLI 升级能力；普通更新只处理 skill 和登记。映射是关系证据，不把版本号相等视为兼容证据。

## Project Structure / Affected Files

`src/skillmgr.mts`、相应测试、README 和项目内 skill 指引；按实际调用链补齐其他必要文件。

## Interfaces, Data Flow, and Contracts

读取当前 CLI → 确定已核实目标及提交 → 对照受影响引用和本地内容 → 预览 → 应用并复核；旧登记仅描述原状态。

## Invariants and Compatibility

不可擅自安装 CLI；保持来源、共享引用、冲突检测、原子写入与回滚。

## Validation and Error Semantics

目标无法确定或状态改变时清晰报出原因；不能把 CLI 与 skill 版本字符串相等当作兼容依据。

## Code and Test Constraints

先建立失败复现；覆盖普通和共享安装、映射缺失与冲突、失败恢复和 CLI 无写入。

## Design Decisions and Alternatives

复用现有映射、预览、事务与共享目录机制；避免引入额外依赖。

## Open Questions

若现有 CLI 专有管理机制无法满足该原则，先明确场景并询问用户。

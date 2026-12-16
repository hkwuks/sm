# CLI 帮助与实际参数一致
> Task version: v1
> Status: completed

## Goal

补全 CLI 帮助中缺失的命令参数，核对全部命令的解析行为并验证帮助准确性。

## Task Kind

- Kind: defect

## Diagnosis

- `src/skillmgr.mts` 的 `usage` 是独立维护的字符串，而可用命令、别名、参数及限制另由 `cliOptions`、`mutation` 和 `main` 实现；两者可以发生偏差。
- 已复现：`sm --help` 的 adopt 缺少可用的 `--cli` 和 `--cli-version`；install 缺少可用的 `--mode`。
- 用户选择核对全部命令，保留现有简洁帮助风格，并增加有针对性的测试。

## Requirements

- 以仓库中的当前参数解析和执行行为为准，核对各命令和别名、必需及常用可选参数、互斥关系、预览/应用以及交互入口。
- 仅修改帮助输出及其验证；不改变解析、命令执行、状态、退出码或审批语义。
- 测试应以用户实际读取的帮助输出验证回归，避免仅复制实现内部字符串。

## Acceptance Criteria

1. 帮助覆盖所有公开命令、相关别名与适用参数，表达的必需和可选关系符合代码，已发现的 adopt 和 install 遗漏得到修正。
2. 有自动化测试证明已发现的遗漏和帮助调用行为，测试先在现有帮助上失败，修复后通过。
3. 按项目规则运行构建、类型检查、测试、包验证和安全审计；记录失败及其原因，不将审计当成阻断检查。

## External Facts

- Depends on external facts: no
- Why not: 命令契约及帮助由 `src/skillmgr.mts` 确定，检查命令由 `package.json` 和 `CONTRIBUTING.md` 确定。

## In Scope

- `src/skillmgr.mts` 的帮助文案、相关测试及 TaskFlow 记录。

## Out of Scope

- 命令解析或运行逻辑改动、README 和 skill 的另一次改写、发布及推送。

## Risks / Deferred Items

- 帮助文本仍可能在未来随命令变化而漂移；回归测试应覆盖关键用途及容易遗漏的参数，后续仍需随接口变化维护。

## Open Questions

- 无；范围、展示形式和验证方式已由用户确认。

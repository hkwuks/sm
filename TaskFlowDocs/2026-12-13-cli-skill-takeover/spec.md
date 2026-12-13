# Spec — Lark 与 agent-browser 显式接管
> Task version: v1

## Objective and Success Criteria

保持已选 skill 的内容、Agent 范围和可恢复性，同时将后续跟踪和共享交给 sm，CLI 更新由 pnpm 显式执行。

## Architecture Boundaries and Responsibilities

- CLI 接口沿用直接命令预览、JSON 摘要及终端确认；来源解析和原生入口发现必须是只读、可测试的边界。
- 接管事务拥有选择、冲突检查、快照、备份、共享内容、Agent 链接及 manifest 提交。包管理器适配只拥有已验证包的版本操作。
- 已登记的显式接管对象和未接管原生对象使用不同状态；不得只因名称前缀删除全局所有者保护。

## Project Structure / Affected Files

`src/skillmgr.mts`、`src/types.mts`、`src/ownership.mts`、CLI 包适配、相应 TypeScript 测试、双语 README 和 `skills/sm/SKILL.md`。

## Interfaces, Data Flow, and Contracts

- `sm adopt lark --agent codex,claude --json` 预览仅已安装 Lark 项的接管；`sm adopt agent-browser --agent codex,claude,opencode --json` 预览入口接管。`lark` 作为原生分组，只发现已选 Agent 已存在的项目；两条命令输出完整选择、原/目标目录、来源及可验证 ref、CLI、逐项差异、受影响引用、旧入口删除、备份与冲突。应用沿用 `--apply --expect`，终端调用沿用直接确认。更新按所选 skill 直接执行，`--with-cli` 仍是显式选择。
- 选择只来自调用者明确选择的现有安装；上游其他名称和未选 Agent 不得加入。按物理目录去重，意外重叠或路径重定向停止。
- 保存本地快照与经过验证的上游基线为不同事实。来源未知、不可验证或本地改动时必须显式标明，禁止伪造 clean 基线；保持现有文件可用，未经明确选择不可覆盖本地更改。
- 旧入口与 lark-meeting 的依赖在移除后由上游新结构负责；旧入口及相关数据先备份，只删除指定旧入口，不删除其他引用或共享内容。
- Lark skill 可能通过 `../lark-shared`、`../lark-meeting` 等相对路径引用同级 skill。迁移后需同时验证经 Agent 链接和真实存储路径解析的引用；共享目录同名冲突或多版本使引用无法保证时停止，不允许静默指向其他 Agent 的版本。
- `agent-browser` 只管理入口，不能复制或改写 CLI 的 skill-data；Lark CLI 由实际安装的 pnpm 管理且不执行会隐式改写 skill 的 `lark-cli update`。
- 已有单 skill 的 CLI 升级冲突检查扩展到同一 CLI 下的实际受影响 skills：有多引用时先完整预览，不能部分更新导致遗留版本冲突。没有已验证映射时不自动联动。

## Invariants and Compatibility

既有未接管对象与其他管理器锁保持原有保护。真实文件或清单在预览后变化则拒绝；不会为了旧名称新增兼容代码。共享目标必须可读、可追踪并保持现有用户选择。

## Validation and Error Semantics

缺来源、不可验证版本、冲突、真实路径变化、备份或链接失败均保留原内容；错误明确指出受影响 Agent、skill 和可恢复备份。对包升级/skill 失败核对实际状态并只恢复已知本次变更。

## Code and Test Constraints

严格 TypeScript 与隔离目录；测试真实目录、junction、共享组、多 Agent 范围、upstream 删除、外部漂移、部分失败、锁和旧基线；不能依赖真实用户数据。

## Design Decisions and Alternatives

显式所有权转移而非全局取消原生保护；由 sm 预览真实批次并使用经过验证的 pnpm 安装，避免隐式调用可能重建所有 Agent skills 的上游更新器。

## Open Questions

无产品决策待定；未能验证的具体差异不能通过猜测解决。
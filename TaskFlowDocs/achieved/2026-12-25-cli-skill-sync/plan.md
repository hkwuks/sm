# Plan — CLI 与 skill 目标状态同步
> Task version: v1
> Status: completed

## Spec Pointers

- `spec.md`

## Reference Pointers

- `src/skillmgr.mts`：更新、映射、同步和状态检查。
- `src/skillmgr.test.mts`：现有 CLI 联动和事务测试。
- `README.md`、`README.zh-CN.md`、`CONTRIBUTING.md`、`CODE_STYLE.md`：用户入口及项目约定。

## Related Tasks

- `TaskFlowDocs/achieved/2026-12-13-cli-skill-upgrade/`：既有联动升级，本任务修复外部升级后的同步。

## Skills / Tools Used

- [PRD] Declared `agent-skills:debugging-and-error-recovery` — purpose: 定位根因; outcome: 确认旧绑定拦截; incorporated: prd.md#Acceptance Criteria
- [Spec] Declared `agent-skills:debugging-and-error-recovery` — purpose: 设计边界; outcome: 区分新旧状态; incorporated: spec.md#Validation and Error Semantics
- [Plan] Declared `agent-skills:planning-and-task-breakdown` — purpose: 拆解工作; outcome: 分离实现与验证; incorporated: plan.md#Steps
- [Test] Declared `agent-skills:test-driven-development` — purpose: 防止回归; outcome: 先复现再修复; incorporated: plan.md#验证设计

## Capability Contributions

- [PRD] `agent-skills:debugging-and-error-recovery` | prd.md#Acceptance Criteria | 以旧绑定和新 CLI 的复现定义验收。
- [Spec] `agent-skills:debugging-and-error-recovery` | spec.md#Validation and Error Semantics | 用目标关系验证替代旧状态一致性。
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Step 1 — 实现目标状态同步 | 依次验证复现、实现和完整流程。
- [Test] `agent-skills:test-driven-development` | plan.md#验证设计 | 先运行失败测试并断言 CLI 未安装。

## Preconditions

用户要求遵循目标状态原则，并要求不适用时单独询问；实现不得触碰用户已安装 CLI 或 skill。

## 验证设计

利用现有 fixture 构造旧绑定、更新后的 CLI 和目标映射；检查预览、应用的内容及记录、CLI 写入计数为零。覆盖共享、本地更改、缺失映射、映射修订、失败回滚和既有联动；运行完整项目测试及类型检查。

## Plan Review

- Verdict: sound
- Coverage: Step 1 对应全部验收，Step 2 对应完整回归与文档。
- Verifiability: 先运行失败复现，再以目标文件、登记、CLI 写入计数及事务状态断言验收。
- Layer ownership: 不修改外部用户安装，不通过降低测试要求掩盖失败。

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-25 14:24 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

### Step 1 — 实现目标状态同步

- Goal: 不让旧 CLI 登记阻碍已核实目标 skill 更新。
- Dependencies: 用户指定的目标状态原则和现有代码、测试。
- Files: `src/skillmgr.mts`, `src/skillmgr.test.mts`，按实际调用链补充。
- Implementation checklist:
  - [x] 构造并运行失败复现，覆盖普通及共享更新。
  - [x] 校正目标映射选择、普通更新、检查和批量同步；保留数据保护。
  - [x] 补充映射修订、缺失目标、并发状态变化和回滚测试。
- Acceptance: CLI 已自行更新时，已核实映射下 skill 和登记更新成功且 CLI 不被重装；未知关系有明确反馈。
- Verification: 运行失败复现及针对性 node 测试，断言文件、登记和 CLI 写入。
- Rollback: 撤销本任务代码及测试变更，不触碰真实安装。
- Status: done

### Step 2 — 文档和全面验证

- Goal: 命令行为和文档一致，既有功能不退化。
- Dependencies: Step 1。
- Files: README 中英文、项目 `skills/sm` 指引及必要测试。
- Implementation checklist:
  - [x] 更新用户文档并核对每项审查发现。
  - [x] 运行完整测试和类型检查，审查差异。
- Acceptance: 文档准确说明目标关系和 CLI 可选升级；完整检查通过。
- Verification: `npm test`、`npm run typecheck`、`git diff --check`。
- Rollback: 撤销本任务文档变更。
- Status: done

## Checkpoints

- 缺少可核实的目标关系不得猜测；原则不适用时询问用户。

## Verification / Review

旧绑定与外部升级 CLI 的失败复现已修复；全量测试 130 通过、7 项因外部包管理器测试环境未配置而跳过。之后仅调整预览展示并补充断言，最终针对性测试 7 项通过；typecheck、diff check 和 npm/pnpm 隔离打包验证通过。真实 digdig 只读预览为 dg 0.1.8、三个 Agent 同一新版共享目录、文件差异可见；未应用到用户安装。

## Change Log

- v1：依据用户指示和源码审查建立任务。
- 明确共享存储按版本分目录，指定 Agent 独立切换，其他 Agent 保留其链接；更新 Windows 和 WSL 各自检测的说明。

## Follow-ups

实际用户安装的更新不在本任务范围，需另行授权。

## Version History

- v1 — planning.

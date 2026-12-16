# Plan — sm 帮助入口与命令帮助
> Task version: v1
> Status: completed

No spec required — 调整单个 CLI 的帮助路由及内容，同步文档和测试，管理操作语义保持不变。

## Reference Pointers

- `src/skillmgr.mts`：解析器、别名、帮助和交互路由。
- `src/skillmgr.test.mts`：真实 CLI 进程测试。
- `README.md`、`README.zh-CN.md`、`skills/sm/SKILL.md`：用户及 Agent 说明。
- `CONTRIBUTING.md`、`CODE_STYLE.md`、`package.json`：开发和验证规则。

## Related Tasks

- TF-20261216-9a6488：已归档的总帮助参数覆盖，本任务增加帮助入口与命令自身帮助。

## Skills / Tools Used

- [PRD] Declared `agent-skills:api-and-interface-design` — 明确帮助作为用户接口的输入和行为。
- [Plan] Declared `agent-skills:planning-and-task-breakdown` — 将测试、实现、文档和验证按依赖排序。
- [Test] Declared `agent-skills:test-driven-development` — 使用真实 CLI 输出及只读性测试先复现再验证。

## Capability Contributions

- [PRD] `agent-skills:api-and-interface-design` | prd.md#Requirements | 明确入口、别名、错误及只读接口契约。
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Steps | 将测试先行、实现、文档和检查拆为有依赖的步骤。
- [Test] `agent-skills:test-driven-development` | plan.md#Steps | 先验证未实现入口及错误路径，再使用真实 CLI 进程复测。

## Preconditions

- 仓库规则和现有帮助入口已核对；工作区已创建并附加。
- 临时目录放在任务工作区内，验证后清理。

## Plan Review

- Verdict: sound
- Coverage: Step 1 覆盖验收 1–3；Step 2 覆盖验收 4。
- Verifiability: 通过真实 CLI 进程验证输出、退出码及隔离目录，再运行项目检查。
- Layer ownership: 修改帮助路由、文案、对应测试及文档；不改变管理操作。

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-16 19:11 +0800
- Approved version: v1
- Approved scope: PRD / Plan

## Steps

先写失败的行为测试，再实现帮助入口和内容，最后同步文档并运行验证。

### Step 1 — 帮助路由与回归测试

- Goal: 为公开命令和别名提供指定帮助，同时保持交互菜单和状态不变。
- Dependencies: 用户批准 v1 计划。
- Files: `src/skillmgr.mts`、`src/skillmgr.test.mts`。
- Implementation checklist:
  - [x] 基于真实 CLI 编写先失败的入口、命令帮助、错误和只读性测试。
  - [x] 实现总帮助、-h 和命令帮助，保留默认交互并验证测试通过。
- Acceptance: 满足 PRD 验收 1–3，管理操作语义不变。
- Verification: 聚焦测试先失败后通过；检查所有命令及别名的两种帮助标志和未初始化环境。
- Rollback: 撤销本步骤新增的帮助路由、内容和测试。
- Status: done

### Step 2 — 同步文档并验证

- Goal: 中英文 README 和项目 skill 描述相同入口，完成项目检查。
- Dependencies: Step 1。
- Files: `README.md`、`README.zh-CN.md`、`skills/sm/SKILL.md`、任务记录。
- Implementation checklist:
  - [x] 更新帮助入口和命令帮助的说明与示例，保持两种语言一致。
  - [x] 执行构建、类型检查、完整测试、包验证及非阻断审计，审查差异并记录结果。
- Acceptance: 满足 PRD 验收 4，不推广未实现的帮助入口。
- Verification: 项目检查结果及命令输出与文档逐项对应。
- Rollback: 撤销本步骤文档修改。
- Status: done

## Checkpoints

- Step 1 通过后再同步文档并执行项目检查。

## Verification / Review

- 2026-12-16 Step 2: 文档、测试、类型、安全及 npm 和本机 pnpm 包验证完成，限制已记录。

- 2026-12-16 Step 1: 帮助测试先因 -h 失败，修复后所有命令及别名通过；真实终端默认菜单验证通过。

- 新增行为测试先因 -h 不可用失败；修复后覆盖所有公开命令、别名、短长选项、错误与未初始化只读行为，专项测试通过。
- 真实终端中直接运行 sm 显示原菜单，输入 0 正常退出。
- npm test：132 项，125 通过，7 项因隔离包管理器夹具或 Windows 符号链接权限跳过；0 失败。此后仅调整两条路径说明并补充多词错误测试，重建及专项测试通过。
- npm run build、npm run typecheck 通过；skill-creator 验证通过；npm audit --audit-level=high 报告 0 个漏洞。
- npm run verify:package：npm 全套通过；pnpm 引导下载长时间无进展，已中止原命令。随后使用本机 pnpm 12.16.1，在临时副本中仅替换 pnpm 启动方式，保留原有全部断言并通过完整 pnpm 包验证。另行隔离安装同一包并验证命令帮助。
- 修改归属：CLI 仅变更帮助解析及展示；测试根据新契约更新了原有“命令帮助等于总帮助”的断言，未修改管理操作或夹具。

## Change Log
- 2026-12-16 reopen — retrieved achieved task `2026-12-16-cli-help-entry` for new work; re-approval required before core changes

- 2026-12-16 v1 — 按用户确认整理帮助入口及命令帮助设计。
- 2026-12-16 v1 — 实现帮助路由、命令参数说明并完成专项及完整测试；包验证完成。

## Follow-ups

- 无。

## Version History

- v1 — 计划中。

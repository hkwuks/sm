# Plan — sm 命令式入口与帮助
> Task version: v2
> Status: completed

No spec required — 以现有 CLI 结构实现命令入口，保留写入和数据契约；行为及测试边界在 PRD 中明确。

## Reference Pointers

- `src/skillmgr.mts`：主入口、缺参分支、菜单、终端确认与冲突选择。
- `src/skillmgr.test.mts`：已有菜单、冲突与真实 CLI 测试。
- `README.md`、`README.zh-CN.md`、`skills/sm/SKILL.md`：同步用户文档。
- `CONTRIBUTING.md`、`CODE_STYLE.md`、`package.json`：仓库规则与检查。

## Related Tasks

- TF-20261216-957085：用户对原帮助入口任务的方向修正；重开前 v1 基线从原工作区真实记录转存并验证为当前 HEAD 祖先。

## Skills / Tools Used

- [PRD] Declared `agent-skills:api-and-interface-design` — 定义新的可观察 CLI 契约并保留操作安全边界。
- [Plan] Declared `agent-skills:planning-and-task-breakdown` — 分离入口行为、冲突处理与文档验证步骤。
- [Test] Declared `agent-skills:test-driven-development` — 先以实际进程重现差异，再验证入口、错误和确认保护。

## Capability Contributions

- [PRD] `agent-skills:api-and-interface-design` | prd.md#Requirements | 明确默认展示、缺参错误、冲突输出和既有确认契约。
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Steps | 将 CLI 路由、菜单移除及安全回归安排为有依赖的步骤。
- [Test] `agent-skills:test-driven-development` | plan.md#Steps | 先建立命令式行为的失败测试，再测试安全和文档一致性。

## Version Inheritance

- Replaced scope: v1 保留数字菜单，用户纠正后改为分组命令帮助并移除所有数字选择菜单；保留命令帮助、别名、结构化 choices 和写入保护。
- prd.md:5 | revised | prd.md#Goal | 用户纠正默认显示并要求移除菜单。
- prd.md:13 | revised | prd.md#Current Behavior | 用户纠正默认显示并要求移除菜单。
- prd.md:15 | revised | prd.md#Current Behavior | 用户纠正默认显示并要求移除菜单。
- prd.md:16 | revised | prd.md#Current Behavior | 用户纠正默认显示并要求移除菜单。
- prd.md:18 | revised | prd.md#Requirements | 用户纠正默认显示并要求移除菜单。
- prd.md:20 | revised | prd.md#Requirements | 用户纠正默认显示并要求移除菜单。
- prd.md:21 | retained | prd.md#Requirements
- prd.md:22 | retained | prd.md#Requirements
- prd.md:23 | retained | prd.md#Requirements
- prd.md:24 | retained | prd.md#Requirements
- prd.md:25 | retained | prd.md#Requirements
- prd.md:27 | revised | prd.md#Acceptance Criteria | 用户纠正默认显示并要求移除菜单。
- prd.md:29 | revised | prd.md#Acceptance Criteria | 用户纠正默认显示并要求移除菜单。
- prd.md:30 | retained | prd.md#Acceptance Criteria
- prd.md:31 | retained | prd.md#Acceptance Criteria
- prd.md:32 | retained | prd.md#Acceptance Criteria
- prd.md:39 | revised | prd.md#In Scope | 用户纠正默认显示并要求移除菜单。
- prd.md:41 | revised | prd.md#In Scope | 用户纠正默认显示并要求移除菜单。
- prd.md:43 | revised | prd.md#Out of Scope | 用户纠正默认显示并要求移除菜单。
- prd.md:45 | revised | prd.md#Out of Scope | 用户纠正默认显示并要求移除菜单。
- prd.md:47 | retained | prd.md#Risks / Deferred Items
- prd.md:49 | retained | prd.md#Risks / Deferred Items
- plan.md:54 | revised | plan.md#Steps | v1 已完成的帮助测试仍是基线，菜单和冲突交互改变后必须重跑。
- plan.md:60 | revised | plan.md#Steps | v1 已完成的帮助测试仍是基线，菜单和冲突交互改变后必须重跑。
- plan.md:61 | revised | plan.md#Steps | v1 已完成的帮助测试仍是基线，菜单和冲突交互改变后必须重跑。
- plan.md:62 | revised | plan.md#Steps | v1 已完成的帮助测试仍是基线，菜单和冲突交互改变后必须重跑。
- plan.md:67 | revised | plan.md#Steps | v1 已完成的帮助测试仍是基线，菜单和冲突交互改变后必须重跑。
- plan.md:73 | revised | plan.md#Steps | v1 已完成的帮助测试仍是基线，菜单和冲突交互改变后必须重跑。
- plan.md:74 | revised | plan.md#Steps | v1 已完成的帮助测试仍是基线，菜单和冲突交互改变后必须重跑。
- plan.md:75 | revised | plan.md#Steps | v1 已完成的帮助测试仍是基线，菜单和冲突交互改变后必须重跑。

## Preconditions

- 工作区已附加，原 v1 基线从原工作区原样转存并验证；临时文件放在工作区内。
- 前期 v1 完整验证见 old/v1/plan.md；涉及改动后全部相关验证必须重新运行。

## Plan Review

- Verdict: sound
- Coverage: Step 1 覆盖 PRD 验收 1–3；Step 2 覆盖验收 4。
- Verifiability: 实际无终端进程和真实终端核查帮助，隔离目录验证无副作用；以回归测试核验冲突及确认。
- Layer ownership: 仅删除数字菜单及相关契约，保留并验证底层预览、确认、备份、JSON choices；菜单测试按已改变的需求替换。

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-16 21:38 +0800
- Approved version: v2
- Approved scope: PRD / Plan

## Steps

v1 的命令帮助能力和安全测试保留；菜单、冲突处理与默认入口发生变化，原证据见 old/v1/plan.md，必须重新测试。先写行为测试，再改路由和冲突输出，最后同步文档与验证。

### Step 1 — 命令式入口与冲突处理

- Goal: sm 显示分类帮助；缺参明确失败；移除数字选择菜单而保留写入确认。
- Dependencies: 用户批准 v2。
- Files: `src/skillmgr.mts`、`src/skillmgr.test.mts`。
- Implementation checklist:
  - [x] 以 CLI 测试先复现无参数帮助、缺参错误及无数字选择；验证未初始化、别名和 JSON 行为。
  - [x] 移除菜单和对应死代码，按现有能力输出分类帮助；将终端冲突改成明确命令提示。
  - [x] 替换原菜单测试并保留或改写等效冲突、备份、预览、确认和 JSON 安全回归测试。
- Acceptance: PRD 验收 1–3 通过，无需初始化即可查看用法，写入保护未弱化。
- Verification: 测试先失败后通过，真实 TTY 和无 TTY 均核对无等待；运行涉及冲突及确认的回归测试。
- Rollback: 仅撤销本步骤代码及测试。
- Status: done

### Step 2 — 同步文档与验证

- Goal: 两份 README 和项目 skill 反映命令式交互；完成项目检查。
- Dependencies: Step 1。
- Files: `README.md`、`README.zh-CN.md`、`skills/sm/SKILL.md`、相关参考文件及任务记录。
- Implementation checklist:
  - [x] 移除菜单说明，给出直接检查、更新和处理冲突的命令示例。
  - [x] 运行 typecheck、完整测试、包验证和信息性安全审计，记录跳过项及环境限制。
- Acceptance: PRD 验收 4 通过，文档与实际输出一致。
- Verification: 检查两语言和 skill、项目检查和最终 diff。
- Rollback: 撤销本步骤文档改动。
- Status: done

## Checkpoints

- Step 1 完成并通过针对性测试后，执行完整检查。

## Verification / Review

- 2026-12-16 Step 2: 双语文档、skill、完整测试、npm 与本机 pnpm 包验证完成；原命令限制已记录。

- 2026-12-16 Step 1: 真实终端及非终端入口、缺参、冲突提示、命令转义和确认保护测试通过。

- v1 的原计划和验证保留在 old/v1/plan.md。
- v2 新测试先因默认菜单和冲突数字提示失败，修改后命令入口、别名、缺参、JSON、无状态、显式冲突命令与确认保护的 8 项专项测试通过。
- Windows PowerShell 对带空格和单引号的建议命令实测可正确解析；真实 TTY 中 sm 输出分组命令后立即退出，sm up 缺参显示用法并返回 1。
- npm test：132 项，125 通过、7 项因可选包管理器夹具或 Windows 符号链接权限跳过、0 失败；完整测试启动后仅收紧 PowerShell 命令参数转义，最终代码已重建并重跑全部专项测试。
- npm ci、npm run build、npm run typecheck、skill-creator 验证和 git diff --check 通过；npm audit --audit-level=high 报告 0 个漏洞。
- npm run verify:package 的 npm 部分通过；pnpm 引导重复下载被停止，原命令返回非零。对最终包另用本机 pnpm 12.16.1 运行原验证逻辑的全部 pnpm 断言，结果通过；临时副本只替换启动方式和验证管理器，未改变断言。
- 改动归属：移除原菜单、子菜单和冲突数字选择；以 CLI 行为测试替换不再适用的菜单测试，保留并验证显式预览、终端确认、备份、JSON choices 和回滚保护。

## Change Log

- 2026-12-16 v2 — 用户纠正默认界面含义，重新设计命令式入口并移除数字菜单。
- 2026-12-16 v2 — 完成命令式入口、安全回归、文档同步和包验证；收紧建议命令的 PowerShell 参数转义。

## Follow-ups

- 无。

## Version History

- v1 — 已发布的帮助入口实现，保留了菜单。
- v2 — 根据用户纠正改为命令式入口，等待批准。

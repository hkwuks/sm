# Plan — CLI 帮助与实际参数一致
> Task version: v1
> Status: completed

No spec required — 单个 CLI 帮助输出及其测试，接口与行为由现有源码定义。

## Reference Pointers

- `src/skillmgr.mts`：`cliOptions`、`mutation`、`main` 和 `usage`。
- `src/skillmgr.test.mts`：现有 CLI 测试约定。
- `CONTRIBUTING.md`、`CODE_STYLE.md`、`package.json`：开发、测试及代码规范。

## Related Tasks

- TF-20261216-9a6488；先前 README/skill 提交位于独立 docs 分支，本修复不依赖其合入。

## Skills / Tools Used

- [PRD] Declared `agent-skills:debugging-and-error-recovery` — 通过重现、定位和根因分析形成缺陷要求。
- [Plan] Declared `agent-skills:planning-and-task-breakdown` — 将核对、回归测试和验证组织成有依赖的步骤。
- [Test] Declared `agent-skills:test-driven-development` — 以先失败再通过的用户可观察输出测试保护缺陷。

## Capability Contributions

- [PRD] `agent-skills:debugging-and-error-recovery` | prd.md#Diagnosis | 记录已复现的遗漏及帮助与解析器分别维护的根因。
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Steps | 按先核对及失败测试、后修复和验证排序并规定检查点。
- [Test] `agent-skills:test-driven-development` | plan.md#Steps | 先通过真实帮助输出复现遗漏，再核实修复和完整项目检查。

## Preconditions

- 仓库规则已读取；工作区及分支已由 TaskFlow 创建并附加。
- 不涉及 PR、发布或远程写入。临时测试目录放在本项目内，完成后清理。

## Plan Review

- Verdict: sound
- Coverage: Step 1 覆盖验收 1、2；Step 2 覆盖验收 3。
- Verifiability: Step 1 比对解析分支并运行先失败后通过的帮助测试；Step 2 运行项目规定检查并记录结果。
- Layer ownership: 只修改用户看到的帮助文本和缺陷测试，不改解析器或测试依赖来掩盖行为差异。

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-16 17:42 +0800
- Approved version: v1
- Approved scope: PRD / Plan

## Steps

先对照解析器编写失败回归测试，再修复帮助并进行项目验证。

### Step 1 — 核对并修复帮助

- Goal: 按解析逻辑补齐帮助，且用失败先行的测试防止实际遗漏复发。
- Dependencies: 用户批准 v1 计划。
- Files: `src/skillmgr.mts`、`src/skillmgr.test.mts`。
- Implementation checklist:
  - [x] 对照所有命令、参数和别名，写针对帮助输出的失败回归测试。
  - [x] 保持帮助风格，修正文案并运行相关测试。
- Acceptance: 命令与参数文案匹配实际接口，测试覆盖已复现的问题和帮助入口。
- Verification: 先运行相关测试确认当前帮助失败；修改后运行相同测试确认通过，并检查完整帮助输出。
- Rollback: 撤销本步骤改动的帮助与测试，不触碰现有工作。
- Status: done

### Step 2 — 项目验证与审查

- Goal: 根据项目规则验证修改和审查其范围。
- Dependencies: Step 1。
- Files: TaskFlow 计划和验证记录。
- Implementation checklist:
  - [x] 运行构建、类型检查、全部测试、包验证及非阻断安全审计；记录命令和结果。
  - [x] 审查 diff、命令覆盖和无关改动，记录已知限制。
- Acceptance: 项目规定的阻断检查通过，审计结果和环境问题得到准确报告。
- Verification: 检查各命令退出状态及输出，逐项对应 PRD 验收。
- Rollback: 保留任务记录和失败证据，不修改无关文件。
- Status: done

## Checkpoints

- Step 1 结束后确认失败测试转为通过，再进行完整检查。

## Verification / Review

- 2026-12-16 Step 1: 边界增强后的回归测试重新构建并通过。

- 2026-12-16 Step 2: 完整测试、构建、类型检查、npm 和 pnpm 包验证及审计完成；7 项环境相关测试跳过。

- 2026-12-16 Step 1: 帮助测试先失败后通过，覆盖所有公开命令和关键参数。

- 回归测试先于修复失败：adopt 帮助缺少 --cli；修复后针对全部命令与关键参数的帮助测试通过。
- npm test：131 项，124 通过，7 项因缺少隔离包管理器夹具或 Windows 文件符号链接权限而跳过，0 失败。完整测试之后只扩展了帮助测试的命令覆盖；重新构建并单独运行扩展测试通过；随后强化参数名称边界，重新构建及单独测试再次通过。
- npm run build、npm run typecheck、npm run verify:package：通过；包验证覆盖 npm 和 pnpm 安装。
- npm audit --audit-level=high：0 vulnerabilities。
- git diff --check：通过；实际执行编译后的 --help 并对照解析器。
- 修改归属：src/skillmgr.mts 仅改帮助输出；src/skillmgr.test.mts 增加 CLI 用户可见输出的回归检查，没有修改夹具或既有断言。

## Change Log

- 2026-12-16 v1 — 根据用户选择制定帮助范围、展示形式与测试策略。
- 2026-12-16 v1 — 完成帮助修复、失败先行测试及项目检查。
- 2026-12-16 v1 — 审查时强化参数断言的名称边界，防止 --cli-version 掩盖 --cli 缺失。

## Follow-ups

- 无。

## Version History

- v1 — 计划中。

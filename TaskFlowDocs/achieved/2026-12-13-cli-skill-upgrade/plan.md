# Plan — 为 sm 增加 npm 和 pnpm 管理的 CLI 与 skill 联动升级
> Task version: v1
> Status: completed

## Spec Pointers

- `prd.md`、`spec.md`

## Reference Pointers

- `TaskFlowDocs/repository-docs/index.md`、`CONTRIBUTING.md`、`CODE_STYLE.md`
- `src/skillmgr.mts` 的 CLI 绑定、批量事务、共享组和审批摘要
- npm 的 folders、bin 声明文档和 pnpm 的 list、bin 文档，按 `prd.md` 记录

## Related Tasks

- TF-20261213-1e588e 提供尚在本地验收的直接命令与批次事务，工作基线 562f879。
- TF-20261212-c81248 负责后续实际默认目录迁移。

## Skills / Tools Used

- [PRD] Declared `spec-driven-development` 整理映射、全局范围、审批和失败状态。
- [Spec] Declared `source-driven-development` 用 npm/pnpm 官方文档和只读实际结果确定归属与版本验证。
- [Plan] Declared `planning-and-task-breakdown` 按包归属、事务、交付验收安排依赖。
- [Test] Declared `test-driven-development` 先用隔离的两种包管理器复现边界与失败，再补实现。

## Capability Contributions

- [PRD] `spec-driven-development` | prd.md#Acceptance Criteria | 将版本与路径归属、无批准和中途失败变成可核对结果。
- [Spec] `source-driven-development` | spec.md#Interfaces, Data Flow, and Contracts | 将 npm/pnpm 的 bin 路径、安装结构和元数据映射到实际包所有权。
- [Plan] `planning-and-task-breakdown` | plan.md#Step 1 — 验证身份和来源 | 先解决只读归属与映射再接入协议。
- [Test] `test-driven-development` | plan.md#Step 3 — 成品和 Windows 验收 | 明确临时全局环境、部分失败和成品验证。

## Preconditions

- 按上游声明或手工登记、全局安装、同一审批内尝试恢复旧版本审核 v1。
- 确认任务计划后开始代码。依赖的直接命令改造须先进入 main，再独立审查本任务成果。

## Plan Review

- Verdict: sound
- Coverage: 步骤 1 验证映射和包归属，步骤 2 验证写入、共享保护和恢复，步骤 3 验证实际安装包、终端与宿主行为。
- Verifiability: 两个包管理器使用隔离全局目录；夹具检查拒绝前后文件和包版本、回退与失败报告。
- Layer ownership: 包管理适配确认包状态，skill 事务管理清单和文件，CLI 与宿主负责预览和审批。

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-13 12:27 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

### Step 1 — 验证身份和来源

- Goal: 按用户选择实现确切版本映射，分别核对 npm 和 pnpm 的包和 bin。
- Dependencies: map-cli 的明确来源和版本数据模型。
- Files: CLI 包归属模块、src/types.mts、隔离测试。
- Implementation checklist:
  - [x] 按上游声明或显式命令登记并验证映射。
  - [x] 验证 Windows npm/pnpm 全局已安装包身份、目标版本、包内 bin 与当前命令路径。
- Acceptance: 匹配只指向一个真实可执行安装；不确定时停止联动。
- Verification: 隔离 npm、pnpm 安装及错包、重名、错路径夹具。
- Rollback: 保留现有只读 CLI 版本与 skill 更新路径。
- Status: done

### Step 2 — 接入同一个审批

- Goal: 显式联动并验证完成后的状态。
- Dependencies: Step 1、直接命令批量事务和已确认的失败策略。
- Files: src/skillmgr.mts、包管理适配和 CLI 测试。
- Implementation checklist:
  - [x] 普通更新展示候选，显式联动一次预览所有影响、准确包管理器动作和回退，并绑定摘要。
  - [x] 按已验证的包版本和 skill 事务提交，保留兼容外部引用并报告不兼容绑定。
  - [x] 遇到部分失败时按批准策略恢复，结构化报告 CLI 及 skill 的实际状态。
- Acceptance: 真实联动和拒绝夹具通过，普通更新提示可用映射。
- Verification: Node/TypeScript、Windows 夹具、隔离 npm/pnpm 成品。
- Rollback: 按用户确认的 CLI 失败策略执行，skill 事务独立核对。
- Status: done

### Step 3 — 成品和 Windows 验收

- Goal: 让 npm、pnpm、终端和 Agent 的实际安装和更新行为可复验。
- Dependencies: Step 1 和 Step 2。
- Files: `src/packaging.mts`、双语 README、项目 `skills/sm/SKILL.md`。
- Implementation checklist:
  - [x] 在两个隔离全局环境，覆盖包和 bin 同名/不同名、版本匹配与不匹配以及未批准场景。
  - [x] 在可控 CLI 和 skill 来源验证回退成功、回退失败、错摘要和单批应用。
  - [x] 更新项目 skill、双语说明及实际安装包验收。
- Acceptance: 资格判定透明；预览和终端/宿主写入在最终安装包中复验。
- Verification: npm ci、npm run typecheck、npm test、npm run verify:package、Windows Codex 自动审查/终端夹具、git diff --check。
- Rollback: 恢复本步文档与测试改动。实际用户的全局包和 Agent 配置保持在任务范围外。
- Status: done

## Verification / Review

- 2026-12-13 Step 3: 62 项测试、两个成品安装包、Windows 终端与 Codex 自动审查通过。

- 2026-12-13 Step 2: 真实 npm/pnpm 升级与回退、实际命令、摘要保护及共享引用通过。

- 2026-12-13 Step 1: 全局包归属、已装 bin、元数据和上游/人工映射通过。

- 规划阶段已核对本机的 pnpm 查询、npm/pnpm 文档和现有 CLI 绑定模型。
- 在本机分别运行 npm 和 pnpm 的只读 view 查询，确切的 @hkwuks/sm 0.0.3 均返回包名、版本、bin 和完整性字段。注册表的 bin 入口去掉了 package.json 里的前导 ./，适配器正规化路径后再比较。

- 在 Windows 测试进程中设置并检查隔离的 npm prefix，以及 pnpm 全局包目录和全局 bin。临时注册表分别提供 1.0.0 和 2.0.0，可执行命令与包名不同，包归属与实际版本检查通过。
- 两个包管理器都执行了真实 1.0.0 到 2.0.0 的升级。注入 skill 清单写入后的报错后，核对真实 CLI 已恢复 1.0.0，skill 文件、清单和共享引用恢复。随后再升级成功。
- 用本地 Git 标签和隔离 pnpm 注册表执行真正的 sm 子命令。map-cli 登记、普通 update 提示、错误摘要拒绝与经过 Codex 自动审查的正确摘要应用均通过，两条共享引用指向原有可读路径。
- Windows 伪终端用临时 Git 与临时包注册表测试，一次 no 保留原 CLI 和两条原绑定，一次 yes 完成 CLI 与两个共享引用的升级。测试目录已清理。
- npm ci、npm run typecheck、npm test（62 通过）、npm run verify:package（npm 和 pnpm 真包）、npm audit --audit-level=high（零项发现）、git diff --check 通过。留待目标机 WSL 验收。

## Change Log

- 2026-12-13 基于原 Todo 建立工作树，并按推荐边界写明直接命令、全局归属与补偿范围，提交审阅。

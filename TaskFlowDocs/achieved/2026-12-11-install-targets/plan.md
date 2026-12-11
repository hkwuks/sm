# Plan — 安装目标
> Task version: v2
> Status: completed

## Spec Pointers
- spec.md

## Reference Pointers
- TaskFlowDocs/repository-docs/index.md：无仓库规则文件，README 用于设计与使用说明。
- https://github.com/vercel-labs/skills/blob/main/docs/agents.md

## Related Tasks
- 从用户已有工具初始版本延续。TF-20261211-637871 单独跟踪 sm skill 指令改进，两项一起交付。

## Skills / Tools Used
- [PRD] Unaided — no capability applied to this phase; considered: requirements elicitation
- [Spec] Unaided — no capability applied to this phase; considered: architecture and design
- [Plan] Declared `agent-skills:planning-and-task-breakdown` — 基于依赖顺序拆分可读目录、隔离验证与真实迁移；此前遗漏，现补用并纠正。
- [Test] Unaided — no capability applied to this phase; considered: testing strategy

## Preconditions
- 用户选择仓库 sm、目录两种都支持、默认共享可选独立。
- 用户旧数据与备份均未上传。

## Plan Review
- Verdict: sound
- Coverage: AC1 步骤1和4；AC2 至 AC4 步骤2、4、5；AC5 步骤6、7。
- Verifiability: 隔离测试目标路径、可读共享目录、同名冲突、共享传播和故障恢复；打包后在隔离目录验证；真实迁移前后核对备份、链接及内容。
- Layer ownership: 共享位置由 CLI 状态与文件系统共同约束；测试检查可观察行为和故障恢复，不修改既有断言绕过。

## Approval
- Status: approved
- Approved by: user
- Approved at: 2026-12-11 23:46 +0800
- Approved version: v2
- Approved scope: PRD / Spec / Plan

## Steps

### Step 1 — 配置安装目录
- Goal: 自定义路径与 Vercel 默认项目/全局目录。
- Dependencies: 基础 CLI 和官方 API。
- Files: skillmgr.mjs、测试。
- Implementation checklist:
  - [x] 提供配置与读取，并显示最终目录和重叠。
  - [x] 测试自定义、默认及真实路径重叠。
- Acceptance: AC1。
- Verification: Node 自动测试与模拟 junction。
- Rollback: 回到初始提交。
- Status: done

### Step 2 — 共享和独立安装
- Goal: 共享链接为默认，独立副本可选。
- Dependencies: Step 1。
- Files: skillmgr.mjs、测试。
- Implementation checklist:
  - [x] 实现来源一致性、关联记录和事务式更新。
  - [x] 测试共享引用、独立版本、未知内容、本地更改和失败恢复。
- Acceptance: AC2–AC4。
- Verification: 隔离数据真实文件树集成测试。
- Rollback: 不改已安装程序和真实 skill。
- Status: done

### Step 3 — 文档和交付
- Goal: 更新文档、完整验证和私有仓库交付。
- Dependencies: Step 2。
- Files: README、测试、代码。
- Implementation checklist:
  - [x] 执行 Windows 测试、真实目录只读对比和备份校验。
  - [x] 审核提交文件并发布到私有仓库开发分支。
- Acceptance: AC5，且 AC1–AC4 不回退。
- Verification: npm test、隔离实测和 git diff 检查。
- Rollback: 保留初始 main 和用户备份。
- Status: done

### Step 4 — 可读共享存储
- Goal: 可发现的目录名称与稳定、冲突安全的共享组映射。
- Dependencies: 当前版本计划经用户批准。
- Files: src/skillmgr.mts、src/types.mts、src/skillmgr.test.mts。
- Implementation checklist:
  - [x] 使用 skill 名称和必要的数字后缀分配目录；不同来源、ref、CLI 绑定各自保有独立共享内容。
  - [x] 持久化目录映射并校验 Windows 大小写、保留名称、路径边界、已有目录和并发冲突；绝不接管未知内容。
  - [x] 验证同组多 Agent 共享、不同组不串用、更新及保存失败回滚。
- Acceptance: AC2 至 AC4。
- Verification: 在隔离文件树执行新安装、冲突、篡改、失败回滚和共享传播测试；无真实 Agent 数据参与。
- Rollback: 回退代码与测试，不碰真实用户数据。
- Status: done

### Step 5 — 验证 Agent 目标与独立模式
- Goal: 保持每个 Agent 的自定义和默认路径、独立副本及重叠保护。
- Dependencies: Step 4。
- Files: src/targets.test.mts、src/skillmgr.test.mts，以及必要的目标路径实现。
- Implementation checklist:
  - [x] 用不同自定义路径及默认路径验证共享安装和独立副本。
  - [x] 验证同一物理目录、junction、外部管理文件与本地修改的保护；报告已知引用不代表所有外部引用。
- Acceptance: AC1、AC3、AC4。
- Verification: Windows 隔离文件系统集成测试以及现有测试、类型检查。
- Rollback: 回退变更，保留现有测试和用户数据。
- Status: done

### Step 6 — 包与文档交付检查
- Goal: 确认新版包和英文、中文说明一致且可用。
- Dependencies: Steps 4 和 5；skill 文档任务可独立推进，最终合并前协调。
- Files: README.md、README.zh-CN.md、必要的测试。
- Implementation checklist:
  - [x] 解释可读目录、同名冲突、共享影响及指定 Agent 目录；同步两种语言。
  - [x] 构建、类型检查、运行测试，打包并在隔离环境使用真实 CLI 安装、预览和更新。
  - [x] 单独运行并报告仓库要求的信息性安全审计，不掩盖结果。
- Acceptance: AC1 至 AC5 中的程序和包验证。
- Verification: npm run typecheck、npm test、npm pack --dry-run、npm audit；隔离包安装的端到端结果。
- Rollback: 不覆盖已安装的全局 CLI。
- Status: done

### Step 7 — 备份、迁移并验证真实 sm skill
- Goal: 将用户现有唯一登记的 sm 共享项迁移或重装到可读目录，并保持 Codex 可读取。
- Dependencies: Step 6 通过；已确认当前 manifest、已登记目标、真实文件与用户上次安装时一致；用户允许迁移。
- Files: 当前 sm 管理状态、已登记 sm 共享内容和 Codex 的 sm 链接；持久备份放在项目工作树内明确标注的备份目录，绝不提交。
- Implementation checklist:
  - [x] 记录当前 CLI 安装来源、manifest、源内容快照与 junction 目标；备份这些数据并校验哈希。检查已配置目标中的相关引用；若状态与预期不同、存在未知引用或本地修改，停止并报告。
  - [x] 在隔离环境演练全流程及故障恢复；确认新版 CLI 可用且迁移窗口内不会由旧版 CLI 写入旧状态。
  - [x] 按用户选择重装或迁移当前唯一登记项，切换到新版 CLI；验证 Codex 链接、内容与 sm check；成功后保留备份供恢复。
  - [x] 任一步失败或验证不通过，恢复原 manifest、原共享目录与原链接，并确认旧 CLI 可读取；保留恢复证据。
- Acceptance: AC5。
- Verification: 备份哈希、链接目标、安装包来源与版本、sm list 和 sm check；不以改写预期作为通过条件。
- Rollback: 从已验证的备份恢复原状态和链接，并恢复此前 CLI 安装来源；无法安全恢复则停止并报告。
- Status: done
## Checkpoints
- Step 4 后验证共享组隔离和故障恢复；Step 6 后验证包和两种目录模式；Step 7 前检查真实数据和可恢复备份。
- v1 历史检查点：已创建并验证仓库；初始 main 仅包含程序。

## Verification / Review
- v2: `npm run typecheck` 通过；`npm test` 32 项通过，覆盖不同来源和 ref、目录冲突、共享传播、篡改与回滚。
- v2: npm 包在隔离目录安装；两个自定义 Agent 目标指向同一 `store/sm`，`check` 显示两者；旧状态迁移和模拟失败恢复均经隔离演练。
- v2: 实际旧版 CLI、manifest、skill 和 junction 目标已备份并校验；全局 pnpm 安装本地开发包，现有 sm 项目迁移至可读 `store/sm`，旧哈希目录在校验后清理，`sm check` 一致。
- v2: 首次重命名旧目录被 Windows 拒绝，保留备份后恢复新链接；通过校验精确目录内容并删除旧副本完成清理。旧清单暂留为隐藏恢复副本。
- v2: `npm pack --dry-run` 通过；`npm audit --audit-level=high` 仍报告已单独跟踪的 skills/tar 两项高危依赖问题，审计为信息性。
- v2: 全局 CLI 当前来自本地构建包、版本号仍为 0.0.1，尚非 npm 发布版本；改进后的 skill 需仓库变更合并后才可从默认分支更新。
- 代码已推送私有仓库 feature/install-targets；草稿 PR：https://github.com/hkwuks/sm/pull/1。
- Node 测试 26 项通过：自定义与默认路径、Windows junction、物理路径重合、嵌套拒绝、复制与共享传播、版本约束、本地修改、链接篡改、保存失败回滚和 Vercel 锁文件保护。
- Windows 隔离 npm 包安装成功；项目默认路径与自定义目录指向同一共享文件，完整交互确认流程通过；相同物理路径的其他 Agent 会得到提示。
- 原 LLMConfig skills 与备份比较 changed=0、new=0；未修改原安装的 sk。
- git diff --check 通过；包文件清单仅含程序和说明；未包含用户 skill、配置和凭据。
- 限制：未做断电或操作系统崩溃恢复测试；Vercel 与 sm 锁文件不同步；不能发现未登记的全部外部引用。
- 代码自审覆盖路径边界、链接目标、失败回滚和两类锁文件；功能落在现有 CLI 与两个小模块，后续如扩展应继续拆分大型 CLI 文件。

## Change Log
- 2026-12-11 reopen — retrieved achieved task `2026-12-11-install-targets` for new work; re-approval required before core changes
- v2: 用户要求共享目录可读，并授权备份后迁移或重装目前的旧共享项。
- v1: 实现目录配置、共享和独立模式；26 项测试及隔离打包验证通过。
- v1: 用户确认默认共享、可选独立及两种目录配置。

## Follow-ups
- 与 Vercel 锁文件双向同步不包含在当前目标。

## Version History
- v1 — planning.

## Version Inheritance
- prd.md:5 | retained | prd.md#Goal
- prd.md:14 | retained | prd.md#Requirements
- prd.md:15 | retained | prd.md#Requirements
- prd.md:16 | revised | prd.md#Requirements | 增加可读目录及冲突后缀。
- prd.md:17 | retained | prd.md#Requirements
- prd.md:18 | retained | prd.md#Requirements
- prd.md:19 | retained | prd.md#Requirements
- prd.md:21 | retained | prd.md#Acceptance Criteria
- prd.md:22 | retained | prd.md#Acceptance Criteria
- prd.md:23 | revised | prd.md#Acceptance Criteria | 验证可读目录及同名隔离。
- prd.md:24 | revised | prd.md#Acceptance Criteria | 明确仅能列出已登记引用。
- prd.md:25 | retained | prd.md#Acceptance Criteria
- prd.md:26 | revised | prd.md#Acceptance Criteria | 仓库已公开，验证并迁移当前共享项。
- prd.md:33 | revised | prd.md#In Scope | 授权备份并迁移当前 sm。
- prd.md:36 | revised | prd.md#Out of Scope | 不迁移其他 skill。
- prd.md:39 | retained | prd.md#Risks / Deferred Items
- spec.md:4 | retained | spec.md#Objective and Success Criteria
- spec.md:7 | retained | spec.md#Architecture Boundaries and Responsibilities
- spec.md:10 | retained | spec.md#Project Structure / Affected Files
- spec.md:13 | revised | spec.md#Interfaces, Data Flow, and Contracts | 加入可读目录映射。
- spec.md:16 | revised | spec.md#Invariants and Compatibility | 备份后迁移，不加旧格式兼容代码。
- spec.md:19 | retained | spec.md#Validation and Error Semantics
- spec.md:22 | retained | spec.md#Code and Test Constraints
- spec.md:25 | revised | spec.md#Design Decisions and Alternatives | 可读目录代替哈希目录。
- plan.md:40 | retained | plan.md#Step 1 — 配置安装目录
- plan.md:45 | retained | plan.md#Step 1 — 配置安装目录
- plan.md:46 | retained | plan.md#Step 1 — 配置安装目录
- plan.md:47 | retained | plan.md#Step 1 — 配置安装目录
- plan.md:52 | retained | plan.md#Step 2 — 共享和独立安装
- plan.md:57 | retained | plan.md#Step 2 — 共享和独立安装
- plan.md:58 | retained | plan.md#Step 2 — 共享和独立安装
- plan.md:59 | retained | plan.md#Step 2 — 共享和独立安装
- plan.md:64 | retained | plan.md#Step 3 — 文档和交付
- plan.md:69 | retained | plan.md#Step 3 — 文档和交付
- plan.md:70 | retained | plan.md#Step 3 — 文档和交付
- plan.md:71 | retained | plan.md#Step 3 — 文档和交付

## Capability Contributions
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Step 7 — 备份、迁移并验证真实 sm skill | 拆分依赖、隔离验证、停止条件与回滚。

## PR Review
- PR: https://github.com/hkwuks/sm/pull/6 (draft; base main, head feature/install-targets).
- Template: `.github/pull_request_template.md`; problem/change maps to readable shared paths and skill guidance; verification maps to typecheck, 32 tests, pack, isolated installation and rollback rehearsal; limitations map to legacy migration, external references and informational audit.
- Public diff reviewed for local backups, credentials and personal paths; `.backups/` is not staged. CI must pass before merge.
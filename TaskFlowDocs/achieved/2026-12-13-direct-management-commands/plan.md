# Plan — 将 sm 其余管理命令统一为面向 Agent 的直接调用
> Task version: v1
> Status: completed

## Spec Pointers

- `prd.md`、`spec.md`

## Reference Pointers

- `TaskFlowDocs/repository-docs/index.md`、`CONTRIBUTING.md`、`CODE_STYLE.md`、双语 README
- `src/skillmgr.mts` 中的直接命令、目标校验和现有事务；`src/packaging.mts` 的隔离安装检查

## Related Tasks

- 已完成的 TF-20261212-2f5f6f 提供现有 adopt/share 协议。
- TF-20261212-c81248 负责真实配置迁移；TF-20261212-12cdb1 负责 CLI 与 skill 联动升级。

## Skills / Tools Used

- [PRD] Declared `spec-driven-development` 以用户确认的三个选择划清范围并建立 AC1–AC6。
- [Spec] Declared `api-and-interface-design` 用同一入口、单个 JSON 结果及批次事务约束公开边界。
- [Plan] Declared `planning-and-task-breakdown` 先打通命令协议，再按来源和文件事务编排验收。

- [Test] Declared `test-driven-development` 先为每条公开路径和受控失败写回归测试，再实现相应行为。

## Capability Contributions

- [PRD] `spec-driven-development` | prd.md#Acceptance Criteria | 把三个用户决定和安全约束编成可观察的验收标准。
- [Spec] `api-and-interface-design` | spec.md#Interfaces, Data Flow, and Contracts | 用直接参数、共享影响和结构化状态描述调用边界。
- [Plan] `planning-and-task-breakdown` | plan.md#Step 1 — 统一直接命令和确认协议 | 依次划分命令协议、文件事务和成品验收。
- [Test] `test-driven-development` | plan.md#Step 3 — 成品、文档和 Windows 宿主验收 | 每步先验证公开入口的原状态，再覆盖明确批准、拒绝与失败回滚。

## Repository Rule Intake

- `CONTRIBUTING.md` 要求在工作树开发，用 PR 审查，验证 Node.js、TypeScript、测试和隔离安装包。
- `CODE_STYLE.md` 要求严格 TypeScript、清晰控制流和可诊断失败。
- 用户原话确认移除旧入口，一步初装及显式多 Agent 批次。当前开发暂缓发布。

## Preconditions

- 本地独立功能分支 `feature/direct-management-commands`，基线 `173137f`。
- 审批准确关联本版本的 PRD、Spec 和 Plan。测试仅使用隔离目录，Windows 通过后独立记录 WSL 验收。

## Plan Review

- Verdict: sound
- Coverage: 步骤 1 覆盖 AC1；步骤 2 覆盖 AC2–AC4；步骤 3 覆盖 AC5–AC6，并回查 AC1–AC4 成品行为。
- Verifiability: 每步有确定命令或状态前后断言；批次共用一个预览摘要、有失败回滚测例，宿主结果和模拟分开记录。
- Layer ownership: 宿主决定实际命令授权，CLI 管理参数、摘要和展示，事务层保证检查、提交和恢复。

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-13 00:36 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

### Step 1 — 统一直接命令和确认协议

- Goal: 七个管理动作接入 adopt/share 使用的直接入口。
- Dependencies: 已合并的直接预览和执行协议。
- Files: `src/skillmgr.mts`、`src/skillmgr.test.mts`
- Implementation checklist:
  - [x] 复用解析、摘要确认和结构化结果。移除 plan 入口。
  - [x] 统一管理命令预览，保留普通终端显式应用，清理共享内容使用独立命令。
- Acceptance: AC1；直接调用能预览，显式终端确认和正确摘要可分别执行，缺少或错误摘要拒绝持久写入。
- Verification: 参数和退出码测试、旧入口拒绝、初始化与目标配置、独立清理的测试。
- Rollback: 恢复上一提交中的 CLI 分发和确认路径。
- Status: done

### Step 2 — 首次安装与多 Agent 事务

- Goal: 登记加安装、更新、删除实现一批预览、审批和提交。
- Dependencies: Step 1；既有来源验证、目标/共享引用验证、写锁和持久化工具。
- Files: `src/skillmgr.mts`、事务代码、`src/types.mts`、`src/skillmgr.test.mts`
- Implementation checklist:
  - [x] 将来源登记的准备步骤复用到首次安装；选择明确目标后统一冲突检查。
  - [x] 按唯一物理目标和共享组构造操作；备份后在一把锁下应用，提交一次清单。
  - [x] 覆盖混合新旧状态、部分冲突、受控写入失败、撤销和重试。
- Acceptance: AC2–AC4；共享与独立、同路径引用、失配和中途失败有前后状态证据。
- Verification: 源提交和 CLI 绑定、批次全停、维护共享引用、备份和恢复测试。
- Rollback: 回退本步提交；隔离测试数据通过已验证的备份和清单恢复。
- Status: done

### Step 3 — 成品、文档和 Windows 宿主验收

- Goal: 通过正常 CLI 入口交付一致的行为与说明。
- Dependencies: Step 1、Step 2。
- Files: `src/packaging.mts`、双语 README、`skills/sm/SKILL.md`
- Implementation checklist:
  - [x] 同步直接命令、既有命令路径变化和清理示例。
  - [x] 验证 Windows 真实终端同意和拒绝、Codex 自动审查及错误摘要、隔离 npm/pnpm 安装。
- Acceptance: AC5–AC6，重复核对 AC1–AC4 的可观察行为。
- Verification: `npm ci`、`npm run typecheck`、`npm test`、`npm run verify:package`、`npm audit --audit-level=high`、`git diff --check`。
- Rollback: 还原对应说明和测试；用户真实配置保持在任务范围外。
- Status: done

## Checkpoints

- v1 设计基线 `173137f`。按仓库 TaskFlow 规则在功能分支记录代码检查点。

## Verification / Review

- 2026-12-13 Step 3: 60 项测试、npm/pnpm 成品、Windows 终端和 Codex 自动审查通过。

- 2026-12-13 Step 2: 两目标安装、共享一次写入、保留未选引用及写入后故障恢复通过。

- 2026-12-13 Step 1: 直接预览、旧入口拒绝、初始化审批和独立清理通过。

- 规划阶段已对照 main 中的真实命令分发、来源准备、写锁和备份/持久化入口。实现验收待执行。

- 统一命令与末端清理的回归先复现缺失摘要和二次提示，修正后通过。两个 Agent 的共享更新在结果中只报告一次物理写入，未选共享引用保留。
- 注入清单成功写入后报错，核对首次安装恢复为清单不存在、更新和删除恢复完整清单与两份副本。
- Windows 实际伪终端单独输入一次 no 和一次 yes；拒绝没有文件和清单写入，同意后两份测试副本安装成功。
- Codex 自动审查单次执行多 Agent 更新。错误摘要以 STALE_PLAN 拒绝，文件和清单不变；正确摘要一次更新两份副本，备份内容逐字节核对。临时目录已清理。
- npm ci、npm run typecheck、npm test（60 通过）、npm run verify:package（隔离 npm 和 pnpm 安装）、npm audit --audit-level=high（0 项发现）。尚未验证 WSL 和生产 skills 迁移。

## Change Log

- 2026-12-13 记录用户选定的三条命令策略，提交实施计划审阅。

## Follow-ups

- 目标 WSL 主机验收、真实配置共享纳管与默认目录迁移、CLI 联动升级各有独立范围。

## Version History

- v1 — planning.

# Plan — sm 的 CLI 预览与终端确认
> Task version: v2
> Status: checking

## Spec Pointers

- `spec.md`

## Reference Pointers

- `src/skillmgr.mts`、`src/skillmgr.test.mts`、`src/packaging.mts`
- `CONTRIBUTING.md`、`CODE_STYLE.md`、`TaskFlowDocs/repository-docs/index.md`
- v1 历史和实现检查点见 `old/v1/version.md` 和 `3581a40`。

## Related Tasks

- TF-20261212-12cdb1 — 独立的后续 CLI 与 skill 联动升级。

## Skills / Tools Used

- [PRD] Unaided — 根据已确认的 CLI 优先方案调整需求；considered: requirements elicitation
- [Spec] Unaided — 根据预览、批准和执行的现有调用路径调整设计；considered: architecture and design
- [Plan] Declared `planning-and-task-breakdown` — 先移除独立入口，再核对 CLI 与安装包。
- [Test] Unaided — 通过 CLI 进程、现有事务测试和安装包断言覆盖保留路径；considered: testing strategy

## Capability Contributions

- [Plan] `planning-and-task-breakdown` | plan.md#Steps | 将删减和实际安装包验收分为两步，分别给出覆盖关系、验证方法和撤回路径。

## Convenience and safety

Agent 生成 JSON 计划，操作者在真实终端用 `sm apply <计划文件>` 核对并确认。普通 CLI 菜单和带 `--apply` 的命令使用同一写入事务。移除最后一个共享引用后，实体清理单独征求同意。

## Preconditions

- Todo `TF-20261212-d78105`，本地关联工作树，分支 `feature/agent-workflows`。
- v2 获批后开工。验证只操作仓库临时目录或系统测试夹具。

## Plan Review

- Verdict: sound
- Coverage: Step 1 交付 AC3 和 AC6 的代码与文档变更；Step 2 验证 AC1–AC6 的 CLI、事务与安装包。
- Verifiability: Step 1 检查实际路由及依赖。Step 2 在真实 CLI 进程检测无 TTY 阶段，在现有隔离事务测试比较批准、拒绝、竞态与前后文件状态。在 npm 与 pnpm 安装的包中再次取证。
- Layer ownership: 生产 CLI 拥有计划重建、人工确认及锁内校验，测试拥有独立夹具，安装包检查拥有发包内容断言。

## Version Inheritance

- prd.md:5 | revised | prd.md#Goal | 以终端确认与 CLI 安装包验收替代宿主内的审批要求。
- prd.md:20 | revised | prd.md#Requirements | 以终端确认与 CLI 安装包验收替代宿主内的审批要求。
- prd.md:22 | retained | prd.md#Requirements
- prd.md:23 | retained | prd.md#Requirements
- prd.md:24 | revised | prd.md#Requirements | 以终端确认与 CLI 安装包验收替代宿主内的审批要求。
- prd.md:25 | retained | prd.md#Requirements
- prd.md:26 | retained | prd.md#Requirements
- prd.md:28 | revised | prd.md#Acceptance Criteria | 以终端确认与 CLI 安装包验收替代宿主内的审批要求。
- prd.md:30 | retained | prd.md#Acceptance Criteria
- prd.md:31 | retained | prd.md#Acceptance Criteria
- prd.md:32 | revised | prd.md#Acceptance Criteria | 以终端确认与 CLI 安装包验收替代宿主内的审批要求。
- prd.md:33 | retained | prd.md#Acceptance Criteria
- prd.md:34 | retained | prd.md#Acceptance Criteria
- prd.md:35 | revised | prd.md#Acceptance Criteria | 以终端确认与 CLI 安装包验收替代宿主内的审批要求。
- prd.md:47 | revised | prd.md#In Scope | 以终端确认与 CLI 安装包验收替代宿主内的审批要求。
- prd.md:51 | revised | prd.md#Out of Scope | 以终端确认与 CLI 安装包验收替代宿主内的审批要求。
- prd.md:55 | revised | prd.md#Risks / Deferred Items | 以终端确认与 CLI 安装包验收替代宿主内的审批要求。
- spec.md:4 | revised | spec.md#Objective and Success Criteria | 使用 CLI、JSON 计划及既有事务。
- spec.md:8 | revised | spec.md#Architecture Boundaries and Responsibilities | 使用 CLI、JSON 计划及既有事务。
- spec.md:10 | retained | spec.md#Architecture Boundaries and Responsibilities
- spec.md:11 | revised | spec.md#Architecture Boundaries and Responsibilities | 使用 CLI、JSON 计划及既有事务。
- spec.md:12 | retired | 实际写入通过真实终端确认，原型的宿主审批和通道验证已归档。
- spec.md:13 | revised | spec.md#Architecture Boundaries and Responsibilities | 使用 CLI、JSON 计划及既有事务。
- spec.md:15 | revised | spec.md#Project Structure / Affected Files | 使用 CLI、JSON 计划及既有事务。
- spec.md:17 | retained | spec.md#Project Structure / Affected Files
- spec.md:18 | revised | spec.md#Project Structure / Affected Files | 使用 CLI、JSON 计划及既有事务。
- spec.md:19 | revised | spec.md#Project Structure / Affected Files | 使用 CLI、JSON 计划及既有事务。
- spec.md:21 | revised | spec.md#Interfaces, Data Flow, and Contracts | 使用 CLI、JSON 计划及既有事务。
- spec.md:23 | retained | spec.md#Interfaces, Data Flow, and Contracts
- spec.md:24 | retained | spec.md#Interfaces, Data Flow, and Contracts
- spec.md:25 | retained | spec.md#Interfaces, Data Flow, and Contracts
- spec.md:26 | retired | 实际写入通过真实终端确认，原型的宿主审批和通道验证已归档。
- spec.md:27 | retained | spec.md#Interfaces, Data Flow, and Contracts
- spec.md:29 | revised | spec.md#Invariants and Compatibility | 使用 CLI、JSON 计划及既有事务。
- spec.md:31 | retained | spec.md#Invariants and Compatibility
- spec.md:32 | retained | spec.md#Invariants and Compatibility
- spec.md:33 | retained | spec.md#Invariants and Compatibility
- spec.md:34 | revised | spec.md#Invariants and Compatibility | 使用 CLI、JSON 计划及既有事务。
- spec.md:36 | revised | spec.md#Validation and Error Semantics | 使用 CLI、JSON 计划及既有事务。
- spec.md:40 | revised | spec.md#Code and Test Constraints | 使用 CLI、JSON 计划及既有事务。
- spec.md:44 | revised | spec.md#Design Decisions and Alternatives | 使用 CLI、JSON 计划及既有事务。
- spec.md:46 | revised | spec.md#Design Decisions and Alternatives | 使用 CLI、JSON 计划及既有事务。
- spec.md:47 | retained | spec.md#Design Decisions and Alternatives
- spec.md:48 | retired | 实际写入通过真实终端确认，原型的宿主审批和通道验证已归档。
- plan.md:58 | retired | 两宿主审批端到端验收随原型归档，v2 验证真实终端 CLI 流程。
- plan.md:64 | retired | 两宿主审批端到端验收随原型归档，v2 验证真实终端 CLI 流程。
- plan.md:65 | retired | 两宿主审批端到端验收随原型归档，v2 验证真实终端 CLI 流程。
- plan.md:66 | retired | 两宿主审批端到端验收随原型归档，v2 验证真实终端 CLI 流程。
- plan.md:67 | retired | 两宿主审批端到端验收随原型归档，v2 验证真实终端 CLI 流程。
- plan.md:72 | retained | plan.md#Verification / Review
- plan.md:78 | retained | plan.md#Verification / Review
- plan.md:79 | retained | plan.md#Verification / Review
- plan.md:80 | retained | plan.md#Verification / Review
- plan.md:85 | retained | plan.md#Verification / Review
- plan.md:91 | retained | plan.md#Verification / Review
- plan.md:92 | retained | plan.md#Verification / Review
- plan.md:93 | retained | plan.md#Verification / Review
- plan.md:98 | retained | plan.md#Verification / Review
- plan.md:104 | retained | plan.md#Verification / Review
- plan.md:105 | retained | plan.md#Verification / Review
- plan.md:106 | retained | plan.md#Verification / Review
- plan.md:111 | revised | plan.md#Steps | 按纯 CLI 和安装包重验。
- plan.md:117 | revised | plan.md#Steps | 按纯 CLI 和安装包重验。
- plan.md:118 | revised | plan.md#Steps | 按纯 CLI 和安装包重验。
- plan.md:119 | revised | plan.md#Steps | 按纯 CLI 和安装包重验。
- plan.md:120 | revised | plan.md#Steps | 按纯 CLI 和安装包重验。

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-12 15:59 +0800
- Approved version: v2
- Approved scope: PRD / Spec / Plan

## Steps

实施按 CLI 工作流交付。先收敛发布入口和依赖，再复验保留的全部安全行为。

### Step 1 — 收敛为纯 CLI

- Goal: 清理 v1 原型的 MCP、审批服务、连接凭据机制及其代码与文档入口。
- Dependencies: Plan v2 approval.
- Files: `src/skillmgr.mts`、`src/host.mts`、`src/skillmgr.test.mts`、`package.json`、`package-lock.json`、两个 README 和 `skills/sm/SKILL.md`。
- Implementation checklist:
  - [x] 移除未发布的宿主入口、独占依赖及专属测试。保留计划、命令行审批、状态复核与回滚。
  - [x] 更新命令帮助、双语 README 和项目 skill。移除工作树里已确认的旧生成模块。
- Acceptance: 当前代码和发布文档只提供 CLI 路径，查询、预览和写入仍可通过原有管理命令进行。
- Verification: 检查活动源码、包声明、锁文件、帮助和文档，再执行类型检查。
- Rollback: 通过 v1 检查点 `3581a40` 恢复原型。
- Status: done

### Step 2 — 验证 CLI 与真实安装包

- Goal: 验证无 TTY 的只读预览、人工确认的写入事务、共享清理保护和实际安装包。
- Dependencies: Step 1.
- Files: `src/packaging.mts` 与必要的 CLI 验收断言。
- Implementation checklist:
  - [x] 运行 Windows 类型检查与隔离事务测试，覆盖计划变动、无 TTY 拒绝、允许后的真实状态和共享清理。
  - [x] 用 npm 与 pnpm 安装本地成品，验证 CLI 查询、计划、无 TTY 的拒绝和包文件及依赖。记录审计结果。
- Acceptance: AC1–AC6。安装包可以独立使用 CLI，拒绝时目标路径和清单保持一致。
- Verification: `npm ci`、`npm run typecheck`、`npm test`、`npm run verify:package`、`npm audit --audit-level=high`、`git diff --check`。标明本次实际运行平台。
- Rollback: 移除专用测试产物，在 v1 检查点重建原型。
- Status: done

## Verification / Review

- 2026-12-12 Step 2: Windows 55 tests passed, npm/pnpm package verified, audit reports zero vulnerabilities

- 2026-12-12 Step 1: Runtime, docs and npm manifest checks passed

- Windows：`npm ci`、`npm run typecheck`、`npm test` 全部通过，共 55 项测试。
- 隔离夹具覆盖批准和拒绝、计划过期或变化、共享清理的单独确认、状态复核和失败恢复。
- `npm run verify:package`：npm 与 pnpm 安装实际打包后的本地成品，验证 CLI 帮助、版本、JSON 预览、无 TTY 的拒绝和配置目录未创建。MCP 模块及直接 SDK 依赖已从包中移除，两个安装环境的 tar 均为 8.1.7。
- `npm audit --audit-level=high` 报告 0 个漏洞；`git diff --check` 通过。
- 本次人工确认逻辑由 Windows 自动化夹具验证。真人终端与目标 WSL 机器的手工验收留待后续。

## Change Log

- 2026-12-12 v2 — 按已确认的方案收敛为 CLI、归档原型并替换宿主验收条件。

## Version History

- v1 — Windows 宿主审批原型和管理事务已验证，本地检查点 `3581a40`。
- v2 — 纯 CLI，已批准并完成 Windows 自动化与安装包验证。

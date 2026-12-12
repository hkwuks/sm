# Plan — sm 的 CLI 预览与终端确认
> Task version: v3
> Status: completed

## Spec Pointers

- `spec.md`

## Reference Pointers

- `src/skillmgr.mts`、`src/skillmgr.test.mts`、`src/packaging.mts`
- `CONTRIBUTING.md`、`CODE_STYLE.md`、`TaskFlowDocs/repository-docs/index.md`
- v1 历史和实现检查点见 `old/v1/version.md` 和 `3581a40`。

## Related Tasks

- TF-20261212-12cdb1 — 独立的后续 CLI 与 skill 联动升级。

## Skills / Tools Used

- [PRD] Unaided — 用户已确定删除文件读写流程；considered: requirements elicitation
- [Spec] Unaided — 复用已覆盖的终端写入路径；considered: architecture and design
- [Plan] Unaided — 删除额外入口后复验原有直接命令；considered: work breakdown
- [Test] Unaided — 按现成的 CLI 进程和隔离包验收；considered: testing strategy

## Convenience and safety

Agent 可用参数查看 JSON 预览。操作者在终端输入同一操作的参数并确认当次展示的差异。写前重新核对状态，共享实体仍单独确认。

## Preconditions

- Todo `TF-20261212-d78105`，本地关联工作树，分支 `feature/agent-workflows`。
- v3 获批后开工。验证只操作仓库临时目录或系统测试夹具。

## Plan Review

- Verdict: sound
- Coverage: Step 1 覆盖 AC3 和 AC6 的 CLI 与文档删减，Step 2 复验 AC1–AC6。
- Verifiability: 可直接检查帮助、标准输出 JSON、无 TTY 的退出状态以及确认前后的隔离目录。
- Layer ownership: CLI 承担进程内复核，测试验证实际事务与已安装的包。

## Version Inheritance

- prd.md:5 | retained | prd.md#Goal
- prd.md:13 | retained | prd.md#Requirements
- prd.md:15 | revised | prd.md#Requirements | 按 v3 的直接参数调用和进程内复核更新。
- prd.md:16 | revised | prd.md#Requirements | 按 v3 的直接参数调用和进程内复核更新。
- prd.md:17 | retained | prd.md#Requirements
- prd.md:18 | retained | prd.md#Requirements
- prd.md:19 | retained | prd.md#Requirements
- prd.md:21 | retained | prd.md#Acceptance Criteria
- prd.md:23 | retained | prd.md#Acceptance Criteria
- prd.md:24 | retained | prd.md#Acceptance Criteria
- prd.md:25 | revised | prd.md#Acceptance Criteria | 按 v3 的直接参数调用和进程内复核更新。
- prd.md:26 | retained | prd.md#Acceptance Criteria
- prd.md:27 | retained | prd.md#Acceptance Criteria
- prd.md:28 | retained | prd.md#Acceptance Criteria
- prd.md:35 | retained | prd.md#In Scope
- prd.md:39 | retained | prd.md#Out of Scope
- prd.md:43 | revised | prd.md#Risks / Deferred Items | 按 v3 的直接参数调用和进程内复核更新。
- spec.md:4 | retained | spec.md#Objective and Success Criteria
- spec.md:8 | revised | spec.md#Architecture Boundaries and Responsibilities | 按 v3 的直接参数调用和进程内复核更新。
- spec.md:12 | revised | spec.md#Project Structure / Affected Files | 按 v3 的直接参数调用和进程内复核更新。
- spec.md:16 | revised | spec.md#Interfaces, Data Flow, and Contracts | 按 v3 的直接参数调用和进程内复核更新。
- spec.md:18 | revised | spec.md#Interfaces, Data Flow, and Contracts | 按 v3 的直接参数调用和进程内复核更新。
- spec.md:19 | revised | spec.md#Interfaces, Data Flow, and Contracts | 按 v3 的直接参数调用和进程内复核更新。
- spec.md:20 | retained | spec.md#Interfaces, Data Flow, and Contracts
- spec.md:22 | retained | spec.md#Invariants and Compatibility
- spec.md:26 | retained | spec.md#Validation and Error Semantics
- spec.md:30 | retained | spec.md#Code and Test Constraints
- spec.md:34 | revised | spec.md#Design Decisions and Alternatives | 按 v3 的直接参数调用和进程内复核更新。
- plan.md:127 | revised | plan.md#Steps | 按 v3 的直接参数调用和进程内复核更新。
- plan.md:133 | revised | plan.md#Steps | 按 v3 的直接参数调用和进程内复核更新。
- plan.md:134 | revised | plan.md#Steps | 按 v3 的直接参数调用和进程内复核更新。
- plan.md:135 | revised | plan.md#Steps | 按 v3 的直接参数调用和进程内复核更新。
- plan.md:140 | revised | plan.md#Steps | 按 v3 的直接参数调用和进程内复核更新。
- plan.md:146 | revised | plan.md#Steps | 按 v3 的直接参数调用和进程内复核更新。
- plan.md:147 | revised | plan.md#Steps | 按 v3 的直接参数调用和进程内复核更新。
- plan.md:148 | revised | plan.md#Steps | 按 v3 的直接参数调用和进程内复核更新。

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-12 21:35 +0800
- Approved version: v3
- Approved scope: PRD / Spec / Plan

## Steps

复用 v2 已实现、已通过验收的参数和终端确认路径。

### Step 1 — 移除文件交接

- Goal: 删除计划文件入口、读入和反序列化代码。JSON 预览只输出供查询的信息。
- Dependencies: Plan v3 approval.
- Files: `src/skillmgr.mts`、双语 README、`skills/sm/SKILL.md`。
- Implementation checklist:
  - [x] 删除文件接口并保留进程内复核、终端确认和共享清理。
  - [x] 统一帮助、双语文档和项目 skill 的命令。
- Acceptance: 预览和应用可直接使用参数，帮助和文档无计划文件用法。
- Verification: 检查调用路径和差异，运行类型检查。
- Rollback: 工作树的 v2 检查点 `d4819a0`。
- Status: done

### Step 2 — 验证参数调用

- Goal: 在 Windows 通过真实 CLI 进程和成品包验收参数路径。
- Dependencies: Step 1.
- Files: `src/skillmgr.test.mts`、`src/packaging.mts`。
- Implementation checklist:
  - [x] 覆盖 JSON 预览、无 TTY 拒绝、独立清理及同进程复核。
  - [x] 验证 npm 和 pnpm 安装本地包的帮助、预览和直接参数。
- Acceptance: AC1–AC6。使用夹具验证状态和写入结果。
- Verification: `npm run typecheck`、`npm test`、`npm run verify:package`、`npm audit --audit-level=high`、`git diff --check`。
- Rollback: 返回工作树的 v2 检查点 `d4819a0`。
- Status: done

## Verification / Review

- 2026-12-12 Step 2: Windows 55 tests, npm/pnpm package checks and advisory audit passed

- 2026-12-12 Step 1: File-based CLI route removed, docs and types checked

- Windows 类型检查和 55 项测试通过，包括确认、拒绝、状态变化时停止和共享内容的单独确认。
- npm 和 pnpm 安装的实际本地成品均通过帮助、版本、JSON 预览和直接参数调用验证。非交互执行拒绝写入，配置目录保持未创建。两边安装的 tar 均为 8.1.7。
- npm 审计报告 0 个漏洞，Git 差异检查通过。
- v3 初次验证通过隔离测试覆盖确认逻辑。后续用 Windows ConPTY 对构建产物 `cb9d8dd` 做了实测，通过终端输入模拟确认和拒绝。
- 实测通过初始化、指定 Agent 目录、登记、共享安装和更新。JSON 预览显示 v1→v2，输入 no 或使用非交互命令时仍为 v1，输入 yes 后文件更新为 v2，再预览显示无变更。
- 旧文件入口返回参数错误。移除测试引用后，用 CLI 和清单核对登记已删除，拒绝清理时共享文件保留，单独批准 purge 后共享文件删除并生成备份。测试目录已清理。测试范围为 Windows 隔离夹具。
- v2 的验证和文件交接旧方案保存在 old/v2/。

## Change Log

- 2026-12-12 v2 — 按已确认的方案收敛为 CLI、归档原型并替换宿主验收条件。

- 2026-12-12 v3 — 移除文件交接和预览凭据输出；保留直接参数与当次状态复核。

## Version History

- v1 — Windows 宿主审批原型和管理事务已验证，本地检查点 `3581a40`。
- v2 — 纯 CLI，已批准并完成 Windows 自动化与安装包验证。

- v3 — 去掉序列化计划文件，直接用参数预览并在终端确认。

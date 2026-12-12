# Plan — Agent 批量接管与共享
> Task version: v1
> Status: completed

## Spec Pointers

- `spec.md` — 直接命令、批准边界和事务合同。

## Reference Pointers

- `src/skillmgr.mts` — 现有预览、锁、备份和回滚。
- `CONTRIBUTING.md` — 代码、测试与发布规范。
- `CODE_STYLE.md` — TypeScript 和文件安全规则。

## Related Tasks

- TF-20261212-d78105 — 前序纯 CLI 与终端确认，复用事务保护。
- TF-20261212-12cdb1 — CLI 与 skill 联动升级的独立任务。

## Skills / Tools Used

- [PRD] Unaided — 用户已确认首批交付；considered: requirements elicitation
- [Spec] Declared `api-and-interface-design` — 定义直接命令与结果合同。
- [Plan] Declared `planning-and-task-breakdown` — 按 CLI、事务和验收拆步。
- [Test] Unaided — 扩充仓库现有隔离夹具；considered: testing strategy

## Capability Contributions

- [Spec] `api-and-interface-design` | spec.md#Interfaces, Data Flow, and Contracts | 写明参数、批次结果和授权边界。
- [Plan] `planning-and-task-breakdown` | plan.md#Steps | 把直接入口、原子共享与成品验收划为三个可验证步骤。

## Preconditions

- Todo TF-20261212-2f5f6f，分支 feature/agent-adopt-share，基线 12344a5。
- v1 获批后实施。真实用户技能和 WSL 机器与本机夹具隔离。

## Plan Review

- Verdict: sound
- Coverage: Step 1 覆盖 AC1、AC2、AC4，Step 2 覆盖 AC3、AC5，Step 3 复验 AC1–AC6。
- Verifiability: 用独立夹具核对文件快照、真实链接、清单、备份和命令退出状态，并实际安装成品。
- Layer ownership: CLI 承担写入保护和状态校验，测试通过真实入口与夹具核对，宿主承担调用授权。

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-12 23:32 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

按 CLI 接口、共享事务及安装包验收依赖顺序实施，逐阶段记录实际变更和验证结果。

### Step 1 — 直接 CLI 与接管

- Goal: 交付直接入口、参数摘要和留住文件的来源接管。
- Dependencies: v1 approval.
- Files: src/skillmgr.mts、src/types.mts、src/skillmgr.test.mts。
- Implementation checklist:
  - [x] 接入 adopt/share 直接命令、批量参数、结果与单次确认。
  - [x] 批量核验历史基线和当前副本，支持已登记条目的来源更新。
- Acceptance: 预览可由非交互调用解析，批准范围与本次写入相符。
- Verification: 类型检查、CLI 子进程、清单与快照。
- Rollback: 回到本版本基线 12344a5。
- Status: done

### Step 2 — 共享事务

- Goal: 把同组的已核实副本改成真实共享链接。
- Dependencies: Step 1.
- Files: src/skillmgr.mts、src/skillmgr.test.mts。
- Implementation checklist:
  - [x] 完成整批备份、共享副本准备、链接切换和清单事务。
  - [x] 检查重复目标、已有共享、所有权、状态变化和失败回滚。
- Acceptance: 兼容批次指向一个可读共享目录，失败保有原状态。
- Verification: 实际链接、完整内容快照、备份和异常恢复。
- Rollback: 使用本批校验过的备份及事务恢复。
- Status: done

### Step 3 — 文档与成品验证

- Goal: 交付准确说明与实际 Windows CLI 入口。
- Dependencies: Steps 1–2.
- Files: 双语 README、skills/sm/SKILL.md、src/packaging.mts。
- Implementation checklist:
  - [x] 更新 Agent 与普通 CLI 的批准流程说明。
  - [x] 验证 npm、pnpm 成品及本机受管宿主可用的批准路径，记录环境限制。
- Acceptance: AC1–AC6 的实现、文档、安装包和记录相符。
- Verification: npm ci、npm run typecheck、npm test、npm run verify:package、npm audit --audit-level=high、git diff --check。
- Rollback: 回到本版本基线 12344a5。
- Status: done

## Verification / Review

- 2026-12-12 Step 3: Windows 58 tests, npm/pnpm package verification and zero audit findings

- 2026-12-12 Step 2: Verified shared junctions, one confirmation, and rollback after manifest save failure

- 2026-12-12 Step 1: Adopt fixture and digest-bound direct CLI checks passed

- Windows 类型检查与 58 项测试通过。覆盖历史基线、批量内容不匹配、真实共享链接、终端拒绝、过期摘要及已写清单后失败时的回滚。
- npm 和 pnpm 隔离安装实际成品包均验证了 adopt/share 的无 TTY JSON 执行和实际链接；包内 tar 均为 8.1.7。审计报告 0 个漏洞。
- Windows ConPTY 隔离夹具分别模拟一次 no 和一次 yes。拒绝后两份副本原样保留；批准后两个目标均指向同一共享目录，临时夹具已清理。
- 本轮验收命令协议及终端交互；具体宿主配置的真人审批路由与目标机 WSL 留待独立复验。验证范围为独立工作树和测试夹具。
- 2026-12-13，用户确认 Windows Codex 可采用宿主自动审查验收。以编译后的 CLI 在独立临时目录执行 `sm adopt demo --source <fixture> --agent codex,claude --json` 和 `sm share demo --agent codex,claude --json`，同参数加 `--apply --expect <planId>` 的写入命令由 Codex 自动审查放行。
- 接管登记了两个目标的来源，原有文件和存放方式保持完整。给共享命令传入另一项预览的摘要时，命令返回退出码 1 和 `STALE_PLAN`，清单与副本内容一致，没有生成共享目录或共享备份。正确摘要应用后，两个 Windows Junction 指向同一目录，两个原副本有内容一致的备份。测试目录已清理。此次证明自动审查放行与 sm 摘要拒绝，原生真人审批和 WSL 未在本轮验证。

- 2026-12-13 合并前复核通过，覆盖工作树差异、严格 TypeScript、58 项测试、npm 和 pnpm 成品安装及依赖审计（0 项发现）。用户确认首批交付、任务归档和草稿 PR。

## Change Log

- 2026-12-12 v1 — 立项首批直接 adopt 和 share 命令。

## Version History

- v1 — 初次实施计划。

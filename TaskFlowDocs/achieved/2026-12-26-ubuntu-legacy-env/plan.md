# Plan — 修复 Ubuntu CI 旧环境拦截

> Task version: v1
> Status: completed

No spec required — small, self-contained task.

## Reference Pointers
- PR #27 Ubuntu CI 失败日志。

## Related Tasks
- 父任务：`TaskFlowDocs/achieved/2026-12-25-shared-version-retention/` v1，本修复实现其不按机器登记阻断的要求。

## Skills / Tools Used
- [PRD] Declared `agent-skills:debugging-and-error-recovery`
- [Plan] Declared `agent-skills:planning-and-task-breakdown`
- [Test] Declared `agent-skills:test-driven-development`

## Capability Contributions
- [PRD] `agent-skills:debugging-and-error-recovery` | prd.md#Requirements | 将失败定位到按主机和系统阻断本地操作。
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Step 1 — 实现并验证 | 将复现、修复及双系统验证作为一个步骤。
- [Test] `agent-skills:test-driven-development` | plan.md#Step 1 — 实现并验证 | 明确同系统旧记录和跨平台回归。

## Preconditions
用户要求立即修复 #27 CI，且既定要求禁止因其他机器登记而阻断。

## Plan Review
- Verdict: sound
- Coverage: 旧记录保留、无关操作和迁移安全。
- Verifiability: Windows 和 Linux 运行同一回归测试。
- Layer ownership: 环境选择层移除通用阻断。

## Approval
- Status: approved
- Approved by: user
- Approved at: 2026-12-26 11:10 +0800
- Approved version: v1
- Approved scope: PRD / Plan

## Steps

### Step 1 — 实现并验证
- Goal: 其他机器旧记录不阻断本地操作。
- Dependencies: 无。
- Files: `src/skillmgr.mts`、`src/environments.test.mts`。
- Implementation checklist:
  - [x] 同系统完整与不完整旧记录的回归测试先失败。
  - [x] 修复共用环境选择逻辑并验证历史记录保留。
  - [x] 运行 Windows 和 Linux 相关测试及类型检查，更新 PR。
- Acceptance: 两个平台同一回归通过且历史登记不丢失。
- Verification: `npm run typecheck`、Windows 和 Linux 的环境测试。
- Rollback: 恢复本次提交。
- Status: done

## Checkpoints

## Verification / Review

- PR #27 Ubuntu CI 失败的原因为 `selectedEnvironment` 对同平台的旧主机记录无条件拒绝；Windows 未触发是因为测试记录被硬编码为 Linux。
- 在 Windows 将测试改为当前操作系统后，两个无关旧登记用例先按预期失败；移除该通用拦截后，同两用例及两个旧清单迁移用例共 4 项通过。
- Ubuntu 模式（WSL 中取消 `WSL_DISTRO_NAME`）同 4 项测试通过；真实 WSL 环境下识别及迁移相关 3 项测试通过。
- `npm run build`、`npm run typecheck` 和 `git diff --check` 通过；测试使用 Node.js 官方 SHA-256 校验的临时 Linux Node，项目临时目录已删除。
- 旧环境记录逐字段保持不变；旧清单条目仍需 `sm migrate` 才会加入当前环境，版本一清单迁移约束未改变。双语 README 明确该行为。

## Change Log

## Follow-ups

## Version History
- v1 — planning.

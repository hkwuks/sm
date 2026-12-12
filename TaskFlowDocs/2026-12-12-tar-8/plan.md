# Plan — 提前升级 tar
> Task version: v1
> Status: in_progress

No spec required — one dependency and its packaging and verification path.

## Reference Pointers
- package.json, package-lock.json, RELEASE.md, CONTRIBUTING.md, CODE_STYLE.md, .github/workflows/ci.yml, .github/workflows/publish.yml, .github/pull_request_template.md.
- 工作区 C:/Users/hk/.codex/worktrees/sm-tar8/sm，分支 fix/tar-8。

## Related Tasks
- 此任务复用 TF-20261211-7c0232；功能 PR #7 单独保留。

## Skills / Tools Used
- [PRD] Declared `agent-skills:debugging-and-error-recovery` — 比较仓库和消费者的安装树，定位依赖覆盖的边界。
- [Plan] Declared `agent-skills:planning-and-task-breakdown` — 按锁定、打包、消费者和发布验证拆分。
- [Test] Unaided — considered: testing strategy；直接检查安装后 CLI 使用的依赖。

## Capability Contributions
- [PRD] `agent-skills:debugging-and-error-recovery` | prd.md#Requirements | 依照实际消费者依赖树复现和定位覆盖失败。
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Checkpoints | 先验证锁和打包，再在干净消费者环境验证，最后接入发布路径。

## Preconditions
- 用户已选定随 sm 打包、独立安全 PR、只阻断 tar 版本回退。

## Plan Review
- Verdict: sound
- Coverage: AC1 Step 1；AC2 Steps 1–2；AC3 Steps 2–3。
- Verifiability: 干净 npm ci、真实安装包、两种消费者的实际运行时解析、跨平台 CI。
- Layer ownership: 锁文件控制开发，npm bundle 控制交付，消费者只读验证包，通用审计维持现状。

## Approval
- Status: approved
- Approved by: user
- Approved at: 2026-12-12 13:06 +0800
- Approved version: v1
- Approved scope: PRD / Plan

## Steps
1done

1in_progress

1in_progress

## Checkpoints
- 锁与标准 pack → 消费者解析 → 发布入口与 CI。

## Verification / Review
- 官方 npm 仍为 skills 1.10.1；根 overrides 无法传播。此前在 Windows 已验证修正声明的 bundle 能通过 npm/pnpm 本地目录、Git、普通 tar.gz 来源流程。

- Windows：干净 npm ci、npm run typecheck、npm test（32/32）、npm run verify:package、npm audit --audit-level=high（0）通过。
- 已发布 0.0.1 的消费者树解析 tar 7.5.24，对其执行同一校验得到预期的非零退出。工作流 YAML 校验通过。

## Change Log
- v1：用户批准提前升级、随包交付、单独 PR 和 tar 门槛。

## Follow-ups
- 官方修复版本发布后，切回官方依赖并移除临时补丁。

## Version History
- v1 — planning.

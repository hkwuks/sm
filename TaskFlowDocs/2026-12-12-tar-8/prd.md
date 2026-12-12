# 提前修复 tar 依赖
> Task version: v1
> Status: in_progress

## Goal
让 sm 的实际 npm 安装包在上游发版前使用修复版 tar。

## Task Kind
- Kind: defect

## Background / Confirmed Facts
- 2026-12-12 核对官方 npm，skills 1.10.1 仍依赖 tar ^7.5.22。
- 项目根覆盖无法传递到消费者。此前修正声明并 bundle 的 Windows 实验包使用 tar 8.1.7，npm 审计为 0。
- 已检查仓库的开发、代码风格、发布规则以及 PR 模板。

## Requirements
- 修复随 sm 一起打包，npm、pnpm 用户安装方式保持原样。
- 独立 PR；仅将实际 tar 版本回退作为硬检查。通用审计仍为信息性。

## Acceptance Criteria
- AC1 干净 npm ci 解析到 tar 8.1.7；类型和测试通过。
- AC2 Windows/Linux 的 npm、pnpm 消费者从真实包加载 tar 8.1.7，CLI 可启动。
- AC3 发布工作流使用经过安装验证的同一归档，错误版本明确失败。

## External Facts
- Depends on external facts: yes
- Source: https://github.com/vercel-labs/skills/pull/2965
- What it settled: Vercel 已合入 tar 8 升级且无需修改运行代码。
- Source: https://github.com/vercel-labs/skills/releases/latest
- What it settled: 目前官方 Release 未包含合入的 tar 修复。
- Source: https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#overrides
- What it settled: overrides 在根项目处理，不能单独承担消费者分发。

## In Scope
定向依赖升级、标准打包、跨平台消费者校验与发布入口。

## Out of Scope
发布新版本、合并功能 PR #7、调整现有 Agent 配置或项目 skill。

## Risks / Deferred Items
临时 bundle 增加包体；上游发版后撤掉。通用审计结果随数据库更新。

## Open Questions
无。

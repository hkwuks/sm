# Spec — 恢复各 Agent 默认 skills 目录
> Task version: v1

## Objective and Success Criteria

受管目录安全迁移保留内容，未知基线不被改变。操作失败后恢复原始状态。

## Architecture Boundaries and Responsibilities

CLI 预览并获得宿主授权。target 事务备份、校验、创建目标、迁移及失败恢复。未登记条目需要独立规划和验证。

## Project Structure / Affected Files

`src/skillmgr.mts`、`src/skillmgr.test.mts`、仓库内用户文档与 skill。

## Interfaces, Data Flow, and Contracts

`sm target AGENT --path PATH --preserve-local --json` 明确预览保留差异的迁移，应用使用现有摘要及审批。没有标志时继续使用现有严格校验。

## Invariants and Compatibility

原文件、目录快照、基线和共享链接都保持一致。存在目标冲突或并发变化则拒绝。

## Validation and Error Semantics

未批准或失败不得遗留未恢复的受管状态。恢复失败报告位置并保留备份。

## Code and Test Constraints

严格 TypeScript 和隔离临时夹具，覆盖本地修改、未知基线、共享变更、备份和重试。

## Design Decisions and Alternatives

由显式参数选择保留本地内容，复用已有迁移事务及备份。

## Open Questions

实际迁移前验证各 Agent 的默认发现机制。

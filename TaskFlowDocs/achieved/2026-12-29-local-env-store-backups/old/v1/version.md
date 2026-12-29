# Archived Version v1 — Plan — 本机持久选择环境并将备份统一存入 store，按两版集中管理
> Task: 2026-12-29-local-env-store-backups
> Version: v1
> Status: superseded
> Archived: 2026-12-29 10:45 +0800
> Superseded by: v2
> Archive mode: file

## Change Summary
用户纠正备份架构：store 保存 skill 版本，backup 保存集中备份信息；取消独立压缩备份。环境选择、两版和受引用或修改版本保护保持不变。

## Archived Materials
- prd.md
- spec.md

## Restore
Read the archived v1 core docs from a new temporary restore root. Do not overwrite the current task root.

## Inheritance Baseline

- prd.md:5 | ## Goal
- prd.md:18 | ## Requirements
- prd.md:20 | - 持久设置、查看和切换本机环境，仍支持临时覆盖；共享配置不得包含本机标记。
- prd.md:21 | - skill 和恢复所需数据统一存入 store，同一 skill 的备份信息集中管理。
- prd.md:22 | - 默认保留两版；仍被引用或含本地修改的旧版本额外保留并提示。未完成或无法确认安全的事务不得删除。
- prd.md:23 | - 将旧备份迁入 store；逐份完成完整性及恢复验证后删除已迁移原记录和不再引用的压缩对象，任何失败保留对应原件。
- prd.md:24 | - 未设置本机标记时按 Windows、WSL 或 Linux 自动选择。
- prd.md:26 | ## Acceptance Criteria
- prd.md:28 | - 跨进程验证本机环境选择和不同机器隔离；覆盖默认选择、临时覆盖和错误路径。
- prd.md:29 | - 验证更新、回滚、恢复、跨环境引用、分散记录汇总及两版清理。
- prd.md:30 | - 验证旧数据迁移完整性，异常时保全原始数据。
- prd.md:37 | ## In Scope
- prd.md:41 | ## Out of Scope
- prd.md:45 | ## Risks / Deferred Items
- spec.md:4 | ## Objective and Success Criteria
- spec.md:8 | ## Architecture Boundaries and Responsibilities
- spec.md:12 | ## Project Structure / Affected Files
- spec.md:16 | ## Interfaces, Data Flow, and Contracts
- spec.md:22 | ## Invariants and Compatibility
- spec.md:26 | ## Validation and Error Semantics
- spec.md:30 | ## Code and Test Constraints
- spec.md:34 | ## Design Decisions and Alternatives
- plan.md:52 | ### Step 1 — 确认设计和迁移边界 [pending]
- plan.md:58 |   - [x] 核对备份导出、删除、压缩、去重 GC、迁移、purge、CLI 绑定和多 skill 事务调用方。
- plan.md:59 |   - [ ] 审阅计划并取得用户批准。
- plan.md:60 | - Acceptance: 计划覆盖全部用户需求及数据恢复。
- plan.md:65 | ### Step 2 — 本机环境选择 [pending]
- plan.md:71 |   - [ ] 确认用户配置目录和共享根的隔离；先写跨进程、默认、覆盖、隔离及异常测试，再实现。
- plan.md:72 | - Acceptance: 本机环境选择可切换并跨调用生效。
- plan.md:77 | ### Step 3 — store 版本与恢复 [pending]
- plan.md:83 |   - [ ] 测试多环境引用、两版淘汰、本地修改、多 skill、导出和故障回滚。
- plan.md:84 |   - [ ] 按备份记录逐项解压、校验及暂存 store，验证恢复等价后原子提交并删除对应旧记录；只有无剩余引用的对象才能清理。
- plan.md:85 |   - [ ] 验证失败及异常中断后可安全继续，不静默删除无法迁移的旧备份；无法归属版本的迁移记录保留，不作为普通旧版本淘汰。
- plan.md:86 |   - [ ] 实现每 skill 集中记录和公共事务数据引用，并维护所有备份 CLI、清理与恢复调用方。
- plan.md:87 | - Acceptance: 验收保留和恢复结果符合批准规则。

# Plan — 本机持久选择环境并将备份统一存入 store，按两版集中管理
> Task version: v1
> Status: in_progress

## Spec Pointers

- `spec.md`

## Reference Pointers

## Related Tasks

- 延续 `TaskFlowDocs/achieved/2026-12-25-shared-version-retention/` 的系统环境、两版和事务保护；本任务根据用户新要求修正备份布局。

## Skills / Tools Used

- [PRD] Declared `agent-skills:debugging-and-error-recovery` 用于区分系统环境识别及独立压缩备份的现状与预期。
- [Spec] Declared `agent-skills:planning-and-task-breakdown` 用于明确环境选择和备份迁移边界。
- [Plan] Declared `agent-skills:planning-and-task-breakdown` 用于按环境选择、备份、迁移和验证分解。
- [Test] Declared `agent-skills:test-driven-development` 用于先构建跨进程和故障注入测试，再实现行为。

## Capability Contributions

- [PRD] `agent-skills:debugging-and-error-recovery` | prd.md#Requirements | 根据环境与备份现状明确修复要求。
- [Spec] `agent-skills:planning-and-task-breakdown` | spec.md#Interfaces, Data Flow, and Contracts | 明确本机选择优先级与多 skill 事务材料的引用边界。
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Step 2 — 本机环境选择 | 确定选择隔离和跨进程验证。
- [Test] `agent-skills:test-driven-development` | plan.md#Step 3 — store 版本与恢复 | 设计引用保护、迁移等价和失败注入测试。

## Preconditions

- 用户已选择：被引用或修改的版本保留并提示；旧备份迁移且校验成功后删除对应原件；未设置标记时按系统自动选择。
- 当前工作树 `.worktrees/local-env-store-backups`，分支 `fix/local-env-store-backups`；不动主工作区已有修改。
- 路由依据 `TaskFlowDocs/repository-docs/index.md`；遵循 CONTRIBUTING.md 的隔离工作树、测试与双语文档要求及 CODE_STYLE.md 的文件安全约束。

## Plan Review

- Verdict: sound
- Coverage: PRD 环境选择验收由步骤 2 覆盖；store 恢复、两版、集中信息和旧数据迁移验收由步骤 3 覆盖。
- Verifiability: 步骤 2 通过独立进程和不同配置目录验证；步骤 3 通过迁移前后逐文件及元数据恢复等价、保留和失败注入验证。
- Layer ownership: 环境模块负责本机选择，备份和事务模块负责 store 与恢复；测试针对真实行为变化更新，不以更改断言掩盖问题。

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-29 10:00 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

### Step 1 — 确认设计和迁移边界

- Goal: 确定环境选择接口、store 布局、历史备份处置和引用保护。
- Dependencies: 用户三项选择已获得。
- Files: prd.md、spec.md、plan.md。
- Implementation checklist:
  - [x] 核对备份导出、删除、压缩、去重 GC、迁移、purge、CLI 绑定和多 skill 事务调用方。
  - [ ] 审阅计划并取得用户批准。
- Acceptance: 计划覆盖全部用户需求及数据恢复。
- Verification: 核对现有调用方、备份与测试。
- Rollback: 不修改实际数据，保留任务文档。
- Status: pending

### Step 2 — 本机环境选择

- Goal: 实现持久选择和明确覆盖顺序，不同步本机标记。
- Dependencies: 步骤 1 完成且计划批准。
- Files: 环境模块、CLI、测试和文档。
- Implementation checklist:
  - [ ] 确认用户配置目录和共享根的隔离；先写跨进程、默认、覆盖、隔离及异常测试，再实现。
- Acceptance: 本机环境选择可切换并跨调用生效。
- Verification: 聚焦测试与 CLI 验证。
- Rollback: 回退代码变更，保留共享清单。
- Status: pending

### Step 3 — store 版本与恢复

- Goal: 把备份集中于 store，处理版本、操作记录、迁移及恢复。
- Dependencies: 步骤 1 完成且计划批准。
- Files: 备份模块、操作调用方、相关测试和文档。
- Implementation checklist:
  - [ ] 测试多环境引用、两版淘汰、本地修改、多 skill、导出和故障回滚。
  - [ ] 按备份记录逐项解压、校验及暂存 store，验证恢复等价后原子提交并删除对应旧记录；只有无剩余引用的对象才能清理。
  - [ ] 验证失败及异常中断后可安全继续，不静默删除无法迁移的旧备份；无法归属版本的迁移记录保留，不作为普通旧版本淘汰。
  - [ ] 实现每 skill 集中记录和公共事务数据引用，并维护所有备份 CLI、清理与恢复调用方。
- Acceptance: 验收保留和恢复结果符合批准规则。
- Verification: 聚焦测试、全量测试、打包、类型检查与审计。
- Rollback: 保留原始数据及测试证据，不清理真实用户文件。
- Status: pending

## Checkpoints

## Verification / Review

- 本机环境选择：新增配置读写和 CLI `env-use`，跨进程选择及临时覆盖聚焦测试通过；环境测试运行 23 项通过。尚需完成同步目录链接别名安全、文档和完整检查。
- 备份：新增 store 布局回归测试，按预期失败，证明当前备份仍在 store 外；迁移、集中索引和恢复尚未实现。
- 继续执行：增加本机目录链接到共享根的拒绝测试、环境变量覆盖与错误参数检查；本次环境测试完整运行 24 项通过，后续改动的 3 项聚焦测试通过；双语 README 和项目 sm 技能已补说明。备份尚无实现，store 布局测试仍为 red。
- 备份迁移新增只读预检：校验每条旧索引及内容、识别跨记录共享对象，记录完整备份目录指纹并拒绝无法无损迁移的 NTFS 附加流；共享对象、目录内容变更及损坏时保留原件的聚焦测试通过。尚未实现迁移写入、删除和集成。

## Change Log

- 用户确认三项选择：额外保护引用和本地修改；已验证迁移后删除旧原件；无标记时系统自动选择。
- 已核对迁移、导入、abandon、local、bind、adopt、share、Lark、sync-cli、install/update/remove、purge、move 和备份命令调用方；多 skill 事务保留公共材料引用。
- 已批准 v1。先实现部分本机环境选择，备份测试处于 red；未对真实用户数据执行迁移。

## Follow-ups

## Version History

- v1 — planning.

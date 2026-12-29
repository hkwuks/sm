# Plan — 本机环境与 skill 版本备份
> Task version: v2
> Status: completed

## Spec Pointers

- `spec.md`

## Reference Pointers

## Related Tasks

- 延续 `TaskFlowDocs/achieved/2026-12-25-shared-version-retention/` 的系统环境、两版和事务保护；本任务根据用户新要求修正备份布局。

## Version Inheritance

- prd.md:5 | revised | prd.md#Goal | 根据用户纠正，版本放 store，备份信息放 backup。
- prd.md:18 | retained | prd.md#Requirements
- prd.md:20 | retained | prd.md#Requirements
- prd.md:21 | revised | prd.md#Requirements | 纠正信息文件位置为 backup。
- prd.md:22 | retained | prd.md#Requirements
- prd.md:23 | revised | prd.md#Requirements | 只将独有 skill 内容恢复到 store，信息保留在 backup。
- prd.md:24 | retained | prd.md#Requirements
- prd.md:26 | retained | prd.md#Acceptance Criteria
- prd.md:28 | retained | prd.md#Acceptance Criteria
- prd.md:29 | revised | prd.md#Acceptance Criteria | 验证 backup 集中信息及不重复保存。
- prd.md:30 | retained | prd.md#Acceptance Criteria
- prd.md:37 | retained | prd.md#In Scope
- prd.md:41 | retained | prd.md#Out of Scope
- prd.md:45 | retained | prd.md#Risks / Deferred Items
- spec.md:4 | revised | spec.md#Objective and Success Criteria | 按用户纠正区分 store 与 backup。
- spec.md:8 | revised | spec.md#Architecture Boundaries and Responsibilities | 备份信息不再写 store。
- spec.md:12 | retained | spec.md#Project Structure / Affected Files
- spec.md:16 | revised | spec.md#Interfaces, Data Flow, and Contracts | 更新版本和备份信息的位置。
- spec.md:22 | retained | spec.md#Invariants and Compatibility
- spec.md:26 | revised | spec.md#Validation and Error Semantics | 独有 skill 恢复到 store，信息恢复到 backup。
- spec.md:30 | retained | spec.md#Code and Test Constraints
- spec.md:34 | retained | spec.md#Design Decisions and Alternatives
- plan.md:52 | retained | plan.md#Step 1 — 确认设计和迁移边界
- plan.md:58 | retained | plan.md#Step 1 — 确认设计和迁移边界
- plan.md:59 | retained | plan.md#Step 1 — 确认设计和迁移边界
- plan.md:60 | retained | plan.md#Step 1 — 确认设计和迁移边界
- plan.md:65 | retained | plan.md#Step 2 — 本机环境选择
- plan.md:71 | retained | plan.md#Step 2 — 本机环境选择
- plan.md:72 | retained | plan.md#Step 2 — 本机环境选择
- plan.md:77 | revised | plan.md#Step 3 — store 版本与 backup 恢复信息 | 纠正备份信息位置。
- plan.md:83 | retained | plan.md#Step 3 — store 版本与 backup 恢复信息
- plan.md:84 | revised | plan.md#Step 3 — store 版本与 backup 恢复信息 | 校验后将信息保存于 backup，不重复复制已有版本。
- plan.md:85 | retained | plan.md#Step 3 — store 版本与 backup 恢复信息
- plan.md:86 | retained | plan.md#Step 3 — store 版本与 backup 恢复信息
- plan.md:87 | retained | plan.md#Step 3 — store 版本与 backup 恢复信息

## Skills / Tools Used

- [PRD] Declared `agent-skills:debugging-and-error-recovery` 用于区分系统环境识别及独立压缩备份的现状与预期。
- [Spec] Declared `agent-skills:planning-and-task-breakdown` 用于明确环境选择和备份迁移边界。
- [Plan] Declared `agent-skills:planning-and-task-breakdown` 用于按环境选择、备份、迁移和验证分解。
- [Test] Declared `agent-skills:test-driven-development` 用于先构建跨进程和故障注入测试，再实现行为。

## Capability Contributions

- [PRD] `agent-skills:debugging-and-error-recovery` | prd.md#Requirements | 根据环境与备份现状明确修复要求。
- [Spec] `agent-skills:planning-and-task-breakdown` | spec.md#Interfaces, Data Flow, and Contracts | 明确本机选择优先级与多 skill 事务材料的引用边界。
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Step 2 — 本机环境选择 | 确定选择隔离和跨进程验证。
- [Test] `agent-skills:test-driven-development` | plan.md#Step 3 — store 版本与 backup 恢复信息 | 设计引用保护、迁移等价和失败注入测试。

## Preconditions

- 用户已选择：被引用或修改的版本保留并提示；旧备份迁移且校验成功后删除对应原件；未设置标记时按系统自动选择。
- 当前工作树 `.worktrees/local-env-store-backups`，分支 `fix/local-env-store-backups`；不动主工作区已有修改。
- 路由依据 `TaskFlowDocs/repository-docs/index.md`；遵循 CONTRIBUTING.md 的隔离工作树、测试与双语文档要求及 CODE_STYLE.md 的文件安全约束。

## Plan Review

- Verdict: sound
- Coverage: PRD 环境选择验收由步骤 2 覆盖；store 版本、backup 集中信息、两版和旧数据迁移验收由步骤 3 覆盖。
- Verifiability: 步骤 2 通过独立进程和不同配置目录验证；步骤 3 通过迁移前后逐文件及元数据恢复等价、保留和失败注入验证。
- Layer ownership: 环境模块负责本机选择；store 负责 skill 版本，backup 负责备份信息；测试按用户纠正的存储契约验证，不以更改断言掩盖问题。

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-29 10:51 +0800
- Approved version: v2
- Approved scope: PRD / Spec / Plan

## Steps

### Step 1 — 确认设计和迁移边界

- Goal: 确定环境选择接口、store 布局、历史备份处置和引用保护。
- Dependencies: 用户三项选择已获得。
- Files: prd.md、spec.md、plan.md。
- Implementation checklist:
  - [x] 核对备份导出、删除、压缩、去重 GC、迁移、purge、CLI 绑定和多 skill 事务调用方。
  - [x] 审阅计划并取得用户批准。
- Acceptance: 计划覆盖全部用户需求及数据恢复。
- Verification: 核对现有调用方、备份与测试。
- Rollback: 不修改实际数据，保留任务文档。
- Status: done

### Step 2 — 本机环境选择

- Goal: 实现持久选择和明确覆盖顺序，不同步本机标记。
- Dependencies: 步骤 1 完成且计划批准。
- Files: 环境模块、CLI、测试和文档。
- Implementation checklist:
  - [x] 确认用户配置目录和共享根的隔离；先写跨进程、默认、覆盖、隔离及异常测试，再实现。
- Acceptance: 本机环境选择可切换并跨调用生效。
- Verification: 聚焦测试与 CLI 验证。
- Rollback: 回退代码变更，保留共享清单。
- Status: done

### Step 3 — store 版本与 backup 恢复信息

- Goal: store 保留 skill 版本，backup 集中保存备份信息，不再生成压缩备份；处理迁移及恢复。
- Dependencies: 步骤 1 完成且计划批准。
- Files: 备份模块、操作调用方、相关测试和文档。
- Implementation checklist:
  - [x] 测试多环境引用、两版淘汰、本地修改、多 skill、导出和故障回滚。
  - [x] 按备份记录逐项解压和校验：已有的 store 版本直接复用，独有的 skill 内容恢复为 store 版本；备份信息存于 backup，验证恢复等价后才删除对应旧压缩记录，仅清理无引用对象。
  - [x] 验证失败及索引提交后的异常中断可安全重试；无法归属版本的迁移记录保留，不作为普通旧版本淘汰。
  - [x] 实现统一的备份信息索引和公共事务引用保护，并维护所有备份 CLI、清理与恢复调用方。
- Acceptance: 验收保留和恢复结果符合批准规则。
- Verification: 聚焦测试、全量测试、打包、类型检查与审计。
- Rollback: 保留原始数据及测试证据，不清理真实用户文件。
- Status: done

## Checkpoints

## Verification / Review

- 本机环境选择：新增配置读写和 CLI `env-use`，跨进程选择及临时覆盖聚焦测试通过；环境测试运行 23 项通过。尚需完成同步目录链接别名安全、文档和完整检查。
- 备份：新增 store 布局回归测试，按预期失败，证明当前备份仍在 store 外；迁移、集中索引和恢复尚未实现。
- 继续执行：增加本机目录链接到共享根的拒绝测试、环境变量覆盖与错误参数检查；本次环境测试完整运行 24 项通过，后续改动的 3 项聚焦测试通过；双语 README 和项目 sm 技能已补说明。备份尚无实现，store 布局测试仍为 red。
- 备份迁移新增只读预检：校验每条旧索引及内容、识别跨记录共享对象，记录完整备份目录指纹并拒绝无法无损迁移的 NTFS 附加流；共享对象、目录内容变更及损坏时保留原件的聚焦测试通过。尚未实现迁移写入、删除和集成。
- v2 用户纠正 backup 与 store 的职责；修正了错误的 store 信息文件测试，并为已有 store 版本添加内容和目录结构一致性检查。旧备份核验和 store 版本复用的两项聚焦测试通过；迁移写入、备份索引集中、清理和完整回归仍未完成。
- v2 继续：补充旧普通目录备份的 store 版本复用检查；普通目录及压缩格式两项聚焦测试通过。此检查只读，不执行迁移或清理。
- v2 本轮：新增 `backup-migrate` 精确预览/确认流程；纯链接及可识别单 skill 旧压缩记录可转为 backup 普通信息并引用或恢复 store 版本。迁移后再次导出核验，再删除对应旧压缩记录，仅回收已迁移且无引用对象；剩余无法识别的记录明确跳过。五项隔离迁移、恢复和 CLI 测试通过；预览后 store 改动、额外信息冲突等保护测试也通过。
- 实现：新备份的 skill 内容位于 store，恢复信息集中在 backup 下的单一索引；使用一个总索引代替每 skill 一个索引文件，更彻底地满足信息集中要求，多 skill 操作记录会受全部关联版本保护。旧的压缩记录仅用于显式迁移和恢复。
- 回归：`npm test` 共 173 项，166 通过、7 跳过、0 失败；`npm run typecheck` 通过；`npm audit --audit-level=high` 在获准联网后通过，0 个漏洞。Windows 中断注入测试验证索引写入后异常退出可安全重试；并测试 store 修改、重复内容、多 skill 和迁移后的恢复。
- 断言与 fixture 变更：由备份测试层负责的旧压缩写入 fixture 改为测试专用的历史格式构造器，生产代码不再生成压缩包；旧测试直接枚举目录获取备份名的假设随统一索引契约变化，改用公开备份列表。仍验证备份导出后的实际内容和原始清单，而非降低恢复要求。
- `npm run verify:package` 获准联网后通过 npm 和 pnpm 隔离安装及 CLI 操作验证。首次审计及打包验证均受沙箱网络限制；联网重跑通过。未操作实际用户备份或配置；真实 WSL 未进行端到端测试。

## Change Log

- 用户确认三项选择：额外保护引用和本地修改；已验证迁移后删除旧原件；无标记时系统自动选择。
- v2 按用户纠正：store 只保留 skill 版本，backup 保存集中备份信息；不再生成压缩备份，替代此前错误的备份信息写入 store 设计。
- 已核对迁移、导入、abandon、local、bind、adopt、share、Lark、sync-cli、install/update/remove、purge、move 和备份命令调用方；多 skill 事务保留公共材料引用。
- 已批准 v1。先实现部分本机环境选择，备份测试处于 red；未对真实用户数据执行迁移。

## Follow-ups

## Version History

- v1 — planning.

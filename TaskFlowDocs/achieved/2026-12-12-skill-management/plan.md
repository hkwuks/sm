# Plan — 安全复用与 skill 管理
> Task version: v1
> Status: completed

## Spec Pointers
- `spec.md`

## Reference Pointers
- `README.md`、`README.zh-CN.md`、`CONTRIBUTING.md`、`CODE_STYLE.md`、`.github/pull_request_template.md`。
- `src/skillmgr.mts`、`src/targets.mts`、`src/ownership.mts` 和 `skills@1.10.1` 的公开类型。

## Related Tasks
- TF-20261211-2d4571：已验收的 Agent 路径与共享能力，本任务不改写其历史记录。
- TF-20261211-7c0232：已有 skills/tar 高危依赖事项；本任务核实依赖影响，未验证修复前保持独立未完成。
- TF-20261211-637871：已验收的项目 skill；本次仅同步仓库中指导新命令的指令。

## Skills / Tools Used
- [PRD] Unaided — considered: requirements elicitation；用户确认删除、共享保留和迁移决策，复用已复现缺陷证据。
- [Spec] Declared `agent-skills:api-and-interface-design` — 梳理 API 所有权、安全边界和可见错误语义。
- [Plan] Declared `agent-skills:planning-and-task-breakdown` — 按依赖拆分复用验证、问题修复、删除、迁移和交付检查。
- [Test] Unaided — considered: testing strategy；设计独立文件系统、状态一致性和失败注入验证。

## Capability Contributions
- [Spec] `agent-skills:api-and-interface-design` | spec.md#Interfaces, Data Flow, and Contracts | 定义预览、确认和所有权边界。
- [Plan] `agent-skills:planning-and-task-breakdown` | plan.md#Step 4 — 安全删除 | 拆分独立可验收的删除和回滚步骤。

## Preconditions
- 用户已明确选择单 Agent 删除、最后共享引用另问、本地修改先停并展示、目标目录先预览备份再迁移。
- 不改动真实 Agent 配置、真实 skill、已发布包和其他管理器锁；如发布需遵循既有仓库发布流程。

## Plan Review
- Verdict: sound
- Coverage: AC1 Step 1；AC4 Steps 2、6；AC2 Step 4；AC3 Step 5；AC5 Steps 1–7；AC6 Steps 1、7。
- Verifiability: 每步用独立目录与真实公开 API/CLI 或注入失败检查最终文件和清单；更新、删除、迁移拒绝分支检查无写入与恢复；发布包通过隔离安装。
- Layer ownership: skills API 负责其公开能力；sm 对自定义状态和数据保护负责；测试不通过修改安全断言或外部锁来取得成功。

## Approval
- Status: approved
- Approved by: user
- Approved at: 2026-12-12 12:17 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

### Step 1 — 对比并安全复用公开 API
- Goal: 用可复现证据确定并实际接入能保留 sm 语义的 skills API。
- Dependencies: 当前计划批准。
- Files: CLI、适配模块、测试。
- Implementation checklist:
  - [x] 对比 listSkills、removeSkills、detectAgents、searchSkills 的目标路径、锁、错误和副作用。
  - [x] 实际接入适用能力，删除等价的重复代码；不适用的调用记录具体原因，不伪造复用率。
- Acceptance: AC1、AC5。
- Verification: 公共 API 隔离测试与现有回归测试。
- Rollback: 回退 API 接入。
- Status: done

### Step 2 — 预览与列表修复
- Goal: 已登记未安装可见；共享内容本地修改仍可预览但不能覆盖。
- Dependencies: Step 1 的数据边界。
- Files: CLI 和测试。
- Implementation checklist:
  - [x] 在共享模式先显示当前与上游差异和基线不一致信息，再拒绝不安全应用。
  - [x] 合并已登记状态与真实路径，显示缺失/待安装项。
- Acceptance: AC4、AC5。
- Verification: 隔离复现和安全拒绝后文件字节及 manifest 不变。
- Rollback: 回退该步骤。
- Status: done

### Step 3 — 事务与备份基础
- Goal: 明确备份路径、状态快照、确认后再次验证和可恢复事务。
- Dependencies: Step 1 的所有权分析。
- Files: CLI、必要的事务模块和测试。
- Implementation checklist:
  - [x] 实现按任务范围保存内容、链接信息和清单的备份；跨盘使用可验证复制，防冲突与路径越界。
  - [x] 验证中途错误、保存失败、用户取消和恢复材料保留。
- Acceptance: AC2、AC3、AC5。
- Verification: 在独立目录注入失败并核对文件树和 manifest。
- Rollback: 回退事务代码，真实数据不受影响。
- Status: done

### Step 4 — 安全删除
- Goal: 提供单 Agent 删除与最后共享引用的单独确认。
- Dependencies: Steps 1–3。
- Files: CLI、类型、测试。
- Implementation checklist:
  - [x] `rm` 先预览；apply 时重新验证、锁定并确认；识别同物理目录和其他登记引用。
  - [x] 本地修改或未知基线时展示差异后停止；最后引用是否删除共享内容单独确认。
- Acceptance: AC2、AC5。
- Verification: 独立副本、共享多引用/最后引用、同路径、修改、取消、外部所有权及注入失败集成测试。
- Rollback: 利用 Step 3 的备份和事务恢复。
- Status: done

### Step 5 — 已登记 Agent 目标迁移
- Goal: 预览、备份并整体迁移该 Agent 的受管理 skill。
- Dependencies: Steps 1–3。
- Files: 目标管理、CLI 和测试。
- Implementation checklist:
  - [x] 显示旧/新路径、每个受管理项、冲突、共享引用及备份位置；apply 前拒绝未知基线、已修改或冲突。
  - [x] 迁移完成后更新清单并核对；失败恢复，未登记文件和其他 Agent 保留。
- Acceptance: AC3、AC5。
- Verification: 多 skill、共享与独立、跨盘、同路径、冲突、junction 修改和失败恢复。
- Rollback: 从已校验备份恢复文件、链接和清单。
- Status: done

### Step 6 — 双语文档与项目 skill
- Goal: 清楚说明命令、数据所有权、共享影响及中断恢复。
- Dependencies: Steps 1–5 的实际行为。
- Files: README.md、README.zh-CN.md、skills/sm/SKILL.md。
- Implementation checklist:
  - [x] 更新删除、迁移、待安装状态和 `.sm-old-*`/`.sm-new-*` 恢复说明。
  - [x] 明确旧 npm 版本与新布局不兼容及当前可恢复的升级路径。
- Acceptance: AC4、AC6。
- Verification: 双语逐项核对 CLI help 和实际错误；验证 skill 格式。
- Rollback: 回退文档。
- Status: done

### Step 7 — 集成、打包与交付
- Goal: 完整验证、代码审查并准备 PR 和版本交付。
- Dependencies: Steps 1–6。
- Files: 测试、包与任务记录。
- Implementation checklist:
  - [x] 运行 typecheck、全量测试、npm pack、信息性 npm audit，并在隔离环境安装包运行实际流程。
  - [x] 审核现有 npm 版本限制与发布路径，检查未包含用户数据；按 PR 模板准备验证和局限。
- Acceptance: AC5、AC6。
- Verification: Windows 和 Linux CI、隔离包运行、git diff 检查、审计结果。
- Rollback: 保留 main 和用户备份；不自行更新真实安装。
- Status: done

## Checkpoints
- Steps 1–2 完成后检查 API 语义和本地修改保护；Steps 3–5 完成后演练共享删除与迁移失败恢复；Step 7 进行包与 CI 验证。

## Verification / Review
- v1 进行中：调用 skills 公开 `searchSkills` 和 `detectAgents`，用隔离实验确认 `listSkills`/`removeSkills` 只能依据其自身目标和锁文件，不能直接替代 sm 自定义状态操作；无可安全移除的同语义删除代码，不虚报代码减少。
- v1 进行中：登记未安装列表、共享内容本地修改预览、删除预览/取消、独立副本、共享多引用和最后引用、非 TTY、安全备份及失败回滚测试通过；当前 52 项测试通过。
- v1 进行中：目标迁移多 skill、同路径引用、已修改/冲突和保存失败回滚已进行隔离测试；已使用真实 CLI 从 D 盘迁移至 C 盘，并验证交互删除和备份；隔离目录已清理。
- 上一轮隔离实验已复现 list、共享 diff、目标变更及旧 npm 版本不兼容；本轮仍需基于新实现验证。
- 公开 API 对照实验：installSkills/listSkills/removeSkills 在 project/.agents/skills 内处理锁定 skill；另一个自定义目录中的同名文件不受影响，因此不能将 removeSkills 直接当作 sm 自定义路径删除实现。

- 依赖实验：在独立项目覆盖 tar 至 8.1.7 后审计为 0，真实 tar.gz 安装通过；但将带 overrides 的模拟包安装到另一项目时解析回 tar 7.5.24，故 root overrides 不能证明发布包安全；含 npm-shrinkwrap 的模拟包在消费者中同样解析回 tar 7.5.24。捆绑 tar 8 的实验审计为 0，但 npm ls 报依赖范围不匹配，不能当作完整修复。tar 8 存在上游公开的破坏性 API 变更，需验证消费者实际依赖树。

- 验证：`npm run typecheck`、`npm test`（52 通过）、`npm pack --dry-run`、`git diff --check` 通过；隔离包安装后完成 init、target、add-source、list 和 rm 预览；项目 skill YAML 前置信息有效。首次包测试因测试数据目录未创建而失败，创建后重跑通过。
- 审计：`npm audit --audit-level=high` 报 2 个高危依赖（skills / tar）；不是本次新增依赖，消费者侧有效修复尚未确认。GitHub PR #7 的 Windows 和 Ubuntu 验证均通过；安全作业为信息性，不表示审计无漏洞。

- 合并已包含 tar 修复的 main（f716637）后，重新执行 npm ci、类型检查、52 项测试、Windows 隔离 npm/pnpm 安装和 npm audit：实际 tar 8.1.7，审计 0 条。TF-20261211-7c0232 已由 PR #8 交付并归档；上述旧审计是合并前的历史记录。

## Change Log
- v1：用户确认删除及迁移策略，保留数据和其他 Agent 的独立性。

## Follow-ups
- 已有依赖漏洞事项 TF-20261211-7c0232 独立跟踪。

## Version History
- v1 — planning.

# Plan — 接管 Lark 与 agent-browser
> Task version: v1
> Status: ready

## Spec Pointers

- `prd.md`、`spec.md`

## Reference Pointers

- `src/skillmgr.mts`：原生所有者、adopt/share、快照和联动升级。
- `src/ownership.mts`、`src/targets.mts`：外部锁及 Agent 目标。
- `CONTRIBUTING.md`、`CODE_STYLE.md`：测试、PR、文件保护和严格 TypeScript。

## Related Tasks

- 已归档 TF-20261212-12cdb1：已有 CLI 联动升级可复用，但此前显式排除原生所有者。
- 已归档 TF-20261212-c81248：目标迁移和备份能力可复用。

## Skills / Tools Used

- [PRD] Declared `spec-driven-development`：明确已选集合、外部归属及可验收目标。
- [Spec] Declared `api-and-interface-design`：定义接管、基线和显式 CLI 更新边界。
- [Plan] Declared `planning-and-task-breakdown`：拆分隔离开发、包验证和本机落地。
- [Test] Declared `test-driven-development`：先验证状态漂移、回滚和来源保护。

## Capability Contributions

- [PRD] `spec-driven-development` | prd.md#Acceptance Criteria | 将选择范围、备份和不新增拆成可检验条件。
- [Spec] `api-and-interface-design` | spec.md#Interfaces, Data Flow, and Contracts | 固定直接命令、真实基线和包管理归属。
- [Plan] `planning-and-task-breakdown` | plan.md#Step 1 — 隔离实现 | 将代码交付与真实迁移分步。
- [Test] `test-driven-development` | plan.md#Step 2 — 成品验证 | 要求覆盖拒绝、漂移、故障恢复和真实包。

## Preconditions

- 用户已选历史名单、入口式 agent-browser、pnpm CLI 更新，以及新版替代三个旧 Lark 入口。
- 无额外 skill、Agent、DSH 或系统目录写入；本机变更前完成完整备份和实际预览。

## Plan Review

- Verdict: sound
- Coverage: 明确选择、已安装版本、真实基线、共享、旧入口、外部锁与回退。
- Verifiability: 使用隔离文件树和真实成品包验证正反路径，本机以文件哈希、链接和清单验收。
- Layer ownership: 包管理器仅管理 CLI，sm 管理显式接管的 skill，其他所有者与锁不变。

## Approval

- Status: requested
- Approved by: pending
- Approved at: pending
- Approved version: pending
- Approved scope: pending

## Steps

### Step 1 — 隔离实现

- Goal: 构建显式接管与版本保护，支持批次直接预览。
- Dependencies: 已确认的用户选择与 v1 计划。
- Files: TypeScript 源码、针对性测试、双语 README 和项目 skill。
- Implementation checklist:
  - [ ] 先覆盖选择边界、实际来源/路径、未知基线、保留本地差异与外部锁。
  - [ ] 实现 `sm adopt lark --agent ...` 与 `sm adopt agent-browser --agent ...` 的显式接管、可读共享链接、三旧入口备份及删除和状态核对。
  - [ ] 覆盖 agent-browser 动态指南、pnpm 包归属、版本映射及 CLI 漂移。
- Acceptance: 预览与应用一致，失败可恢复，其他外部所有者保持保护。
- Verification: 单项红绿测试、typecheck 与完整测试。
- Rollback: 回退工作树修改；不触碰真实用户目录。
- Status: pending

### Step 2 — 成品验证

- Goal: 在隔离安装包和 Windows fixture 验证真实命令及受保护批次。
- Dependencies: Step 1。
- Files: npm/pnpm 安装包及测试夹具。
- Implementation checklist:
  - [ ] 验证多 Agent 选择、来源缺失、上游新增或删除、旧入口和无可验证基线。
  - [ ] 验证故障注入、恢复、外部漂移、CLI 版本、共享链接及跨 skill 相对引用。
  - [ ] 运行仓库必需检查和打包验证。
- Acceptance: 真实安装包直连命令在 Windows 可运行，覆盖成功与拒绝路径。
- Verification: `npm ci`、`npm run typecheck`、`npm test`、`npm run verify:package`、`npm audit --audit-level=high`。
- Rollback: 删除自行创建且已确认的临时夹具。
- Status: pending

### Step 3 — 本机备份和接管

- Goal: 只接管用户已选 Agent 与现有范围，按新版处理三个旧入口。
- Dependencies: Step 2；核验精确目标、版本、备份和预览。
- Files: 用户选定的 skill 目录、共享存储及 manifest。
- Implementation checklist:
  - [ ] 完整备份并验证用户范围，包括旧入口、现有本地额外文件、manifest 与链接。
  - [ ] 直接命令展示真实差异和影响后安全接管；无法合并的变更停下并报告。
  - [ ] 检查 sm 状态、各 Agent 目录、哈希、发现行为及 pnpm 包版本；没有新增未选 skill。
- Acceptance: 结果可用且可恢复；上游新版同步以本地修改保护和已验证 CLI 映射为前提。
- Verification: 实际清单与文件检查、只读 `sm` 预览和可用的宿主发现验证。
- Rollback: 以备份和 manifest 恢复受影响对象；发现并发变更时停止覆盖式恢复。
- Status: pending

## Verification / Review

- 当前事实：历史提交与本机迁移前备份的 Lark 名单一致；已安装 CLI 内置 25 个当前入口，另外三个为上游删除的旧转发入口。

## Change Log

- v1：用户选择以新版取代三个旧入口，其余仅处理原有选择；保留 agent-browser 动态指南。

## Follow-ups

- DSH 不在本机操作范围；WSL 留待目标机器验证。
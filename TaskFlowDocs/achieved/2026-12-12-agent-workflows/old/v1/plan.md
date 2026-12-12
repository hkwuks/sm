# Plan — Agent 宿主审批与完整的 sm 管理流程
> Task version: v1
> Status: checking

## Spec Pointers

- `spec.md`

## Reference Pointers

- `src/skillmgr.mts`、`src/targets.mts`、`src/ownership.mts`、`src/skillmgr.test.mts`、`src/targets.test.mts`
- `CONTRIBUTING.md`、`CODE_STYLE.md`、`TaskFlowDocs/repository-docs/index.md`
- 两宿主官方文档已经查阅，依据及边界见 PRD 的 External Facts。

## Related Tasks

- TF-20261212-12cdb1 — 独立的后续联动升级。首版支持 npm 和 pnpm；已有核实的 CLI 版本与 skill ref 映射且可升级时，提示用户是否将 CLI 加入预览。
- TF-20261212-941d37 — 上一项管理任务已归档，提供了删除、共享副本询问和迁移事务。本任务交付跨宿主的通用管理入口和实际人机审批。
- TF-20261211-637871 — 项目 skill 的现有交付记录，新入口需同步到项目内的 skill。

## Skills / Tools Used

- [PRD] Unaided — 根据用户三项选择和实际命令路径编写验收范围；considered: requirements elicitation
- [Spec] Unaided — 根据现有事务和已查官方文档划分责任与权限边界；considered: architecture and design
- [Plan] Declared `planning-and-task-breakdown` — 先验证最大技术风险，再按端到端的操作分步交付。
- [Test] Unaided — 用成功、拒绝、过期和写入失败前后的状态设计用例；considered: testing strategy

## Capability Contributions

- [Plan] `planning-and-task-breakdown` | plan.md#Steps | 先用无副作用操作验证宿主审批，再分批打通查询与安装、更新与迁移、删除与共享清理，并把每批的验收、验证和撤回条件写进步骤。

## Preconditions

- Todo `TF-20261212-d78105`，本地关联工作树，分支 `feature/agent-workflows`，基于 `main@7acc818`。
- 在工作树中建立隔离的测试目录、Agent 配置与测试上游。官方验证命令使用 Node.js 22.20 或更新版本。为 WSL 建立原生测试运行时或使用已确认可用、经授权的等价 WSL 环境。
- 使用人工审批策略完成验收。出现同账号直写、程序化批准或无法绑定真实状态的写入路径时，应关闭该路径并记录原因。
- 本计划获批准后开始实现。

## Plan Review

- Verdict: sound
- Coverage: AC1 由 Step 2–5 的逐命令预览和文件快照验收覆盖。AC2 由 Step 2 的初始化、登记和首次安装、Step 3 的更新和迁移、Step 4 的删除与清理覆盖。AC3 由 Step 1 的实际通道验证和 Step 5 的正式包复验覆盖。AC4 由 Step 4 覆盖。AC5 由 Step 2–4 的所有权、审批后状态复核、过期与重放、并发、备份和失败恢复验证覆盖。AC6 由 Step 5 覆盖。
- Verifiability: Step 1 以实际界面及夹具状态证明批准通道。Step 2 对真实 CLI 进程分别核对 JSON、零写入和目标内容。Step 3 分别核对拒绝与恢复、备份及未托管文件。Step 4 逐次核对引用与实体内容。Step 5 独立核对正式包、文档与真实宿主流程。
- Layer ownership: CLI 与宿主只提供入口和确认界面。计划执行端拥有状态复核、锁及恢复。测试从实际入口读回文件和记录，无需改写生产清单、基线或测试期望来获得通过。

## Approval

- Status: approved
- Approved by: user
- Approved at: 2026-12-12 14:48 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

先验证宿主的确认和执行边界。再依次交付可独立验收的基础管理、更新迁移、删除清理和安装包。

### Step 1 — 验证两宿主审批通道

- Goal: 用隔离夹具验证人工确认、请求约束和通道保护。
- Dependencies: Plan v1 获批。
- Files: `spec.md`、必要的隔离测试夹具与测试记录。
- Implementation checklist:
  - [ ] 在 Claude Code／WSL 与 Codex／Windows 中分别配置一次性测试集成；审批对象只允许写入指定夹具。
  - [ ] 各验证一次明确允许、拒绝和无可用人机审批，同时检查普通调用方不能越过受保护入口。
  - [ ] 记录版本、真实界面证据、状态变化、信任边界和经验证的接口；审批边界仍不可用时保留预览，并解决宿主阻塞再接入写入。
- Acceptance: AC3 的通道证明完成；测试成功只出现于明确人工允许的夹具请求，拒绝和无审批前后状态一致。
- Verification: 实际打开两个宿主的会话，用每次独立重置的夹具测试，保留批准摘要与成功或拒绝前后的目标路径和内容校验结果。
- Rollback: 停止测试集成；移除经过核对的仓库内临时路径，不动个人配置。
- Status: blocked

### Step 2 — 打通查询、初始化、登记及安装

- Goal: 提供显式的结构化 CLI 查询和预览；从空夹具到已登记、已安装的单条路径可运行。
- Dependencies: Step 1 先确定接入契约。若单个宿主仍受阻，可以继续实现通用 CLI 和已验证入口，受阻宿主的写入保持关闭。
- Files: `src/skillmgr.mts`、计划及宿主接口模块、对应测试。
- Implementation checklist:
  - [x] 建立结构化查询、计划、状态复核及应用结果协议；区分只读预览和实际执行入口。
  - [x] 将初始化、首次设置目标、登记现有来源和首次安装接入；终端菜单和显式命令调用同一套交互与写入逻辑。
- Acceptance: AC1 的查询及本步操作可无 TTY 使用；AC2 的正负路径能分别留下预期的配置、清单及技能文件或零写入结果。
- Verification: 启动实际 CLI 子进程关闭 stdin，解析 JSON；比较初始化前后、已有文件登记和缺失安装的目标快照。逐个写入口验证存在真实批准时的写入、拒绝或无批准时的零写入，以及外部所有权保护。
- Rollback: 撤回统一路由和本步模块；测试仅落在夹具。
- Status: done

### Step 3 — 打通更新和目录迁移

- Goal: 在保持已有事务行为的前提下接入更新和已有目标迁移。
- Dependencies: Step 2。
- Files: `src/skillmgr.mts`、`src/targets.mts`、相应测试。
- Implementation checklist:
  - [x] 让独立模式及共享模式的更新展示并批准实际差异、共享范围与准确版本。
  - [x] 将新旧目标、迁移文件、备份和重叠提示绑定到迁移计划；实现审批后的状态校验和事务复用。
- Acceptance: AC1／AC2 的更新及迁移成立；AC5 的变动与失败场景可观察，备份匹配变更前内容。
- Verification: 独立与共享更新对比文件快照及链接；以有未托管文件的测试目录验收迁移。模拟审批期间的文件、链接、版本、所有权、共享引用变化和事务失败。单独验证过期、重放和两次并发应用，核对拒绝或恢复后的路径、内容与清单。
- Rollback: 恢复上一步可用入口；用已有事务备份和恢复检查夹具。
- Status: done

### Step 4 — 打通删除和独立清理

- Goal: 安全移除单 Agent 引用，并对物理共享数据进行独立审批。
- Dependencies: Step 2、Step 3。
- Files: `src/skillmgr.mts`、计划处理器与测试。
- Implementation checklist:
  - [x] 为独立副本和共享引用接入同一预览、审批和应用流程。
  - [x] 生成单独的清理计划，并独立确认；在清理锁内重新确认无任何活跃引用。
- Acceptance: AC2 的删除与清理成立，AC4 成立，AC5 的本地修改、并发和恢复在删除路径有效。
- Verification: 在双引用夹具分别移除第一个和最后一个；批准和拒绝独立清理时分别验证文件保留或消失、备份内容和清单；确认新引用、原目录变化及重复调用阻止清理。
- Rollback: 撤回新的删除审批路由；用现有备份恢复演练夹具。
- Status: done

### Step 5 — 安装包、双宿主回归与使用文档

- Goal: 从正式打包产物走完整工作流，交付双语文档与项目 skill。
- Dependencies: Step 1–4。
- Files: `README.md`、`README.zh-CN.md`、`skills/sm/SKILL.md`、涉及的包清单和测试。
- Implementation checklist:
  - [x] 更新 CLI 帮助、项目 skill 与双语安装和使用文档，注明当前支持的宿主与终端回退。
  - [ ] 在 Windows 和 WSL 用隔离配置验收正式包，再用真实宿主做一次同意、拒绝和手动回退；覆盖所有操作的命令级结果，逐项比对无 TTY JSON 预览前后的配置、清单和技能目录。
  - [ ] 比对 AC1–AC6，记录公用检查、漏项、已知限制及版本基线。
- Acceptance: AC1–AC6 全部通过，结果可区分 CLI 单测、打包结果及真人宿主验收。
- Verification: 按仓库规则运行 `npm ci`、`npm run typecheck`、`npm test`、`npm run verify:package`、`npm audit --audit-level=high` 和 `git diff --check`；核对安装包在两环境的真实读写结果、审批界面和确认前后快照。审计结果单独记录。
- Rollback: 卸载或移除隔离环境的本次测试包及夹具。若回退代码，通过返回对应检查点保留独立可验证的行为。
- Status: in_progress

## Checkpoints

- Step 1：两宿主真实审批通道及边界证据。
- Step 2–3：基础管理与实际文件变更、竞态保护、回滚。
- Step 4–5：删除及共享清理，正式包与宿主回归。

## Verification / Review

- 2026-12-12 Step 5: Windows automated and live host evidence complete. WSL live host evaluation is deferred to the target machine.

- 2026-12-12 Step 1: Windows Codex App Server real human decline and approval passed. WSL is deferred to the target machine at user request.

- Windows 单次确认探针：在临时隔离的 Codex 配置中，只跳过 sm apply 的通用调用询问，保留 sm 对实际计划的人工确认。在官方 App Server 中观察到恰好一个包含目标路径的差异表单；探针明确拒绝后，apply 返回 declined 且夹具没有生成 manifest。证据在 .tmp/sm-hosts/probe/windows-real/20261212-074143-000fb947/app-evidence.jsonl。该设置只用于探针；正式和用户宿主配置保持现状。
- Windows 真人同意验收：Windows 上的 Codex App Server 在真实测试中先询问调用权限，再承载 sm MCP 的具体目标变更表单。用户分别批准，apply 返回 applied。读回测试 manifest，唯一记录为 Codex 的已批准目标，没有新增 skill 条目。证据在工作树 .tmp/sm-hosts/probe/windows-real/20261212-073649-7dac91ef/app-evidence.jsonl。
- Windows 真人同意及拒绝均已完成，WSL 真人验收待切换到目标机器。验收发现首次配置目标的预览文案提前显示成功，已改为「将配置」；写入成功才显示「已配置」。修改后 Windows 58 项测试通过。
- Windows 真人拒绝验收：官方 Codex App Server 发出对 sm MCP apply 的审批请求。用户在本对话明确选拒绝，接续客户端转交该决定。真实宿主返回 “user rejected MCP tool call”；测试目录没有生成 manifest。临时证据：.tmp/sm-hosts/probe/windows-real/20261212-073333-0b87eb0f/app-evidence.jsonl。
- Windows 成品验收：原生 Codex 0.175.0 在没有可用审批的真实会话里调用 sm MCP。返回 preview 完成；apply 返回 “MCP tool call requires approval, but approval policy is never”；夹具没有生成 manifest。临时测试输出位于工作树 .tmp/sm-hosts/probe/windows-real/20261212-072724-94eca9ba/events.jsonl。
- 用户指定本机仅做 Windows 真人审批验收，WSL 真人验收等切换到目标机器后继续。本机既有的 WSL 自动化证据保留。
- 2026-12-12 Step 5: Package and audit verified; real host approvals remain.

- 2026-12-12 Step 4: Remove and purge separately confirmed and verified in fixtures.

- 2026-12-12 Step 3: Plan and source revalidation, migration, race and rollback tested.

- 2026-12-12 Step 2: Windows and WSL fixture tests cover JSON and human confirmation.

- 2026-12-12 Step 1: Codex write decision pending; WSL Claude is signed out.

- Windows：`npm test` 58/58，`npm run typecheck` 通过，实际打包产物通过 npm 与 pnpm 安装验证。包内 `sm --version`、结构化计划和 tar 8.1.7 已核对。
- WSL：原生 Node 24.15.0 在 Windows 挂载目录与 Linux 原生临时目录各运行 58/58；最终 npm 包独立安装通过，校验版本、无写入预览与 MCP 模块加载。
- MCP 自动化：验证无登记凭据只能预览，独立 broker 拒绝未登记请求，审批表单拒绝不会修改夹具；同意后写入，重复申请被拒绝。此处的表单由自动化夹具模拟。
- 真人验收：Windows Codex 0.175.0 第一轮在预览环节取消且没有写入。将预览设为只读直通后，真实会话成功读取预览并到达写入审批步骤，尚未观察到用户拒绝或允许的结果。Ubuntu WSL 已能运行原生 Claude Code 2.1.311，但验收环境未登录。
- `npm audit --audit-level=high` 返回零漏洞。`git diff --check` 通过。

## Change Log

- 2026-12-12 work revision — 记录 Windows 真审批结果并修正目标预览文案。
- 2026-12-12 work revision — 明确本轮机器只验收 Windows，WSL 真人验收留待目标机器。登记独立的 CLI 联动升级 Todo。
- 2026-12-12 work revision — 接入共享计划、标准版本输出和默认只读的 MCP；记录隔离验证和真实宿主阻塞。

- 2026-12-12 v1 — 记录已确认的全量范围、两宿主与共享清理要求；涉及 prd.md、spec.md、plan.md。

## Follow-ups

- 用户确认两种入口都要支持。普通终端与 Agent 共用计划和事务，普通终端可独立使用。补上了标准 `sm --version` 和 `-v`，供 CLI 版本绑定及脚本读取。
- 用户询问 CLI 能否随 skill 同步升级。已核对当前约束与本机 pnpm 安装来源。可单独设计显式联动升级，用已核实的 CLI 包和版本、对应 skill ref、安装范围及共享影响生成同一计划；先升级并实测 CLI，再应用 skill。若第二步失败，保留原 skill 并准确报告 CLI 已升级的状态。

- 双宿主测试必须由真实界面接收用户操作。遇到权限或运行环境限制，记录已验证环境与未通过的具体条件。

## Version History

- v1 — planning.

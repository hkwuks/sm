# Archived Version v1 — Plan — Agent 宿主审批与完整的 sm 管理流程
> Task: 2026-12-12-agent-workflows
> Version: v1
> Status: superseded
> Archived: 2026-12-12 15:54 +0800
> Superseded by: v2
> Archive mode: file

## Change Summary
v1 的宿主 MCP 与审批服务保存在本地检查点。v2 采用 JSON 计划和真实终端确认，继承既有 CLI 管理与写入保护。

## Archived Materials
- prd.md
- spec.md
- plan.md

## Restore
Read the archived v1 core docs from a new temporary restore root. Do not overwrite the current task root.

## Inheritance Baseline

- prd.md:5 | ## Goal
- prd.md:20 | ## Requirements
- prd.md:22 | - 提供无交互、可解析的查询与预览。显式命令覆盖 Agent 与目标发现、搜索、列表、检查和差异。所有修改均能生成结构化计划。
- prd.md:23 | - 管理操作覆盖初始化、设置或迁移目标、登记或接管来源、安装已登记 skill、更新、删除、清理最后一个共享副本。保留现有终端菜单作为人工入口。实际写入都通过同一个应用流程校验审批及变更状态。
- prd.md:24 | - 审批展示 Agent、源及固定版本、目标物理路径、存储模式、差异、其他受影响的 Agent 和备份位置等适用信息。审批只对显示的动作和内容有效。拒绝、取消、超时、缺少可信通道或计划变动时停止写入。
- prd.md:25 | - 移除最后一个共享引用后，物理共享内容默认保留。只有重新预览并得到独立的明确批准才清理，清理前再次核对引用和本地修改。
- prd.md:26 | - 保留自定义与默认目标、每 Agent 版本独立、可读共享目录、外部所有权、CLI 绑定、本地修改、备份和失败回滚等现有保护。
- prd.md:28 | ## Acceptance Criteria
- prd.md:30 | - AC1：无 TTY 的查询和全部写入预览可被机器解析，预览前后的配置、清单及技能目录一致。
- prd.md:31 | - AC2：每种写入都能绑定预览执行。用隔离夹具验证同意后的实际路径、内容、清单和结果，拒绝与不可审批路径不能写入。
- prd.md:32 | - AC3：Claude Code／WSL 和 Codex／Windows 各自用真实宿主界面验收预览、允许及拒绝。记录实际版本、界面显示和夹具前后的文件状态。无可信审批通道只提供预览或真实终端入口。
- prd.md:33 | - AC4：已有其他引用时删除只减少选中的引用。最后一个引用移除后单独审批清理，拒绝时保留文件，批准后只清理批准的副本，期间新增引用时停止。
- prd.md:34 | - AC5：目标、版本、文件、所有权或共享引用在审批期间变动时拒绝应用；过期、重复使用和并发均有验证。典型落盘失败可恢复，备份和未托管文件可核对。
- prd.md:35 | - AC6：两个 README、项目 `skills/sm` 和 CLI 帮助同步。通过类型、测试、正式包验证和仓库审计流程。以独立目录验收，不修改现有个人 skills 配置。
- prd.md:47 | ## In Scope
- prd.md:51 | ## Out of Scope
- prd.md:55 | ## Risks / Deferred Items
- spec.md:4 | ## Objective and Success Criteria
- spec.md:8 | ## Architecture Boundaries and Responsibilities
- spec.md:10 | - 查询与预览负责发现、验证和展示。允许在独立临时目录获取上游文件，预览不改用户的 sm 配置、清单、链接或技能文件。
- spec.md:11 | - 计划存储与写入执行器持有实际计划和待安装内容。普通调用方只能提出操作请求。执行器生成计划编号和摘要，在保留期内绑定单个审批，检查批准范围后取得写锁。等待确认时释放锁。
- spec.md:12 | - 宿主集成负责向人展示计划并收集决定。优先验证 Claude Code 的工具级人工审批或表单，以及 Codex 的逐工具审批。将真实宿主调用同写入能力隔离，普通 shell 或自建 MCP 客户端只能访问预览渠道。可使用宿主隔离或受控的执行端作为技术边界。
- spec.md:13 | - 终端入口通过现有交互流程读取决定，读取到决定后执行同一事务。没有可信宿主通道时只开放预览及终端入口。共享清理是独立的第二次写入。
- spec.md:15 | ## Project Structure / Affected Files
- spec.md:17 | - `src/skillmgr.mts` 接入计划、渲染、命令和事务。复用现有路径、所有权、CLI 版本和回滚逻辑。
- spec.md:18 | - 按职责从现有 CLI 提取计划和宿主集成模块。只有已验证可用的宿主接口进入写入路径。构建、测试和 npm 文件清单随实际模块调整。
- spec.md:19 | - 修改 `README.md`、`README.zh-CN.md`、`skills/sm/SKILL.md`。宿主测试配置存放在工作树验收目录。
- spec.md:21 | ## Interfaces, Data Flow, and Contracts
- spec.md:23 | - 以现有命令和参数名为主，增加稳定的 JSON 输出和显式预览及应用入口。帮助应提供最短可用命令。
- spec.md:24 | - 查询输出包括真实状态和可处理的错误。预览输出具版本字段、计划编号、动作、影响摘要、详细变化、可应用状态和阻塞原因。
- spec.md:25 | - 执行端保存的计划绑定确切的目标及 Agent、来源/ref/提交及文件快照、相关 CLI 版本、清单与共享关联、本地基线和将写入或删除的实际内容。配置已存在、链接重定向、来源变化或相关状态变化均应重新生成计划。
- spec.md:26 | - 宿主展示应从执行端保存的计划生成。等待人批准后，受保护的通道只传递该计划的决定。计划编号、Agent 提交的 JSON 和 MCP 工具注解只用于引用及界面提示。
- spec.md:27 | - 移除引用和共享清理分别有各自的计划和结果。清理的目标是确认后仍无引用的共享路径。输出指出引用是否移除、共享文件是否保留及备份位置。
- spec.md:29 | ## Invariants and Compatibility
- spec.md:31 | - 任何用户配置、清单、目标或 store 的变化，都能追溯到已确认的计划。显式初始化、登记与首次目标配置同样适用。
- spec.md:32 | - 独立副本操作只影响选中目标。共享操作列出所有已知受影响引用和物理重叠。保留原有文件、可读目录、版本绑定、本地改动和外部所有权保护。
- spec.md:33 | - 写入前重新核对相关文件、路径、版本、所有权和引用。已用、过期或失效的批准不能重放。回滚沿用现有备份和恢复策略，明确区分已提交的引用删除和未执行的共享清理。
- spec.md:34 | - 依赖权限隔离来约束宿主代理。用户本身拥有与 Agent shell 相同的完整文件权限时，应用层不能隔离其直接文件访问。没有可靠隔离的宿主会保留人工终端入口。
- spec.md:36 | ## Validation and Error Semantics
- spec.md:40 | ## Code and Test Constraints
- spec.md:44 | ## Design Decisions and Alternatives
- spec.md:46 | - 选择单份预览与应用事务，以便两宿主和人工终端显示相同的数据。宿主适配层只处理展示和批准渠道。
- spec.md:47 | - 独立保留共享内容清理，便于直接同意移除引用而保留文件。等待或拒绝第二次批准不影响已完成的引用移除。
- spec.md:48 | - 首先验证 Claude Code 与 Codex 的人机确认和受保护通道。没有经过验证的路径仅开放预览和真实终端操作。
- plan.md:58 | ### Step 1 — 验证两宿主审批通道 [blocked]
- plan.md:64 |   - [ ] 在 Claude Code／WSL 与 Codex／Windows 中分别配置一次性测试集成；审批对象只允许写入指定夹具。
- plan.md:65 |   - [ ] 各验证一次明确允许、拒绝和无可用人机审批，同时检查普通调用方不能越过受保护入口。
- plan.md:66 |   - [ ] 记录版本、真实界面证据、状态变化、信任边界和经验证的接口；审批边界仍不可用时保留预览，并解决宿主阻塞再接入写入。
- plan.md:67 | - Acceptance: AC3 的通道证明完成；测试成功只出现于明确人工允许的夹具请求，拒绝和无审批前后状态一致。
- plan.md:72 | ### Step 2 — 打通查询、初始化、登记及安装 [done]
- plan.md:78 |   - [x] 建立结构化查询、计划、状态复核及应用结果协议；区分只读预览和实际执行入口。
- plan.md:79 |   - [x] 将初始化、首次设置目标、登记现有来源和首次安装接入；终端菜单和显式命令调用同一套交互与写入逻辑。
- plan.md:80 | - Acceptance: AC1 的查询及本步操作可无 TTY 使用；AC2 的正负路径能分别留下预期的配置、清单及技能文件或零写入结果。
- plan.md:85 | ### Step 3 — 打通更新和目录迁移 [done]
- plan.md:91 |   - [x] 让独立模式及共享模式的更新展示并批准实际差异、共享范围与准确版本。
- plan.md:92 |   - [x] 将新旧目标、迁移文件、备份和重叠提示绑定到迁移计划；实现审批后的状态校验和事务复用。
- plan.md:93 | - Acceptance: AC1／AC2 的更新及迁移成立；AC5 的变动与失败场景可观察，备份匹配变更前内容。
- plan.md:98 | ### Step 4 — 打通删除和独立清理 [done]
- plan.md:104 |   - [x] 为独立副本和共享引用接入同一预览、审批和应用流程。
- plan.md:105 |   - [x] 生成单独的清理计划，并独立确认；在清理锁内重新确认无任何活跃引用。
- plan.md:106 | - Acceptance: AC2 的删除与清理成立，AC4 成立，AC5 的本地修改、并发和恢复在删除路径有效。
- plan.md:111 | ### Step 5 — 安装包、双宿主回归与使用文档 [in_progress]
- plan.md:117 |   - [x] 更新 CLI 帮助、项目 skill 与双语安装和使用文档，注明当前支持的宿主与终端回退。
- plan.md:118 |   - [ ] 在 Windows 和 WSL 用隔离配置验收正式包，再用真实宿主做一次同意、拒绝和手动回退；覆盖所有操作的命令级结果，逐项比对无 TTY JSON 预览前后的配置、清单和技能目录。
- plan.md:119 |   - [ ] 比对 AC1–AC6，记录公用检查、漏项、已知限制及版本基线。
- plan.md:120 | - Acceptance: AC1–AC6 全部通过，结果可区分 CLI 单测、打包结果及真人宿主验收。

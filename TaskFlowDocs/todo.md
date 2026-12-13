# Todo

## 支持自定义和 Vercel skills 默认安装目录，默认共享且可选独

- ID: TF-20261211-2d4571
- Status: done
- Goal: 支持自定义和 Vercel skills 默认安装目录，默认共享且可选独立副本
- Task: `TaskFlowDocs/achieved/2026-12-11-install-targets/`
- Next action: None — completed and archived.

## 将 sm CLI 及测试迁移到严格 TypeScript 并编译运行，保留功能

- ID: TF-20261211-503425
- Status: done
- Goal: 将 sm CLI 及测试迁移到严格 TypeScript 并编译运行，保留功能
- Task: `TaskFlowDocs/achieved/2026-12-11-typescript/`
- Next action: None — completed and archived.

## 配置 npm 发布、GitHub 自动发布及仓库规则

- ID: TF-20261211-61a184
- Status: done
- Goal: 配置 npm 发布、GitHub 自动发布及仓库规则
- Task: `TaskFlowDocs/achieved/2026-12-11-npm-release/`
- Next action: None — completed and archived.

## 修复 skills 上游 tar 依赖漏洞并验证正式安装包

- ID: TF-20261211-7c0232
- Status: done
- Goal: 修复 skills 上游 tar 依赖漏洞并验证正式安装包
- Task: `TaskFlowDocs/achieved/2026-12-12-tar-8/`
- Next action: None — completed and archived.

## 为 sm 项目创建并分发 agent skill

- ID: TF-20261211-637871
- Status: done
- Goal: 为 sm 项目创建并分发 agent skill
- Task: `TaskFlowDocs/achieved/2026-12-11-sm-skill/`
- Next action: None — completed and archived.

## 提高 skills API 复用，修复管理问题并增加安全删除

- ID: TF-20261212-941d37
- Status: done
- Goal: 提高 skills API 复用，修复管理问题并增加安全删除
- Task: `TaskFlowDocs/achieved/2026-12-12-skill-management/`
- Next action: None — completed and archived.

## 为 sm 的所有管理操作加入可验证的 Agent 预览和宿主审批

- ID: TF-20261212-d78105
- Status: done
- Goal: 为 sm 的所有管理操作加入可验证的 Agent 预览和宿主审批
- Task: `TaskFlowDocs/achieved/2026-12-12-agent-workflows/`
- Next action: None — completed and archived.

## 为 sm 增加 npm 和 pnpm 管理的 CLI 与 skill 联动升级

- ID: TF-20261212-12cdb1
- Status: in_progress
- Priority: normal
- Owner: Unknown
- Source: 用户确认单独排在宿主验收之后；命中已核实的 CLI 包版本和 skill Git ref 映射时，普通更新提示是否合并到同一预览
- Kind: capability
- Added: 2026-12-12
- Updated: 2026-12-13
- Goal: 为 sm 增加 npm 和 pnpm 管理的 CLI 与 skill 联动升级
- Task: `TaskFlowDocs/2026-12-13-cli-skill-upgrade/`
- Initial files: plan.md=057ee9348673844107b96ca00770b8d3289cbbd4bb4b1ead31271f076640ab76 prd.md=3afb6e4057a243e408a34370373c17a70db65b5b98e0b6d7b2f1fb61060ffff9 spec.md=a699a7a7b4c95a39f151f2b8e5336edbd6dc567bcfcbbf2cdef2bd33ce140fdc
- Next action: v1 实现与 Windows 验收通过，等用户审查。先处理直接命令功能分支，再处理联动升级的 PR；发布另行确认。

## 为 sm 增加面向 Agent 的直接 adopt 和 share 命令及批量确认

- ID: TF-20261212-2f5f6f
- Status: done
- Goal: 为 sm 增加面向 Agent 的直接 adopt 和 share 命令及批量确认
- Task: `TaskFlowDocs/achieved/2026-12-12-agent-adopt-share/`
- Next action: None — completed and archived.

## 在 sm 共享纳管后恢复各 Agent 的默认全局 skills 目录

- ID: TF-20261212-c81248
- Status: inbox
- Priority: normal
- Owner: Unknown
- Source: 2026-12-12 用户明确要求在 sm 开发验收完成、已核实来源的 skill 换成仓库跟踪与逐 skill 共享链接之后，再将本机 Windows Agent 的 skills 迁回实测可加载的默认全局目录。
- Kind: internal
- Added: 2026-12-12
- Updated: 2026-12-13
- Goal: 在 sm 共享纳管后恢复各 Agent 的默认全局 skills 目录
- Task: Not promoted.
- Next action: 等待首批 adopt/share 合并并发布。用新版 sm 将已核实来源的 skills 切换到仓库跟踪和逐 skill 共享后，备份目录、链接与清单，验证各 Agent 原生全局加载路径及跨 Agent 重复加载，重建默认位置和逐 skill 链接并更新 sm 登记。保留独立 skill 与现有共享库，逐个 Agent 验收并保留恢复路径。
- Notes: 本机只做 Windows。Codex 的 .codex/skills 为 Junction，Claude 的 .claude/skills 为 SymbolicLink，均指向 LLMConfig。Codex 文档用户目录为 .agents/skills，OpenCode 也会扫描它，实际隔离须验收。DSH 默认位置须核实。

## 将 sm 其余管理命令统一为面向 Agent 的直接调用

- ID: TF-20261213-1e588e
- Status: in_progress
- Priority: normal
- Owner: Unknown
- Source: 用户要求在 adopt/share 合并后继续设计和实现其余管理命令。直接参数、JSON 预览、宿主审批和普通终端同用真实事务，最后共享内容单独确认。本任务继续开发，发布由用户另行指示。
- Kind: capability
- Added: 2026-12-13
- Updated: 2026-12-13
- Goal: 将 sm 其余管理命令统一为面向 Agent 的直接调用
- Task: `TaskFlowDocs/2026-12-13-direct-management-commands/`
- Initial files: plan.md=f123204a78c84a1ea23299b2597e0b004671a16f37ef06896e7542fdc7c5f4e1 prd.md=6ecb062a7f780400f1380f8811e1e9006a9c9ccdf68bdad42a8532eef127b352 spec.md=ea35385b502e94a3c3ab3ee17abbf79a65951c75a7a9a8fca72c81c02d45126d
- Next action: Windows 与成品包验收完成，待用户审查后再决定草稿 PR 和归档；发布另行授权。

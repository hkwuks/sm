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
- Status: done
- Goal: 为 sm 增加 npm 和 pnpm 管理的 CLI 与 skill 联动升级
- Task: `TaskFlowDocs/achieved/2026-12-13-cli-skill-upgrade/`
- Next action: None — completed and archived.

## 为 sm 增加面向 Agent 的直接 adopt 和 share 命令及批量确认

- ID: TF-20261212-2f5f6f
- Status: done
- Goal: 为 sm 增加面向 Agent 的直接 adopt 和 share 命令及批量确认
- Task: `TaskFlowDocs/achieved/2026-12-12-agent-adopt-share/`
- Next action: None — completed and archived.

## 在 sm 共享纳管后恢复各 Agent 的默认全局 skills 目录

- ID: TF-20261212-c81248
- Status: in_progress
- Priority: normal
- Owner: Unknown
- Source: 2026-12-12 用户明确要求在 sm 开发验收完成、已核实来源的 skill 换成仓库跟踪与逐 skill 共享链接之后，再将本机 Windows Agent 的 skills 迁回实测可加载的默认全局目录。
- Kind: internal
- Added: 2026-12-12
- Updated: 2026-12-13
- Goal: 在 sm 共享纳管后恢复各 Agent 的默认全局 skills 目录
- Task: `TaskFlowDocs/2026-12-13-skill-default-migration/`
- Initial files: plan.md=5f7bf20b30f6b4ea3b2b9bd896b484d85f7f497442be3f36e08a80b170ad3ba0 prd.md=cfa5e593f06425f5e10ad720127cb9eac140ba19fab4b618115763a7074a9189 spec.md=e55178b463d3af69a7b034e8d0f02da08ce0f1e1497f640c2fdc7a5ae3aae5c1
- Next action: Complete PRD / Spec / Plan and request approval.
- Notes: 本机只做 Windows。Codex 的 .codex/skills 为 Junction，Claude 的 .claude/skills 为 SymbolicLink，均指向 LLMConfig。Codex 文档用户目录为 .agents/skills，OpenCode 也会扫描它，实际隔离须验收。DSH 默认位置须核实。

## 将 sm 其余管理命令统一为面向 Agent 的直接调用

- ID: TF-20261213-1e588e
- Status: done
- Goal: 将 sm 其余管理命令统一为面向 Agent 的直接调用
- Task: `TaskFlowDocs/achieved/2026-12-13-direct-management-commands/`
- Next action: None — completed and archived.

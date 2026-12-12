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
- Status: clarified
- Priority: normal
- Owner: Unknown
- Source: 用户确认单独排在宿主验收之后；命中已核实的 CLI 包版本和 skill Git ref 映射时，普通更新提示是否合并到同一预览
- Kind: capability
- Added: 2026-12-12
- Updated: 2026-12-12
- Goal: 为 sm 增加 npm 和 pnpm 管理的 CLI 与 skill 联动升级
- Task: Not promoted.
- Next action: 先完成 TF-20261212-d78105 的宿主验收，再单独制定方案。核对 npm/pnpm 的包和 bin 映射，已有匹配版本才提示，将 CLI 和 skill 影响加入同一批准计划。

## 为 sm 增加面向 Agent 的直接 adopt 和 share 命令及批量确认

- ID: TF-20261212-2f5f6f
- Status: in_progress
- Priority: normal
- Owner: Unknown
- Source: 用户确认按 Agent 优先命令设计开始首批任务；接管与共享先交付，既有发布版与 CLI 联动升级为关联工作。
- Kind: capability
- Added: 2026-12-12
- Updated: 2026-12-12
- Goal: 为 sm 增加面向 Agent 的直接 adopt 和 share 命令及批量确认
- Task: `TaskFlowDocs/2026-12-12-agent-adopt-share/`
- Initial files: plan.md=c086bcc2e5fe242a5e69bfa25d35d358feee6ae98e0100332301c17f8ac2b8ca prd.md=06bbc03109414c963a209da17dca0db90a162939e381f05b833ab56759bfaf2a spec.md=06f6f4092f8756227c94370685a1ecbc4182b20d51ffe4062fbf9545415fe013
- Next action: Complete PRD / Spec / Plan and request approval.

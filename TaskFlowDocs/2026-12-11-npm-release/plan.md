# Plan — npm 发布与仓库规则
> Task version: v1
> Status: in_progress

## Spec Pointers
- spec.md

## Reference Pointers
- TaskFlowDocs/repository-docs/index.md、README.md、README.zh-CN.md、CONTRIBUTING.md、CODE_STYLE.md、RELEASE.md 和 PR 模板。
- TaskFlow repository README.md、README.zh-CN.md、CONTRIBUTING.md、CODE_STYLE.md、RELEASE.md：参考双语组织、开发隔离和直接从 main 发布。
- https://docs.npmjs.com/trusted-publishers/
- https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches

## Related Tasks
- 已合并 TypeScript 转换。

## Skills / Tools Used
- [PRD] Unaided — considered: requirements elicitation; user answered publication scope.
- [Spec] Unaided — considered: architecture and design; checked npm and GitHub official docs.
- [Plan] Unaided — considered: work breakdown; review below.
- [Test] Unaided — considered: testing strategy.
- CI/CD and automation skill — quality gates and GitHub Actions.

## Preconditions
- 用户确认包名、公开范围、Release 触发和 PR 检查。
- npm 登录、首版发布和可信发布设置仍需认证。

## Plan Review
- Verdict: sound
- Coverage: AC1 步骤1、3；AC2 步骤2、3；AC3 步骤2；AC4 迁移已完成并核验。
- Verifiability: 检查包清单、测试、隔离安装、Actions 和 npm registry。
- Layer ownership: 使用 npm 原生 OIDC 和 GitHub 原生 Actions；不修改业务测试预期。

## Approval
- Status: approved
- Approved by: user
- Approved at: 2026-12-11 16:33 +0800
- Approved version: v1
- Approved scope: PRD / Spec / Plan

## Steps

### Step 1 — 准备包与仓库规范
- Goal: 创建可审阅的包、规范与验证材料。
- Dependencies: 用户批准计划。
- Files: package.json、package-lock.json、README、CONTRIBUTING.md、CODE_STYLE.md、RELEASE.md。
- Implementation checklist:
  - [x] 更新包名、版本、仓库元数据并审阅打包内容。
  - [x] 开发规范要求 TypeScript strict、npm ci、typecheck、test、PR；发布规范要求标签对应版本和先验证再发布。
  - [x] 完成测试与隔离安装。
- Acceptance: AC1 的准备部分。
- Verification: npm ci、typecheck、test、pack、隔离安装。
- Rollback: 保留 main。
- Status: done

### Step 2 — CI 与自动发布
- Goal: 创建 PR CI 和 Release 驱动的 OIDC 发布。
- Dependencies: Step 1。
- Files: .github/workflows。
- Implementation checklist:
  - [ ] 验证标签与版本，测试失败时阻止发布，配置最小权限。
  - [ ] 核查 GitHub 私有仓库可用的保护功能并记录限制。
- Acceptance: AC2 和 AC3。
- Verification: 工作流校验、PR 检查与 Actions 实际运行。
- Rollback: 禁用工作流。
- Status: pending

### Step 3 — 合并与发布
- Goal: 在用户授权范围内发布并验证。
- Dependencies: Step 2、npm 登录及必要 2FA、可信发布者设置。
- Files: GitHub 与 npm。
- Implementation checklist:
  - [ ] 依据 TaskFlow 完成并合并 PR，发布首版。
  - [ ] 配置 npm trusted publisher，验证 GitHub Release 自动发布路径。
  - [ ] 核对 npm registry 和安装结果。
- Acceptance: AC1、AC2。
- Verification: npm view 与实际安装、Actions 状态。
- Rollback: 保留审阅记录；不可覆盖已发布版本。
- Status: pending

## Checkpoints
真实 skill 与全局 CLI 不变；备份已迁移并哈希核对。

## Verification / Review
- `npm ci`、`npm run typecheck` 和 `npm test`：通过；27 项测试通过。
- `npm pack`：5 个文件；临时前缀安装后 sm、sk、skillmgr --help 均通过。
- 工作流 YAML 解析通过；版本标签匹配/不匹配两种情况均验证。
- GitHub Windows CI 暴露原有短路径下目录重合未识别：默认路径现先解析物理路径；新增根目录别名回归测试，修复前失败、修复后通过。该修复保持既有目录安全要求，属于工作修订。
- `npm audit --audit-level=high`：失败；skills@1.10.1 依赖 tar 7，存在高危公告，官方未提供修复版本。
- 隔离验证 npm override 和打包依赖：用户安装后 tar 8.1.7 与 skills 的 ^7.5.22 范围不符，npm ls 报 invalid，不能视作解决方案。
- GitHub 私有仓库分支保护 API：403，当前方案不支持。
- GitHub Actions run 48747364124：Windows、Linux 的 typecheck、27 项测试和打包通过；两端 audit 均因 tar 高危公告失败。
- Vercel skills 源码 HEAD d6a9216 已切到 tar ^8.1.5，但 npm latest 1.10.1 仍依赖 tar ^7.5.22。
- 路径修复后重新打包并在临时前缀安装，sm、sk、skillmgr 均可运行。
- 英文主文档与中文 README 已按 TaskFlow 风格组织；相对链接检查通过，npm pack 包含双语 README 和仓库规范。
- 发布工作流已检查必须为 main 当前提交；实际 main 和开发分支分别验证通过及拒绝。typecheck 与 27 项测试通过。
- 用户授权先发布只含 README 和 package.json 的 @hkwuks/sm@0.0.0，使用 placeholder 标签；npm 已接受并正在处理，registry 可见性待确认。
- npm trusted publisher 已建立并读取验证：hkwuks/sm、publish.yml、允许 publish 和 stage publish。首次成功发布须在配置后两天内完成，否则绑定过期。

## Change Log
- v1: 记录用户对名称、发布触发和可见性的选择。
- v1: 用户确认先完成所有准备和验证，npm 0.0.1 放到最后发布。
- v1: CI 揭示物理路径别名漏检，按既有目录安全合同修复并增加回归测试。
- v1: 用户要求发布直接在 main 进行；仓库文档以英文为主并提供完整中文 README，参考 TaskFlow 仓库规则。属于已确认发布和文档范围内的工作修订。
- v1: 用户要求先发布空占位包以配置 GitHub 可信发布，正式 0.0.1 留待安全检查解决后发布。

## Follow-ups
私有仓库受当前 GitHub 方案限制，main 保护无法启用。上游安全修复尚未发布到 npm，发布检查失败；需要安全依赖解决后才能发布。

## Version History
- v1 — planning.

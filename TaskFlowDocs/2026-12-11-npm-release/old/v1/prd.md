# npm 发布与仓库规则
> Task version: v1
> Status: in_progress

## Goal
发布公开 npm 包 `@hkwuks/sm@0.0.1`，保持 GitHub 仓库私有，配置 GitHub Release 驱动的后续自动发布，并建立仓库规范。

## Task Kind
- Kind: capability

## Background / Confirmed Facts
- 用户选择公开 npm 包、私有 GitHub 仓库、Release 触发以及 PR 检查。
- npm 当前凭据在系统环境中返回 401；首次发布和可信发布设置需要账户可用及可能的 2FA。
- GitHub 私有仓库分支保护 API 返回 403，需要 Pro 或公开仓库。不得擅自更改仓库可见性。

## Requirements
- 使用严格 TypeScript 构建运行包，保留三个命令入口，发布版本 0.0.1。
- 在 GitHub Release 发布事件触发自动检查与 npm 可信发布；版本和标签不符时拒绝发布。
- 添加清晰的贡献、代码和发布规则，保持现有安全约束。
- 创建 PR CI，尽力配置 main 保护；不能支持时如实说明。
- 迁移用户备份及仓库，验证后清理本任务临时目录。

## Acceptance Criteria
- AC1：`@hkwuks/sm@0.0.1` 包内容经过审查，公开发布并验证真实安装。
- AC2：GitHub Release 可触发受 npm 信任的发布流程，运行结果得到验证。
- AC3：仓库规范与 PR 自动检查就绪；main 保护成功或记录 GitHub 方案限制。
- AC4：项目及备份迁移并校验；不损坏已有 Git 工作树及用户 skill。

## External Facts
- Depends on external facts: yes
- Source: https://docs.npmjs.com/trusted-publishers/
- What it settled: OIDC、CLI 要求及私有仓库无法生成 provenance。
- Source: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches
- What it settled: 私有仓库分支保护受方案限制。

## In Scope
包元数据、CI、发布工作流、仓库规范和本地迁移。

## Out of Scope
公开 GitHub 仓库、替换用户现有 skill、发布其他 npm 包。

## Risks / Deferred Items
npm 登录、2FA、npm trusted publisher 权限和 GitHub 账号方案可能需要用户操作。

## Open Questions
无。

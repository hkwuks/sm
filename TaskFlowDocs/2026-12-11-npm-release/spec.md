# Spec — npm 发布与仓库规则
> Task version: v1

## Objective and Success Criteria
公开 @hkwuks/sm 0.0.1，通过 Release 与 npm OIDC 自动发布后续版本，提供开发规范与 PR CI。

## Architecture Boundaries and Responsibilities
PR CI 在 GitHub Actions 上执行 npm ci、strict typecheck、测试与打包。发布工作流监听 Release published，校验 tag 与 package.json 对应后运行测试及 npm publish；授予最小 permissions，发布不使用长期 token；仓库私有不声明 provenance。

## Project Structure / Affected Files
package.json、package-lock.json、README、.github/workflows、CONTRIBUTING.md、CODE_STYLE.md、RELEASE.md 与 TaskFlowDocs。

## Interfaces, Data Flow, and Contracts
包名 @hkwuks/sm、版本 0.0.1；保留 sm、sk、skillmgr。npm 默认发布白名单只包含运行所需文件。Release tag 必须为 v<package version>。

## Invariants and Compatibility
不修改既有 Agent skills，不更改仓库可见性，不增加兼容分支。未获配置权限时不声称启用分支保护。

## Validation and Error Semantics
类型检查、26 项现有测试、打包清单与隔离安装；版本不匹配或测试失败终止发布。核实 npm 发布与 Actions 执行状态。

## Code and Test Constraints
延续 strict 模式，避免持久令牌和同步日志。开发依赖不进入运行包。

## Design Decisions and Alternatives
用户选择 GitHub Release 事件及公开 npm 包；使用受信任的 OIDC 发布，先发布首版再配置发布者。

## Open Questions
无。

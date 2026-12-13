# 为 sm 增加 npm 和 pnpm 管理的 CLI 与 skill 联动升级
> Task version: v1
> Status: completed

## Goal

更新 skill 时，如果能验证 npm 或 pnpm 管理的 CLI、有明确版本映射，并且目标安装确实由该包提供，就提示可用的联动升级。选择联动时一次预览完整影响。

## Task Kind

- Kind: capability

## Background / Confirmed Facts

- 当前绑定保存命令名、确切 CLI 版本与 skill 的 Git ref。`src/skillmgr.mts` 能核对当前 CLI 输出和 skill 的 bin 声明。
- 本机 pnpm 12.16.1 的实际读取得到 package `@hkwuks/sm@0.0.3`，其已安装 package.json 的 bin 为 `sm`。`pnpm root --global` 报告的是全局根，`pnpm list --global --depth 0 --json` 提供该包的安装路径，`pnpm bin --global` 提供实际 shim 所在的目录。
- Windows 的 npm 全局命令位于全局 prefix，pnpm 使用自己的全局 bin 路径。可执行命令名与 npm 包名可以不同。
- 此任务使用上一个管理命令改造的本地提交 562f879，继承其预览、摘要和批量保护。

## Requirements

- 对上游或用户选定的可信映射验证包名、bin、确切版本、skill 来源、ref 和提交的对应关系。
- 用实际命令解析结果判断 npm 或 pnpm 归属。重名、路径遮蔽或多个匹配结果必须出现在预览结果中并停止联动。
- 普通更新发现有效映射时显示候选。CLI 包安装和 skill 写入都须显式选入本次审批。
- 审批内容同时显示 CLI 旧版与目标版、作用位置、命令参数、其它受影响 skill 和实际 skill 差异。两个状态都经过最终验证。

## Acceptance Criteria

- 两种包管理器分别用隔离环境证明能识别正确包和 bin；命令名与 npm 包名不同的案例可通过。
- 普通更新只提示有效候选。只有明确选择联动并批准后才写入。陈旧审批摘要、来源变化、包管理器归属模糊皆有阻塞结果。
- 联动失败时恢复已受影响的 skill 文件和清单，并尝试原包管理器重新安装旧的确切 CLI 版本。复查可执行命令、CLI 版本和 skill 状态。恢复失败时明确列出两侧状态及可重试操作。

## External Facts

- Depends on external facts: yes
- Source: https://docs.npmjs.com/cli/v11/configuring-npm/folders/
- What it settled: npm 全局包与可执行文件的位置随系统不同，可将实际 prefix 与 PATH 归属核对。
- Source: https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#bin
- What it settled: 包名和实际 bin 是独立字段，Windows 通常经 cmd shim。
- Source: https://pnpm.io/cli/list
- What it settled: pnpm 可结构化输出已安装包；本机样本确认返回实际包路径与版本。
- Source: https://pnpm.io/cli/bin
- What it settled: pnpm 可报告全局 bin 的实际位置。
- Source: https://docs.npmjs.com/cli/v11/commands/npm-view/
- What it settled: 可只读取得已发布的确切版本包的元数据，用于预览。
- Source: https://docs.npmjs.com/cli/v11/commands/npm-install/
- What it settled: npm 可按明确的版本在全局安装范围安装已有包。
- Source: https://pnpm.io/cli/add
- What it settled: pnpm 可在全局模式安装特定版本，使用已有 pnpm 配置与策略。

## In Scope

显式 CLI 与 skill 联动预览及应用，npm 和 pnpm 全局安装的归属验证、上游或手工版本映射、失败恢复结果，项目 skill 与双语说明。

## Out of Scope

项目局部依赖、真实用户配置迁移、由其他工具原生维护的 skill、npm 发布。WSL 独立验收。

## Risks / Deferred Items

全局命令可能被多个 Agent、多个 skill 共用。预览要列出受影响且由 sm 管理的绑定。已知存在不兼容旧绑定时阻止这次联动。

## Open Questions

用户回复继续。v1 按上游声明或手工登记映射、全局安装优先、联动失败在同一审批内尝试恢复原确切版本的推荐方案拟定。请求用户批准这三个具体边界后开始实现。

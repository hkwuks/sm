# 接管已安装的 Lark 与 agent-browser skills
> Task version: v1
> Status: ready

## Goal

让 sm 接管用户实际选择的 Lark skills 与 agent-browser 入口，保留 Agent 间独立性、本地内容、版本关系及可恢复能力。

## Task Kind

- Kind: capability

## Background / Confirmed Facts

- sm 现对 lark-* 和 agent-browser 使用全局外部所有者保护，现有 adopt、share、update、remove 和 linked CLI upgrade 不能接管它们。
- 本机迁移前的历史清单在 Codex 与 Claude 各有 28 个 Lark skills；两份当前内容逐项相同。用户要求只处理已有选择，不因上游新增而扩充清单。
- 上游删除 lark-minutes、lark-vc、lark-vc-agent 三个转发入口，相关工作流由 lark-meeting 处理。用户要求同步新版，备份后移除这三个旧入口。
- 已安装 Lark CLI 的内置 25 个入口中，23 个 SKILL.md 与现有副本一致，另外两个不同；完整目录有额外文件，不能将入口匹配冒充完整基线。
- agent-browser 已安装入口是引导文件；实际指南由 CLI 按已安装版本动态提供。入口与对应 tag 的上游文件不完全一致。
- Codex 当前这两类副本在其原生 skills 目录，而 sm 已配置的 Codex 目标是另一目录；需要准确发现并预览旧位置及最终位置。

## Requirements

- 仅明确选择已存在的 Lark、agent-browser 和 Agent；不遍历上游全部新增 skill，也不处理 DSH 或 Codex .system。
- 对真实文件、来源、当前和目标路径、差异、引用、CLI 包及版本、增删改和备份先直接命令预览；支持 JSON 摘要应用及终端调用，不使用计划文件或 MCP。
- 显式接管后使用 sm 的可读共享存储与逐 Agent 链接；保留已选 Agent、用户数据和可恢复备份，不把未知或修改过的本地内容伪装成上游基线。
- 三个退役入口仅按用户选择备份并移除；其余本地差异和新增文件不因升级而丢失。无法证明差异归属时保护内容并展示具体冲突。
- 接管 agent-browser 入口，CLI 内置指南继续由该 CLI 动态读取；保留验证过的 CLI 版本关系。
- 后续 CLI 通过已识别的 pnpm 安装归属升级；只在有可信的 CLI/上游版本映射且用户明确加入预览时联动更新，校验所有引用和回退状态。
- 外部工具之后仍可能修改目录；检测该漂移并停止危险写入，不声称可阻止用户直接运行其他工具。未接管的 CLI 内容及其他管理器的锁继续受保护。

## Acceptance Criteria

- 在隔离夹具模拟原生多 Agent 目录，选定集合与上游新增项分离；接管与三个退役入口清理前后，逐文件哈希、链接和备份可核对。
- 未知上游基线、不同本地内容、外部锁、路径冲突、变更摘要、用户拒绝、失败恢复及共享引用有针对性测试；真实上游内容不可验证时不假装成功。
- 与历史 CLI、npm/pnpm 归属及多 skill 共享同一 CLI 的已登记引用保持一致；变更只对授权的包及对象进行。
- Windows 真实安装包与独立临时夹具验证通过后，使用直接命令预览本机实际内容；成功接管后由 sm list 和目标链接验证，无新增未选项。
- 仅在用户授权并确认差异时同步到较新版本；保留所有不可自动合并的本地更改或明确阻止更新。

## External Facts

- Depends on external facts: yes
- Source: https://github.com/vercel-labs/agent-browser/blob/main/docs/content/docs/skills.mdx
- What it settled: 入口与 CLI 动态指南分离，动态指南与安装的 CLI 版本一致。
- Source: https://github.com/larksuite/cli/pull/2908
- What it settled: 上游移除三个旧入口，并将会议和妙记工作流统一到 lark-meeting。
- Source: https://github.com/larksuite/cli/issues/800
- What it settled: lark-cli update 可同步 skills，可能与接管后的其他管理器产生冲突。

## In Scope

改造 sm 的显式接管、共享、检查、更新及必要的 CLI 映射，覆盖两类用户已安装的 skills 和本机实际接管；更新仓库中的英文、中文说明与项目 skill。

## Out of Scope

新增用户未选的 skills；修改 DSH、Codex .system、其他插件或其他原生所有者；新增 MCP 或人工终端审批服务；自动发布 npm。

## Risks / Deferred Items

外部 CLI 可以在 sm 之外写入；应用必须重新核对。上游移除或本地改动无法安全合并时保留原样并报告。Windows/Claude 全新宿主可见性需实测或明确说明未验收。

## Open Questions

无未决产品选择；具体本地差异通过只读预览和受保护的应用阶段逐项核实。
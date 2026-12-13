<div align="center">

# sm

### 管理多个 Agent 的 skills，同时掌控它们的存放位置。

**需要时共享，需要时独立；更新前先预览。**

[![Node.js 22.20+](https://img.shields.io/badge/Node.js-22.20%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![基于 skills](https://img.shields.io/badge/source-Vercel%20skills-111111?style=for-the-badge)](https://github.com/vercel-labs/skills)

[快速开始](#快速开始) · [工作方式](#工作方式) · [命令](#命令) · [关联 CLI 的技能](#关联-cli-的技能) · [English](README.md)

</div>

`sm` 管理多个编码 Agent 的 skill，无需将各 Agent 的 skills 目录整体替换为同一个共享目录。你可以分别选择目标目录、登记来源、查看差异，再应用选定的更新。

## 为什么使用 sm？

- **各 Agent 分别选择目标目录。** 支持自定义目录及 Vercel `skills` 支持的项目级、全局默认目录；自定义目录也需要在 Agent 自身配置为可读取。
- **共享或独立。** 默认共享一份文件并使用链接，也可以为 Agent 选择独立副本。如果多个 Agent 使用同一个物理目录，就无法在该目录内保持独立版本。
- **先预览再应用。** 登记来源不会修改已安装的 skill；更新先显示差异，再由你确认。
- **保护本地内容。** 基线未知、本地修改、目标冲突、链接目标变化，以及 Vercel 锁文件已经跟踪的 skill，都会阻止自动接管或覆盖。
- **考虑 CLI 版本。** 关联 CLI 的 skill 可以绑定已核实的 CLI 版本和 Git ref；已知由 CLI 管理的 skill 需要明确接管，并绑定已核实的版本和 ref。

## 快速开始

需要 Node.js **22.20 或更高版本**，并能访问 npm：

```powershell
npm install -g @hkwuks/sm
sm init --root 'D:\MySkills' --apply
sm
```

其他系统请使用绝对路径。如果 PowerShell 禁止执行脚本，可以使用 `sm.cmd` 或 `skillmgr.cmd`。安装后的 `sm`、`sk` 和 `skillmgr` 使用同一套命令。

> [!NOTE]
> 0.0.2 使用可读的共享目录。在 0.0.1 和较新版本之间切换前，请先备份状态根目录。

`init` 只记录状态根目录，不修改 skill。Windows 配置保存在 `%APPDATA%\skillmgr\config.json`；已有不同配置时不会覆盖。可以用 `SKILLMGR_ROOT` 或 `--root` 临时指定目录，后者优先。

## 工作方式

```text
  Agent 目标目录              sm 状态根目录              来源
  ┌───────────────┐          ┌──────────────┐          ┌──────────────┐
  │ Codex skills  │─┐        │ manifest     │          │ Git / 本地   │
  │ Claude skills │─┼───────▶│ 共享目录     │◀─────────│ 通过 skills  │
  │ 其他 Agent    │─┘        └──────────────┘          └──────────────┘
  └───────────────┘                │
                           预览 → 确认 → 应用
```

通过菜单或命令配置目标。清单和共享内容位于状态根目录下的 `skill-manager/`。共享内容使用 `store/sm` 这样的可读目录；同名但来源或版本不同的 skill 会使用 `store/sm-2` 这样的后缀。不同 Agent 可以使用不同目录；共享链接或独立副本按登记的 skill 选择。如果多个 Agent 指向相同物理目录，sm 会提示重合。共享更新显示的是已登记引用，可能不包含外部链接。

```powershell
sm target codex --path 'D:\MySkills\codex\skills' --apply
sm target claude --scope global --apply
sm target codex --scope project --project 'D:\MyProject' --apply
# 已有受管理 skill 时，先预览，再确认备份并迁移
sm target codex --path 'D:\NewSkills\codex\skills'
sm target codex --path 'D:\NewSkills\codex\skills' --apply
```

默认路径由已安装的 Vercel `skills` API 提供，运行 `sm agents` 查看支持的 ID。若目标路径包含符号链接或 Windows junction，sm 会记录其解析路径；目标发生变化时停止操作。

## 命令

| 命令 | 用途 |
| --- | --- |
| `sm` | 打开交互菜单 |
| `sm list` | 列出 skill 和管理状态 |
| `sm add` | 交互式登记来源和存储方式 |
| `sm check` | 检查已登记 skill 的更新 |
| `sm diff` | 选择 skill 并预览差异 |
| `sm up` | 选择 skill、预览并确认更新 |
| `sm targets` | 查看 Agent 目录及重合情况 |
| `sm agents` | 列出 Vercel `skills` 支持的 Agent ID |
| `sm detect` | 使用 `skills` API 检测已安装 Agent |
| `sm find <关键词>` | 使用 `skills` API 搜索 skills.sh |
| `sm rm <skill名> --agent <Agent>` | 预览从单个 Agent 删除 |

脚本或明确指定参数时：

```powershell
sm add-source <skill名> <来源> --agent codex --mode copy --apply
sm diff <skill名> --agent codex
sm update <skill名> --agent codex --apply
sm rm <skill名> --agent codex
sm rm <skill名> --agent codex --apply
```

只有现有内容的完整文件树与来源一致时，登记才会记录基线。共享更新会影响指向该共享内容的所有链接；受影响列表只包括 sm 已登记的引用。sm 不会修改或同步 Vercel 锁文件。删除仅针对所选的已登记 Agent。其他已配置 Agent 使用同一物理目标时保留该路径。最后一个引用移除后，共享内容仍可单独预览和清理。内容已修改或无法验证时停止整批。

如果受管理内容存在未知基线或本地修改，可用 `sm target AGENT --path PATH --preserve-local --json` 预览原样迁移。批准后用同一参数执行。sm 会保留原基线并备份迁移的内容。

## Agent 和脚本用法

写入命令默认预览。加 `--json` 可读取目标、状态和预览摘要。安装、更新和删除可用逗号分隔多个 Agent。

```powershell
sm install NAME --source OWNER/REPO --agent 'codex,claude' --json
sm update NAME --agent 'codex,claude' --json
sm rm NAME --agent 'codex,claude' --json
```

`install --source` 一次完成来源登记和文件安装。安装已登记的 skill 时省略 `--source`。需要单独登记时使用 `add-source`。

宿主批准写入后，沿用预览的参数，加上 `--apply --expect PLAN_ID --json`，其中 `PLAN_ID` 取自 `planId`。在终端里可以加 `--apply`，查看差异并确认整批。目标、上游版本、安装文件或所有权变化时，重新预览。共享文件需单独用 `sm purge DIRECTORY` 预览并确认。

## 接管现有 skill 和共享链接

以下直接命令默认预览已选的一批 Agent。

```powershell
sm adopt NAME --source OWNER/REPO --agent 'codex,claude' --json
sm share NAME --agent 'codex,claude' --json
```

`adopt` 校验现有目录的完整文件树，原地登记或改正来源并建立基线。用 `--baseline-ref COMMIT` 核对已安装的历史提交，用 `--ref REF` 指定后续跟踪的版本。CLI 绑定沿用已有记录时也须核实跟踪 ref，或通过 `--cli` 和 `--cli-version` 明确绑定。

`share` 为兼容的已验证安装创建或复用一个共享目录。它核对来源、跟踪 ref、安装提交、CLI 绑定和完整文件树。切换链接前会备份原副本，批次失败时恢复原状态。可用 `sm list --json` 核对来源、跟踪 ref、安装提交、绑定的 CLI 和实际共享路径。

在自己的终端给同一条命令加 `--apply`，可一次确认整批变更。Agent 在宿主批准具体写入命令之后，用相同参数加 `--apply --expect PLAN_ID --json`，其中 `PLAN_ID` 来自预览的 `planId`。宿主须针对实际写入要求批准，并保护管理目录。摘要用于复核已批准的变更。目标、文件、配置或已核实的来源改变时，重新预览。

## 同步使用同一 CLI 的多个 skill

对于已明确接管并共享的 CLI skill，`sync-cli` 一次预览并同步该 CLI 的所有已登记 skill。请指定已核实的包名、确切版本和上游 Git ref，并选择所有受影响的 Agent。只有用户决定用上游内容替换保留的本地差异时才加 `--replace-local`。sm 会备份所有共享内容；失败时尝试恢复文件和 CLI。

```powershell
sm sync-cli lark-cli --source larksuite/cli --package '@larksuite/cli' --agent 'codex,claude' --cli-version 1.0.101 --ref v1.0.101 --replace-local --json
```

## 关联 CLI 的技能

部分 skill 必须与特定 CLI 版本匹配；不能假设 `SKILL.md` 中的版本号就证明两者对应。

- `lark-*` 和 `agent-browser` 默认为外部管理。明确接管已有文件时，使用 `sm adopt NAME --source SOURCE --agent AGENTS --takeover --ref 已核实的REF --cli CLI --cli-version 版本 --json`；CLI 和版本必须与已安装工具一致。
- 本地文件与已核实的上游快照不同时，`--preserve-local` 会分别记录两者并保留本地文件。默认不会更新或删除这些条目；若决定用上游内容替换，可先使用 `sm update NAME --agent AGENTS --replace-local --json` 预览，应用时会备份原内容。此时登记的提交是上游对比快照，并不表示保留的本地文件与该提交完全相同。内容相同的保留副本可以共享。
- 对 `agent-browser`，sm 管理发现入口；运行时指南仍由 `agent-browser skills get core` 提供。另行运行 `lark-cli update` 可能改变受管理文件，后续更新前应检查冲突。
- 其他在 frontmatter 的 `metadata.requires.bins` 中声明 CLI 的 skill，需要提供已核实的 CLI 名称、完整版本及匹配的上游 Git ref。sm 在登记、检查和更新时检查已安装 CLI 版本；通用更新流程暂不支持声明多个 CLI。

```powershell
sm add-source <skill名> <来源> --agent codex --ref <git-ref> --cli <cli名称> --cli-version <完整版本> --apply
```

CLI 与 ref 的对应关系来自上游声明或手工登记。仅在正文提及的 CLI 依赖无法自动识别。

### 联动升级 CLI 与 skill

`sm update NAME --agent 'codex,claude' --json` 在核实全局 CLI 和更高版本的映射后，返回 `cliUpgrade` 提示。加 `--with-cli` 才将 CLI 升级纳入审批。要选择具体的映射版本，可再指定 `--cli-version VERSION`。

```powershell
sm map-cli NAME --source OWNER/REPO --package @scope/cli --bin tool --cli-version 2.0.0 --ref v2.0.0 --apply
sm update NAME --agent 'codex,claude' --with-cli --json
sm update NAME --agent 'codex,claude' --with-cli --apply
```

维护者可以在跟踪仓库默认分支的 `SKILL.md` 同级添加 `sm-cli-versions.json`，其中包含 `version: 1`、`package`、`bin` 和 `versions` 数组。每条记录指定确切 CLI `version`、skill Git `ref` 以及完整 Git `commit`。请在添加声明前核实对应的 skill 提交。

sm 核对 PATH 上实际提供命令的全局 npm 或 pnpm 包、注册表元数据，以及同一命令的其他 skill 绑定。预览列出确切的安装和回退参数。skill 写入失败时，会在同次审批内尝试恢复原包版本并报告两侧实际状态。项目依赖和生命周期脚本的额外副作用超出本功能的恢复范围。

> [!WARNING]
> 当前依赖 `skills@1.10.1` 使用的 `tar` 版本存在高危安全公告。请使用可信来源，并在安装 skill 前关注上游修复状态。

## 数据保护与恢复

sm 不会遍历 skill 内的符号链接或 junction；目录锁防止并发写入，写入失败时会尝试恢复旧目录。批量变更和迁移会将原清单、路径、链接目标和目录内容备份到 `skill-manager/backups/`，其中可能包含私人数据。进程崩溃或断电可能留下 `.skillmgr-old-*`、`.skillmgr-new-*`、`.sm-old-*`、`.sm-new-*`、`.sm-rm-*`、`.sm-move-*`、`.sm-batch-*` 或 `.skillmgr-lock`：先确认没有操作运行，再检查备份与保留路径并决定如何恢复。系统目录、插件缓存和未登记的 skill 不会被自动接管。不要把来源凭据写入 URL。

## Agent skill

仓库提供独立的 `skills/sm/SKILL.md`，用于指导 Agent 使用该 CLI。配置好 sm 状态根目录和 Codex 目标目录后，可以预览并确认安装。

```sh
sm install sm --source hkwuks/sm --agent codex --apply
```

将 `codex` 替换为已配置的目标 Agent。该 skill 在仓库中维护，不包含在 npm 包中。
## 开发

```sh
npm ci
npm run typecheck
npm test
npm pack --dry-run
```

参见 [CONTRIBUTING.md](CONTRIBUTING.md)、[CODE_STYLE.md](CODE_STYLE.md) 和 [RELEASE.md](RELEASE.md)。卸载已发布的包：`npm uninstall -g @hkwuks/sm`。

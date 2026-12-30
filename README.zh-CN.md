<div align="center">

# sm

### 管理多个 Agent 的 skills，同时掌控它们的存放位置。

**需要时共享，需要时独立；更新前先预览。**

[![npm 版本](https://img.shields.io/npm/v/%40hkwuks%2Fsm?style=for-the-badge&logo=npm)](https://www.npmjs.com/package/@hkwuks/sm)
[![npm 下载量](https://img.shields.io/npm/dm/%40hkwuks%2Fsm?style=for-the-badge&logo=npm)](https://www.npmjs.com/package/@hkwuks/sm)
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

使用命令配置目标。清单和共享内容位于状态根目录下的 `skill-manager/`。共享版本使用已验证的版本或提交后缀，例如 `store/sm-v1.2.3`。不同 Agent 可以使用不同目录；共享链接或独立副本按登记的 skill 选择。如果多个 Agent 指向相同物理目录，sm 会提示重合。共享更新显示的是已登记引用，可能不包含外部链接。

```powershell
sm target codex --apply  # 用户级默认目录：~/.codex/skills
sm target codex --path 'D:\MySkills\codex\skills' --apply
sm target claude --apply  # 用户级默认目录：~/.claude/skills
sm target codex --scope global --apply  # Vercel 用户级默认目录：~/.agents/skills
sm target codex --scope project --project 'D:\MyProject' --apply
# 已有受管理 skill 时，先预览，再确认备份并迁移
sm target codex --path 'D:\NewSkills\codex\skills'
sm target codex --path 'D:\NewSkills\codex\skills' --apply
```

新目标默认使用各 Agent 的用户级目录：Codex 为 `~/.codex/skills`，Claude Code 为 `~/.claude/skills`，OpenCode 为 `~/.config/opencode/skills`。设置 `CODEX_HOME` 和 `XDG_CONFIG_HOME` 可分别覆盖 Codex 和 OpenCode 的基础目录；现有目标不变。其他 Agent 使用 Vercel `skills` API 提供的独立用户级目录；未提供或多个 Agent 共用该默认目录时，需通过 `--path` 指定，或显式选择 `--scope global`。显式选择 `global` 或 `project` 时采用 Vercel 默认目录，可能与 sm 的用户级默认目录不同；运行 `sm agents --json`，其中 `defaultSkillsDir` 是 sm 默认目录，`globalSkillsDir` 是 Vercel 的用户级目录。若目标路径包含符号链接或 Windows junction，sm 会记录其解析路径；目标发生变化时停止操作。

## 多环境

Windows、WSL 和 Linux 分别记录 Agent 目标、已安装条目及 CLI 绑定。默认环境按操作系统识别，不绑定机器或 WSL 发行版。同一状态根目录下的环境共用来源信息和共享存储；一侧存在的 Agent 不会自动出现在另一侧。Git 同步由用户自行维护。

运行 `sm env-local windows --json` 预览将本机标记为只使用 Windows；如果同时使用 Windows 和 WSL，则使用 `sm env-local windows,wsl --json`。使用 `--apply --expect PLAN_ID --json` 应用准确预览，或在终端使用 `--apply` 确认。这里标记的是系统平台，不是自定义环境名：例如标记 `windows` 后仍可使用名为 `office` 的 Windows 环境。标记只作用于当前配置副本，不删除其他环境的共享登记；配置后维护操作只针对已标记的平台。

使用 `sm env-use NAME --json` 预览当前平台的持久默认环境。优先级依次为 `--env`、`SKM_ENV`、本机选择、系统默认。本机环境列表和默认选择保存在 `skill-manager/local/environments.json`，应由仓库所有者自行配置 Git 忽略规则；sm 不会创建或修改 Git 忽略文件，强制添加仍可能提交。旧选择一次迁移，原文件保留。不同 Git 副本各有标记；Windows 和 WSL 共用同一个物理目录时共享列表，但各自保存默认选择。共享安装或转为共享时，sm 为当前平台创建 `skill-manager/local/<platform>/<skill>` 中间链接。更新时，同平台已经共享该 skill 的 Agent 一起切换版本；安装或移除只影响选定的 Agent。其他平台保留各自的版本。如果受管理链接经预期的中间链接指向缺失的登记 store 目录，更新时可预览并从已验证来源恢复；被改指或无法核实的链接仍会被阻止。

```powershell
sm envs --json
sm env-local windows --json                      # 预览本机环境标记；按准确预览执行
sm env-confirm NAME --json                       # 预览确认当前平台已维护某个 skill
sm migrate --json                              # 预览旧版清单迁移
sm migrate --apply                             # 备份并迁移当前环境
sm env-import dsh --path 'D:\Skills\dsh' --json  # 预览导入待归属 Agent
```

迁移会保留不属于当前系统的旧条目和原始目标路径，标为待归属。导入只登记路径和条目，不安装 skill；完整旧清单保存在备份中。旧版 sm 无法读取迁移后的清单。不同仓库副本各有自己的文件，Git 同步由用户自行维护。

更新保留最近两个已记录版本；更旧的版本只有在该 skill 的所有绑定环境都按实际记录顺序领先至少两版时才可能清理。仍被引用、已修改或无法识别的版本继续保留。维护时间按环境和 skill 记录在共享清单中；首次运行 `sm envs` 时为缺失的时间建立起点，成功安装、更新、声明本地、绑定或执行 `sm env-confirm` 只刷新当前环境。超过按 UTC 计算的三个自然月时，`sm envs` 和相关更新预览会提醒，但不会自动删除或替换其他环境，由该平台自行维护。更新预览列出待清理的版本和备份；候选内容变化时需要重新预览。

插件版本状态仅供提示：只有能核实 Codex 或 Claude Code 的已安装插件、来源、skill 和版本形式的跟踪 ref 时才比较；其他 Agent 或证据不明确时显示未知。版本标签一致不代表兼容性已经验证；不一致或未知不会阻止安装或更新。

## 命令

下表覆盖所有命令；`NAME` 是 skill 名称，`SOURCE` 是来源，`AGENTS` 是逗号分隔的 Agent ID（例如 `codex,claude`），方括号表示可选参数。写入类命令默认只预览；在终端加 `--apply` 才会显示确认并执行。完整的 Agent 执行方式见下文。

| 命令 | 用途 |
| --- | --- |
| `sm` | 显示按用途分组的常用命令 |
| `sm help` / `sm -h` / `sm --help` | 查看完整命令帮助 |
| `sm --version` (`-v`) | 查看版本 |
| `sm init --root PATH` | 配置状态根目录 |
| `sm agents` / `sm detect` | 列出支持的 Agent / 检测已安装的 Agent |
| `sm find QUERY` | 搜索 skills.sh |
| `sm targets` / `sm target AGENT [--path PATH \| --scope user\|global \| --scope project --project PATH] [--preserve-local]` | 查看目标目录 / 配置或迁移目标目录 |
| `sm list` (`ls`) | 列出 skill 及管理状态 |
| `sm add-source NAME SOURCE --agent AGENT [--mode shared\|copy] [--ref REF] [--cli CLI --cli-version VERSION]` (`add`) | 登记来源，不安装 |
| `sm install NAME --agent AGENTS [--source SOURCE] [--mode shared\|copy] [--ref REF] [--cli CLI --cli-version VERSION] [--takeover]` | 安装已登记的 skill，或登记来源并安装 |
| `sm check [NAME] [--agent AGENT]` (`c`) | 检查已登记 skill 的更新 |
| `sm diff NAME --agent AGENT` | 预览指定 skill 的更新 |
| `sm update NAME --agent AGENTS [--replace-local] [--with-cli [--cli-version VERSION]]` (`up`) | 预览指定的批量更新 |
| `sm remove NAME --agent AGENTS` (`rm`) | 预览从指定 Agent 删除 |
| `sm purge SHARED_DIRECTORY` | 预览清理无引用的共享文件 |
| `sm adopt NAME --source SOURCE --agent AGENTS [--ref REF] [--baseline-ref COMMIT] [--cli CLI --cli-version VERSION] [--takeover] [--preserve-local]` | 核实并登记已有安装 |
| `sm share NAME --agent AGENTS` | 将兼容的已有安装转换为共享链接 |
| `sm local NAME --agent AGENTS` | 将已有内容声明为本地 skill |
| `sm bind NAME --source SOURCE --agent AGENTS [--ref REF] [--cli CLI --cli-version VERSION] [--replace-local]` | 将本地内容绑定到经核实的来源 |
| `sm envs` / `sm migrate` / `sm env-import AGENT [--path PATH]` | 查看环境 / 迁移旧版清单 / 导入未归属的 Agent |
| `sm env-local PLATFORMS` / `sm env-use NAME` / `sm env-confirm NAME` | 设置本机平台列表 / 选择默认环境 / 确认当前平台已维护 |
| `sm abandon AGENT [--in ENVIRONMENT\|unassigned]` | 停止管理 Agent，尽可能保留已安装文件 |
| `sm backups` / `sm backup-export NAME --path DIRECTORY` | 列出备份 / 将一份备份导出到新目录 |
| `sm backup-migrate` / `sm backup-rm NAME` / `sm backup-gc` | 迁移已核验的旧备份 / 删除记录 / 清理无引用对象 |
| `sm map-cli NAME --source SOURCE --package PACKAGE --bin BIN --cli-version VERSION --ref REF` | 登记已核实的 CLI 与 skill 版本映射 |
| `sm sync-cli BIN --source SOURCE --package PACKAGE --agent AGENTS --cli-version VERSION --ref REF [--replace-local]` | 联动同步 CLI 与其已登记的共享 skill |
| `sm sync lark` | 校对并修复已管理 Lark skill 的本地状态 |

常用选项：`--json` 输出结构化结果；`--root PATH` 临时指定状态根目录；`--env NAME` 选择环境（也可用 `SKM_ENV`）；`--apply --expect PLAN_ID --json` 用于宿主批准后的精确预览执行。`--ref` 指定 Git 跟踪引用，`--mode` 选择共享链接或独立副本。具体参数仅适用于上表所示命令；`add`、`diff`、`update`、`remove` 缺少必要参数时会显示用法并返回错误。

使用 `sm install -h` 或 `sm install --help` 查看该命令的用途、参数和示例；其他命令及别名也支持相同的帮助选项。未知命令会报错。直接运行 `sm` 会显示按用途分组的常用命令。

例如，已经登记 `sm` skill 后，先检查，再按需预览并确认更新：

```powershell
sm check sm --agent codex
sm update sm --agent codex --apply
```

脚本或明确指定参数时：

```powershell
sm add-source <skill名> <来源> --agent codex --mode copy --apply
sm diff <skill名> --agent codex
sm update <skill名> --agent codex --apply
sm rm <skill名> --agent codex
sm rm <skill名> --agent codex --apply
```

`sm list --json` 会将内容偏离远程基线的 skill 显示为 `modified`，不会自动改变归属；基线未知则显示 `unknown-baseline`。比较内容时忽略 Python 的 `__pycache__`、`.pyc` 和 `.pyo` 运行时缓存。更新发现修改时，可以选择备份并同步远程内容，或保留文件并声明为本地 skill。已安装但来源未知的 skill 也可以声明为本地，或者指定来源绑定。

```powershell
sm local NAME --agent 'codex,claude' --json
sm bind NAME --source OWNER/REPO --agent 'codex,claude' --json
```

以上命令只预览。按照下文审批流程应用所选预览，或在终端使用 `--apply` 查看并确认。声明本地或重新绑定只影响当前环境中选定的 Agent；其他登记仍共享原内容时，sm 为选定链接分出独立的 store 版本，不修改其他登记。声明后不再有当前远程来源，原来源保存在 `historicalSource`；`sm check` 会跳过本地 skill 的远程检查。绑定时先核实来源，内容不同时可保留本地，或选择使用 `--replace-local` 预览替换；替换前会备份。网络错误或认证失败不代表 skill 是本地来源。

对 Agent，受阻的 JSON 预览可能返回 `code: "LOCAL_CHANGES"` 及 `sync`、`local` 选项，或者 `code: "SOURCE_REQUIRED"` 及 `local`、`bind` 选项。询问用户，收集必要的 `requiredInputs`，然后预览选中项的 `args` 并申请执行。终端会显示可选的后续命令；先运行选定命令预览，再加 `--apply` 并确认。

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

对于绑定同一 CLI 的已登记共享 skill，`sync-cli` 一次预览并同步它们；由 CLI 管理的 skill 仍需明确接管。CLI 已是目标版本时不会重新安装。请指定已核实的包名、确切版本和上游 Git ref，只同步 skill 时选择需要更新的 Agent；升级 CLI 时选择所有受影响的 Agent。只有用户决定用上游内容替换保留的本地差异时才加 `--replace-local`。sm 会备份所有共享内容；失败时尝试恢复文件和 CLI。

```powershell
sm sync-cli lark-cli --source larksuite/cli --package '@larksuite/cli' --agent 'codex,claude' --cli-version 1.0.101 --ref v1.0.101 --replace-local --json
```

## 备份

sm 将 skill 版本保留在 `skill-manager/store/`，恢复信息集中保存在 `skill-manager/backups/backup-info.json`，不再为新备份创建压缩包。通过备份编号可将原始的 `manifest.json`、`paths.json` 和文件导出到新目录。文件权限和修改时间会在平台支持时恢复；原始创建时间记录在索引中，跨平台导出不一定能设置该时间。

```powershell
sm backups --json
sm backup-export BACKUP_NAME --path 'D:\backup-export' --json
sm backup-migrate --json
sm backup-rm BACKUP_NAME --json
sm backup-gc --json
```

`backup-migrate` 预览并校验旧压缩备份，迁移可安全处理的记录，新备份不再压缩。无法安全归属的记录会报告并保留。`backup-rm` 只移除指定备份记录；`backup-gc` 核对全部记录后另行预览并清理无引用的旧对象。更新备份关联其版本；被引用、被修改、失败和无法归属的数据继续受保护。迁移或清理中断可能留下暂存项，应先检查再处理。

单独清理共享目录时，已有备份仍引用该目录则不能清理；本次清理的备份会保存在独立的 store 版本中，确保可恢复。不要为了绕过保护而擅自删除历史备份。

## 关联 CLI 的技能

部分 skill 必须与特定 CLI 版本匹配；不能假设 `SKILL.md` 中的版本号就证明两者对应。

- `lark-*` 和 `agent-browser` 默认为外部管理。 首次安装可使用 `sm install NAME --source OWNER/REPO --agent AGENTS --takeover --ref REF --cli CLI --cli-version VERSION --json` 明确接管。明确接管已有文件时，使用 `sm adopt NAME --source SOURCE --agent AGENTS --takeover --ref 已核实的REF --cli CLI --cli-version 版本 --json`；CLI 和版本必须与已安装工具一致。
- 本地文件与已核实的上游快照不同时，`--preserve-local` 会分别记录两者并保留本地文件。默认不会更新或删除这些条目；若决定用上游内容替换，可先使用 `sm update NAME --agent AGENTS --replace-local --json` 预览，应用时会备份原内容。此时登记的提交是上游对比快照，并不表示保留的本地文件与该提交完全相同。内容相同的保留副本可以共享。
- 对 `agent-browser`，sm 管理发现入口；运行时指南仍由 `agent-browser skills get core` 提供。另行运行 `lark-cli update` 可能改变受管理文件，后续更新前应检查冲突。
- 其他在 frontmatter 的 `metadata.requires.bins` 中声明 CLI 的 skill，需要提供已核实的 CLI 名称、完整版本及匹配的上游 Git ref。sm 在登记、检查和更新时检查已安装 CLI 版本；通用更新流程暂不支持声明多个 CLI。

```powershell
sm add-source <skill名> <来源> --agent codex --ref <git-ref> --cli <cli名称> --cli-version <完整版本> --apply
```

CLI 与 ref 的对应关系来自上游声明或手工登记。仅在正文提及的 CLI 依赖无法自动识别。

### 同步 Lark 的 skill 状态

sm 管理 Lark skill 时，会核实本机 CLI、上游提交、共享链接和完整的已管理 skill 内容。安装、更新和 CLI 批量联动时，只有已管理的 skill 一致才会同步 Lark 状态；不一致时会说明原因，不会自动安装未选择的 skill。

```powershell
sm sync lark --json
sm sync lark --apply
```

第一条命令只预览状态修复。Agent 获宿主批准后，可用相同命令加 `--apply --expect PLAN_ID --json`；终端用户使用 `--apply` 查看并确认。sm 会将原始状态文件放入去重备份，并遵循当前环境的 `LARKSUITE_CLI_CONFIG_DIR`。不要为了修复状态运行 `lark-cli update`：它可能改写或新增 skill。 预览会核实并直接读取已安装的原生二进制，不运行可能修改文件的包包装脚本；无法核实入口或二进制缺失时会停止，不会自行下载或修复 CLI。

### 联动升级 CLI 与 skill

如果 CLI 已自行更新，`sm update` 会根据已核实的当前 CLI 版本映射更新 skill 和绑定，不会重新安装 CLI。同平台已经共享该 skill 的 Agent 一起切换版本，不会给其他 Agent 新装；没有匹配映射时，先核实并登记映射。同一 CLI 版本对应的 skill 映射可以通过 `sm map-cli` 预览并修订。

`sm update NAME --agent 'codex,claude' --json` 在核实全局 CLI 和更高版本的映射后，返回 `cliUpgrade` 提示。加 `--with-cli` 才将 CLI 升级纳入审批。要选择具体的映射版本，可再指定 `--cli-version VERSION`。

```powershell
sm map-cli NAME --source OWNER/REPO --package @scope/cli --bin tool --cli-version 2.0.0 --ref v2.0.0 --apply
sm update NAME --agent 'codex,claude' --with-cli --json
sm update NAME --agent 'codex,claude' --with-cli --apply
```

维护者可以在跟踪仓库默认分支的 `SKILL.md` 同级添加 `sm-cli-versions.json`，其中包含 `version: 1`、`package`、`bin` 和 `versions` 数组。每条记录指定确切 CLI `version`、skill Git `ref` 以及完整 Git `commit`。请在添加声明前核实对应的 skill 提交。

sm 核对 PATH 上实际提供命令的全局 npm、pnpm、Yarn Classic（v1）或 Bun 包、注册表元数据，以及同一命令的其他 skill 绑定。预览列出确切的安装和回退参数。skill 写入失败时，会在同次审批内尝试恢复原包版本并报告两侧实际状态。项目依赖和生命周期脚本的额外副作用超出本功能的恢复范围。Yarn 2 及以后没有持久全局安装；无法确认归属或 registry 配置时会停止自动升级。 Windows 上已核验 Bun v5 shim；无法识别的格式或无法安全解析的 registry 配置会被拒绝。

> [!WARNING]
> 发布包内的 `skills` 使用经过安装包检查验证的已修复 `tar` 版本。

## 数据保护与恢复

sm 不会遍历 skill 内的符号链接或 junction；目录锁防止并发写入，写入失败时会尝试恢复旧目录。批量变更和迁移将恢复信息保存在 `skill-manager/backups/`，skill 内容保留在 `skill-manager/store/`；其中可能包含私人数据。进程崩溃或断电可能留下 `.skillmgr-old-*`、`.skillmgr-new-*`、`.sm-old-*`、`.sm-new-*`、`.sm-rm-*`、`.sm-move-*`、`.sm-batch-*` 或 `.skillmgr-lock`：先确认没有操作运行，再检查备份与保留路径并决定如何恢复。系统目录、插件缓存和未登记的 skill 不会被自动接管。不要把来源凭据写入 URL。

## Agent skill

仓库提供 `skills/sm/` skill 及其参考文件，用于指导 Agent 使用该 CLI。配置好 sm 状态根目录和 Codex 目标目录后，可以预览并确认安装。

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

包含 NTFS 附加数据流的 Windows 旧备份会在整理时跳过；可能丢失这些数据的备份创建或导出会被阻止。

`sm list --json` 遇到已配置或已登记的 Agent 不可用时返回退出码 2；JSON 仍包含其他结果和 `unavailable` 行。未配置且目录不存在的 Agent 不会被当作故障。

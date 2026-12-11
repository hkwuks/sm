# Agent Skill Manager

Node.js 命令行工具：保留每个 Agent 独立的 skill 目录；使用固定版本的 Vercel `skills` 公开 API 将内容下载到临时目录，然后由管理器负责来源、比较、版本约束和更新。

## 安装和初始化

要求 Node.js 22.20 或更新，以及可访问 npm 的网络。在本工具目录执行：

```powershell
npm install -g .
skillmgr init --root 'D:\MySkills'
sk
```

也可以安装 npm 包文件：`npm install -g <包文件路径>`。Windows 如 PowerShell 禁止执行脚本，可用 `skillmgr.cmd`。卸载命令：`npm uninstall -g agent-skill-manager`。

初始化只记录目标路径，不修改 skill。配置默认保存在 Windows 的 `%APPDATA%\skillmgr\config.json`。如已存在不同配置，初始化不会覆盖。`SKILLMGR_ROOT` 环境变量或者命令行 `--root` 可临时指定目录；命令行优先。

## 日常使用

输入 `sk` 打开菜单，选择查看列表、添加来源、检查更新、查看差异或更新。也可以直接输入短命令：

```powershell
sk list    # 查看
sk add     # 交互式添加来源
sk check   # 检查已登记的 skill
sk diff    # 交互式选择并查看差异
sk up      # 交互式选择并更新，仍须确认
```

`skillmgr` 原命令和完整参数仍可使用。

Agent 可为 `codex`、`claude`、`dsh`、`opencode`；如需给多个 Agent 登记同一个来源，请分别登记。清单存于目标根目录 `skill-manager/manifest.json`。不要在来源地址中放凭据或令牌。

菜单中的“添加来源”或 `add-source` 下载并登记来源，不改 skill。`check` 可检查全部、指定名字或 `--agent`，只列出变化文件；`diff` 显示具体差异。`update --apply` 会重新下载并显示差异，仅在交互终端输入 `yes` 后应用。当基线未知或本地内容已变化时，即使确认也会拒绝覆盖。

现有 skill 只有与所登记来源的整个文件树一致时才自动建立基线。如果不一致，显示差异并拒绝更新；先核对来源、保留本地修改，不能把未知内容当成干净副本。初次接入未登记来源不会猜测上游。

## CLI 版本

部分 skill 与配套工具版本相关，不能假设 `SKILL.md` 中的版本号就是 CLI 版本号。

- `lark-*` 默认按外部 CLI 管理而不接受通用登记或覆盖；现有 `lark-shared` 的规则要求使用 `lark-cli update` 同步更新。不同 skill 的实际归属应先核实，管理器不会自动运行该更新。
- `agent-browser` 的 skill 工作流由当前 CLI 提供，不接受通用登记或覆盖。使用 `agent-browser skills get core` 获取对应版本的内容。
- 其他 skill 如果在 frontmatter 的 `metadata.requires.bins` 声明 CLI，需要同时提供 **你已经核实为匹配关系**的 CLI 名称、完整版本和上游 Git ref。工具在登记、检查和更新时调用该 CLI 的 `--version`，版本不同、无法读取或缺少匹配规则都会停止。来源含多个声明的 CLI 时暂不支持通用更新。

```powershell
skillmgr add-source <skill名> <来源> --agent codex --ref <已核实的git标签或提交> --cli <cli名称> --cli-version <完整版本号>
```

来源 ref 与 CLI 版本的匹配关系必须来自上游文档或维护者确认，工具不会自行推断。未声明依赖且正文中才提到的 CLI 无法自动识别；登记前应自行核实。工具不会安装或更新 CLI，不调用原生 CLI 的更新命令。

## 数据保护与恢复

操作不会遍历 skill 内符号链接或 junction。并发写入使用目录锁。异常写入时尽量恢复旧目录。突发进程终止或断电可能留下 `.skillmgr-old-*`、`.skillmgr-new-*` 或 `.skillmgr-lock`；不要直接删除，先确认没有其他进程，再检查旧目录并恢复。系统目录、插件缓存及未登记的 skill 不接管。

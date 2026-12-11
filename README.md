# sm — Agent Skill Manager

Node.js 命令行工具：保留每个 Agent 独立的 skill 目录；使用固定版本的 Vercel `skills` 公开 API 将内容下载到临时目录，然后由管理器负责来源、比较、版本约束和更新。

## 安装和初始化

要求 Node.js 22.20 或更新，以及可访问 npm 的网络。发布后可执行：

```powershell
npm install -g @hkwuks/sm
sm init --root 'D:\MySkills'
sk
```

从源码开发时先运行 `npm ci`，再运行 `npm run typecheck` 和 `npm test`。打包时自动将 TypeScript 编译为 JavaScript。

也可以安装 npm 包文件：`npm install -g <包文件路径>`。Windows 如 PowerShell 禁止执行脚本，可用 `skillmgr.cmd`。卸载命令：`npm uninstall -g @hkwuks/sm`。

初始化只记录目标路径，不修改 skill。配置默认保存在 Windows 的 `%APPDATA%\skillmgr\config.json`。如已存在不同配置，初始化不会覆盖。`SKILLMGR_ROOT` 环境变量或者命令行 `--root` 可临时指定目录；命令行优先。

## 日常使用

输入 `sm` 打开菜单。选择“管理安装目录”，可以给每个 Agent 选择自定义目录、Vercel 全局默认目录或 Vercel 项目默认目录。

- 自定义目录只决定文件存放位置，Agent 自己必须配置为能读取该目录。
- Vercel 默认路径由其公开 API 提供；项目模式需要项目根目录，全局模式使用当前用户目录。
- 多个 Agent 可能实际指向同一目录，例如部分项目级默认都使用 `.agents/skills`；工具会提示，此时无法在这个目录中为它们保存不同版本。
- 可以输入其他 Vercel Agent ID；运行 `sm agents` 查看清单。

添加 skill 时默认采用**共享模式**：同一来源、ref 和 CLI 规则的 skill 存在一份共享文件，各 Agent 目录使用链接。更新前会显示受影响的已登记 Agent。也可在添加时选择**独立副本**，分别更新。若目标路径本身相同，不能通过复制制造独立性。

```powershell
sm                     # 交互菜单
sm list                # 查看
sm add                 # 交互式添加来源和选择存放方式
sm check               # 检查已登记 skill
sm diff                # 交互式查看差异
sm up                  # 交互式更新，需确认
sm targets             # 查看当前 Agent 目标目录
sm agents              # 查看可选择默认目录的 Agent
```

清单和共享内容位于初始化的状态根目录下的 `skill-manager/`。配置中的 Agent 目标如有符号链接或 junction，工具会记录其解析路径；目标变化后会拒绝操作。不要将私有来源凭据写入地址。

登记来源不会修改 skill。现有内容只有与来源的整个文件树一致时才会记录基线；未知基线、本地修改和与其他记录的目标冲突都会阻止覆盖。Vercel 默认路径如已有 `skills-lock.json` 或全局锁中记录了相同 skill，工具拒绝自动接管；不会修改这些锁文件。不同管理器的锁文件不做双向同步。

共享路径更新会影响所有指向它的链接，列表只保证显示本工具记录的引用。共享目录若由外部修改或链接目标改变，将停止更新。

高级命令（安装目录须用绝对路径）：

```powershell
sm target codex --path 'D:\MySkills\codex'
sm target claude --scope global
sm target codex --scope project --project 'D:\MyProject'
sm add-source <skill名> <来源> --agent codex --mode copy  # 独立副本
```

## CLI 版本

部分 skill 与配套工具版本相关，不能假设 `SKILL.md` 中的版本号就是 CLI 版本号。

- `lark-*` 默认按外部 CLI 管理而不接受通用登记或覆盖；现有 `lark-shared` 的规则要求使用 `lark-cli update` 同步更新。不同 skill 的实际归属应先核实，管理器不会自动运行该更新。
- `agent-browser` 的 skill 工作流由当前 CLI 提供，不接受通用登记或覆盖。使用 `agent-browser skills get core` 获取对应版本的内容。
- 其他 skill 如果在 frontmatter 的 `metadata.requires.bins` 声明 CLI，需要同时提供 **你已经核实为匹配关系**的 CLI 名称、完整版本和上游 Git ref。工具在登记、检查和更新时调用该 CLI 的 `--version`，版本不同、无法读取或缺少匹配规则都会停止。来源含多个声明的 CLI 时暂不支持通用更新。

```powershell
sm add-source <skill名> <来源> --agent codex --ref <已核实的git标签或提交> --cli <cli名称> --cli-version <完整版本号>
```

来源 ref 与 CLI 版本的匹配关系必须来自上游文档或维护者确认，工具不会自行推断。未声明依赖且正文中才提到的 CLI 无法自动识别；登记前应自行核实。工具不会安装或更新 CLI，不调用原生 CLI 的更新命令。

## 数据保护与恢复

操作不会遍历 skill 内符号链接或 junction。并发写入使用目录锁。异常写入时尽量恢复旧目录。突发进程终止或断电可能留下 `.skillmgr-old-*`、`.skillmgr-new-*` 或 `.skillmgr-lock`；不要直接删除，先确认没有其他进程，再检查旧目录并恢复。系统目录、插件缓存及未登记的 skill 不接管。

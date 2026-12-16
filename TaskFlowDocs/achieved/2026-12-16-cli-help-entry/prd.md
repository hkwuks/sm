# sm 命令式入口与帮助
> Task version: v2
> Status: completed

## Goal

将 sm 默认入口改为类似 Git 的命令式帮助，移除数字交互菜单，让用户直接输入命令和参数。

## Task Kind

- Kind: capability

## Current Behavior

- 当前无参数运行 sm 会打开数字菜单；add、diff、up、rm 缺参数时进入子菜单。
- 部分写入冲突在终端要求按数字选择；普通写入使用预览后确认。
- v0.0.11 已提供 sm help、sm -h、sm --help 和各命令的 -h / --help。

## Requirements

- 无参数运行 sm 时，在未初始化或非交互环境下输出类似 Git 的用法、按场景分类的常用命令与一句描述，然后成功退出；不读写管理状态、不等待输入。
- 完全移除主菜单、子菜单与冲突数字选择菜单；不新增 sm menu。
- sm add、sm diff、sm up、sm rm 缺少必要参数时，显示对应命令用法、指出缺少的参数并以非零状态退出，不依赖状态根目录、不进入菜单；有别名时使用实际入口或对应规范命令的用法。
- 本地修改或未知来源等冲突应明确给出可执行的后续命令或所需输入，不自动选择或执行；JSON 结构化 choices 能力保留。
- 保留现有写操作默认预览、终端明确确认、JSON 摘要校验、备份及冲突保护；不改变其他管理命令语义。
- 保留 sm help、sm -h、sm --help 和命令及别名的 -h / --help；不增加 sm h 或 sm help COMMAND。
- 同步更新中英文 README、项目内 skills/sm 和相关测试。

## Acceptance Criteria

1. sm 在有无 TTY、初始化或未初始化时都打印分组命令帮助并退出，输出包含各分组和实际可用命令，无数字提示且不产生状态文件。
2. add、diff、up、rm 缺少命令必需的位置参数或 --agent 时均输出清晰错误及相应帮助，返回非零，且不进入菜单或产生状态；覆盖别名和 JSON 输出。
3. 删除数字菜单代码和交互式冲突选择；冲突返回非零并展示清晰后续命令，原 JSON choices、显式命令、预览与终端确认保护通过回归验证。
4. 保留已发布的总帮助与命令帮助能力；中英文 README 和项目 skill 反映新入口；通过相关自动化测试、构建、类型检查、包验证与信息性审计，记录限制。

## External Facts

- Depends on external facts: no
- Why not: 当前 CLI、帮助及测试由 `src/skillmgr.mts` 和 `src/skillmgr.test.mts` 确定；检查要求由 `package.json` 与 `CONTRIBUTING.md` 确定。

## In Scope

- 主入口、缺参行为、菜单移除、终端冲突输出、回归测试、README、项目 skill 和任务记录。

## Out of Scope

- 无关管理功能、数据存储和网络协议；新增 sm menu、sm h、sm help COMMAND；发布版本。

## Risks / Deferred Items

- 菜单移除是用户可见行为变化；通过完整帮助、明确错误和直接命令示例替代。
- 旧版数字菜单测试将被反映新契约的行为测试替代，不删除确认、回滚或 JSON 决策保护测试。

## Open Questions

- 无；用户已明确提供 Git 输出示例并选择移除菜单、缺参时报错。

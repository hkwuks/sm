# PRD — Agent 批量接管与共享
> Task version: v1
> Status: completed

## Goal

用第一层 adopt 和 share 命令接管现有 skill 或转换为共享链接，一批变更只需要一次确认。Agent 在宿主会话中取得授权，普通终端在原地确认。

## Task Kind

- Kind: capability

## Background / Confirmed Facts

0.0.3 实际迁移四份 wealth-agent 需要逐个备份删除、登记和安装，共十二次确认。现有版本也不能原地更换已登记的来源。前序版本已实现预览、备份和状态复核。

## Requirements

- 直接命令预览、JSON 输出、摘要绑定后的批量执行。
- adopt 校验完整文件树，原地登记或修正来源和基线。可从已验证的历史提交接管，同时保留独立的跟踪版本。
- share 只转换明确选中的兼容副本。所有内容、来源、跟踪策略与 CLI 绑定须一致；共享目录使用可读名称。
- 写前备份并复核，失败恢复。查询能核对实际来源、安装版本、链接及 CLI 绑定。

## Acceptance Criteria

- AC1：adopt、share 都能以直接命令预览。JSON 输出含作用目标、阻塞原因或摘要，预览不写入。
- AC2：一批来自同一已验证来源的现有副本可接管或改绑，文件字节不变。历史基线与跟踪 ref 独立记录。任一目标无法验证，整批保持原状态。
- AC3：兼容副本的一次共享事务完成后，所有指定 Agent 的实际链接指向同一个可读共享目录，内容与原副本一致。
- AC4：Agent 传相同参数及摘要执行宿主已批准的批次。普通终端确认一次。批准前不写，摘要与当前情况不符则停止。
- AC5：路径、并发、文件差异和其他工具的所有权得到保护。可验证失败后恢复旧目录和清单。
- AC6：项目 skill 和双语文档与 CLI 一致。Windows 类型、事务、命令、实际 npm/pnpm 安装包验收通过。

## External Facts

- Depends on external facts: no
- Why not: 接受标准由 `src/skillmgr.mts`、`src/skillmgr.test.mts` 和本地隔离验收确定。宿主依据自身策略审批，实际可用能力另行验证。

## In Scope

直接 adopt/share、批量状态核对、终端和 Agent 执行路径、已有查询结果的验证字段。

## Out of Scope

实际用户配置迁移、ECC 清理、改造其他已发布命令、随 skill 自动升级 CLI、发行和安装宿主插件。

## Risks / Deferred Items

非交互写入授权由宿主提供，摘要只绑定预览。验证本机 Windows；目标 WSL 机器另行验收。

## Open Questions

执行范围见同版本计划。

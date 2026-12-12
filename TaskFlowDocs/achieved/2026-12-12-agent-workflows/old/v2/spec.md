# Spec — sm 的 CLI 预览与终端确认
> Task version: v2

## Objective and Success Criteria

提供跨 Agent 可调用的结构化 CLI，以及使用同一执行事务的终端确认。参见 PRD 的 AC1–AC6。

## Architecture Boundaries and Responsibilities

预览可在独立临时目录读取或获取来源，用户状态只由真实终端确认后的应用路径写入。CLI 以保存的 JSON 计划重建预览，检查摘要和有效期。等待确认时不占写锁，获准后在事务内复核。最后一个共享引用的清理独立确认。

## Project Structure / Affected Files

`src/skillmgr.mts` 持有 CLI、渲染和现有事务逻辑。清理 `src/host.mts`、专属测试、打包入口和依赖。修改双语 README 和项目 `skills/sm/SKILL.md`。

## Interfaces, Data Flow, and Contracts

- 使用 `sm plan <命令> --json` 生成可读计划，使用 `sm apply <计划文件>` 复核并确认。普通终端命令和菜单继续可用。
- 保留计划的结构化查询、状态与阻塞原因。绑定动作、目标、Agent、来源、版本、快照、清单和共享关联，渲染真实路径和面向人的变更摘要。
- 引用移除与共享内容清理各有自己的确认及结果。保留备份位置和影响说明。

## Invariants and Compatibility

任何配置、清单、目标或 store 写入都由已确认变更驱动。保留共享和独立模式、物理路径、CLI 版本、本地修改、所有权、并发保护和事务失败恢复。CLI 终端交互与宿主沙箱继续各自负责交互和文件系统权限。

## Validation and Error Semantics

延续结构化只读结果与诊断。CLI 在非交互调用时可以预览；实际应用在真实终端收集明确决定。计划过期或内容不再匹配时，请求新的预览。

## Code and Test Constraints

严格 TypeScript / NodeNext。现有事务测试分别验证批准、拒绝和失败恢复。实际安装包覆盖 CLI 调用与文件清单。测试使用独立夹具。

## Design Decisions and Alternatives

选择一个 CLI 可执行文件及 JSON 计划文件作为用户与 Agent 之间的交接方式。清理共享实体时继续独立确认。

## Open Questions

无影响范围或实施顺序的未决问题。

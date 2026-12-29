# Spec — 本机持久选择环境并将备份统一存入 store，按两版集中管理
> Task version: v2

## Objective and Success Criteria

环境选择由本机持久记录；skill 版本保留在 store，备份信息集中保存在 backup，不再创建压缩备份，保持可恢复性。

## Architecture Boundaries and Responsibilities

本机选择与共享环境清单分离，不使用硬件 ID。store 只负责 skill 版本；backup 负责集中备份信息及必要的非 skill 恢复信息。操作层负责事务原子性、跨环境引用检查与回滚。

## Project Structure / Affected Files

`src/environments.mts`、`src/skillmgr.mts`、`src/backups.mts`、相关测试、双语 README 和项目内 sm skill。

## Interfaces, Data Flow, and Contracts

提供持久选择及查看方式；优先级为 `--env`、`SKM_ENV`、本机持久选择、系统默认。本机标记置于用户配置目录，按配置根目录区分，不存硬件信息或同步到共享根。Windows 和 WSL 使用各自本机标记。skill 版本在 store 保留；恢复所需的清单、路径信息和每 skill 聚合记录留在 backup；多 skill 操作的公共恢复信息由记录引用，不能在任何引用仍存续时删除。

backup 使用统一的 `backup-info.json` 索引集中记录各操作及其关联的 skill 版本，保留两版及受保护的额外版本；已验证相同的 skill 版本直接引用 store 内已有版本，不重复保存。旧压缩备份中独有的 skill 内容恢复为 store 中的版本；非 skill 恢复信息保留在 backup，不进行压缩。无法归属的历史信息保留；涉及多 skill 的公共操作记录在所有关联版本过期之前保留。索引更新必须同锁、暂存并验证，失败保留可恢复状态。

## Invariants and Compatibility

版本淘汰必须处理跨环境链接、用户修改、未完成事务及多 skill 操作；不引入未经用户许可的持续兼容代码。

## Validation and Error Semantics

迁移按单条记录处理：完整读取、解压、校验哈希及路径；skill 内容对应已有 store 版本则直接引用，否则保存为 store 版本；清单和恢复信息暂存于 backup。恢复等价校验及原子提交后才删除对应原记录；仅在检查全部存活引用后回收压缩对象。失败保留对应原件及可恢复状态。默认两版；仍被引用或本地修改的旧版本额外保留并提示。

## Code and Test Constraints

使用隔离测试根验证 CLI 持久化、故障回滚和版本淘汰，不触碰真实用户备份。

## Design Decisions and Alternatives

拒绝依赖主机名或硬件 ID；本机标记与 Git 同步内容分离。旧记录迁移校验完成后删除对应原件。迁移为一次性转换，不保留持续的旧格式兼容逻辑；迁移失败时阻止有损写入并提示处理。

## Open Questions

无用户待决问题；每 skill 记录文件集中于 backup，公共恢复信息也留在 backup，并校验引用安全。

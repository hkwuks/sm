# Spec — 本机持久选择环境并将备份统一存入 store，按两版集中管理
> Task version: v1

## Objective and Success Criteria

环境选择由本机持久记录；备份内容和每个 skill 的版本信息集中在 store，保持可恢复性。

## Architecture Boundaries and Responsibilities

本机选择与共享环境清单分离，不使用硬件 ID。store 负责版本与恢复材料；操作层负责事务原子性、跨环境引用检查与回滚。

## Project Structure / Affected Files

`src/environments.mts`、`src/skillmgr.mts`、`src/backups.mts`、相关测试、双语 README 和项目内 sm skill。

## Interfaces, Data Flow, and Contracts

提供持久选择及查看方式；优先级为 `--env`、`SKM_ENV`、本机持久选择、系统默认。本机标记置于用户配置目录，按配置根目录区分，不存硬件信息或同步到共享根。Windows 和 WSL 使用各自本机标记。把更新前内容及恢复所需的清单、路径信息归入 store，并集中记录每 skill 版本与备份信息；多 skill 操作的公共事务材料由记录引用，不能在任何引用仍存续时删除。

store 内使用独立的保留元数据区域：每个 skill 一个聚合索引，记录两个正常保留版本及受引用或本地修改保护的额外版本，并关联公共事务 ID；事务材料在同一 store 的事务区域保存原清单、路径、非 skill 状态和未能由已有版本重建的内容。已验证相同的 skill 版本只引用 store 内已有版本，不重复保存一份。没有可靠归属的历史事务归入公共索引并保留；多 skill 事务由各关联索引共享引用，最后一个有效引用释放之前不得清理。索引和事务更新必须同锁、暂存并验证，失败保留可恢复状态。

## Invariants and Compatibility

版本淘汰必须处理跨环境链接、用户修改、未完成事务及多 skill 操作；不引入未经用户许可的持续兼容代码。

## Validation and Error Semantics

迁移按单条记录处理：完整读取、解压、校验哈希及路径，在 store 暂存并进行恢复等价校验，原子提交后才删除原记录；仅在检查全部存活引用后回收压缩对象。失败保留对应原件及可恢复状态。默认两版；仍被引用或本地修改的旧版本额外保留并提示。

## Code and Test Constraints

使用隔离测试根验证 CLI 持久化、故障回滚和版本淘汰，不触碰真实用户备份。

## Design Decisions and Alternatives

拒绝依赖主机名或硬件 ID；本机标记与 Git 同步内容分离。旧记录迁移校验完成后删除对应原件。迁移为一次性转换，不保留持续的旧格式兼容逻辑；迁移失败时阻止有损写入并提示处理。

## Open Questions

无用户待决问题；实现时以单一每 skill 记录文件集中版本元数据，公共事务材料以独立引用方式归入 store 并校验引用安全。

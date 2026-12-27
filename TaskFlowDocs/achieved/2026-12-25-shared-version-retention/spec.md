# 设计：环境与共享版本管理

> Task version: v1

## Objective and Success Criteria
按系统类别确定环境；同一 store 支持不同版本并安全保留当前版和上一版。

## Architecture Boundaries and Responsibilities
环境模块识别系统并迁移清单；共享管理模块管理版本和引用；失败时保留事务恢复能力。sm 不处理 Git 同步。

## Project Structure / Affected Files
src/environments.mts、src/skillmgr.mts、相关类型、测试及中英文 README。

## Interfaces, Data Flow, and Contracts
新数据按 windows、wsl、linux 分类；旧清单迁移可预览，按系统合并无冲突记录，冲突时保留原状并提示。目录采用真实版本或提交/内容标识。成功更新后根据全部登记引用与基线决定清理。

## Invariants and Compatibility
不同版本不可原地互相覆盖；不删除引用中、存在本地修改或无法核验的版本。操作备份记录关联涉及的 skill 版本，全部关联版本过期后清理记录，并仅回收不再被其他记录引用的去重对象；无法可靠归属的历史记录保留。采用一次性数据迁移，不添加持续的双格式兼容代码。

## Validation and Error Semantics
预览与应用时检查清单、路径和文件快照；事务完成并确认成功后才清理版本与过期记录，清理异常不掩盖更新结果。

## Code and Test Constraints
遵循现有事务和路径安全约束；在隔离临时目录测试，不操作实际配置。

## Design Decisions and Alternatives
不按主机分组，不实现 Git 同步；store 保存历史，事务恢复继续保护数据。

## Open Questions
无法安全自动处理的旧登记冲突保留并提示。

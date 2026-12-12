# Spec — 安全复用与 skill 管理
> Task version: v1

## Objective and Success Criteria
通过公开 API 降低适用环节的重复实现，同时在可见数据保护语义不变或更强的情况下补齐删除及目录迁移。

## Architecture Boundaries and Responsibilities
skills 负责已验证可复用的发现、来源与安全限定下的操作；sm 负责自有清单与自定义目标、共享组、版本绑定、预览/确认及可恢复事务。不得通过未公开的内部模块或绕过锁文件使不同所有权混淆。

## Project Structure / Affected Files
src/skillmgr.mts、src/targets.mts、src/types.mts、必要的职责模块及 TypeScript 测试，README.md、README.zh-CN.md、skills/sm/SKILL.md 和任务记录。项目 skill 仅改仓库副本。

## Interfaces, Data Flow, and Contracts
- 保留既有短命令；增加 `sm rm <name> --agent <agent>` 作为预览，`--apply` 才允许交互确认执行；没有终端时拒绝执行。最后共享引用另问是否删除内容；默认保留共享内容。
- 已有目标变更通过可预览再确认的迁移路径完成，保留其他 Agent 对同一物理目录的引用，保护未登记内容；应对同一磁盘与跨磁盘。
- 共享修改预览显示当前与上游比较，基线仅有哈希时只可报告哪些文件与基线不同，不可虚构原始内容；应用和删除继续拒绝未知或已修改的状态。
- 查询 API 结果与 sm 清单分开标注所有权；只有验证官方路径和锁语义一致才可使用官方修改 API，避免未登记/第三方对象被误处理。

## Invariants and Compatibility
不引入兼容性代码；现有清单结构与记录不被新功能损坏。删除前后重新核对目标、共享引用、基线和外部锁；事务包含锁、可恢复备份及失败回滚。未知外部引用不能声称完全发现。

## Validation and Error Semantics
在独立临时根模拟真实文件、链接、状态与失败点。验证拒绝路径不写入；用户取消后的文件和清单一致；部分失败可恢复并保留恢复材料。非 TTY 不执行删除或迁移。

## Code and Test Constraints
严格 TypeScript；避免阻塞日志；不改测试让它掩盖缺陷；覆盖跨 Agent 引用、目录重合、损坏 junction、本地修改、跨盘迁移和回滚。依赖策略按现有审计 TODO 处理。

## Design Decisions and Alternatives
优先公开 API，隔离 fixture 对比路径与锁文件语义；直接调用 removeSkills 删除 sm 管理对象仅在真实语义验证通过时允许。用户选择单 Agent 删除、最后引用单独询问、修改先展示并停止、目标预览备份后整体迁移。

## Open Questions
无。

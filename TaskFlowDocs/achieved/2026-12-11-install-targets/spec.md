# Spec — 安装目标
> Task version: v2

## Objective and Success Criteria
明确目标目录和文件所有权，安全安装共享链接或独立副本。

## Architecture Boundaries and Responsibilities
Vercel 官方公开 API 提供 Agent 目录与来源发现；sm 持久化目标与自身所有权、基线和链接关系，拒绝未知对象；自定义路径不等同 Agent 自动发现路径。

## Project Structure / Affected Files
Node 命令、测试、配置和文档；不上传真实目录。

## Interfaces, Data Flow, and Contracts
共享目录按 skill 名称分配，遇冲突使用可读数字后缀并持久化映射；校验路径分量、大小写和现有目录，绝不覆盖未知内容。配置每个 Agent 的自定义目录或 Vercel 项目/全局路径；声明单个 skill 共享或复制；安装前显示目标实际路径、共享引用和冲突。独立安装使用原有基线验证；共享目标受可验证的 canonical 文件树与记录保护。

## Invariants and Compatibility
不添加旧格式兼容代码；在迁移之前备份并记录当前配置、链接和内容，迁移或重装须隔离验证并保持可恢复。共享内容只允许相同来源/ref/CLI 规则，更新一次影响所有关联；同一物理路径不允诺独立副本；管理器不更改 Vercel 锁文件，未接管数据不覆盖。仅允许已经登记的链接目标；所有权限受限目录拒绝操作。

## Validation and Error Semantics
真实路径比较识别 junction/symlink 与重复位置；安全覆盖时完整哈希比较并再次检查；异常恢复并保留恢复材料；CLI 版本未知阻止应用。

## Code and Test Constraints
Windows 和 Node 环境；测试隔离自建目录、junction、已有数据、异常路径、共享更新传播、项目默认路径和版本冲突。

## Design Decisions and Alternatives
默认共享，提供明确复制选择；共享存储目录使用可读名称，内部身份可以继续使用哈希；Vercel API 默认路径，配置可自由指定；保留 existing sk。

## Open Questions
无阻塞项。

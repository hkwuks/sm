# Archived Version v1 — Plan — 安装目标
> Task: 2026-12-11-install-targets
> Version: v1
> Status: superseded
> Archived: 2026-12-11 23:17 +0800
> Superseded by: v2
> Archive mode: file

## Change Summary
v2 增加可读共享目录、同名冲突处理和备份后迁移；保留按 Agent 定位、共享、独立及原有安全约束。

## Archived Materials
- prd.md
- spec.md

## Restore
Read the archived v1 core docs from a new temporary restore root. Do not overwrite the current task root.

## Inheritance Baseline

- prd.md:5 | ## Goal
- prd.md:14 | ## Requirements
- prd.md:15 | - 为 Agent 显式配置自定义目录或选择 Vercel 已支持的项目级、全局默认目录；可逐 Agent 指定。
- prd.md:16 | - 默认共享源文件并在目标创建目录链接，可选择独立复制；共享的修改和更新会影响所有引用者。
- prd.md:17 | - 扫描物理路径重叠并展示实际影响；不同 Agent 共用 npx 默认路径时不得声称隔离或实现不同版本。
- prd.md:18 | - 尊重已存在的文件、链接与其他管理器的锁文件；未经管理且本地变化不覆盖；用户显式确认更新。
- prd.md:19 | - 保留 CLI 版本关联及已安装版本；设计针对 Windows 链接和故障可恢复的验证。
- prd.md:21 | ## Acceptance Criteria
- prd.md:22 | - AC1：支持自定义每个 Agent 目录与 Vercel 项目及全局默认目录；正确显示最终路径。
- prd.md:23 | - AC2：默认为共享链接、可选独立复制；链接目标和版本行为经测试。
- prd.md:24 | - AC3：重复物理路径、现有文件和外部管理的对象不意外覆盖；共享更新前列出所有受影响引用。
- prd.md:25 | - AC4：预览、基线与本地修改保护、CLI 版本检查、原有 skill 数据不受损。
- prd.md:26 | - AC5：发布代码到私有仓库；测试覆盖各种安装模式及 Windows；避免上传 skill 数据和凭据。
- prd.md:33 | ## In Scope
- prd.md:36 | ## Out of Scope
- prd.md:39 | ## Risks / Deferred Items
- spec.md:4 | ## Objective and Success Criteria
- spec.md:7 | ## Architecture Boundaries and Responsibilities
- spec.md:10 | ## Project Structure / Affected Files
- spec.md:13 | ## Interfaces, Data Flow, and Contracts
- spec.md:16 | ## Invariants and Compatibility
- spec.md:19 | ## Validation and Error Semantics
- spec.md:22 | ## Code and Test Constraints
- spec.md:25 | ## Design Decisions and Alternatives
- plan.md:40 | ### Step 1 — 配置安装目录 [done]
- plan.md:45 |   - [x] 提供配置与读取，并显示最终目录和重叠。
- plan.md:46 |   - [x] 测试自定义、默认及真实路径重叠。
- plan.md:47 | - Acceptance: AC1。
- plan.md:52 | ### Step 2 — 共享和独立安装 [done]
- plan.md:57 |   - [x] 实现来源一致性、关联记录和事务式更新。
- plan.md:58 |   - [x] 测试共享引用、独立版本、未知内容、本地更改和失败恢复。
- plan.md:59 | - Acceptance: AC2–AC4。
- plan.md:64 | ### Step 3 — 文档和交付 [done]
- plan.md:69 |   - [x] 执行 Windows 测试、真实目录只读对比和备份校验。
- plan.md:70 |   - [x] 审核提交文件并发布到私有仓库开发分支。
- plan.md:71 | - Acceptance: AC5，且 AC1–AC4 不回退。

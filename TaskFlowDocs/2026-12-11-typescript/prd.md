# TypeScript 转换
> Task version: v1
> Status: in_progress

## Goal
将 sm 程序和测试迁移到 TypeScript 严格模式，安装包使用编译后的 JavaScript。

## Task Kind
- Kind: internal

## Requirements
- 保留 CLI 参数、交互、目录、数据格式及安全保护。
- 所有源码与测试转为 TypeScript，启用 strict；不通过关闭类型检查或宽泛类型绕过严格模式。
- 安装包只运行编译产物，不要求终端用户安装 TypeScript。

## Acceptance Criteria
- AC1：源码及测试均为 TypeScript，严格类型检查通过。
- AC2：现有 26 项行为测试通过，包括版本、路径、锁与事务保护。
- AC3：打包安装后 sm/sk/skillmgr 可运行，保留原有数据；不替换现有全局安装。
- AC4：私有仓库开发分支与测试结果可审阅。

## External Facts
- Depends on external facts: yes
- Source: https://www.typescriptlang.org/docs/handbook/modules/reference
- What it settled: NodeNext 模式依据文件扩展名和 package.json 决定 Node ESM 编译输出。

## In Scope
源码、测试、构建、依赖及使用文档。

## Out of Scope
行为变更、npm 发布、自动替换已安装 CLI。

## Risks / Deferred Items
编译路径、包内容和测试入口变化；真实 skill 必须保持不变。

## Open Questions
无。

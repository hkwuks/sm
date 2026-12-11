# Spec — TypeScript 转换
> Task version: v1

## Objective and Success Criteria
所有源码与测试使用严格 TypeScript，用户运行编译后的 ESM。

## Architecture Boundaries and Responsibilities
使用 TypeScript NodeNext 编译器，明确配置、记录、来源及更新类型；Node 运行 dist 中的 mjs。

## Project Structure / Affected Files
src/*.mts、tsconfig.json、package.json、README、测试及锁文件；不更改用户数据。

## Interfaces, Data Flow, and Contracts
CLI bin、输入输出、状态格式、npx 来源和文件系统语义保持不变。

## Invariants and Compatibility
保留现有命令、配置和数据格式属于既有功能；不新增额外兼容分支。

## Validation and Error Semantics
严格类型检查，运行现有测试；测试 npm pack 的白名单与独立安装入口。

## Code and Test Constraints
禁止使用 any、ts-ignore 等逃避检查；Node 22.20 起受支持。

## Design Decisions and Alternatives
采用 .mts 与 NodeNext，产出 .mjs，使用 npm prepack 编译。

## Open Questions
无。

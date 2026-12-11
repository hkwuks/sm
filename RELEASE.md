# 发布说明

本仓库保持私有；npm 包 `@hkwuks/sm` 公开。npm 包含编译后的 JavaScript 和 README，发布前需审阅 `npm pack --dry-run` 输出。

## 首次发布

1. 确认已在 npm 登录拥有 `@hkwuks` scope 的账号，并完成账户要求的 2FA。
2. 合并并检出通过检查的发布提交，确认 `package.json` 中的版本为 `0.0.1`。
3. 运行 `npm ci`、`npm run typecheck`、`npm test` 和 `npm pack --dry-run`。检查依赖安全公告和打包文件，确认用户数据和凭据未包含在内。
4. 手动运行 `npm publish --access public`，然后使用 `npm view @hkwuks/sm@0.0.1` 和隔离安装验证。
5. 在准备下次发布时，为此包配置 npm Trusted Publisher：GitHub 用户 `hkwuks`、仓库 `sm`、工作流 `publish.yml`，允许直接发布。新配置必须在两天内首次成功使用，否则会过期。

## 后续版本

1. 更新版本和锁文件，提交 PR 并通过检查。
2. 在合并后的提交上创建与版本完全一致的标签（如 `v0.0.2`），创建并发布 GitHub Release。
3. `publish.yml` 会校验标签与包版本、运行检查，并通过 npm Trusted Publishing 发布；确认 Actions 及 npm registry 的结果。

可信发布不需要长期 npm 发布令牌。私有 GitHub 仓库不能生成 npm provenance，因此发布配置关闭 provenance；公开 npm 包仍可正常安装。首次版本手动发布后，不要再发布相同版本。

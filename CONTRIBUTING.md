# Contributing to sm

## Before you start

- Read the English README, this guide, and [CODE_STYLE.md](CODE_STYLE.md).
- Work on a short-lived `feature/`, `fix/`, `docs/`, or `chore/` branch based on the intended base branch. Keep task records and code together.
- Keep the base checkout clean. A release is the exception: follow [RELEASE.md](RELEASE.md) directly on `main`, without creating a release branch.
- Preserve user files, existing agent skill directories, local modifications, and unrelated work. Never commit credentials, user configuration, or temporary package artifacts.

## TaskFlow

For non-trivial development, record the request, requirements, approved plan, verification, and acceptance in the project's TaskFlow task. Keep the task and its archive with the change. A release is handled directly by [RELEASE.md](RELEASE.md) on the base checkout.

## Develop and verify

Use Node.js 22.20 or later. Run the relevant checks in the working tree containing the change:

```sh
npm ci
npm run typecheck
npm test
npm run verify:package
npm audit --audit-level=high
```

Add focused tests for changed behavior, including failure and recovery paths when relevant. For install, filesystem, or packaging changes, verify the built package in an isolated directory and record the result. Build, type, test and package checks are required. The separate security audit is informational; review and report its findings and errors even though it does not block CI.

For every user-visible feature, fix, behavior change, or removal, add an entry to the Unreleased section of `CHANGELOG.md` in the same pull request. Documentation-only and internal changes that do not affect users do not need an entry. Describe the user-visible effect, not merely the commit title.

## Pull requests

Use a pull request for development changes. Start it as a draft until the change, checks, and applicable TaskFlow records are ready. Complete the pull request template with the problem, change, verification results, and known limitations. Review the CI results before merging.

## Documentation

English is the primary language for repository documentation. Keep [README.md](README.md) and [README.zh-CN.md](README.zh-CN.md) behaviorally aligned. See [RELEASE.md](RELEASE.md) for release instructions.

# Release process

A release ships previously merged work. Perform it directly in the clean base checkout on `main`; do not create a release branch or a TaskFlow task for the release itself. The GitHub repository is public. The npm package `@hkwuks/sm` is public and contains compiled JavaScript and the two READMEs.

## Prepare

1. Confirm the repository, branch, and remote. Fast-forward the base to `origin/main` and verify the checkout is clean. Confirm the intended changes are merged and base CI passed.
2. Verify the package version, lockfile, release notes, installation instructions, and known limitations. Both READMEs must describe the same behavior. `CHANGELOG.md` must contain a dated section matching the exact release version and accurately summarize the user-visible changes since the previous release; move applicable Unreleased entries into that section. A version-only commit without this entry is not release-ready.
3. Run `npm ci`, `npm run typecheck`, `npm test`, `npm run verify:package`, and `npm audit --audit-level=high`. Inspect the package file list and test the package in an isolated prefix. Resolve build, typecheck, test and pack failures before publishing. Review and disclose audit findings; the security report is informational and does not block publishing.
4. Record the exact release commit and results. Before tagging, verify it is still the current `main` commit and that the intended version tag does not already exist locally or remotely. Never replace an existing release or tag.

The package temporarily bundles skills 1.10.1 with tar 8.1.7. The pack step changes only the installed skills dependency metadata, following [upstream PR #2965](https://github.com/vercel-labs/skills/pull/2965). Upgrade to a fixed upstream skills release and remove this temporary bundle and metadata patch after the consumer checks pass.

## First npm release

The first release is bootstrapped manually because npm Trusted Publishing is configured on an existing package:

1. Confirm that the logged-in npm account can publish in the `@hkwuks` scope and complete its required 2FA.
2. At the verified `main` commit, publish `0.0.1` using `npm publish --access public`. Check `npm view @hkwuks/sm@0.0.1` and install it in an isolated prefix.
3. Before a later release, configure an npm Trusted Publisher for GitHub owner `hkwuks`, repository `sm`, workflow `publish.yml`, with direct publishing allowed. A new publisher configuration expires unless it completes its first successful publish within two days, so create it close to the next release.

The first version is already on npm after this bootstrap; do not trigger an automated publish of `0.0.1` again.

## Subsequent releases

1. Merge the version and lockfile update through the normal development process and complete the preparation checks on `main`.
2. Create an annotated tag `vX.Y.Z` on the verified current `main` commit, push the tag, and create a GitHub Release from it. The version and tag must match.
3. The Release-published workflow verifies the tag and main commit, packs the release, verifies the same archive in isolated npm and pnpm installs, and publishes that verified archive using npm Trusted Publishing. Verify the Actions run and npm registry version; install the published package in an isolated prefix.

The publishing workflow uses short-lived OIDC credentials, not a long-lived npm token. npm provenance is currently disabled in the package publish configuration; review that setting before enabling attestations. If publication fails, inspect the workflow and registry before retrying; npm versions cannot be overwritten. Prefer a corrective release over moving or deleting a published tag.

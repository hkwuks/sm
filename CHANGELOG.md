# Changelog

## 0.0.1 — 2026-12-11

- Add a CLI for managing agent skills in shared or independent directories.
- Support custom and Vercel default targets, update previews, local-change protection, and CLI version bindings.
- Provide English and Chinese documentation and npm installation.

Known limitation: `npm audit --omit=dev` reports high-severity advisories in the `tar` dependency used by `skills@1.10.1`. The upstream fix has not yet been published to npm. Use trusted skill sources and follow the upstream fix status.

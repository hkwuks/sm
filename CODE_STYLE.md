# Code style

## TypeScript

- Keep source and tests in TypeScript with NodeNext modules and strict type checking.
- Follow the existing ESM imports and single-quote style. Prefer small functions and explicit contracts.
- Do not use `any`, suppressed type checks, or compatibility code to conceal problems.
- Do not introduce blocking calls merely to produce logs. Never print credentials or tokens.

## Filesystem safety

- Validate paths, link destinations, and external inputs before acting on them.
- Preserve local edits and unrelated user data. Handle write failures and recovery paths explicitly.
- Write meaningful tests for behavior and errors; do not change existing expectations just to make a check pass.

## Documentation

- Use clear English, ATX headings, concise paragraphs, and repository-relative links.
- Keep the English and Chinese READMEs consistent in features, commands, safety, and limitations.
- Keep durable repository rules in repository documents and task-specific decisions in TaskFlow task records.

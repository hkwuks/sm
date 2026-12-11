# Spec — Project skill for sm
> Task version: v1

## Objective and Success Criteria
A standalone skill guides agents through sm's real CLI without modifying agent configuration by itself.

## Architecture Boundaries and Responsibilities
The skill is an agent-facing instruction interface to the existing CLI. sm remains responsible for target resolution, baselines, previews, CLI version checks, and interactive application; instructions must not bypass those mechanisms.

## Project Structure / Affected Files
skills/sm/SKILL.md, README.md, README.zh-CN.md and TaskFlow records. The npm package whitelist stays unchanged.

## Interfaces, Data Flow, and Contracts
Valid frontmatter name `sm`, concise discovery description, and English operational instructions. Source registration precedes update preview. `sm update ... --apply` requires an interactive terminal and explicit `yes` inside the CLI. Do not infer source or CLI/ref mapping.

## Invariants and Compatibility
Honor existing per-agent directories and local edits, report shared changes, avoid externally managed skills and lockfiles, and preserve user intent. Do not add compatibility code.

## Validation and Error Semantics
Validate skill format; exercise discovery and actual CLI behavior in isolated fixtures, including non-interactive rejection; verify npm packaging excludes the skill and repository data is untouched.

## Code and Test Constraints
Skill remains concise and self-contained; no unrelated scripts or configuration changes. Existing CLI tests are not weakened.

## Design Decisions and Alternatives
Repository-only distribution chosen by user; `skills/sm/` is discoverable by Vercel skills and the standalone instructions do not depend on a parent README.

## Open Questions
None.

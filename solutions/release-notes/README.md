# Release Notes Generator

A **single-file portable SeedSpec** (`SPEC.md` only—no `seedspec.yaml` and no subdirectories).

## What this example demonstrates

- Single-file sharing and validation (`validate`, `digest`, `inspect`, `check` directly on `SPEC.md` or via stdin `-`)
- Declarative `prerequisites` with a required `git` source and an optional `issue-tracker` fallback (`when_missing`)
- Structured `configuration` variables (`type: object` and `type: array` of `object`) validated offline with JSON Schema Draft 2020-12
- Synthetic `preview` data separated cleanly from adopter configuration
- Inline `context_modules` (`evaluation` and `reference`) with prose-anchored `[success:<id>]` claims

## Try it

```bash
npx @seedspec/cli validate solutions/release-notes/SPEC.md
npx @seedspec/cli check --strict solutions/release-notes/SPEC.md
cat solutions/release-notes/SPEC.md | npx @seedspec/cli digest -
```

# Executive Release Brief (Remix)

A **single-file cryptographic remix** derived from [`solutions/release-notes/SPEC.md`](../release-notes/SPEC.md) via `metadata.derived_from`.

## What this example demonstrates

- Declarative remix provenance (`metadata.derived_from`) pinning the upstream package's exact `id`, `version`, and `sha256:` digest
- Adapting an upstream specification for a different audience without modifying upstream bytes
- Single-file portability with structured configuration, `prerequisites`, synthetic `preview`, and inline `evaluation`

## Try it

```bash
npx @seedspec/cli validate solutions/release-notes-executive/SPEC.md
npx @seedspec/cli inspect solutions/release-notes-executive/SPEC.md
npx @seedspec/cli check --strict solutions/release-notes-executive/SPEC.md
```

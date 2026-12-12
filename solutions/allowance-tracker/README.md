# Allowance Tracker (with optional Chore Streaks)

A **composed application package** bundling `org.seedspec.examples.chore-streaks` as an optional child package, paired with a runnable Node.js realization and external evaluator.

## What this example demonstrates

- Exact package composition via `bundled_packages` (`optional: true`, pinned by child ID, version, and SHA-256 digest)
- Structured `object` configuration (`currency`, `policies`, `recurring-allowance`) with JSON Schema Draft 2020-12 and synthetic `preview`
- Adopter project state outside the package (`realization/.seedspec/project.yaml`) enabling the optional bundled child
- Independent verification of accounting, permission, and policy invariants via `seedspec check --evaluate`

## Try it

```bash
npx @seedspec/cli check --strict solutions/allowance-tracker/seedspec
npx @seedspec/cli check solutions/allowance-tracker/seedspec \
  --evaluate solutions/allowance-tracker/evaluator/evaluate.mjs \
  --workspace solutions/allowance-tracker/realization
```

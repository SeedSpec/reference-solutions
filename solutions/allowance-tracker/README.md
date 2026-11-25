# Allowance Tracker

This reference solution keeps three related but independently meaningful
artifacts together:

- `seedspec/` is the portable application package.
- `authoring/` contains historical Protocol 0.1 audit records.
- `realization/` is one Node.js implementation produced from an earlier
  Allowance Tracker and Chore Streaks composition.

Inspect the package with the current SeedSpec CLI:

```bash
npx @seedspec/cli validate solutions/allowance-tracker/seedspec
npx @seedspec/cli inspect solutions/allowance-tracker/seedspec --json
```

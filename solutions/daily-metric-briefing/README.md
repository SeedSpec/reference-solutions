# Daily Metric Briefing

A **multi-profile integration workflow** with a runnable Node.js realization and an external `seedspec check --evaluate` harness.

## What this example demonstrates

- Multi-profile hosting choices (`scheduled-worker` and `workflow-engine` `PROFILE.md` modules) plus a `data-hygiene` policy module
- Required and optional `prerequisites` (`crm`, `messaging`, optional `bi-dashboard` with `when_missing`)
- Structured `object` configuration (`metric`, `schedule`) with JSON Schema Draft 2020-12 and synthetic `preview`
- Real prose-inline `[success:<id>]` anchors and an independent external evaluator (`evaluator/evaluate.mjs`)
- Adopter project state stored outside the package (`realization/.seedspec/project.yaml`)

## Try it

```bash
npx @seedspec/cli check --strict solutions/daily-metric-briefing/seedspec
npx @seedspec/cli check solutions/daily-metric-briefing/seedspec \
  --evaluate solutions/daily-metric-briefing/evaluator/evaluate.mjs \
  --workspace solutions/daily-metric-briefing/realization
```

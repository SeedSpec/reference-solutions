# Operations Dashboard Starter

A **multi-section directory package** demonstrating external YAML sections across `configuration/`, `prerequisites/`, `success/`, and `tasks/`, plus lossless single-file export via `seedspec flatten --inline`.

## What this example demonstrates

- External YAML sections for larger specifications (`configuration/workspace.yaml`, `prerequisites/data-sources.yaml`, `success/criteria.yaml`, `tasks/implementation.yaml`)
- Complex structured object and array-of-object JSON Schemas (`workspace`, `metrics`, `lifecycle-statuses`)
- Realistic synthetic `preview` data (`kpi_strip` and `queue_sample`) cleanly separated from adopter data
- Lossless single-file distribution via `seedspec flatten --inline`

## Try it

```bash
npx @seedspec/cli check --strict solutions/operations-dashboard/seedspec
npx @seedspec/cli flatten solutions/operations-dashboard/seedspec --inline | npx @seedspec/cli validate -
```

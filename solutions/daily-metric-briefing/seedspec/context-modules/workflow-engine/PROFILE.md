# Workflow Engine Profile

Realize Daily Metric Briefing inside a durable workflow orchestrator or hosted automation platform with native CRM and team-messaging connectors.

## Structure

- Split setup into an explicit admin-run workflow and daily delivery into a cron-triggered workflow.
- Enforce delivery idempotency with a workflow run key derived from `(property_name, reporting_date, delivery_channel)`.
- Map connector error objects through a sanitization step before writing run failure summaries.

# Scheduled Worker Profile

Realize Daily Metric Briefing as a lightweight scheduled serverless worker (such as a cron-triggered worker or scheduled container job) paired with a small durable key-value or SQLite/Postgres receipt store.

## Structure

- Keep CRM and messaging integrations behind narrow adapter interfaces so tests and evaluators can exercise all invariants offline without live API tokens.
- Store setup state and per-day delivery receipts keyed by `(property_name, reporting_date, delivery_channel)`.
- Read API credentials from runtime secrets; never persist credentials in receipts, logs, or configuration files.

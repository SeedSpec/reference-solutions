---
id: org.seedspec.examples.operations-dashboard
name: Operations Dashboard Starter
kind: application
version: "1.0.0"
target_protocol: "0.5"
description: Configurable internal operations workbench with KPI freshness states, scoped record queues, attributed bulk actions, saved views, and auditable exports.
metadata:
  license: Apache-2.0
  repository: https://github.com/SeedSpec/reference-solutions
configuration:
  sections:
    - id: workspace
      name: Workspace model
      path: configuration/workspace.yaml
prerequisites:
  sections:
    - id: data-sources
      name: External systems
      path: prerequisites/data-sources.yaml
preview:
  description: Synthetic returns-triage operations console illustrating stale-metric badges, scoped queue totals, and bulk action guardrails.
  configuration:
    workspace:
      name: Returns Operations
      record_singular: Return Request
      record_plural: Return Requests
      freshness_sla_minutes: 15
    metrics:
      - id: open-returns
        label: Open return requests
        format: count
        drilldown_filter: "status:pending,investigating"
      - id: sla-breach-rate
        label: 24h SLA breach rate
        format: percentage
        population_label: active return requests
    lifecycle-statuses:
      - id: pending
        label: Pending triage
        terminal: false
      - id: investigating
        label: Investigating
        terminal: false
      - id: resolved
        label: Resolved
        terminal: true
  data:
    kpi_strip:
      - id: open-returns
        value: 42
        freshness: current
        updated_at: "2026-08-15T14:05:00Z"
      - id: sla-breach-rate
        value: 4.8
        freshness: stale
        updated_at: "2026-08-15T13:30:00Z"
    queue_sample:
      - id: RET-1042
        status: pending
        owner: null
        age_hours: 19
      - id: RET-1041
        status: investigating
        owner: ops.elena
        age_hours: 6
success:
  sections:
    - id: core-invariants
      name: Core operational invariants
      path: success/criteria.yaml
capabilities:
  items:
    - id: monitor-operations
      name: Monitor KPIs and freshness
      description: Displays configured metrics with explicit units, population labels, time windows, and freshness states.
      success_criteria: [metric-freshness-honesty, consistent-access-boundaries]
    - id: triage-queue
      name: Search, filter, and investigate records
      description: Provides composable search/filter queues, saved views, and detail drawers without losing queue context.
      success_criteria: [consistent-access-boundaries, stable-queue-and-views]
    - id: execute-actions-and-exports
      name: Attributed actions and scoped exports
      description: Executes idempotent single or bulk actions with previews, explicit partial outcomes, and field-scoped exports.
      success_criteria: [safe-attributed-actions, scoped-auditable-exports]
tasks:
  sections:
    - id: implementation
      name: Implementation sequence
      path: tasks/implementation.yaml
context_modules:
  - id: operations-evaluation
    type: evaluation
    description: Verification checks for access boundaries, metric freshness honesty, queue stability, partial bulk actions, and restricted export stripping.
    path: context-modules/operations-evaluation/EVAL.md
    applies_to:
      stages: [verification]
      success_criteria:
        - consistent-access-boundaries
        - metric-freshness-honesty
        - stable-queue-and-views
        - safe-attributed-actions
        - scoped-auditable-exports
---
# Operations Dashboard Starter

A reusable internal operations workbench designed around four clear surfaces—**Overview**, **Queue**, **Record detail**, and **Administration**—where trust in numbers and safe state changes take priority over decorative chrome.

## Consistent access boundaries [success:consistent-access-boundaries]

Viewers inspect permitted metrics, queues, and shared views without mutating state or exporting restricted fields. Operators claim, reassign, transition status, and annotate eligible records within their scope. Administrators configure roles, field visibility, metrics, and shared views. Every count, metric total, search result, detail view, and export must enforce the **exact same scope boundary** so summary numbers never reveal the existence of restricted records.

## Metric definitions and freshness honesty [success:metric-freshness-honesty]

Every displayed metric carries an explicit unit or format (`count`, `percentage`, `currency`, `duration`) and, for rates or percentages, an unambiguous population label. Once a metric exceeds `workspace.freshness_sla_minutes`, mark it explicitly `stale`. If refresh fails, never replace a known value with `0`—keep empty (`0` matching records), `stale`, `unavailable`, and permission-restricted states visually and semantically distinct.

## Stable queues and saved views [success:stable-queue-and-views]

Search, filters, and sort criteria compose predictably with visible removable filter chips and stable totals across pagination. Opening a record detail preserves the active queue context on return. Private views stay visible only to their creator; updating a shared team view applies prospectively without rewriting filter metadata recorded on historical exports.

## Previewed, idempotent, attributed actions [success:safe-attributed-actions]

Single and bulk record mutations preview affected and ineligible counts before confirmation, verify authorization at execution time, and record an immutable activity entry (actor, timestamp, prior value, new value, context). Retrying a confirmed action must not duplicate state changes or notes. Bulk actions never disguise partial success as complete—they report exactly which records changed and why any failed.

## Scoped, auditable exports [success:scoped-auditable-exports]

Exports include only records and fields visible to the requesting actor in the active view, strip restricted columns, and attach audit metadata recording creator, timestamp, active filters, column set, and row count.

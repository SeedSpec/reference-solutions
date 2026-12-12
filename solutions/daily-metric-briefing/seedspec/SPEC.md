---
id: org.seedspec.examples.daily-metric-briefing
name: Daily Metric Briefing
kind: workflow
version: "1.0.0"
target_protocol: "0.5"
description: Provisions a CRM metric property and delivers the previous local calendar day's average once per reporting period to an authorized team channel.
metadata:
  license: Apache-2.0
  repository: https://github.com/SeedSpec/reference-solutions
configuration:
  variables:
    - id: metric
      name: Metric definition
      type: object
      description: CRM object, property identifier, and aggregation rule defining the reported daily value.
      required: true
      schema:
        type: object
        required: [object, property_name, label, aggregation]
        properties:
          object:
            enum: [contact, company, deal, ticket]
          property_name:
            type: string
            pattern: "^[a-z][a-z0-9_]*$"
          label:
            type: string
            minLength: 1
          aggregation:
            enum: [average, sum, count]
        additionalProperties: false
      default:
        object: deal
        property_name: qualified_pipeline_value
        label: Qualified Pipeline Value
        aggregation: average
    - id: schedule
      name: Reporting schedule
      type: object
      description: IANA timezone and local 24-hour delivery time used to bound the previous calendar day and trigger delivery.
      required: true
      schema:
        type: object
        required: [timezone, delivery_time]
        properties:
          timezone:
            type: string
            minLength: 1
          delivery_time:
            type: string
            pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$"
        additionalProperties: false
      default:
        timezone: America/Chicago
        delivery_time: "08:00"
    - id: delivery-channel
      name: Delivery channel
      type: string
      description: Target team messaging channel receiving the daily briefing.
      required: true
      default: "#sales-daily"
    - id: empty-day-behavior
      name: Empty-day behavior
      type: string
      description: Controls whether a day with zero qualifying records sends an explicit no-data briefing or records a skipped run.
      default: send-no-data
      options: [send-no-data, skip-with-record]
prerequisites:
  items:
    - id: crm-records
      name: CRM system
      domain: crm
      access: read-write
      required: true
      description: Provision the configured numeric metric property and query previous-day records.
      capabilities: [setup-metric, deliver-briefing]
    - id: team-messaging
      name: Team messaging channel
      domain: messaging
      access: write
      required: true
      description: Deliver the daily briefing message to the configured channel.
      capabilities: [deliver-briefing]
    - id: dashboard-host
      name: Reporting dashboard
      domain: bi-dashboard
      access: read-write
      required: false
      description: Provision a companion dashboard view and supply an authorized deep link for each briefing.
      when_missing: Deliver the briefing without a dashboard URL rather than including an unverified or broken link.
      capabilities: [setup-metric, deliver-briefing]
preview:
  description: Synthetic Tuesday sales briefing illustrating formatted metric, reporting window, and authorized dashboard link.
  configuration:
    metric:
      object: deal
      property_name: qualified_pipeline_value
      label: Qualified Pipeline Value
      aggregation: average
    schedule:
      timezone: America/Chicago
      delivery_time: "08:00"
    delivery-channel: "#sales-daily"
    empty-day-behavior: send-no-data
  data:
    reporting_date: "2026-08-11"
    sample_count: 14
    value: 42850.5
    dashboard_url: https://metrics.example.com/dashboards/daily-qualified-pipeline
success:
  criteria:
    - id: idempotent-setup
      description: Running setup creates the metric property once and normal retries produce no duplicate properties or dashboards.
    - id: conflict-refusal
      description: If an existing property shares property_name with an incompatible type or ownership, setup stops with an explicit conflict error without overwriting or reusing it.
    - id: dst-safe-window
      description: Previous-day calculation uses the configured IANA timezone calendar date, including spring-forward and fall-back daylight-saving transitions.
    - id: idempotent-delivery
      description: Retrying delivery for the same reporting date sends no duplicate channel message.
    - id: missing-data-distinct
      description: A day with no qualifying records never reports numeric zero as observed data; it follows empty-day-behavior explicitly.
    - id: safe-dashboard-links
      description: Unstable, non-HTTPS, or unauthorized dashboard links are omitted without blocking delivery of the briefing itself.
    - id: secret-safe-failures
      description: Delivery errors surface a clear retryable failure record and strip credentials, tokens, and raw CRM payloads.
capabilities:
  items:
    - id: setup-metric
      name: Provision metric resources
      description: Ensures the configured CRM numeric property and optional companion dashboard exist with conflict safety.
      outcomes:
        - id: verified-property
          description: Exactly one matching numeric property exists for the configured object and property_name.
      success_criteria: [idempotent-setup, conflict-refusal]
    - id: deliver-briefing
      name: Deliver daily briefing
      description: Computes the previous local calendar day's metric and posts one complete, secret-safe briefing to the team channel.
      outcomes:
        - id: single-accurate-message
          description: One message per reporting period containing the metric label, local date, timezone, and either the computed value or an explicit no-data notice.
      success_criteria:
        - dst-safe-window
        - idempotent-delivery
        - missing-data-distinct
        - safe-dashboard-links
        - secret-safe-failures
tasks:
  items:
    - id: implement-setup
      instruction: Implement idempotent setup for the CRM property and optional dashboard with strict conflict detection on incompatible existing definitions.
      capabilities: [setup-metric]
      success_criteria: [idempotent-setup, conflict-refusal]
    - id: implement-window-and-query
      instruction: Compute the previous local calendar day in the configured IANA timezone across DST transitions and aggregate qualifying records while keeping empty days distinct from numeric zero.
      capabilities: [deliver-briefing]
      success_criteria: [dst-safe-window, missing-data-distinct]
    - id: implement-delivery-and-hygiene
      instruction: Deliver once per reporting date, strip unsafe dashboard URLs without failing delivery, and sanitize error output before surfacing retryable failures.
      capabilities: [deliver-briefing]
      success_criteria: [idempotent-delivery, safe-dashboard-links, secret-safe-failures]
context_modules:
  - id: scheduled-worker
    type: implementation-profile
    description: Realize the workflow as a stateless scheduled serverless worker with durable idempotency keys.
    path: context-modules/scheduled-worker/PROFILE.md
    applies_to:
      stages: [implementation, operation]
  - id: workflow-engine
    type: implementation-profile
    description: Realize the workflow inside an existing cron or durable workflow orchestrator using native CRM and messaging connectors.
    path: context-modules/workflow-engine/PROFILE.md
    applies_to:
      stages: [implementation, operation]
  - id: data-hygiene
    type: policy
    description: Security and data-handling rules preventing credential leakage and unverified links in operational notifications.
    path: context-modules/data-hygiene/POLICY.md
    applies_to:
      stages: [implementation, verification]
  - id: briefing-evaluation
    type: evaluation
    description: Executable verification scenarios for setup idempotency, conflict refusal, DST transitions, no-data handling, link safety, and secret redaction.
    path: context-modules/briefing-evaluation/EVAL.md
    applies_to:
      stages: [verification]
      success_criteria:
        - idempotent-setup
        - conflict-refusal
        - dst-safe-window
        - idempotent-delivery
        - missing-data-distinct
        - safe-dashboard-links
        - secret-safe-failures
---
# Daily Metric Briefing

Keep commercial leadership aligned on one trusted CRM metric every morning without silent duplicates, timezone drift, misleading zeros, or leaked tokens.

## Idempotent provisioning [success:idempotent-setup]

Setup checks whether the configured numeric `metric.property_name` already exists on `metric.object` with matching type (`number`) and ownership before creating it. Re-running setup after partial completion or ordinary retries must never create duplicate properties or duplicate companion dashboards.

## Conflict safety [success:conflict-refusal]

If `metric.property_name` already exists on `metric.object` with a different field type (such as `string` or `enum`) or incompatible ownership metadata, setup must fail explicitly with a conflict diagnostic. Never overwrite, delete, or silently reuse an incompatible field.

## Timezone and daylight-saving boundaries [success:dst-safe-window]

Every delivery calculates the **previous local calendar day** in `schedule.timezone`—not a naive minus-24-hour UTC offset. Across spring-forward (23-hour) and fall-back (25-hour) daylight-saving transitions, records timestamped on that local date must be included and records from adjacent local dates excluded.

## Exactly-once delivery per reporting date [success:idempotent-delivery]

Track delivered `(metric.property_name, reporting_date, delivery-channel)` receipts durably. If a scheduled run retries after a timeout or duplicate trigger for an already-delivered date, return the recorded receipt without posting a second message.

## Missing data is never zero [success:missing-data-distinct]

Distinguish between "zero qualifying records existed on this reporting day" and "qualifying records existed whose computed value is `0`". When zero records qualify:

- If `empty-day-behavior` is `send-no-data`, post an explicit no-data briefing stating that no qualifying records were found for the date, without displaying `0` as an observed metric value.
- If `empty-day-behavior` is `skip-with-record`, skip posting to the channel and record an auditable skipped-delivery entry.

## Dashboard link safety [success:safe-dashboard-links]

Include a dashboard link only when the optional `dashboard-host` prerequisite supplies a stable `https://` URL marked authorized for the target channel. If the link is missing, non-HTTPS, temporary/signed-only, or unauthorized, omit the link and still deliver the briefing message.

## Retryable, secret-safe failures [success:secret-safe-failures]

When the CRM or messaging adapter fails, return an explicit failure status that permits safe retry later. Never include API keys, bearer tokens, authorization headers, or raw customer PII payloads in error messages, logs, or fallback notifications.

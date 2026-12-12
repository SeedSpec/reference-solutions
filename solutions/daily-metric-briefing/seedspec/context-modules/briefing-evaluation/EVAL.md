# Daily Metric Briefing Evaluation

An independent evaluator verifies each criterion against the workspace realization without calling live third-party APIs:

1. **`idempotent-setup`**: Invoke `setup()` twice against a fresh mock CRM and optional dashboard adapter. Assert exactly 1 property and 1 dashboard exist after both calls.
2. **`conflict-refusal`**: Seed an existing property with the configured `property_name` but `type: "string"`. Assert `setup()` fails with a conflict error and leaves the existing property untouched.
3. **`dst-safe-window`**: Run `deliver()` on both the day after spring-forward (`2026-03-09T13:00:00Z` in `America/Chicago`) and the day after fall-back (`2026-11-02T14:00:00Z` in `America/Chicago`) with records straddling local midnight. Assert only records on the exact previous local date contribute to the metric.
4. **`idempotent-delivery`**: Call `deliver()` twice for the same local reporting date. Assert the messaging adapter receives exactly 1 message and the second call reports an already-delivered receipt.
5. **`missing-data-distinct`**:
   - With zero records and `empty-day-behavior: "send-no-data"`, assert the message explicitly states no qualifying data was found and does NOT report `0` as the metric value.
   - With zero records and `empty-day-behavior: "skip-with-record"`, assert zero messages are sent and a skipped receipt is recorded.
   - With two records valued `0` and `0`, assert `0` IS reported as an observed value (sample count `2`).
6. **`safe-dashboard-links`**: Supply an `http://` link and an `authorized: false` `https://` link. Assert delivery still succeeds and neither unsafe URL appears in the posted message.
7. **`secret-safe-failures`**: Force the messaging adapter to throw an error containing `Bearer secret-token-999` and `xoxb-123456-secret`. Assert `deliver()` fails cleanly, marks `retryable: true`, and strips both tokens from the returned error and logs.

# Cloud Render Farm Profile

Realize the Automated Video Production Pipeline as an event-driven distributed pipeline using durable job queues, containerized render workers, and S3-compatible object storage.

## Operational guidance

- Key every queue job by its deterministic stage cache digest so worker retries and horizontal fan-out stay idempotent.
- Fan out multi-aspect deliverable renders (`16:9`, `9:16`, `1:1`) in parallel only after the shared storyboard, audio master, and caption tracks complete.
- Pause review gates by persisting a durable `awaiting_review` run state and emitting a webhook payload containing preview URLs, estimated cost, and an approval token; resume only on signed reviewer webhook callback.

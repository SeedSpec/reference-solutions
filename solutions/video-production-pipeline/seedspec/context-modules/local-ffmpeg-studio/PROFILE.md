# Local FFmpeg Studio Profile

Realize the Automated Video Production Pipeline for a local workstation or CI runner using deterministic filesystem caching and local FFmpeg execution.

## Operational guidance

- Store content-addressed stage artifacts under a local workspace cache directory (never inside the SeedSpec package directory).
- Execute rendering via explicit argument arrays (`execFile` / `spawn`, never shell interpolation) with per-job timeouts.
- Support file-based or CLI-flag reviewer approvals for `review-gates` so single-operator and automated review workflows stay deterministic and auditable.

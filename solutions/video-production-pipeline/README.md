# Automated Video Production Pipeline

Flagship multi-package SeedSpec `0.6` solution (`org.seedspec.examples.video-production-pipeline@1.0.0`) turning a creative brief and script into multi-aspect-ratio, loudness-normalized, captioned, rights-tracked video deliverables.

## What This Reference Demonstrates

- **Multi-package composition** with two digest-pinned bundled components:
  - Required `org.seedspec.examples.caption-engine@1.0.0` (monotonic cues, readability line wrapping, CPS warnings, SRT/WebVTT export).
  - Optional `org.seedspec.examples.brand-qa-auditor@1.0.0` (loudness tolerance, true-peak ceiling, black-frame detection, `9:16` safe-zone enforcement).
- **Rich structured JSON Schema configuration** (`brand-kit`, `deliverables`, `review-gates`, `budget-limits`) plus an offline synthetic `preview` storyboard.
- **Required vs. optional prerequisites split across external files** (`prerequisites/media-engines.yaml`, `prerequisites/external-services.yaml`) with explicit `when_missing` fallback contracts.
- **Every `context_modules` type in one package**:
  - Two `implementation-profile` modules (`local-ffmpeg-studio`, `cloud-render-farm`)
  - `policy` (`rights-and-provenance`)
  - `skill` (`motion-pacing-and-audio`)
  - `evaluation` (`pipeline-evaluation`)
- **Runnable zero-dependency realization + trusted evaluator** verifying deterministic stage caching, optional provider fallbacks, fail-closed budget enforcement, human review gates, caption/aspect integrity, and provenance manifests.

## Commands

```bash
# Structural and strict coverage check
npx @seedspec/cli check --strict solutions/video-production-pipeline/seedspec

# Trusted end-to-end evaluation against the runnable realization
npx @seedspec/cli check solutions/video-production-pipeline/seedspec \
  --evaluate solutions/video-production-pipeline/evaluator/evaluate.mjs \
  --workspace solutions/video-production-pipeline/realization

# Realization unit tests
npm test --workspace=@seedspec/reference-video-production-pipeline
```

---
id: org.seedspec.examples.brand-qa-auditor
name: Brand & Technical QA Auditor
kind: component
version: "1.0.0"
target_protocol: "0.6"
description: Optional pre-delivery quality auditor verifying loudness targets, aspect-ratio integrity, black-frame absence, and safe-zone compliance before publication.
metadata:
  license: Apache-2.0
configuration:
  variables:
    - id: qa-thresholds
      name: Technical QA thresholds
      type: object
      description: Tolerance bounds for audio loudness, peak ceiling, and unintended dead frames or silence gaps.
      required: true
      schema:
        type: object
        required: [loudness_tolerance_lufs, max_true_peak_dbtp, max_black_frame_ms]
        properties:
          loudness_tolerance_lufs:
            type: number
            minimum: 0.2
            maximum: 3
          max_true_peak_dbtp:
            type: number
            minimum: -6
            maximum: 0
          max_black_frame_ms:
            type: integer
            minimum: 0
            maximum: 2000
        additionalProperties: false
      default:
        loudness_tolerance_lufs: 1.0
        max_true_peak_dbtp: -1.0
        max_black_frame_ms: 500
success:
  criteria:
    - id: loudness-and-peak-verified
      description: Deliverables whose integrated loudness deviates beyond loudness_tolerance_lufs or exceed max_true_peak_dbtp fail QA with measured values.
    - id: frame-and-safe-zone-verified
      description: Unintended black frames exceeding max_black_frame_ms, mismatched aspect ratios, or overlay clipping outside configured safe zones fail QA with timecoded findings.
capabilities:
  items:
    - id: audit-deliverables
      name: Audit rendered deliverables
      description: Evaluates rendered video and audio telemetry against brand safe zones and broadcast technical thresholds.
      success_criteria: [loudness-and-peak-verified, frame-and-safe-zone-verified]
tasks:
  items:
    - id: run-technical-qa
      instruction: Audit every deliverable's audio loudness, true peak, resolution/aspect ratio, black-frame spans, and safe-zone bounds and emit a timecoded QA report.
      capabilities: [audit-deliverables]
      success_criteria: [loudness-and-peak-verified, frame-and-safe-zone-verified]
context_modules:
  - id: qa-auditor-evaluation
    type: evaluation
    description: Negative and positive QA checks for audio loudness drift, true-peak clipping, black frames, and vertical safe-zone violations.
    inline: |
      # Brand & Technical QA Auditor evaluation

      1. **Loudness & peak (`loudness-and-peak-verified`)**: Pass a deliverable at `-14.4 LUFS / -1.2 dBTP` against target `-14 LUFS`; assert pass. Pass `-11.5 LUFS / -0.2 dBTP`; assert fail with measured loudness and peak deltas.
      2. **Frames & safe zones (`frame-and-safe-zone-verified`)**: Inject a 900ms black-frame gap and a `9:16` caption positioned inside the bottom 15% UI overlay dead zone; assert fail with timecoded findings for both defects.
    applies_to:
      stages: [verification]
      success_criteria: [loudness-and-peak-verified, frame-and-safe-zone-verified]
---
# Brand & Technical QA Auditor

Catch audio clipping, silent gaps, dead frames, wrong crops, and safe-zone text overlaps automatically before a human reviewer or publishing channel ever sees the master.

## Loudness and true-peak verification [success:loudness-and-peak-verified]

Compare each rendered deliverable's measured integrated loudness against its configured target `lufs` within `qa-thresholds.loudness_tolerance_lufs` and confirm true peak never exceeds `qa-thresholds.max_true_peak_dbtp`. Report exact measured numbers whenever a deliverable fails.

## Frame geometry and safe-zone compliance [success:frame-and-safe-zone-verified]

Verify actual width, height, and frame rate match the requested deliverable spec. Flag unintended black-frame sequences longer than `qa-thresholds.max_black_frame_ms` and verify titles, logos, and burned-in captions remain inside the aspect-ratio safe margins (especially vertical `9:16` top/bottom platform UI zones).

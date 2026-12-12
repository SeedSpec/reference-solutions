---
id: org.seedspec.examples.caption-engine
name: Caption Engine
kind: component
version: "1.0.0"
target_protocol: "0.5"
description: Generates readable, monotonic, safe-zone-aware timed captions (SRT and WebVTT) from transcript timestamps or script pacing markers.
metadata:
  license: Apache-2.0
configuration:
  variables:
    - id: readability
      name: Caption readability bounds
      type: object
      description: Line-wrapping and reading-speed constraints enforced on every generated cue.
      required: true
      schema:
        type: object
        required: [max_chars_per_line, max_lines_per_cue, max_cps]
        properties:
          max_chars_per_line:
            type: integer
            minimum: 18
            maximum: 60
          max_lines_per_cue:
            type: integer
            minimum: 1
            maximum: 3
          max_cps:
            type: number
            minimum: 10
            maximum: 30
        additionalProperties: false
      default:
        max_chars_per_line: 38
        max_lines_per_cue: 2
        max_cps: 20
success:
  criteria:
    - id: monotonic-non-overlapping-cues
      description: Every caption cue has start_ms < end_ms and strictly non-overlapping monotonic timestamps across the full track.
    - id: readability-bounds-respected
      description: Generated cues wrap cleanly at word boundaries within max_chars_per_line and max_lines_per_cue and flag any cue exceeding max_cps.
    - id: valid-srt-and-vtt
      description: Serialized SRT and WebVTT outputs use valid timecode syntax and preserve exact cue text and provenance status (verified vs script-estimated).
capabilities:
  items:
    - id: compile-captions
      name: Compile timed captions
      description: Segments timed words or pacing markers into balanced cues and serializes SRT and WebVTT tracks.
      success_criteria: [monotonic-non-overlapping-cues, readability-bounds-respected, valid-srt-and-vtt]
tasks:
  items:
    - id: segment-and-format-cues
      instruction: Segment timed transcript tokens into non-overlapping wrapped cues respecting readability bounds and serialize SRT and WebVTT outputs.
      capabilities: [compile-captions]
      success_criteria: [monotonic-non-overlapping-cues, readability-bounds-respected, valid-srt-and-vtt]
context_modules:
  - id: caption-evaluation
    type: evaluation
    description: Checks for monotonic cue ordering, word-boundary line wrapping, CPS warning emission, and SRT/WebVTT serialization syntax.
    inline: |
      # Caption Engine evaluation

      1. **Monotonic ordering (`monotonic-non-overlapping-cues`)**: Feed unsorted or slightly overlapping token intervals; assert output cues are strictly ordered with `cue[i].end_ms <= cue[i+1].start_ms` and `start_ms < end_ms`.
      2. **Readability (`readability-bounds-respected`)**: Feed a 90-character sentence over 2 seconds; assert every line is within `max_chars_per_line`, cues have at most `max_lines_per_cue`, and a CPS warning is attached when reading speed exceeds `max_cps`.
      3. **Format compliance (`valid-srt-and-vtt`)**: Verify SRT uses `HH:MM:SS,mmm --> HH:MM:SS,mmm` and WebVTT starts with `WEBVTT` and uses `.` millisecond separators.
    applies_to:
      stages: [verification]
      success_criteria: [monotonic-non-overlapping-cues, readability-bounds-respected, valid-srt-and-vtt]
---
# Caption Engine

Transform timed transcripts or script pacing cues into broadcast-readable caption tracks that never clip across vertical or widescreen frames.

## Monotonic non-overlapping timing [success:monotonic-non-overlapping-cues]

Every emitted cue must have `start_ms < end_ms` and `cue[i].end_ms <= cue[i + 1].start_ms`. When raw alignment produces overlapping word tails, clamp boundaries deterministically without dropping spoken words.

## Readability and line wrapping [success:readability-bounds-respected]

Break cue text on word boundaries so no line exceeds `readability.max_chars_per_line` and no cue exceeds `readability.max_lines_per_cue`. Compute characters per second for each cue; when a spoken segment exceeds `readability.max_cps`, split across an additional cue when duration permits or attach a readability warning for reviewer attention.

## SRT and WebVTT output [success:valid-srt-and-vtt]

Export standards-compliant SRT (`HH:MM:SS,mmm --> HH:MM:SS,mmm`) and WebVTT (`WEBVTT` header, `HH:MM:SS.mmm --> HH:MM:SS.mmm`) sidecars alongside provenance indicating whether timing came from speech-to-text alignment (`verified`) or script pacing fallback (`script-estimated`).

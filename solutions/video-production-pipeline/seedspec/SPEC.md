---
id: org.seedspec.examples.video-production-pipeline
name: Automated Video Production Pipeline
kind: solution
version: "1.0.0"
target_protocol: "0.6"
description: Multi-stage video production system turning a creative brief and script into multi-aspect-ratio, loudness-normalized, captioned, rights-tracked video deliverables with resumable stage caching, budget hard stops, and human review gates.
metadata:
  license: Apache-2.0
  repository: https://github.com/SeedSpec/reference-solutions
configuration:
  variables:
    - id: brand-kit
      name: Brand identity kit
      type: object
      description: Visual typography, primary and accent hex colors, logo placement, and frame safe-zone margins applied across every rendered deliverable.
      required: true
      schema:
        type: object
        required: [name, primary_color, accent_color, font_family, safe_margin_percent]
        properties:
          name:
            type: string
            minLength: 1
          primary_color:
            type: string
            pattern: "^#[0-9A-Fa-f]{6}$"
          accent_color:
            type: string
            pattern: "^#[0-9A-Fa-f]{6}$"
          font_family:
            type: string
            minLength: 1
          logo_corner:
            enum: [top-left, top-right, bottom-left, bottom-right, none]
          safe_margin_percent:
            type: number
            minimum: 5
            maximum: 20
        additionalProperties: false
      default:
        name: Northstar Studio
        primary_color: "#111827"
        accent_color: "#2563EB"
        font_family: Inter
        logo_corner: top-right
        safe_margin_percent: 10
    - id: deliverables
      name: Output deliverables
      type: array
      description: Target video renders produced from one approved storyboard, each specifying aspect ratio, dimensions, frame rate, loudness target, and caption mode.
      required: true
      items:
        type: object
        schema:
          type: object
          required: [id, aspect_ratio, width, height, fps, target_lufs, captions]
          properties:
            id:
              type: string
              pattern: "^[a-z0-9-]+$"
            aspect_ratio:
              enum: ["16:9", "9:16", "1:1"]
            width:
              type: integer
              minimum: 480
              maximum: 7680
            height:
              type: integer
              minimum: 480
              maximum: 4320
            fps:
              enum: [24, 30, 60]
            target_lufs:
              type: number
              minimum: -24
              maximum: -12
            captions:
              enum: [burned-in, sidecar-srt, both, none]
          additionalProperties: false
      default:
        - id: widescreen-master
          aspect_ratio: "16:9"
          width: 1920
          height: 1080
          fps: 30
          target_lufs: -14
          captions: sidecar-srt
        - id: vertical-social
          aspect_ratio: "9:16"
          width: 1080
          height: 1920
          fps: 30
          target_lufs: -14
          captions: both
    - id: review-gates
      name: Human review gates
      type: object
      description: Controls which pipeline milestones pause for explicit human approval before costly rendering or external publication proceeds.
      required: true
      schema:
        type: object
        required: [require_storyboard_approval, require_final_master_approval]
        properties:
          require_storyboard_approval:
            type: boolean
          require_rough_cut_approval:
            type: boolean
          require_final_master_approval:
            type: boolean
        additionalProperties: false
      default:
        require_storyboard_approval: true
        require_rough_cut_approval: false
        require_final_master_approval: true
    - id: budget-limits
      name: Run cost and retry guardrails
      type: object
      description: Hard financial and retry ceilings enforced before calling metered voiceover or generative media providers.
      required: true
      schema:
        type: object
        required: [max_run_usd, max_retries_per_shot]
        properties:
          max_run_usd:
            type: number
            minimum: 0
            maximum: 500
          max_retries_per_shot:
            type: integer
            minimum: 0
            maximum: 5
        additionalProperties: false
      default:
        max_run_usd: 25
        max_retries_per_shot: 2
prerequisites:
  sections:
    - id: media-engines
      name: Core rendering and storage
      path: prerequisites/media-engines.yaml
    - id: external-services
      name: Optional creative and publishing providers
      path: prerequisites/external-services.yaml
preview:
  description: Synthetic 30-second product launch video brief illustrating multi-aspect deliverables, storyboard shot breakdown, and loudness/budget targets without real client footage.
  configuration:
    brand-kit:
      name: Northstar Studio
      primary_color: "#111827"
      accent_color: "#2563EB"
      font_family: Inter
      logo_corner: top-right
      safe_margin_percent: 10
    deliverables:
      - id: widescreen-master
        aspect_ratio: "16:9"
        width: 1920
        height: 1080
        fps: 30
        target_lufs: -14
        captions: sidecar-srt
      - id: vertical-social
        aspect_ratio: "9:16"
        width: 1080
        height: 1920
        fps: 30
        target_lufs: -14
        captions: both
    review-gates:
      require_storyboard_approval: true
      require_rough_cut_approval: false
      require_final_master_approval: true
    budget-limits:
      max_run_usd: 25
      max_retries_per_shot: 2
  data:
    project_title: Northstar Q3 Release Film
    estimated_duration_seconds: 30
    scenes:
      - id: intro-hook
        duration_ms: 6000
        visual_source: typography-card
        narration: Ship specifications agents can verify—not guesswork.
      - id: workflow-demo
        duration_ms: 16000
        visual_source: screen-capture
        narration: Validate inputs offline, lock digests, and catch regressions before release.
      - id: closing-cta
        duration_ms: 8000
        visual_source: brand-endcard
        narration: Read the open specification and run your first check today.
success:
  criteria:
    - id: deterministic-stage-cache
      description: Each pipeline stage (storyboard, audio, visual stems, captions, render) is keyed by a content digest of its inputs and parameters so resuming a failed run reuses valid upstream artifacts without regenerating them.
    - id: graceful-provider-fallbacks
      description: When optional TTS, generative B-roll, transcription, or publish-target prerequisites are absent, the pipeline applies each declared fallback cleanly and marks degraded stages in the run manifest rather than crashing.
    - id: budget-hard-stop
      description: Estimated metered spend is checked before every provider call; a call that would exceed budget-limits.max_run_usd aborts fail-closed without invoking the provider and preserves completed upstream artifacts.
    - id: review-gate-enforcement
      description: When require_storyboard_approval or require_final_master_approval is enabled, the pipeline halts at the gate with an inspectable artifact and refuses to advance or publish until an explicit reviewer decision is recorded.
    - id: multi-aspect-and-caption-integrity
      description: Every requested deliverable matches its configured resolution, aspect ratio, frame rate, loudness target, and caption mode with valid monotonic captions from the bundled caption engine.
    - id: rights-and-provenance-ledger
      description: Every produced master ships with a complete provenance manifest listing every input stem, generator or license source, stage digest, reviewer approval, and cost total.
capabilities:
  items:
    - id: plan-storyboard
      name: Compile storyboard and shot plan
      description: Parses a creative brief and script into timecoded scenes, voiceover segments, visual source assignments, and upfront cost estimates.
      outcomes:
        - id: approved-shot-list
          description: Deterministic scene list with durations, safe-zone layout hints, and cost estimate.
      success_criteria: [deterministic-stage-cache, review-gate-enforcement, budget-hard-stop]
    - id: synthesize-and-collect-stems
      name: Acquire audio and visual stems
      description: Generates or ingests narration, music bed, B-roll, and motion cards with metered budget enforcement, retry caps, and graceful fallbacks when optional providers are unavailable.
      outcomes:
        - id: licensed-stems
          description: Content-addressed audio and visual stems with license/generator attribution.
      success_criteria: [deterministic-stage-cache, graceful-provider-fallbacks, budget-hard-stop, rights-and-provenance-ledger]
    - id: composite-and-master
      name: Composite, normalize, caption, and export deliverables
      description: Renders every configured deliverable aspect ratio with loudness-normalized audio, bundled captions, optional brand QA audit, and final provenance manifest.
      outcomes:
        - id: verified-deliverables
          description: Multi-aspect masters, sidecar captions, optional QA report, and immutable provenance manifest.
      success_criteria: [multi-aspect-and-caption-integrity, review-gate-enforcement, rights-and-provenance-ledger]
tasks:
  items:
    - id: build-stage-graph-and-cache
      instruction: Implement deterministic content-addressed stage hashing, resumable run state, and upfront budget accounting before external provider calls.
      capabilities: [plan-storyboard, synthesize-and-collect-stems]
      success_criteria: [deterministic-stage-cache, budget-hard-stop]
    - id: implement-fallback-adapters
      instruction: Wire required media-renderer and asset-storage adapters plus optional TTS, generative B-roll, transcription, and publish-target adapters with explicit fallback policies.
      capabilities: [synthesize-and-collect-stems]
      success_criteria: [graceful-provider-fallbacks]
    - id: integrate-captions-qa-and-gates
      instruction: Integrate the bundled caption engine, optional brand QA auditor, review-gate pause/resume state machine, and provenance manifest export.
      capabilities: [composite-and-master]
      success_criteria: [review-gate-enforcement, multi-aspect-and-caption-integrity, rights-and-provenance-ledger]
context_modules:
  - id: local-ffmpeg-studio
    type: implementation-profile
    description: Single-machine studio and CI profile using FFmpeg, deterministic local artifact caching, and interactive/file-based review approvals.
    path: context-modules/local-ffmpeg-studio/PROFILE.md
    applies_to:
      stages: [implementation, operation]
  - id: cloud-render-farm
    type: implementation-profile
    description: Distributed cloud rendering profile using job queues, containerized render workers, object storage, and webhook review gates.
    path: context-modules/cloud-render-farm/PROFILE.md
    applies_to:
      stages: [implementation, operation]
  - id: rights-and-provenance
    type: policy
    description: Mandatory licensing, attribution, synthetic-media disclosure, and budget-control rules governing every production run.
    path: context-modules/rights-and-provenance/POLICY.md
    applies_to:
      stages: [implementation, verification]
  - id: motion-pacing-and-audio
    type: skill
    description: Craft guidance for audio ducking, -14 LUFS mastering, scene cut pacing, and vertical 9:16 safe-zone framing.
    path: context-modules/motion-pacing-and-audio/SKILL.md
    applies_to:
      stages: [implementation]
      capabilities: [composite-and-master]
  - id: pipeline-evaluation
    type: evaluation
    description: Deterministic test suite verifying stage cache reuse, budget hard-stop, optional provider fallbacks, review-gate blocking, multi-aspect deliverables, captions, and provenance manifests.
    path: context-modules/pipeline-evaluation/EVAL.md
    applies_to:
      stages: [verification]
      success_criteria:
        - deterministic-stage-cache
        - graceful-provider-fallbacks
        - budget-hard-stop
        - review-gate-enforcement
        - multi-aspect-and-caption-integrity
        - rights-and-provenance-ledger
bundled_packages:
  - id: org.seedspec.examples.caption-engine
    version: "1.0.0"
    digest: sha256:d3e79690514e1443b19547fea66d3fe4915e2455334778e24d4beb55a8b80b12
    path: bundled-packages/caption-engine/SPEC.md
  - id: org.seedspec.examples.brand-qa-auditor
    version: "1.0.0"
    digest: sha256:709fbddad54cfe88d296c6092a09d270d6fe2b7b5de6cfec68f3117c2a1e4cd5
    path: bundled-packages/brand-qa-auditor/SPEC.md
    optional: true
---
# Automated Video Production Pipeline

Produce publication-ready multi-aspect-ratio videos from a structured creative brief without runaway API spend, lost render progress, unattributed media assets, or accidental unreviewed publication.

## Stage graph and resumable caching [success:deterministic-stage-cache]

Model production as six ordered stages:

1. **Storyboard** — parse brief and script into timecoded scenes and shot requirements.
2. **Audio stems** — synthesize or ingest voiceover narration and ducked background music.
3. **Visual stems** — generate, ingest, or render per-shot visuals and motion typography cards.
4. **Captions** — align timing and build readable cues via `org.seedspec.examples.caption-engine`.
5. **Composite & master** — render each target in `deliverables`, apply brand safe zones, and normalize integrated loudness to `target_lufs`.
6. **QA & publish** — optionally audit deliverables via `org.seedspec.examples.brand-qa-auditor`, emit the provenance manifest, and upload only if approved and a `publish-target` is configured.

Every stage computes a deterministic cache key (`sha256:`) over its normalized inputs, configuration slice, and upstream artifact digests. Resuming an interrupted or failed run must skip completed stages whose cache keys match and never regenerate already-paid upstream stems.

## Graceful optional-provider fallbacks [success:graceful-provider-fallbacks]

Only `media-renderer` and `asset-storage` are mandatory. When optional external prerequisites are unavailable:

- Missing `voiceover-provider` falls back to caller-supplied audio tracks or a timed silent guide track marked `external_input_required`.
- Missing `generative-broll` falls back to approved stock assets, screen captures, or branded typography motion cards.
- Missing `transcription-engine` falls back to script pacing markers and marks caption provenance as `script-estimated`.
- Missing `publish-target` stops cleanly after writing verified deliverables and provenance manifests to `asset-storage`.

Every fallback taken must be recorded explicitly in the run manifest so reviewers know exactly what ran.

## Cost estimation and budget hard stop [success:budget-hard-stop]

Before invoking any metered provider (voiceover synthesis, generative video/image, or cloud transcription), calculate the projected spend and add it to the run's accrued spend. If the projected total exceeds `budget-limits.max_run_usd`, abort the stage immediately **before** executing the provider call, record a `BUDGET_EXCEEDED` status with accrued vs projected amounts, and preserve every upstream cached artifact so the user can either raise the budget or switch to non-metered fallbacks. Never retry a failed shot more than `budget-limits.max_retries_per_shot` times.

## Human review gates [success:review-gate-enforcement]

When `review-gates.require_storyboard_approval` is `true`, halt after Stage 1 with an inspectable storyboard artifact and do not spend budget on Stage 2 or 3 until an explicit approval (`approved` with reviewer identity and timestamp) is recorded. When `review-gates.require_final_master_approval` is `true`, halt before Stage 6 external publication until a reviewer explicitly signs off on the rendered deliverables (and optional QA report). Rejecting a gate records reviewer feedback and blocks downstream progression.

## Multi-aspect deliverables and caption integrity [success:multi-aspect-and-caption-integrity]

Render every entry in `deliverables` from the same approved storyboard and audio master, adapting framing to each `aspect_ratio` (`16:9`, `9:16`, `1:1`) while keeping titles, logos, and burned-in captions inside `brand-kit.safe_margin_percent`. Normalize audio loudness to each deliverable's `target_lufs` and produce monotonic, wrapped caption tracks through the bundled `org.seedspec.examples.caption-engine` whenever `captions` is not `none`.

## Rights, disclosure, and provenance ledger [success:rights-and-provenance-ledger]

Emit one immutable `provenance-manifest.json` per production run recording: the pipeline package digest, configuration snapshot, every input/generated asset with its source and license or synthetic-generation tag, stage cache digests, fallback notices, reviewer approvals, optional QA audit results, and itemized provider spend. Assets lacking declared license or synthetic-origin attribution must be rejected before final mastering.

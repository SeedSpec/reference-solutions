import test from "node:test";
import assert from "node:assert/strict";
import { compileCaptions } from "../src/captions.mjs";
import { auditDeliverables } from "../src/qa-auditor.mjs";
import {
  DEFAULT_CONFIG,
  createDeterministicRenderer,
  createMemoryAssetStore,
  createVideoPipeline
} from "../src/pipeline.mjs";

const sampleBrief = {
  project_title: "Northstar Q3 Release Film",
  scenes: [
    {
      id: "intro-hook",
      duration_ms: 6000,
      visual_source: "typography-card",
      narration: "Ship specifications agents can verify—not guesswork."
    },
    {
      id: "workflow-demo",
      duration_ms: 10000,
      visual_source: "generative-broll",
      narration: "Validate inputs offline, lock digests, and catch regressions before release."
    },
    {
      id: "closing-cta",
      duration_ms: 6000,
      visual_source: "brand-endcard",
      narration: "Read the open specification and run your first check today."
    }
  ]
};

test("caption engine guarantees monotonic cues, readability bounds, and valid SRT/VTT", () => {
  const track = compileCaptions({
    provenance: "verified",
    readability: { max_chars_per_line: 32, max_lines_per_cue: 2, max_cps: 20 },
    segments: [
      { start_ms: 3000, end_ms: 5000, text: "Second spoken phrase arrives cleanly." },
      {
        start_ms: 0,
        end_ms: 3200, // overlaps second segment intentionally
        text: "This is a deliberately very long ninety-character introductory sentence spoken quite quickly."
      }
    ]
  });

  assert.ok(track.cues.length >= 2);
  for (let i = 0; i < track.cues.length; i += 1) {
    const cue = track.cues[i];
    assert.ok(cue.start_ms < cue.end_ms);
    assert.ok(cue.lines.length <= 2);
    for (const line of cue.lines) {
      assert.ok(line.length <= 32, `Line exceeded limit: ${line}`);
    }
    if (i > 0) {
      assert.ok(track.cues[i - 1].end_ms <= cue.start_ms);
    }
  }
  assert.ok(track.warnings.some((w) => w.code === "CPS_EXCEEDED"));
  assert.match(track.srt, /\d{2}:\d{2}:\d{2},\d{3} --> \d{2}:\d{2}:\d{2},\d{3}/);
  assert.ok(track.vtt.startsWith("WEBVTT\nNOTE provenance: verified"));
  assert.match(track.vtt, /\d{2}:\d{2}:\d{2}\.\d{3} --> \d{2}:\d{2}:\d{2}\.\d{3}/);
});

test("brand QA auditor flags loudness drift, peak clipping, black frames, and 9:16 safe-zone violations", () => {
  const result = auditDeliverables({
    brandKit: DEFAULT_CONFIG["brand-kit"],
    deliverables: [DEFAULT_CONFIG.deliverables[1]], // 9:16 vertical
    rendered: [
      {
        id: "vertical-social",
        aspect_ratio: "9:16",
        width: 1080,
        height: 1920,
        fps: 30,
        duration_ms: 22000,
        measured_lufs: -11.5,
        measured_true_peak_dbtp: -0.2,
        black_frame_spans: [{ start_ms: 4000, end_ms: 4900 }],
        overlays: [
          {
            kind: "burned-in-captions",
            start_ms: 1000,
            end_ms: 3000,
            x_pct: 10,
            y_pct: 85, // bottom edge 93% violates 20% bottom dead zone
            width_pct: 80,
            height_pct: 8
          }
        ]
      }
    ]
  });

  assert.equal(result.passed, false);
  const codes = new Set(result.findings.map((f) => f.code));
  assert.ok(codes.has("LOUDNESS_OUT_OF_RANGE"));
  assert.ok(codes.has("TRUE_PEAK_EXCEEDED"));
  assert.ok(codes.has("BLACK_FRAME_EXCEEDED"));
  assert.ok(codes.has("SAFE_ZONE_VIOLATION"));
});

test("pipeline caches stages across retries, enforces review gates, and emits provenance manifest", async () => {
  const store = createMemoryAssetStore();
  let voiceCalls = 0;
  let brollCalls = 0;
  let renderAttempts = 0;
  let publishCalls = 0;

  const baseRenderer = createDeterministicRenderer();
  const flakyRenderer = {
    async render(args) {
      renderAttempts += 1;
      if (renderAttempts === 1) {
        throw new Error("Simulated FFmpeg encoder interruption");
      }
      return baseRenderer.render(args);
    }
  };

  const pipeline = createVideoPipeline({
    config: DEFAULT_CONFIG,
    assetStorage: store,
    mediaRenderer: flakyRenderer,
    enableBrandQa: true,
    voiceoverProvider: {
      name: "studio-tts",
      estimateCost: () => 0.5,
      async synthesize() {
        voiceCalls += 1;
        return { cost_usd: 0.5, provider: "studio-tts" };
      }
    },
    generativeBroll: {
      name: "gen-video",
      estimateCost: () => 2.0,
      async generate() {
        brollCalls += 1;
        return { cost_usd: 2.0, provider: "gen-video" };
      }
    },
    publishTarget: {
      async publish({ runId }) {
        publishCalls += 1;
        return { url: `https://video.example.com/${runId}` };
      }
    }
  });

  // 1. Halts at storyboard gate with zero metered calls
  const gate1 = await pipeline.run({ runId: "launch-01", brief: sampleBrief });
  assert.equal(gate1.status, "awaiting_storyboard_approval");
  assert.equal(voiceCalls, 0);
  assert.equal(brollCalls, 0);

  // 2. Approve storyboard; Stage 5 fails once after caching Stages 1-4
  const approvals1 = {
    storyboard: {
      decision: "approved",
      reviewer: "producer@northstar.example",
      timestamp: "2026-06-01T15:00:00Z"
    }
  };
  await assert.rejects(
    () => pipeline.run({ runId: "launch-01", brief: sampleBrief, approvals: approvals1 }),
    /Simulated FFmpeg encoder interruption/
  );
  assert.equal(voiceCalls, 3);
  assert.equal(brollCalls, 1);

  // 3. Resume: Stages 1-4 hit cache (no extra voice/broll calls), halts at final master gate
  const gate2 = await pipeline.run({ runId: "launch-01", brief: sampleBrief });
  assert.equal(gate2.status, "awaiting_final_master_approval");
  assert.equal(gate2.stages.storyboard.cached, true);
  assert.equal(gate2.stages.audio.cached, true);
  assert.equal(gate2.stages.visuals.cached, true);
  assert.equal(gate2.stages.captions.cached, true);
  assert.equal(voiceCalls, 3);
  assert.equal(brollCalls, 1);
  assert.equal(publishCalls, 0);

  // 4. Approve final master -> publishes once with full provenance
  const completed = await pipeline.run({
    runId: "launch-01",
    brief: sampleBrief,
    approvals: {
      final_master: {
        decision: "approved",
        reviewer: "brand-lead@northstar.example",
        timestamp: "2026-06-01T15:30:00Z"
      }
    }
  });
  assert.equal(completed.status, "completed");
  assert.equal(completed.published, true);
  assert.equal(publishCalls, 1);
  assert.equal(completed.provenance_manifest.contains_synthetic_media, true);
  assert.equal(completed.provenance_manifest.cost.accrued_usd, 3.5);
  assert.equal(completed.qa_report.passed, true);
});

test("budget hard stop aborts before calling metered provider and preserves upstream cache", async () => {
  const store = createMemoryAssetStore();
  let brollCalls = 0;

  const pipeline = createVideoPipeline({
    config: {
      ...DEFAULT_CONFIG,
      "review-gates": {
        require_storyboard_approval: false,
        require_rough_cut_approval: false,
        require_final_master_approval: false
      },
      "budget-limits": { max_run_usd: 5, max_retries_per_shot: 2 }
    },
    assetStorage: store,
    mediaRenderer: createDeterministicRenderer(),
    generativeBroll: {
      name: "expensive-gen",
      estimateCost: () => 8,
      async generate() {
        brollCalls += 1;
        return { cost_usd: 8 };
      }
    }
  });

  const result = await pipeline.run({ runId: "budget-01", brief: sampleBrief });
  assert.equal(result.status, "BUDGET_EXCEEDED");
  assert.equal(brollCalls, 0);
  assert.ok(result.stages.storyboard?.artifact_digest);
  assert.ok(result.stages.audio?.artifact_digest);
});

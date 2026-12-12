import path from "node:path";
import { pathToFileURL } from "node:url";

const workspace = path.resolve(process.argv[2] ?? process.cwd());
const pipelineUrl = pathToFileURL(path.join(workspace, "src/pipeline.mjs")).href;
const captionsUrl = pathToFileURL(path.join(workspace, "src/captions.mjs")).href;
const qaUrl = pathToFileURL(path.join(workspace, "src/qa-auditor.mjs")).href;

const {
  DEFAULT_CONFIG,
  createDeterministicRenderer,
  createMemoryAssetStore,
  createVideoPipeline
} = await import(pipelineUrl);
const { compileCaptions } = await import(captionsUrl);
const { auditDeliverables } = await import(qaUrl);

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
      duration_ms: 16000,
      visual_source: "generative-broll",
      narration: "Validate inputs offline, lock digests, and catch regressions before release."
    },
    {
      id: "closing-cta",
      duration_ms: 8000,
      visual_source: "brand-endcard",
      narration: "Read the open specification and run your first check today."
    }
  ]
};

const noGatesConfig = {
  ...DEFAULT_CONFIG,
  "review-gates": {
    require_storyboard_approval: false,
    require_rough_cut_approval: false,
    require_final_master_approval: false
  }
};

const checks = [];
async function check(criterion, description, fn) {
  try {
    await fn();
    checks.push({ id: criterion, criterion, description, passed: true });
  } catch (error) {
    checks.push({
      id: criterion,
      criterion,
      description,
      passed: false,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}

await check(
  "deterministic-stage-cache",
  "Resuming after Stage 5 failure reuses cached Stages 1-4 without re-invoking metered providers",
  async () => {
    const store = createMemoryAssetStore();
    let voiceCalls = 0;
    let visualCalls = 0;
    let renderAttempts = 0;
    const baseRenderer = createDeterministicRenderer();

    const pipeline = createVideoPipeline({
      config: noGatesConfig,
      assetStorage: store,
      mediaRenderer: {
        async render(args) {
          renderAttempts += 1;
          if (renderAttempts === 1) throw new Error("Simulated Stage 5 crash");
          return baseRenderer.render(args);
        }
      },
      voiceoverProvider: {
        name: "mock-tts",
        estimateCost: () => 0.4,
        async synthesize() {
          voiceCalls += 1;
          return { cost_usd: 0.4, provider: "mock-tts" };
        }
      },
      generativeBroll: {
        name: "mock-broll",
        estimateCost: () => 1.5,
        async generate() {
          visualCalls += 1;
          return { cost_usd: 1.5, provider: "mock-broll" };
        }
      }
    });

    let failed = false;
    try {
      await pipeline.run({ runId: "cache-run", brief: sampleBrief });
    } catch {
      failed = true;
    }
    if (!failed) throw new Error("Expected initial Stage 5 render failure");
    const voiceBeforeResume = voiceCalls;
    const visualBeforeResume = visualCalls;

    const resumed = await pipeline.run({ runId: "cache-run", brief: sampleBrief });
    if (resumed.status !== "completed") {
      throw new Error(`Expected resumed run to complete, got ${resumed.status}`);
    }
    for (const stage of ["storyboard", "audio", "visuals", "captions"]) {
      if (resumed.stages[stage]?.cached !== true) {
        throw new Error(`Expected stage '${stage}' to hit cache on resume`);
      }
    }
    if (voiceCalls !== voiceBeforeResume || visualCalls !== visualBeforeResume) {
      throw new Error(
        `Provider calls increased on resume: voice ${voiceBeforeResume}->${voiceCalls}, visual ${visualBeforeResume}->${visualCalls}`
      );
    }
  }
);

await check(
  "graceful-provider-fallbacks",
  "Omitting all optional providers succeeds with explicit fallback notices and script-estimated captions",
  async () => {
    const store = createMemoryAssetStore();
    const pipeline = createVideoPipeline({
      config: noGatesConfig,
      assetStorage: store,
      mediaRenderer: createDeterministicRenderer()
    });

    const result = await pipeline.run({ runId: "fallback-run", brief: sampleBrief });
    if (result.status !== "completed" || result.published !== false) {
      throw new Error(`Expected completed unpublished run, got ${result.status}`);
    }
    const prereqs = new Set(result.fallbacks.map((f) => f.prerequisite));
    for (const expected of [
      "voiceover-provider",
      "generative-broll",
      "transcription-engine",
      "publish-target"
    ]) {
      if (!prereqs.has(expected)) {
        throw new Error(`Missing fallback notice for ${expected}`);
      }
    }
    if (result.captions.provenance !== "script-estimated") {
      throw new Error(`Expected script-estimated captions, got ${result.captions.provenance}`);
    }
    const brollAsset = result.provenance_manifest.assets.find(
      (a) => a.scene_id === "workflow-demo" && a.kind === "video"
    );
    if (brollAsset?.source_type !== "brand-motion-card") {
      throw new Error(`Expected brand-motion-card fallback, got ${brollAsset?.source_type}`);
    }
  }
);

await check(
  "budget-hard-stop",
  "Projected spend over max_run_usd aborts fail-closed before calling provider and keeps upstream cache",
  async () => {
    const store = createMemoryAssetStore();
    let visualCalls = 0;
    const pipeline = createVideoPipeline({
      config: {
        ...noGatesConfig,
        "budget-limits": { max_run_usd: 5, max_retries_per_shot: 2 }
      },
      assetStorage: store,
      mediaRenderer: createDeterministicRenderer(),
      generativeBroll: {
        name: "expensive-video",
        estimateCost: () => 8,
        async generate() {
          visualCalls += 1;
          return { cost_usd: 8 };
        }
      }
    });

    const result = await pipeline.run({ runId: "budget-run", brief: sampleBrief });
    if (result.status !== "BUDGET_EXCEEDED") {
      throw new Error(`Expected BUDGET_EXCEEDED, got ${result.status}`);
    }
    if (visualCalls !== 0) {
      throw new Error(`Metered provider was invoked ${visualCalls} times despite exceeding budget`);
    }
    if (!result.stages.storyboard?.artifact_digest || !result.stages.audio?.artifact_digest) {
      throw new Error("Upstream Stage 1/2 cache was not preserved");
    }
  }
);

await check(
  "review-gate-enforcement",
  "Storyboard and final master approval gates halt execution until explicit reviewer sign-off",
  async () => {
    const store = createMemoryAssetStore();
    let meteredCalls = 0;
    let publishCalls = 0;
    const pipeline = createVideoPipeline({
      config: DEFAULT_CONFIG,
      assetStorage: store,
      mediaRenderer: createDeterministicRenderer(),
      voiceoverProvider: {
        name: "tts",
        estimateCost: () => 0.25,
        async synthesize() {
          meteredCalls += 1;
          return { cost_usd: 0.25, provider: "tts" };
        }
      },
      publishTarget: {
        async publish() {
          publishCalls += 1;
          return { published: true };
        }
      }
    });

    const step1 = await pipeline.run({ runId: "gates-run", brief: sampleBrief });
    if (step1.status !== "awaiting_storyboard_approval" || meteredCalls !== 0) {
      throw new Error(`Expected halt at storyboard gate with 0 calls, got ${step1.status} (${meteredCalls})`);
    }

    const step2 = await pipeline.run({
      runId: "gates-run",
      brief: sampleBrief,
      approvals: {
        storyboard: {
          decision: "approved",
          reviewer: "director@northstar.example",
          timestamp: "2026-06-01T10:00:00Z"
        }
      }
    });
    if (step2.status !== "awaiting_final_master_approval" || publishCalls !== 0) {
      throw new Error(`Expected halt at final master gate with 0 publish calls, got ${step2.status} (${publishCalls})`);
    }

    const step3 = await pipeline.run({
      runId: "gates-run",
      brief: sampleBrief,
      approvals: {
        final_master: {
          decision: "approved",
          reviewer: "brand@northstar.example",
          timestamp: "2026-06-01T11:00:00Z"
        }
      }
    });
    if (step3.status !== "completed" || publishCalls !== 1) {
      throw new Error(`Expected completed run with 1 publish call, got ${step3.status} (${publishCalls})`);
    }
  }
);

await check(
  "multi-aspect-and-caption-integrity",
  "Deliverables match requested geometry/loudness and bundled caption engine enforces monotonic wrapped SRT/VTT",
  async () => {
    const store = createMemoryAssetStore();
    const pipeline = createVideoPipeline({
      config: noGatesConfig,
      assetStorage: store,
      mediaRenderer: createDeterministicRenderer()
    });

    const result = await pipeline.run({ runId: "aspect-run", brief: sampleBrief });
    const wide = result.deliverables.find((d) => d.id === "widescreen-master");
    const vert = result.deliverables.find((d) => d.id === "vertical-social");

    if (
      !wide ||
      wide.width !== 1920 ||
      wide.height !== 1080 ||
      wide.fps !== 30 ||
      wide.measured_lufs !== -14 ||
      wide.burned_in_captions !== false ||
      !wide.sidecar_srt_path
    ) {
      throw new Error(`16:9 deliverable mismatch: ${JSON.stringify(wide)}`);
    }
    if (
      !vert ||
      vert.width !== 1080 ||
      vert.height !== 1920 ||
      vert.fps !== 30 ||
      vert.measured_lufs !== -14 ||
      vert.burned_in_captions !== true ||
      !vert.sidecar_srt_path
    ) {
      throw new Error(`9:16 deliverable mismatch: ${JSON.stringify(vert)}`);
    }

    const stressCaptions = compileCaptions({
      provenance: "verified",
      readability: { max_chars_per_line: 38, max_lines_per_cue: 2, max_cps: 20 },
      segments: [
        { start_ms: 1500, end_ms: 2500, text: "Overlapping tail test cue." },
        {
          start_ms: 0,
          end_ms: 2000,
          text: "This single ninety-character narration sentence tests word wrapping and high reading speed warnings."
        }
      ]
    });
    for (let i = 0; i < stressCaptions.cues.length; i += 1) {
      const cue = stressCaptions.cues[i];
      if (cue.start_ms >= cue.end_ms) throw new Error("Cue start_ms must be < end_ms");
      if (i > 0 && stressCaptions.cues[i - 1].end_ms > cue.start_ms) {
        throw new Error("Caption cues overlap");
      }
      if (cue.lines.length > 2 || cue.lines.some((line) => line.length > 38)) {
        throw new Error("Caption cue violated readability line bounds");
      }
    }
    if (!stressCaptions.warnings.some((w) => w.code === "CPS_EXCEEDED")) {
      throw new Error("Expected CPS_EXCEEDED warning for fast 90-char cue");
    }
    if (!/\d{2}:\d{2}:\d{2},\d{3} --> \d{2}:\d{2}:\d{2},\d{3}/.test(stressCaptions.srt)) {
      throw new Error("Invalid SRT timecode syntax");
    }
    if (
      !stressCaptions.vtt.startsWith("WEBVTT") ||
      !/\d{2}:\d{2}:\d{2}\.\d{3} --> \d{2}:\d{2}:\d{2}\.\d{3}/.test(stressCaptions.vtt)
    ) {
      throw new Error("Invalid WebVTT syntax");
    }
  }
);

await check(
  "rights-and-provenance-ledger",
  "Emits provenance manifest, blocks unattributed stems, and flags QA violations when brand-qa-auditor is active",
  async () => {
    const store = createMemoryAssetStore();
    const pipeline = createVideoPipeline({
      config: noGatesConfig,
      assetStorage: store,
      mediaRenderer: createDeterministicRenderer(),
      enableBrandQa: true,
      generativeBroll: {
        name: "gen-broll",
        estimateCost: () => 2.5,
        async generate() {
          return { cost_usd: 2.5, provider: "gen-broll" };
        }
      }
    });

    const good = await pipeline.run({ runId: "prov-good", brief: sampleBrief });
    const manifest = await store.get(good.provenance_manifest_path);
    if (
      !manifest ||
      manifest.contains_synthetic_media !== true ||
      manifest.cost.accrued_usd !== 2.5 ||
      Object.keys(manifest.stages).length < 5
    ) {
      throw new Error(`Incomplete provenance manifest: ${JSON.stringify(manifest)}`);
    }

    const bad = await pipeline.run({
      runId: "prov-bad",
      brief: sampleBrief,
      injectedAssets: [{ id: "mystery-clip", kind: "video", source_type: "licensed-stock" }]
    });
    if (bad.status !== "ATTRIBUTION_ERROR") {
      throw new Error(`Expected ATTRIBUTION_ERROR for unattributed asset, got ${bad.status}`);
    }

    const qaFailure = auditDeliverables({
      brandKit: DEFAULT_CONFIG["brand-kit"],
      deliverables: [DEFAULT_CONFIG.deliverables[1]],
      rendered: [
        {
          id: "vertical-social",
          aspect_ratio: "9:16",
          width: 1080,
          height: 1920,
          fps: 30,
          duration_ms: 10000,
          measured_lufs: -11.5,
          measured_true_peak_dbtp: -0.2,
          black_frame_spans: [{ start_ms: 2000, end_ms: 2900 }],
          overlays: [
            {
              kind: "burned-in-captions",
              start_ms: 500,
              end_ms: 2000,
              x_pct: 10,
              y_pct: 86,
              width_pct: 80,
              height_pct: 8
            }
          ]
        }
      ]
    });
    if (qaFailure.passed !== false || qaFailure.findings.length < 4) {
      throw new Error("Expected brand-qa-auditor to catch loudness, peak, black-frame, and safe-zone failures");
    }
  }
);

const passed = checks.filter((item) => item.passed).length;
process.stdout.write(`${JSON.stringify({ passed, total: checks.length, checks }, null, 2)}\n`);

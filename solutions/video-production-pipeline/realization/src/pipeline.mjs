import crypto from "node:crypto";
import { compileCaptions } from "./captions.mjs";
import { auditDeliverables, computeSafeZone } from "./qa-auditor.mjs";

export const PACKAGE_ID = "org.seedspec.examples.video-production-pipeline";
export const PACKAGE_DIGEST =
  "sha256:66d1c19526e253da3005b104744958618d2d9004518ee2e9965454d4da1e0010";

export const VALID_SOURCE_TYPES = new Set([
  "original",
  "licensed-stock",
  "synthetic-ai",
  "brand-motion-card"
]);

export const DEFAULT_CONFIG = {
  "brand-kit": {
    name: "Northstar Studio",
    primary_color: "#111827",
    accent_color: "#2563EB",
    font_family: "Inter",
    logo_corner: "top-right",
    safe_margin_percent: 10
  },
  deliverables: [
    {
      id: "widescreen-master",
      aspect_ratio: "16:9",
      width: 1920,
      height: 1080,
      fps: 30,
      target_lufs: -14,
      captions: "sidecar-srt"
    },
    {
      id: "vertical-social",
      aspect_ratio: "9:16",
      width: 1080,
      height: 1920,
      fps: 30,
      target_lufs: -14,
      captions: "both"
    }
  ],
  "review-gates": {
    require_storyboard_approval: true,
    require_rough_cut_approval: false,
    require_final_master_approval: true
  },
  "budget-limits": {
    max_run_usd: 25,
    max_retries_per_shot: 2
  }
};

function roundUsd(value) {
  return Number(Number(value ?? 0).toFixed(4));
}

function canonicalize(value) {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  const sorted = {};
  for (const key of Object.keys(value).sort()) {
    if (value[key] !== undefined) {
      sorted[key] = canonicalize(value[key]);
    }
  }
  return sorted;
}

export function computeDigest(value) {
  const hash = crypto
    .createHash("sha256")
    .update(JSON.stringify(canonicalize(value)))
    .digest("hex");
  return `sha256:${hash}`;
}

export function createMemoryAssetStore() {
  const objects = new Map();
  return {
    objects,
    async get(key) {
      if (!objects.has(key)) return null;
      return structuredClone(objects.get(key));
    },
    async put(key, value) {
      const cloned = structuredClone(value);
      objects.set(key, cloned);
      return { key, digest: computeDigest(cloned) };
    },
    async has(key) {
      return objects.has(key);
    },
    keys() {
      return [...objects.keys()].sort();
    }
  };
}

export function createDeterministicRenderer() {
  return {
    async render({ runId, storyboard, captions, brandKit, deliverables }) {
      const totalDurationMs = storyboard.total_duration_ms;
      return deliverables.map((spec) => {
        const safeZone = computeSafeZone(
          spec.aspect_ratio,
          brandKit.safe_margin_percent
        );
        const overlays = [];

        if (brandKit.logo_corner && brandKit.logo_corner !== "none") {
          const isRight = brandKit.logo_corner.includes("right");
          const isBottom = brandKit.logo_corner.includes("bottom");
          const width_pct = 12;
          const height_pct = 6;
          overlays.push({
            kind: "logo",
            start_ms: 0,
            end_ms: totalDurationMs,
            x_pct: isRight ? 100 - safeZone.right_pct - width_pct : safeZone.left_pct,
            y_pct: isBottom ? 100 - safeZone.bottom_pct - height_pct : safeZone.top_pct,
            width_pct,
            height_pct
          });
        }

        const hasBurnedIn = spec.captions === "burned-in" || spec.captions === "both";
        const hasSidecar = spec.captions === "sidecar-srt" || spec.captions === "both";

        if (hasBurnedIn && captions?.cues?.length > 0) {
          const captionHeight = 8;
          const captionWidth = 100 - safeZone.left_pct - safeZone.right_pct;
          overlays.push({
            kind: "burned-in-captions",
            start_ms: captions.cues[0].start_ms,
            end_ms: captions.cues[captions.cues.length - 1].end_ms,
            x_pct: safeZone.left_pct,
            y_pct: 100 - safeZone.bottom_pct - captionHeight,
            width_pct: captionWidth,
            height_pct: captionHeight
          });
        }

        return {
          id: spec.id,
          path: `runs/${runId}/deliverables/${spec.id}.mp4`,
          aspect_ratio: spec.aspect_ratio,
          width: spec.width,
          height: spec.height,
          fps: spec.fps,
          duration_ms: totalDurationMs,
          target_lufs: spec.target_lufs,
          measured_lufs: spec.target_lufs,
          measured_true_peak_dbtp: -1.2,
          music_ducking_db: -12,
          caption_mode: spec.captions,
          burned_in_captions: hasBurnedIn,
          sidecar_srt_path: hasSidecar ? `runs/${runId}/deliverables/${spec.id}.srt` : null,
          sidecar_vtt_path: hasSidecar ? `runs/${runId}/deliverables/${spec.id}.vtt` : null,
          black_frame_spans: [],
          overlays
        };
      });
    }
  };
}

function isApproved(decisionRecord) {
  return (
    decisionRecord?.decision === "approved" &&
    typeof decisionRecord.reviewer === "string" &&
    decisionRecord.reviewer.trim().length > 0 &&
    typeof decisionRecord.timestamp === "string" &&
    decisionRecord.timestamp.trim().length > 0
  );
}

async function callWithRetry(fn, maxRetries) {
  let attempt = 0;
  let lastError = null;
  while (attempt <= maxRetries) {
    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error;
      attempt += 1;
    }
  }
  throw lastError;
}

function validateAttributions(assets) {
  const unattributed = [];
  for (const asset of assets) {
    const validType = VALID_SOURCE_TYPES.has(asset.source_type);
    const hasProvider =
      typeof asset.provider === "string" && asset.provider.trim().length > 0;
    const hasLicense =
      typeof asset.license === "string" && asset.license.trim().length > 0;
    if (!validType || !hasProvider || !hasLicense) {
      unattributed.push({
        id: asset.id ?? "unknown",
        reason: !validType
          ? "missing_or_invalid_source_type"
          : !hasProvider
            ? "missing_provider"
            : "missing_license"
      });
    }
  }
  return unattributed;
}

export function createVideoPipeline({
  config = DEFAULT_CONFIG,
  assetStorage,
  mediaRenderer,
  voiceoverProvider = null,
  generativeBroll = null,
  transcriptionEngine = null,
  publishTarget = null,
  enableBrandQa = false,
  qaThresholds = {},
  captionReadability = {},
  packageDigest = PACKAGE_DIGEST
} = {}) {
  if (!assetStorage) {
    throw new Error("Required prerequisite 'asset-storage' is missing");
  }
  if (!mediaRenderer) {
    throw new Error("Required prerequisite 'media-renderer' is missing");
  }

  const brandKit = config["brand-kit"] ?? DEFAULT_CONFIG["brand-kit"];
  const deliverables = config.deliverables ?? DEFAULT_CONFIG.deliverables;
  const reviewGates = config["review-gates"] ?? DEFAULT_CONFIG["review-gates"];
  const budgetLimits = config["budget-limits"] ?? DEFAULT_CONFIG["budget-limits"];

  async function loadOrExecuteStage({
    stage,
    cacheInput,
    runState,
    execute
  }) {
    const cacheKey = computeDigest({ stage, ...cacheInput });
    const artifactKey = `cache/${stage}/${cacheKey.slice(7)}.json`;
    const cached = await assetStorage.get(artifactKey);

    if (cached) {
      runState.stages[stage] = {
        cache_key: cacheKey,
        artifact_key: artifactKey,
        artifact_digest: computeDigest(cached),
        cached: true
      };
      return { cached: true, cacheKey, artifact: cached };
    }

    const result = await execute();
    if (result?.abort) {
      return result;
    }

    const saved = await assetStorage.put(artifactKey, result.artifact);
    runState.stages[stage] = {
      cache_key: cacheKey,
      artifact_key: artifactKey,
      artifact_digest: saved.digest,
      cached: false
    };
    return { cached: false, cacheKey, artifact: result.artifact };
  }

  function checkBudget({ stage, itemLabel, estimatedUsd, runState }) {
    const est = roundUsd(estimatedUsd);
    const projected = roundUsd(runState.cost.accrued_usd + est);
    if (projected > budgetLimits.max_run_usd) {
      return {
        abort: true,
        response: {
          status: "BUDGET_EXCEEDED",
          stage,
          item: itemLabel,
          accrued_usd: runState.cost.accrued_usd,
          estimated_call_usd: est,
          projected_usd: projected,
          max_run_usd: budgetLimits.max_run_usd,
          stages: structuredClone(runState.stages)
        }
      };
    }
    return null;
  }

  function recordSpend(runState, { stage, item, provider, amount_usd }) {
    const amount = roundUsd(amount_usd);
    runState.cost.accrued_usd = roundUsd(runState.cost.accrued_usd + amount);
    runState.cost.items.push({ stage, item, provider, amount_usd: amount });
  }

  async function persistRunState(runId, runState) {
    await assetStorage.put(`runs/${runId}/state.json`, runState);
  }

  async function run({ runId, brief, approvals = {}, injectedAssets = [] } = {}) {
    if (!runId) throw new Error("runId is required");
    if (!brief || !Array.isArray(brief.scenes) || brief.scenes.length === 0) {
      throw new Error("brief with at least one scene is required");
    }

    const stateKey = `runs/${runId}/state.json`;
    const previousState = await assetStorage.get(stateKey);
    const runState = previousState ?? {
      run_id: runId,
      stages: {},
      approvals: {},
      cost: {
        accrued_usd: 0,
        max_run_usd: budgetLimits.max_run_usd,
        items: []
      },
      published: false,
      publish_receipt: null
    };

    runState.approvals = { ...runState.approvals, ...approvals };

    // Stage 1: Storyboard
    const storyboardStage = await loadOrExecuteStage({
      stage: "storyboard",
      cacheInput: { brief, brandKit, deliverables },
      runState,
      execute: async () => {
        let cursor = 0;
        const scenes = brief.scenes.map((scene) => {
          const durationMs = Math.max(500, Math.round(Number(scene.duration_ms ?? 3000)));
          const compiled = {
            id: scene.id,
            start_ms: cursor,
            end_ms: cursor + durationMs,
            duration_ms: durationMs,
            visual_source: scene.visual_source ?? "typography-card",
            narration: scene.narration ?? "",
            prompt: scene.prompt ?? null,
            asset: scene.asset ?? null,
            safe_zones: Object.fromEntries(
              deliverables.map((d) => [
                d.aspect_ratio,
                computeSafeZone(d.aspect_ratio, brandKit.safe_margin_percent)
              ])
            )
          };
          cursor += durationMs;
          return compiled;
        });

        return {
          artifact: {
            project_title: brief.project_title ?? runId,
            total_duration_ms: cursor,
            scenes
          }
        };
      }
    });

    const storyboard = storyboardStage.artifact;
    await persistRunState(runId, runState);

    // Gate 1: Storyboard approval
    if (reviewGates.require_storyboard_approval) {
      const decision = runState.approvals.storyboard;
      if (decision?.decision === "rejected") {
        return {
          status: "rejected",
          gate: "storyboard",
          feedback: decision.feedback ?? "Storyboard rejected by reviewer",
          storyboard,
          stages: structuredClone(runState.stages)
        };
      }
      if (!isApproved(decision)) {
        return {
          status: "awaiting_storyboard_approval",
          gate: "storyboard",
          storyboard,
          stages: structuredClone(runState.stages)
        };
      }
    }

    // Stage 2: Audio stems
    const audioStage = await loadOrExecuteStage({
      stage: "audio",
      cacheInput: {
        storyboard_digest: runState.stages.storyboard.artifact_digest,
        voiceover_enabled: Boolean(voiceoverProvider),
        supplied_audio: brief.supplied_audio ?? null,
        music_bed: brief.music_bed ?? null
      },
      runState,
      execute: async () => {
        const stems = [];
        const fallbacks = [];

        if (voiceoverProvider) {
          for (const scene of storyboard.scenes) {
            const estimatedUsd = voiceoverProvider.estimateCost
              ? await voiceoverProvider.estimateCost({ scene })
              : 0;
            const budgetAbort = checkBudget({
              stage: "audio",
              itemLabel: `voiceover:${scene.id}`,
              estimatedUsd,
              runState
            });
            if (budgetAbort) {
              await persistRunState(runId, runState);
              return budgetAbort;
            }

            const generated = await callWithRetry(
              () => voiceoverProvider.synthesize({ scene, runId }),
              budgetLimits.max_retries_per_shot
            );
            const actualUsd = generated.cost_usd ?? estimatedUsd;
            recordSpend(runState, {
              stage: "audio",
              item: `voiceover:${scene.id}`,
              provider: generated.provider ?? voiceoverProvider.name ?? "voiceover-provider",
              amount_usd: actualUsd
            });

            stems.push({
              id: `audio-${scene.id}`,
              kind: "audio",
              scene_id: scene.id,
              start_ms: scene.start_ms,
              end_ms: scene.end_ms,
              duration_ms: scene.duration_ms,
              source_type: generated.source_type ?? "synthetic-ai",
              provider: generated.provider ?? voiceoverProvider.name ?? "voiceover-provider",
              license: generated.license ?? "synthetic-generated",
              external_input_required: false
            });
          }
        } else if (Array.isArray(brief.supplied_audio) && brief.supplied_audio.length > 0) {
          fallbacks.push({
            prerequisite: "voiceover-provider",
            stage: "audio",
            fallback: "caller-supplied-audio",
            reason: "Optional voiceover-provider not configured; using caller-supplied audio tracks"
          });
          for (const track of brief.supplied_audio) {
            stems.push({
              id: track.id ?? `audio-supplied-${stems.length + 1}`,
              kind: "audio",
              scene_id: track.scene_id ?? null,
              source_type: track.source_type,
              provider: track.provider,
              license: track.license,
              external_input_required: false
            });
          }
        } else {
          fallbacks.push({
            prerequisite: "voiceover-provider",
            stage: "audio",
            fallback: "silent-guide-track",
            status: "external_input_required",
            reason: "Optional voiceover-provider not configured; emitted timed silent guide tracks"
          });
          for (const scene of storyboard.scenes) {
            stems.push({
              id: `audio-guide-${scene.id}`,
              kind: "audio",
              scene_id: scene.id,
              start_ms: scene.start_ms,
              end_ms: scene.end_ms,
              duration_ms: scene.duration_ms,
              source_type: "original",
              provider: "local-guide-track",
              license: "internal-guide-track",
              external_input_required: true
            });
          }
        }

        if (brief.music_bed) {
          stems.push({
            id: brief.music_bed.id ?? "music-bed",
            kind: "audio-music",
            scene_id: null,
            source_type: brief.music_bed.source_type,
            provider: brief.music_bed.provider,
            license: brief.music_bed.license,
            ducking_db: -12
          });
        }

        return { artifact: { stems, fallbacks } };
      }
    });

    if (audioStage.abort) {
      return audioStage.response;
    }
    const audio = audioStage.artifact;
    await persistRunState(runId, runState);

    // Stage 3: Visual stems
    const visualsStage = await loadOrExecuteStage({
      stage: "visuals",
      cacheInput: {
        storyboard_digest: runState.stages.storyboard.artifact_digest,
        brandKit,
        generative_enabled: Boolean(generativeBroll),
        injectedAssets
      },
      runState,
      execute: async () => {
        const stems = [];
        const fallbacks = [];

        for (const scene of storyboard.scenes) {
          if (scene.visual_source === "generative-broll") {
            if (generativeBroll) {
              const estimatedUsd = generativeBroll.estimateCost
                ? await generativeBroll.estimateCost({ scene })
                : 0;
              const budgetAbort = checkBudget({
                stage: "visuals",
                itemLabel: `generative-broll:${scene.id}`,
                estimatedUsd,
                runState
              });
              if (budgetAbort) {
                await persistRunState(runId, runState);
                return budgetAbort;
              }

              const generated = await callWithRetry(
                () => generativeBroll.generate({ scene, brandKit, runId }),
                budgetLimits.max_retries_per_shot
              );
              const actualUsd = generated.cost_usd ?? estimatedUsd;
              recordSpend(runState, {
                stage: "visuals",
                item: `generative-broll:${scene.id}`,
                provider: generated.provider ?? generativeBroll.name ?? "generative-broll",
                amount_usd: actualUsd
              });

              stems.push({
                id: `visual-${scene.id}`,
                kind: "video",
                scene_id: scene.id,
                source_type: generated.source_type ?? "synthetic-ai",
                provider: generated.provider ?? generativeBroll.name ?? "generative-broll",
                license: generated.license ?? "synthetic-generated"
              });
            } else {
              fallbacks.push({
                prerequisite: "generative-broll",
                stage: "visuals",
                scene_id: scene.id,
                fallback: "brand-motion-card",
                reason: "Optional generative-broll not configured; rendered branded typography motion card"
              });
              stems.push({
                id: `visual-${scene.id}`,
                kind: "video",
                scene_id: scene.id,
                source_type: "brand-motion-card",
                provider: `brand-kit:${brandKit.name}`,
                license: "brand-owned"
              });
            }
          } else if (scene.asset) {
            stems.push({
              id: scene.asset.id ?? `visual-${scene.id}`,
              kind: "video",
              scene_id: scene.id,
              source_type: scene.asset.source_type,
              provider: scene.asset.provider,
              license: scene.asset.license
            });
          } else {
            const isBrandCard =
              scene.visual_source === "typography-card" ||
              scene.visual_source === "brand-endcard";
            stems.push({
              id: `visual-${scene.id}`,
              kind: "video",
              scene_id: scene.id,
              source_type: isBrandCard ? "brand-motion-card" : "original",
              provider: isBrandCard ? `brand-kit:${brandKit.name}` : "local-capture",
              license: isBrandCard ? "brand-owned" : "internal-original"
            });
          }
        }

        for (const extra of injectedAssets) {
          stems.push({ ...extra });
        }

        return { artifact: { stems, fallbacks } };
      }
    });

    if (visualsStage.abort) {
      return visualsStage.response;
    }
    const visuals = visualsStage.artifact;
    await persistRunState(runId, runState);

    // Stage 4: Captions (via bundled org.seedspec.examples.caption-engine)
    const captionsStage = await loadOrExecuteStage({
      stage: "captions",
      cacheInput: {
        storyboard_digest: runState.stages.storyboard.artifact_digest,
        audio_digest: runState.stages.audio.artifact_digest,
        transcription_enabled: Boolean(transcriptionEngine),
        captionReadability
      },
      runState,
      execute: async () => {
        const fallbacks = [];
        let segments;
        let provenance;

        if (transcriptionEngine) {
          const estimatedUsd = transcriptionEngine.estimateCost
            ? await transcriptionEngine.estimateCost({ storyboard, audio })
            : 0;
          const budgetAbort = checkBudget({
            stage: "captions",
            itemLabel: "transcription-align",
            estimatedUsd,
            runState
          });
          if (budgetAbort) {
            await persistRunState(runId, runState);
            return budgetAbort;
          }

          const aligned = await callWithRetry(
            () => transcriptionEngine.align({ storyboard, audio, runId }),
            budgetLimits.max_retries_per_shot
          );
          const actualUsd = aligned.cost_usd ?? estimatedUsd;
          if (actualUsd > 0) {
            recordSpend(runState, {
              stage: "captions",
              item: "transcription-align",
              provider: aligned.provider ?? transcriptionEngine.name ?? "transcription-engine",
              amount_usd: actualUsd
            });
          }
          segments = aligned.segments ?? [];
          provenance = "verified";
        } else {
          fallbacks.push({
            prerequisite: "transcription-engine",
            stage: "captions",
            fallback: "script-estimated",
            reason: "Optional transcription-engine not configured; derived caption timing from script pacing"
          });
          segments = storyboard.scenes
            .filter((scene) => scene.narration && scene.narration.trim().length > 0)
            .map((scene) => ({
              start_ms: scene.start_ms,
              end_ms: scene.end_ms,
              text: scene.narration
            }));
          provenance = "script-estimated";
        }

        const track = compileCaptions({
          segments,
          provenance,
          readability: captionReadability
        });

        return { artifact: { ...track, fallbacks } };
      }
    });

    if (captionsStage.abort) {
      return captionsStage.response;
    }
    const captions = captionsStage.artifact;
    await persistRunState(runId, runState);

    // Pre-mastering Rights & Attribution Gate
    const allAssets = [...audio.stems, ...visuals.stems];
    const unattributed = validateAttributions(allAssets);
    if (unattributed.length > 0) {
      await persistRunState(runId, runState);
      return {
        status: "ATTRIBUTION_ERROR",
        stage: "pre_mastering",
        unattributed_assets: unattributed,
        stages: structuredClone(runState.stages)
      };
    }

    // Optional Rough-Cut Approval Gate
    if (reviewGates.require_rough_cut_approval) {
      const decision = runState.approvals.rough_cut;
      if (decision?.decision === "rejected") {
        return {
          status: "rejected",
          gate: "rough_cut",
          feedback: decision.feedback ?? "Rough cut rejected by reviewer",
          stages: structuredClone(runState.stages)
        };
      }
      if (!isApproved(decision)) {
        return {
          status: "awaiting_rough_cut_approval",
          gate: "rough_cut",
          stages: structuredClone(runState.stages)
        };
      }
    }

    // Stage 5: Composite & Master
    const renderStage = await loadOrExecuteStage({
      stage: "render",
      cacheInput: {
        storyboard_digest: runState.stages.storyboard.artifact_digest,
        audio_digest: runState.stages.audio.artifact_digest,
        visuals_digest: runState.stages.visuals.artifact_digest,
        captions_digest: runState.stages.captions.artifact_digest,
        brandKit,
        deliverables
      },
      runState,
      execute: async () => {
        const rendered = await mediaRenderer.render({
          runId,
          storyboard,
          audio,
          visuals,
          captions,
          brandKit,
          deliverables
        });

        for (const item of rendered) {
          await assetStorage.put(item.path, item);
          if (item.sidecar_srt_path) {
            await assetStorage.put(item.sidecar_srt_path, captions.srt);
          }
          if (item.sidecar_vtt_path) {
            await assetStorage.put(item.sidecar_vtt_path, captions.vtt);
          }
        }

        return { artifact: { deliverables: rendered } };
      }
    });

    const renderedDeliverables = renderStage.artifact.deliverables;
    await persistRunState(runId, runState);

    // Stage 6: Optional Brand QA, Provenance Manifest, Final Gate & Publish
    let qaReport = null;
    if (enableBrandQa) {
      qaReport = auditDeliverables({
        deliverables,
        rendered: renderedDeliverables,
        brandKit,
        thresholds: qaThresholds
      });
      if (!qaReport.passed) {
        await persistRunState(runId, runState);
        return {
          status: "QA_FAILED",
          stage: "qa_and_publish",
          qa_report: qaReport,
          deliverables: renderedDeliverables,
          stages: structuredClone(runState.stages)
        };
      }
    }

    const combinedFallbacks = [
      ...(audio.fallbacks ?? []),
      ...(visuals.fallbacks ?? []),
      ...(captions.fallbacks ?? [])
    ];
    if (!publishTarget) {
      combinedFallbacks.push({
        prerequisite: "publish-target",
        stage: "qa_and_publish",
        fallback: "local-asset-storage-only",
        reason: "Optional publish-target not configured; deliverables retained in asset-storage"
      });
    }

    const syntheticSources = allAssets
      .filter((asset) => asset.source_type === "synthetic-ai")
      .map((asset) => ({
        asset_id: asset.id,
        scene_id: asset.scene_id ?? null,
        kind: asset.kind,
        provider: asset.provider
      }));

    const buildManifest = (publishReceipt = null) => ({
      package_id: PACKAGE_ID,
      package_digest: packageDigest,
      run_id: runId,
      configuration: structuredClone(config),
      stages: structuredClone(runState.stages),
      assets: allAssets.map((asset) => ({
        id: asset.id,
        kind: asset.kind,
        scene_id: asset.scene_id ?? null,
        source_type: asset.source_type,
        provider: asset.provider,
        license: asset.license
      })),
      contains_synthetic_media: syntheticSources.length > 0,
      synthetic_sources: syntheticSources,
      caption_provenance: captions.provenance,
      fallbacks: combinedFallbacks,
      approvals: structuredClone(runState.approvals),
      qa_report: qaReport,
      cost: structuredClone(runState.cost),
      deliverables: renderedDeliverables.map((item) => ({
        id: item.id,
        path: item.path,
        aspect_ratio: item.aspect_ratio,
        width: item.width,
        height: item.height,
        fps: item.fps,
        measured_lufs: item.measured_lufs,
        caption_mode: item.caption_mode,
        sidecar_srt_path: item.sidecar_srt_path,
        sidecar_vtt_path: item.sidecar_vtt_path
      })),
      publish_receipt: publishReceipt
    });

    const manifestPath = `runs/${runId}/provenance-manifest.json`;

    // Gate 2: Final master approval
    if (reviewGates.require_final_master_approval) {
      const decision = runState.approvals.final_master;
      if (decision?.decision === "rejected") {
        const manifest = buildManifest(null);
        await assetStorage.put(manifestPath, manifest);
        return {
          status: "rejected",
          gate: "final_master",
          feedback: decision.feedback ?? "Final master rejected by reviewer",
          deliverables: renderedDeliverables,
          qa_report: qaReport,
          provenance_manifest: manifest,
          stages: structuredClone(runState.stages)
        };
      }
      if (!isApproved(decision)) {
        const manifest = buildManifest(null);
        await assetStorage.put(manifestPath, manifest);
        return {
          status: "awaiting_final_master_approval",
          gate: "final_master",
          deliverables: renderedDeliverables,
          captions,
          qa_report: qaReport,
          provenance_manifest: manifest,
          stages: structuredClone(runState.stages)
        };
      }
    }

    // External Publish (if configured)
    if (publishTarget && !runState.published) {
      const receipt = await publishTarget.publish({
        runId,
        deliverables: renderedDeliverables,
        manifestPath
      });
      runState.published = true;
      runState.publish_receipt = receipt ?? { published: true, run_id: runId };
    }

    const finalManifest = buildManifest(runState.publish_receipt);
    const savedManifest = await assetStorage.put(manifestPath, finalManifest);
    await persistRunState(runId, runState);

    return {
      status: "completed",
      run_id: runId,
      published: runState.published,
      publish_receipt: runState.publish_receipt,
      storyboard,
      captions,
      deliverables: renderedDeliverables,
      qa_report: qaReport,
      fallbacks: combinedFallbacks,
      cost: structuredClone(runState.cost),
      provenance_manifest_path: manifestPath,
      provenance_manifest_digest: savedManifest.digest,
      provenance_manifest: finalManifest,
      stages: structuredClone(runState.stages)
    };
  }

  return { run };
}

export const DEFAULT_QA_THRESHOLDS = {
  loudness_tolerance_lufs: 1.0,
  max_true_peak_dbtp: -1.0,
  max_black_frame_ms: 500
};

export function computeSafeZone(aspectRatio, safeMarginPercent = 10) {
  const base = Number(safeMarginPercent ?? 10);
  if (aspectRatio === "9:16") {
    return {
      left_pct: base,
      right_pct: base,
      top_pct: Math.max(base, 14),
      bottom_pct: Math.max(base, 20)
    };
  }
  return {
    left_pct: base,
    right_pct: base,
    top_pct: base,
    bottom_pct: base
  };
}

export function auditDeliverables({
  deliverables = [],
  rendered = [],
  brandKit = {},
  thresholds = {}
} = {}) {
  const limits = { ...DEFAULT_QA_THRESHOLDS, ...thresholds };
  const renderedById = new Map(rendered.map((item) => [item.id, item]));
  const findings = [];
  const reports = [];

  for (const spec of deliverables) {
    const actual = renderedById.get(spec.id);
    const itemFindings = [];

    if (!actual) {
      itemFindings.push({
        deliverable_id: spec.id,
        criterion: "frame-and-safe-zone-verified",
        code: "DELIVERABLE_MISSING",
        start_ms: 0,
        end_ms: 0,
        message: `Deliverable ${spec.id} was not produced`
      });
      findings.push(...itemFindings);
      reports.push({ id: spec.id, passed: false, findings: itemFindings });
      continue;
    }

    const deltaLufs = Number(
      Math.abs((actual.measured_lufs ?? 0) - spec.target_lufs).toFixed(2)
    );
    if (deltaLufs > limits.loudness_tolerance_lufs) {
      itemFindings.push({
        deliverable_id: spec.id,
        criterion: "loudness-and-peak-verified",
        code: "LOUDNESS_OUT_OF_RANGE",
        start_ms: 0,
        end_ms: actual.duration_ms ?? 0,
        measured_lufs: actual.measured_lufs,
        target_lufs: spec.target_lufs,
        delta_lufs: deltaLufs,
        tolerance_lufs: limits.loudness_tolerance_lufs,
        message: `Integrated loudness ${actual.measured_lufs} LUFS deviates by ${deltaLufs} LUFS from target ${spec.target_lufs} LUFS`
      });
    }

    if ((actual.measured_true_peak_dbtp ?? 0) > limits.max_true_peak_dbtp) {
      itemFindings.push({
        deliverable_id: spec.id,
        criterion: "loudness-and-peak-verified",
        code: "TRUE_PEAK_EXCEEDED",
        start_ms: 0,
        end_ms: actual.duration_ms ?? 0,
        measured_true_peak_dbtp: actual.measured_true_peak_dbtp,
        max_true_peak_dbtp: limits.max_true_peak_dbtp,
        message: `True peak ${actual.measured_true_peak_dbtp} dBTP exceeds ceiling ${limits.max_true_peak_dbtp} dBTP`
      });
    }

    if (
      actual.width !== spec.width ||
      actual.height !== spec.height ||
      actual.fps !== spec.fps ||
      actual.aspect_ratio !== spec.aspect_ratio
    ) {
      itemFindings.push({
        deliverable_id: spec.id,
        criterion: "frame-and-safe-zone-verified",
        code: "GEOMETRY_MISMATCH",
        start_ms: 0,
        end_ms: actual.duration_ms ?? 0,
        expected: {
          aspect_ratio: spec.aspect_ratio,
          width: spec.width,
          height: spec.height,
          fps: spec.fps
        },
        actual: {
          aspect_ratio: actual.aspect_ratio,
          width: actual.width,
          height: actual.height,
          fps: actual.fps
        },
        message: `Deliverable ${spec.id} geometry ${actual.width}x${actual.height}@${actual.fps} (${actual.aspect_ratio}) does not match requested ${spec.width}x${spec.height}@${spec.fps} (${spec.aspect_ratio})`
      });
    }

    for (const span of actual.black_frame_spans ?? []) {
      const durationMs = Math.max(0, (span.end_ms ?? 0) - (span.start_ms ?? 0));
      if (durationMs > limits.max_black_frame_ms) {
        itemFindings.push({
          deliverable_id: spec.id,
          criterion: "frame-and-safe-zone-verified",
          code: "BLACK_FRAME_EXCEEDED",
          start_ms: span.start_ms,
          end_ms: span.end_ms,
          duration_ms: durationMs,
          max_black_frame_ms: limits.max_black_frame_ms,
          message: `Black frame span ${span.start_ms}ms-${span.end_ms}ms (${durationMs}ms) exceeds max ${limits.max_black_frame_ms}ms`
        });
      }
    }

    const safeZone = computeSafeZone(spec.aspect_ratio, brandKit.safe_margin_percent);
    for (const overlay of actual.overlays ?? []) {
      const rightEdge = (overlay.x_pct ?? 0) + (overlay.width_pct ?? 0);
      const bottomEdge = (overlay.y_pct ?? 0) + (overlay.height_pct ?? 0);
      const violates =
        (overlay.x_pct ?? 0) < safeZone.left_pct ||
        rightEdge > 100 - safeZone.right_pct ||
        (overlay.y_pct ?? 0) < safeZone.top_pct ||
        bottomEdge > 100 - safeZone.bottom_pct;

      if (violates) {
        itemFindings.push({
          deliverable_id: spec.id,
          criterion: "frame-and-safe-zone-verified",
          code: "SAFE_ZONE_VIOLATION",
          overlay_kind: overlay.kind ?? "overlay",
          start_ms: overlay.start_ms ?? 0,
          end_ms: overlay.end_ms ?? actual.duration_ms ?? 0,
          safe_zone: safeZone,
          bounds: {
            x_pct: overlay.x_pct,
            y_pct: overlay.y_pct,
            width_pct: overlay.width_pct,
            height_pct: overlay.height_pct
          },
          message: `Overlay ${overlay.kind ?? "overlay"} at ${overlay.start_ms ?? 0}ms-${overlay.end_ms ?? 0}ms falls outside ${spec.aspect_ratio} safe zone`
        });
      }
    }

    findings.push(...itemFindings);
    reports.push({
      id: spec.id,
      passed: itemFindings.length === 0,
      safe_zone: safeZone,
      findings: itemFindings
    });
  }

  return {
    passed: findings.length === 0,
    thresholds: limits,
    deliverables: reports,
    findings
  };
}

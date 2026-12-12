export const DEFAULT_READABILITY = {
  max_chars_per_line: 38,
  max_lines_per_cue: 2,
  max_cps: 20
};

function pad(value, width = 2) {
  return String(Math.max(0, Math.floor(value))).padStart(width, "0");
}

export function formatSrtTime(ms) {
  const total = Math.max(0, Math.round(ms));
  const hours = Math.floor(total / 3_600_000);
  const minutes = Math.floor((total % 3_600_000) / 60_000);
  const seconds = Math.floor((total % 60_000) / 1000);
  const millis = total % 1000;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)},${pad(millis, 3)}`;
}

export function formatVttTime(ms) {
  return formatSrtTime(ms).replace(",", ".");
}

function wrapWords(text, maxCharsPerLine) {
  const tokens = String(text ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return [];

  const expanded = [];
  for (const token of tokens) {
    if (token.length <= maxCharsPerLine) {
      expanded.push(token);
    } else {
      for (let i = 0; i < token.length; i += maxCharsPerLine) {
        expanded.push(token.slice(i, i + maxCharsPerLine));
      }
    }
  }

  const lines = [];
  let current = "";
  for (const word of expanded) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function chunkLinesIntoCues(lines, maxLinesPerCue) {
  const groups = [];
  for (let i = 0; i < lines.length; i += maxLinesPerCue) {
    groups.push(lines.slice(i, i + maxLinesPerCue));
  }
  return groups;
}

function normalizeIntervals(rawSegments) {
  const cleaned = rawSegments
    .map((segment, index) => ({
      index,
      text: String(segment.text ?? "").trim(),
      start_ms: Math.max(0, Math.round(Number(segment.start_ms ?? 0))),
      end_ms: Math.round(Number(segment.end_ms ?? 0))
    }))
    .filter((segment) => segment.text.length > 0)
    .sort((a, b) => a.start_ms - b.start_ms || a.end_ms - b.end_ms || a.index - b.index);

  const normalized = [];
  let cursor = 0;
  for (const seg of cleaned) {
    let start = Math.max(seg.start_ms, cursor);
    let end = seg.end_ms;
    if (end <= start) {
      end = start + 500;
    }
    normalized.push({ text: seg.text, start_ms: start, end_ms: end });
    cursor = end;
  }
  return normalized;
}

export function compileCaptions({
  segments = [],
  provenance = "verified",
  readability = {}
} = {}) {
  const bounds = { ...DEFAULT_READABILITY, ...readability };
  const normalized = normalizeIntervals(segments);
  const cues = [];
  const warnings = [];

  for (const segment of normalized) {
    const lines = wrapWords(segment.text, bounds.max_chars_per_line);
    if (lines.length === 0) continue;

    const lineGroups = chunkLinesIntoCues(lines, bounds.max_lines_per_cue);
    const totalChars = lineGroups.reduce(
      (sum, group) => sum + group.join(" ").length,
      0
    );
    const segmentDuration = Math.max(lineGroups.length, segment.end_ms - segment.start_ms);

    let cursor = segment.start_ms;
    for (let i = 0; i < lineGroups.length; i += 1) {
      const group = lineGroups[i];
      const text = group.join("\n");
      const charCount = group.join(" ").length;
      const isLast = i === lineGroups.length - 1;
      const allocated = isLast
        ? Math.max(1, segment.end_ms - cursor)
        : Math.max(
            1,
            Math.round((segmentDuration * charCount) / Math.max(1, totalChars))
          );

      const start_ms = cursor;
      const end_ms = isLast
        ? Math.max(start_ms + 1, segment.end_ms)
        : Math.min(segment.end_ms - (lineGroups.length - 1 - i), start_ms + allocated);
      cursor = end_ms;

      const durationSeconds = (end_ms - start_ms) / 1000;
      const cps = Number((charCount / durationSeconds).toFixed(2));
      const cueIndex = cues.length + 1;
      const cueWarnings = [];
      if (cps > bounds.max_cps) {
        const warning = {
          cue_index: cueIndex,
          code: "CPS_EXCEEDED",
          cps,
          max_cps: bounds.max_cps
        };
        cueWarnings.push(warning);
        warnings.push(warning);
      }

      cues.push({
        index: cueIndex,
        start_ms,
        end_ms,
        lines: group,
        text,
        cps,
        warnings: cueWarnings
      });
    }
  }

  // Final monotonic clamping pass in case any sub-cue expanded past the next start.
  for (let i = 1; i < cues.length; i += 1) {
    if (cues[i].start_ms < cues[i - 1].end_ms) {
      cues[i].start_ms = cues[i - 1].end_ms;
      if (cues[i].end_ms <= cues[i].start_ms) {
        cues[i].end_ms = cues[i].start_ms + 100;
      }
    }
  }

  const srt = cues
    .map(
      (cue) =>
        `${cue.index}\n${formatSrtTime(cue.start_ms)} --> ${formatSrtTime(cue.end_ms)}\n${cue.text}`
    )
    .join("\n\n");

  const vttBody = cues
    .map(
      (cue) =>
        `${formatVttTime(cue.start_ms)} --> ${formatVttTime(cue.end_ms)}\n${cue.text}`
    )
    .join("\n\n");
  const vtt = `WEBVTT\nNOTE provenance: ${provenance}\n\n${vttBody}`;

  return {
    provenance,
    readability: bounds,
    cues,
    warnings,
    srt,
    vtt
  };
}

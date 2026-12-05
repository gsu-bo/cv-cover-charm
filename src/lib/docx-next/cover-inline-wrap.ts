type Run = { t: string; weight?: number };

/** Count native word wraps without splitting within a word or dropping run boundaries.
 * Refuse words larger than the available line: arbitrary glyph splitting, soft
 * hyphens and formatting controls are not accepted by this profile.
 */
export function measuredInlineCoverLines(
  lines: readonly (string | readonly Run[])[],
  widthMm: number,
  measureRun: (text: string, weight?: number) => number,
): number | undefined {
  if (!Number.isFinite(widthMm) || widthMm <= 0) return;
  let lineCount = 0;
  for (const line of lines) {
    const runs = typeof line === "string" ? [{ t: line }] : line;
    const tokens: { space: boolean; width: number }[] = [];
    for (const run of runs) {
      if (/[^\S ]|[\u00AD\u200B-\u200F\u202A-\u202E]/u.test(run.t)) return;
      for (const chunk of run.t.match(/ +|[^ ]+/g) ?? []) {
        const width = measureRun(chunk, run.weight);
        if (!Number.isFinite(width) || width < 0) return;
        const space = chunk[0] === " ";
        const prev = tokens.at(-1);
        if (prev?.space === space) prev.width += width;
        else tokens.push({ space, width });
      }
    }
    let used = 0, gap = 0;
    lineCount++;
    for (const token of tokens) {
      if (token.space) {
        if (used) gap += token.width;
      } else {
        if (token.width > widthMm) return;
        if (used && used + gap + token.width > widthMm) {
          lineCount++;
          used = token.width;
        } else {
          used += gap + token.width;
        }
        gap = 0;
      }
    }
  }
  return lineCount;
}


/** Match the separate CSS prefix paragraph with independent native Word typography. */
export function coverInlinePrefixMetrics(
  sizePt: number,
  format: { scale: number; lineHeight: number; trackingEm: number; afterMm: number },
) {
  const prefixSizePt = Math.round(sizePt * format.scale * 2) / 2;
  return {
    sizePt: prefixSizePt,
    lineHeight: format.lineHeight,
    trackingPt: Math.round(prefixSizePt * format.trackingEm * 20) / 20,
    afterMm: format.afterMm,
    heightMm: (prefixSizePt * format.lineHeight * 25.4) / 72 + format.afterMm,
  };
}

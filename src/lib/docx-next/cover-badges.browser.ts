import { coverTextPresentationForDocx } from "@/components/cover/presentation";
import { FONT_STACKS, lineText, type Block, type TemplateId } from "@/components/cover/types";
import type { CoverTextMetrics } from "@/components/cover/text-metrics";
import { coverHeaderRails } from "./cover-header-rails";

/** Add font advances, never DOM geometry. Fresh packet is owned by the export boundary. */
export function captureCoverBadgeAdvances(
  blocks: Block[],
  template: TemplateId,
  colors: Record<string, string>,
  metrics: CoverTextMetrics,
) {
  const canvas = document.createElement("canvas").getContext("2d");
  if (!canvas) throw Error("Design DOCX Next: Schriftmessung ist nicht verfügbar.");
  canvas.fontKerning = "normal";
  for (const block of blocks) {
    if (block.kind !== "text" || !block.style.bg || block.style.hidden) continue;
    const measured = metrics.blocks[block.id];
    const style = coverTextPresentationForDocx(block, template, colors).style;
    const text = block.lines.map(lineText).join("\n");
    if (!text.trim()) continue;
    if (block.lines.length !== 1 || measured.lines !== 1 || style.italic)
      throw Error(
        "Design DOCX Next: Badges unterstützen im ersten Test genau eine Textzeile: " + block.id,
      );
    canvas.font = `${style.weight} ${(measured.sizePt * 96) / 72}px ${FONT_STACKS[style.font]}`;
    const shown = style.uppercase ? text.toUpperCase() : text;
    const advance =
      (canvas.measureText(shown).width * 25.4) / 96 +
      (shown.length * style.tracking * measured.sizePt * 25.4) / 72;
    if (!Number.isFinite(advance) || advance <= 0 || advance + 2 * style.padX > style.w)
      throw Error(
        "Design DOCX Next: Badge-Text überschreitet die gespeicherte Breite: " + block.id,
      );
    measured.badgeAdvanceMm = advance;
  }
}

/** Prove each legacy opposing header line fits outside the shared center gutter. */
export function captureCoverHeaderRailAdvances(
  blocks: Block[],
  template: TemplateId,
  metrics: CoverTextMetrics,
) {
  const rails = coverHeaderRails(template, blocks);
  if (!rails.length) return;
  const canvas = document.createElement("canvas").getContext("2d");
  if (!canvas) throw Error("DOCX Next: Schriftmessung ist nicht verfügbar.");
  canvas.fontKerning = "normal";
  for (const rail of rails) {
    const block = blocks.find((item) => item.id === rail.id)!;
    const { style } = block;
    const measured = metrics.blocks[rail.id];
    const sizePt = Math.round(measured.sizePt * 2) / 2;
    const trackingPt = Math.round(style.tracking * measured.sizePt * 20) / 20;
    const plain = lineText(block.lines[0]);
    const text = style.uppercase ? plain.toUpperCase() : plain;
    canvas.font = `${style.italic ? "italic " : ""}${style.weight} ${(sizePt * 96) / 72}px ${FONT_STACKS[style.font]}`;
    measured.headerRailAdvanceMm =
      (canvas.measureText(text).width * 25.4) / 96 + (text.length * trackingPt * 25.4) / 72;
  }
}

/** Native editable text can approximate opacity only on a proven uniform backdrop. */
export function captureUnwrappedCoverInkWidths(
  blocks: Block[], metrics: CoverTextMetrics, glyphField?: string,
) {
  const canvas = document.createElement("canvas").getContext("2d");
  if (!canvas) throw Error("DOCX Next: Schriftmessung ist nicht verfügbar.");
  canvas.fontKerning = "normal";
  for (const block of blocks) {
    const measured = metrics.blocks[block.id];
    const s = block.style;
    if (
      block.kind !== "text" ||
      s.hidden ||
      s.bg ||
      s.opacity >= 1 ||
      !measured?.lines ||
      measured.lines !== block.lines.length ||
      block.lines.some((line) => typeof line !== "string" || /[\r\n]/.test(line))
    )
      continue;
    const pt = Math.round(measured.sizePt * 2) / 2;
    const trackingPt = Math.round(s.tracking * measured.sizePt * 20) / 20;
    canvas.font =
      (s.italic ? "italic " : "") +
      (s.weight >= 600 ? 700 : 400) +
      " " +
      (pt * 96) / 72 +
      "px " +
      FONT_STACKS[s.font];
    const width = Math.max(
      ...block.lines.map((line) => {
        const plain = lineText(line);
        const text = s.uppercase ? plain.toUpperCase() : plain;
        const m = canvas.measureText(text);
        return (
          (Math.max(m.width, m.actualBoundingBoxLeft + m.actualBoundingBoxRight) * 25.4) / 96 +
          (text.length * Math.max(0, trackingPt) * 25.4) / 72
        );
      }),
    );
    if (Number.isFinite(width) && width > 0 && width < s.w - 2)
      measured.unwrappedInkWidthMm = width;
    if (block.id === glyphField && measured.unwrappedInkWidthMm !== undefined && block.lines.length === 1) {
      const input = lineText(block.lines[0]);
      const graphemes = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(input)];
      if (graphemes.length > 120) continue;
      let prefix = "";
      const mm = 25.4 / 96, trackingMm = trackingPt * 25.4 / 72;
      const spans = graphemes.map(({ segment }, i) => {
        const displayed = s.uppercase ? segment.toUpperCase() : segment;
        const x = canvas.measureText(prefix).width * mm + i * trackingMm;
        const box = canvas.measureText(displayed);
        prefix += displayed;
        return { text: segment, leftMm: x - box.actualBoundingBoxLeft * mm,
          rightMm: x + box.actualBoundingBoxRight * mm };
      });
      measured.unwrappedGlyphs = {
        advanceMm: canvas.measureText(prefix).width * mm + spans.length * trackingMm,
        spans,
      };
    }
  }
}

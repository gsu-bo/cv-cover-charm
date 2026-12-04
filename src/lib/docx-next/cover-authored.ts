import { coverInlinePrefixMetrics } from "./cover-inline-wrap";
import { classifyCoverTriangleBackdrop } from "./cover-triangle-backdrop";
import { TEMPLATES, lineText, type Block } from "@/components/cover/types";
import {
  normalizedCoverLabels,
  coverTextPresentationForDocx,
} from "@/components/cover/presentation";
import { resolveCoverAnchors } from "@/components/cover/anchors";
import { hasUserStyle } from "@/components/cover/user-style-precedence";
import { dossierNameScale } from "@/lib/dossier-theme";
import type { DossierCoverSource } from "./source";
import type { DocBlock, DocumentPart } from "./model";
import { textElement, shapeElement } from "./elements";
import { nativeTextHeightMm } from "./layouts";
import { coverHeaderRails } from "./cover-header-rails";
import { nextTemplate, registeredAppCoverProfile } from "./templates";
import { compositeTextColor } from "./colors";
import { coverSplitTextRuns } from "./cover-split-text";
import { resolveTemplateGradientStops, templateLinearVeilStops } from "./template-motifs";
import { boundedCoverGradientInkPaper } from "./cover-gradient-backdrop";
import { coverTextMetricsKey, type CoverTextMetrics } from "@/components/cover/text-metrics";

type Context = Parameters<typeof textElement>[2];
/** Cover-level capability; product eligibility is checked independently. */
export function usesAuthoredTemplateValues(template: string): boolean {
  return TEMPLATES.some(
    (item) =>
      item.id === template &&
      (item.authoredCoverPresentation === "template-values" ||
        item.authoredCoverPresentation === "template-values-with-css-roles"),
  );
}

function authoredTextTransform(block: Block, template: DossierCoverSource["template"]) {
  if (block.kind !== "text") return;
  const transform = registeredAppCoverProfile(template)?.textTransforms?.[block.id];
  if (transform?.onlyDefaultGeometry &&
      (["x", "w", "align"] as const).some((key) => hasUserStyle(block, key)))
    return;
  return transform;
}

/** Compare the same effective cover roles before and after rounding to Word's font sizes. */
export function authoredCoverMeasurementBlocks(blocks: Block[], cover: DossierCoverSource) {
  const profile = registeredAppCoverProfile(cover.template);
  if (!profile?.measureCssRoles) return blocks;
  return blocks.map((block) => {
    const style = coverTextPresentationForDocx(block, cover.template, cover.colors).style;
    const transform = authoredTextTransform(block, cover.template);
    return { ...block, style: transform?.widthMm !== undefined ? { ...style, w: transform.widthMm } : style };
  });
}

/** Resolve the same relationships as preview while retaining native frame dimensions. */
export function resolveNativeCoverPositions(
  blocks: Block[],
  fontScale: number,
  metrics: Map<string, { size: number; height: number }>,
  anchorFlow?: CoverTextMetrics["anchorFlow"],
) {
  if (!anchorFlow) return resolveCoverAnchors(blocks, metrics);
  if (anchorFlow.sourceKey !== coverTextMetricsKey(blocks, fontScale) ||
      Object.keys(anchorFlow.heightsMm).length !== blocks.length)
    throw Error("DOCX Next stale cover anchor flow");
  const flow = new Map(metrics);
  for (const { id } of blocks) {
    const height = anchorFlow.heightsMm[id];
    if (!Object.hasOwn(anchorFlow.heightsMm, id) || !Number.isFinite(height) || height < 0 || height > 297)
      throw Error("DOCX Next invalid cover anchor height: " + id);
    flow.set(id, { ...metrics.get(id)!, height });
  }
  const positions = resolveCoverAnchors(blocks, flow);
  return Object.fromEntries(blocks.map(({ id }) => [
    id, { ...metrics.get(id)!, y: positions[id].y },
  ]));
}

/** Guarded fixed-page composition using existing native paragraphs, images and paint.
 * Conservative native reservations are NOT browser or Word font-metric acceptance.
 */
export function composeAuthoredCover(
  cover: DossierCoverSource,
  page: DocumentPart["page"],
  context: Context,
  fontMetrics?: CoverTextMetrics,
  hiddenDecorationIds: readonly string[] = [],
  badgeComposition?: "native-shape",
  graphicFamilyQa = false,
): DocBlock[] {
  if (
    !TEMPLATES.find((t) => t.id === cover.template)?.authoredCoverPresentation &&
    !graphicFamilyQa
  )
    throw Error("DOCX Next authored cover presentation is not declared for this template");
  const authoredProfile = registeredAppCoverProfile(cover.template);
  if ((authoredProfile?.inlineTitle || authoredProfile?.gradientTextBackdrop) && !graphicFamilyQa && !fontMetrics)
    throw Error("DOCX Next authored cover requires fresh font metrics");
  if (cover.template === "modern" && cover.customFieldIds?.length)
    throw Error("DOCX Next Modern prototype does not yet accept custom cover elements");
  const blocks = normalizedCoverLabels(cover.blocks, cover.data.labelKontakt);
  const measuredBlocks = graphicFamilyQa ? blocks : authoredCoverMeasurementBlocks(blocks, cover);
  const titlePrefix = (block: Block, sizePt: number) =>
    !graphicFamilyQa && authoredProfile?.inlineTitlePrefix && block.id === "beruf" &&
      block.lines.length === 2 && block.lines.some((line) => typeof line !== "string")
      ? coverInlinePrefixMetrics(sizePt, authoredProfile.inlineTitlePrefix)
      : undefined;
  const measuredHeightMm = (block: Block, lines: number, sizePt: number, lineHeight: number) => {
    const prefix = titlePrefix(block, sizePt);
    if (prefix && lines !== 2) throw Error("DOCX Next separate title prefix requires two measured lines.");
    return ((lines - (prefix ? 1 : 0)) * sizePt * lineHeight * 25.4) / 72 + (prefix?.heightMm ?? 0);
  };

  if (
    fontMetrics &&
    (fontMetrics.version !== 1 ||
      typeof fontMetrics.profile !== "string" ||
      !fontMetrics.profile.trim() ||
      !fontMetrics.blocks ||
      fontMetrics.sourceKey !== coverTextMetricsKey(measuredBlocks, cover.fontScale))
  )
    throw Error("DOCX Next stale or invalid cover font metrics");
  const aliases: Record<string, string> = { name: "fullName", beruf: "profession", foto: "photo" };
  const key = (b: Block) => "cover." + (aliases[b.id] ?? b.id);
  // The packet measures authored cover blocks, not later generic field overrides.
  // Color/underline do not change advances. Font, emphasis, case and spacing can.
  const assertMeasuredTypography = (id: string) => {
    if (!fontMetrics) return;
    const keys = (["font", "sizePt", "bold", "italic", "allCaps", "trackingPt"] as const).filter(
      (key) => context.fieldStyles?.[id]?.[key] !== undefined,
    );
    if (keys.length)
      throw Error(
        `DOCX Next cover font metrics exclude field typography overrides: ${id} (${keys.join(", ")}). Apply the edit to the authored cover block and recapture metrics.`,
      );
  };
  const backdropIndex = graphicFamilyQa
    ? undefined
    : registeredAppCoverProfile(cover.template)?.solidTextBackdropMotif;
  const solidBackdrop =
    backdropIndex === undefined ? undefined : nextTemplate(cover.template).cover.motifs?.[backdropIndex];
  if (
    backdropIndex !== undefined &&
    (!solidBackdrop ||
      solidBackdrop.shape !== "rect" ||
      !solidBackdrop.heightMm ||
      !solidBackdrop.fillSlot ||
      solidBackdrop.stroke ||
      solidBackdrop.cornerRadiiMm ||
      solidBackdrop.endSlot ||
      solidBackdrop.radialFade ||
      solidBackdrop.gradientStops ||
      solidBackdrop.gradientTint ||
      (solidBackdrop.opacity ?? 1) !== 1)
  )
    throw Error("DOCX Next translucent text requires an opaque rectangular artwork backdrop");
  const metrics = new Map<string, { size: number; height: number }>();
  for (const b of measuredBlocks) {
    let size =
      b.style.size *
      cover.fontScale *
      (b.id === "name" ? dossierNameScale(b.lines.map(lineText).join("\n")) : 1);
    const measured = b.kind === "text" ? fontMetrics?.blocks[b.id] : undefined;
    if (fontMetrics && b.kind === "text") {
      if (
        !measured ||
        !Number.isFinite(measured.sizePt) ||
        measured.sizePt <= 0 ||
        measured.sizePt > size + 0.1 ||
        measured.sizePt < size * 0.55 - 0.1 ||
        !Number.isInteger(measured.lines) ||
        measured.lines < (b.lines.length ? 1 : 0) ||
        (!b.lines.length && measured.lines !== 0)
      )
        throw Error("DOCX Next invalid cover font measurement: " + b.id);
      if (b.style.maxLines && measured.lines > b.style.maxLines)
        throw Error("DOCX Next measured cover exceeds line budget: " + b.id);
      size = measured.sizePt;
    } else if (b.kind === "text" && b.style.maxLines) {
      const linesAt = (pt: number) =>
        b.lines.reduce(
          (n, line) =>
            n +
            Math.max(
              1,
              Math.ceil(
                lineText(line).length / Math.max(1, b.style.w / (((pt * 25.4) / 72) * 0.6)),
              ),
            ),
          0,
        );
      if (linesAt(size) > b.style.maxLines) {
        let lo = size * 0.55,
          hi = size;
        if (linesAt(lo) > b.style.maxLines)
          throw Error("DOCX Next authored cover text exceeds line budget: " + b.id);
        for (let i = 0; i < 12; i++) {
          const mid = (lo + hi) / 2;
          if (linesAt(mid) <= b.style.maxLines) lo = mid;
          else hi = mid;
        }
        size = Math.floor(lo * 10) / 10;
      }
    }
    const paragraphs = textElement(
      { ...b, style: { ...b.style, size } },
      key(b),
      { ...context, fontScale: 1 },
      { beforeMm: 0, afterMm: 0 },
    );
    metrics.set(b.id, {
      size,
      height:
        b.kind === "shape" || b.kind === "photo" || b.kind === "image"
          ? b.style.w * (b.style.ratio ?? 1)
          : b.lines.length
            ? measured
              ? measuredHeightMm(b, measured.lines, size, b.style.lineHeight) +
                (b.style.bg ? b.style.padY * 2 : 0)
              : nativeTextHeightMm(paragraphs, b.style.w)
            : 0,
    });
  }
  const positions = resolveNativeCoverPositions(
    blocks, cover.fontScale, metrics,
    !graphicFamilyQa && authoredProfile?.previewAnchorFlow ? fontMetrics?.anchorFlow : undefined,
  );
  const rails = graphicFamilyQa ? [] : coverHeaderRails(cover.template, blocks);
  const result: DocBlock[] = [],
    occupied: { id: string; x: number; y: number; w: number; h: number }[] = [];
  const check = (id: string, x: number, y: number, w: number, h: number) => {
    if (
      ![x, y, w, h].every(Number.isFinite) ||
      x < 0 ||
      y < 0 ||
      w <= 0 ||
      h <= 0 ||
      x + w > page.widthMm ||
      y + h > page.heightMm
    )
      throw Error("DOCX Next authored cover exceeds A4 bounds: " + id);
    for (const o of occupied)
      if (
        !graphicFamilyQa &&
        Math.min(x + w, o.x + o.w) - Math.max(x, o.x) > 0.2 &&
        Math.min(y + h, o.y + o.h) - Math.max(y, o.y) > 0.2
      )
        throw Error("DOCX Next authored cover overlaps: " + id + " / " + o.id);
    occupied.push({ id, x, y, w, h });
  };
  for (const b of blocks) {
    if (b.style.hidden || (b.kind === "text" && !b.lines.some((line) => lineText(line).trim())))
      continue;
    if (["empfaenger", "anTitel"].includes(b.id) && cover.data.showBetriebOnCover === false)
      continue;
    if (["beilagen", "beilagenTitel"].includes(b.id) && cover.data.showBeilagenOnCover === false)
      continue;
    const id = key(b);
    const offset = graphicFamilyQa ? undefined : authoredTextTransform(b, cover.template);
    const s = offset ? { ...b.style, x: b.style.x + offset.xMm, w: offset.widthMm ?? b.style.w } : b.style;
    const position = positions[b.id];
    const pos = offset ? { ...position, y: position.y + offset.yMm } : position;
    if (b.kind === "shape") {
      if (hiddenDecorationIds.includes(b.id)) {
        if (hasUserStyle(b, "hidden"))
          throw Error("DOCX Next CSS-hidden decoration override needs separate acceptance: " + id);
        continue;
      }
      // ShapeElement renders both square circles and non-square capsules using
      // CSS border radius. Shared native paint uses that identical contour.
      // Web uses the resolved anchor, not the stored top; leave the source immutable.
      result.push(shapeElement({ ...b, style: { ...s, y: pos.y } }, id, context));
      continue;
    }
    if (b.kind === "photo" || b.kind === "image") {
      // The shared picture geometry now preserves fully rounded portrait
      // capsules; explicit user radius, crop and aspect ratio remain authoritative.
      const source = b.kind === "photo" ? cover.data.foto : b.src;
      const transform =
        b.kind === "photo" && !graphicFamilyQa
          ? registeredAppCoverProfile(cover.template)?.photoTransform
          : undefined;
      const x = s.x + (transform?.xMm ?? 0);
      const y = pos.y + (transform?.yMm ?? 0);
      const width = s.w * (transform?.scale ?? 1);
      const h = width * (s.ratio ?? 1);
      if (
        graphicFamilyQa &&
        b.kind === "photo" &&
        source &&
        (s.follows ||
          s.above ||
          s.anchorBottom ||
          ![s.x, s.y, s.w, h].every(Number.isFinite) ||
          Math.min(s.x, s.y, s.w, h) < 0 ||
          s.x + s.w > page.widthMm ||
          s.y + h > page.heightMm)
      )
        throw Error("DOCX Next saved photo requires safe absolute page coordinates");
      check(id, x, y, width, h);
      if (width > page.widthMm - page.margins.left - page.margins.right)
        throw Error("DOCX Next authored cover picture exceeds native content width: " + id);
      if (source) {
        const border = (s.borderWidth ?? (b.kind === "photo" ? 0.3 : 0)) * (transform?.scale ?? 1);
        if (border > 0) {
          const inset = ((3 * 25.4) / 96) * (transform?.scale ?? 1) + border / 2;
          if (
            x - inset < 0 ||
            y - inset < 0 ||
            x + width + inset > page.widthMm ||
            y + h + inset > page.heightMm
          )
            throw Error("DOCX Next authored cover photo mat exceeds A4: " + id);
          result.push({
            kind: "decorative-shape",
            id: id + ".mat",
            semanticText: false,
            shape: s.radius && s.radius >= 999 ? "circle" : "rect",
            xMm: x - inset,
            yMm: y - inset,
            widthMm: width + 2 * inset,
            heightMm: h + 2 * inset,
            radiusMm: s.radius && s.radius < 999 ? s.radius + inset : 0,
            opacity: 1,
            fill: { color: context.paper ?? "FFFFFF" },
            stroke: {
              color: context.color(
                cover.colors[s.borderColor ?? s.color] ?? s.borderColor ?? s.color,
                context.ink,
              ),
              widthMm: border,
            },
          });
        }
        result.push({
          kind: "image",
          id,
          source,
          alt: b.label,
          widthMm: width,
          maxHeightMm: h,
          placement: "free",
          coordinateOrigin: "page",
          ...(graphicFamilyQa ? { wrapMode: "none" as const } : {}),
          xMm: x,
          yMm: y,
          gapMm: 0,
          opacity: s.opacity,
          frame: {
            heightRatio: s.ratio ?? 1,
            radiusMm: s.radius ?? 0,
            zoom: s.imgZoom ?? 1,
            xPct: s.imgX ?? 50,
            yPct: s.imgY ?? 50,
            borderWidthMm: 0,
            borderColor: context.ink,
          },
        });
      } else if (b.kind === "photo") {
        if (s.opacity !== 1)
          throw Error(
            "DOCX Next authored cover placeholder opacity needs separate acceptance: " + id,
          );
        const initials = [cover.data.vorname, cover.data.nachname]
          .map((v) => v?.[0])
          .filter(Boolean)
          .join("")
          .toUpperCase();
        if (!initials) continue;
        assertMeasuredTypography(id + ".initials");
        const placeholderFill = s.fill ?? (!graphicFamilyQa
          ? registeredAppCoverProfile(cover.template)?.photoPlaceholderFillSlot : undefined);
        result.push({
          kind: "decorative-shape",
          id: id + ".placeholder-paint",
          semanticText: false,
          shape: s.radius && s.radius >= 999 ? "circle" : "rect",
          xMm: x,
          yMm: y,
          widthMm: width,
          heightMm: h,
          radiusMm: s.radius && s.radius < 999 ? s.radius : 0,
          opacity: 1,
          fill: placeholderFill
            ? { color: context.color(cover.colors[placeholderFill] ?? placeholderFill, context.paper ?? "FFFFFF") }
            : undefined,
          stroke: {
            color: context.color(cover.colors[s.color] ?? s.color, context.ink),
            widthMm: 25.4 / 96,
          },
        });
        const pt = Math.max(14, s.w * 0.42) * (transform?.scale ?? 1) * cover.fontScale;
        const paragraphs = textElement(
          {
            ...b,
            kind: "text",
            lines: [initials],
            style: {
              ...s,
              size: pt,
              align: "center",
              lineHeight: 1.2,
              tracking: 0,
              weight: s.weight >= 600 ? s.weight : 400,
            },
          },
          id + ".initials",
          { ...context, fontScale: 1 },
          { beforeMm: 0, afterMm: 0, keepNext: false, keepLines: true },
        );
        result.push({
          kind: "paragraph-frame",
          id: id + ".initials.frame",
          xMm: x,
          yMm: graphicFamilyQa
            ? y + h / 2 - ((pt * 25.4) / 72) * 0.58
            : y + (h - ((pt * 25.4) / 72) * 1.2) / 2,
          widthMm: width,
          ...(graphicFamilyQa ? { wrapMode: "none" as const } : {}),
          paragraphs,
        });
      } else throw Error("DOCX Next authored cover image has no source: " + id);
      continue;
    }
    if (b.src || (s.borderWidth ?? 0) > 0 || (s.h ?? 0) > 0 || s.list !== "none")
      throw Error("DOCX Next authored cover text box paint/list needs separate acceptance: " + id);
    assertMeasuredTypography(id);
    const visual = coverTextPresentationForDocx(b, cover.template, cover.colors);
    const measured = fontMetrics?.blocks[b.id];
    const rail = rails.find((item) => item.id === b.id);
    if (rail) {
      const advance = measured?.headerRailAdvanceMm;
      if (
        measured?.lines !== 1 ||
        advance === undefined ||
        !Number.isFinite(advance) ||
        advance <= 0 ||
        advance > rail.width - 2
      )
        throw Error("DOCX Next: Kopfzeilentext passt nicht in die Kopfspalte: " + id);
    }
    const alignment = visual.style.align;
    const alpha = visual.style.opacity * visual.paintOpacity;
    const gradientBacked = !graphicFamilyQa && !!registeredAppCoverProfile(cover.template)?.gradientTextBackdrop;
    let textPaper = context.paper;
    const planeSlot = graphicFamilyQa ? undefined : authoredProfile?.authoredTextPlanes?.[b.id];
    if (planeSlot) {
      const planeHeight = ((measured?.lines ?? 0) * pos.size * visual.style.lineHeight * 25.4) / 72;
      if (s.bg || !Number.isFinite(planeHeight) || planeHeight <= 0 ||
          s.x < 0 || pos.y < 0 || s.x + s.w > page.widthMm || pos.y + planeHeight > page.heightMm)
        throw Error("DOCX Next: Die Textfläche ist nicht vollständig vermessen: " + id);
      const fill = context.color(cover.colors[planeSlot], textPaper ?? "FFFFFF");
      textPaper = fill;
      // The frame and semantic text are still independently owned by the editor.
      result.push({
        kind: "decorative-shape", id: id + ".text-plane", semanticText: false, shape: "rect",
        xMm: s.x, yMm: pos.y, widthMm: s.w, heightMm: planeHeight, radiusMm: 0,
        opacity: 1, fill: { color: fill }, stroke: { color: "000000", widthMm: 0 },
      });
    }

    let splitBackdrop: { edgeMm: number; left: string; right: string } | undefined;
    if (alpha < 1 && !graphicFamilyQa) {
      // Use a conservative ink envelope only for measured nonwrapping text.
      // Leave extra room for native Word font rounding and glyph overhang.
      const ink =
        measured?.unwrappedInkWidthMm ?? (rail ? measured!.headerRailAdvanceMm : undefined);
      const art = registeredAppCoverProfile(cover.template);
      const gradient = art?.gradientTextBackdrop;
      const badgeInk = gradient && s.bg && measured?.badgeAdvanceMm
        ? measured.badgeAdvanceMm + 2 * s.padX + 2
        : undefined;
      const advance = badgeInk ?? (ink !== undefined && Number.isFinite(ink) && ink > 0
        ? Math.min(s.w, ink + 3) : s.w);
      const textLeft =
        s.x +
        (alignment === "right" ? s.w - advance : alignment === "center" ? (s.w - advance) / 2 : 0);
      const textRight = textLeft + advance;
      const height =
        measuredHeightMm(b, measured?.lines ?? 1, pos.size, visual.style.lineHeight) +
        (s.bg ? s.padY * 2 : 0);
      const tone = registeredAppCoverProfile(cover.template)?.tonedTextBackdrop;
      if (tone?.fields.includes(b.id)) {
        if (
          measured?.lines !== 1 ||
          !Number.isFinite(ink) ||
          textLeft - 1 < tone.xMm ||
          textRight + 1 > tone.endXMm ||
          pos.y < 0 ||
          pos.y + height > tone.endYMm
        )
          throw Error("DOCX Next translucent header text no longer fits its stationery region: " + id);
        const paper = textPaper ?? "FFFFFF";
        const tinted = compositeTextColor(
          "FFFFFF",
          context.color(cover.colors[tone.slot], paper),
          tone.whiteTint,
        );
        textPaper = compositeTextColor(tinted, context.color(cover.colors[tone.behindSlot], paper), tone.opacity);
      }
      if (solidBackdrop) {
        const x = solidBackdrop.xFraction * page.widthMm;
        const right = x + solidBackdrop.widthFraction * page.widthMm;
        const y = solidBackdrop.topMm;
        const bottom = y + solidBackdrop.heightMm!;
        if (textRight > x && textLeft < right && pos.y + height > y && pos.y < bottom) {
          if (textLeft < x || textRight > right || pos.y < y || pos.y + height > bottom)
            throw Error("DOCX Next translucent text intersects an artwork boundary: " + id);
          textPaper = context.color(cover.colors[solidBackdrop.fillSlot!], textPaper ?? "FFFFFF");
        }
      }
      const triangleBackdrop = new Map<string, "inside" | "outside" | "crossing">();
      const overlaps = blocks.filter((other) => {
        if (
          other.kind !== "shape" ||
          other.style.hidden ||
          (hiddenDecorationIds.includes(other.id) && !hasUserStyle(other, "hidden"))
        )
          return false;
        const o = other.style;
        const h =
          other.shape === "line" ? Math.max(o.strokeWidth ?? 0.8, 0.2) : o.w * (o.ratio ?? 1);
        if (other.shape === "path" && art?.authoredSolidTriangleIds?.includes(other.id) &&
            (o.strokeWidth ?? 0.8) === 0 && !o.gradFrom && o.fill && !o.bgRadius && o.opacity > 0) {
          const classification = classifyCoverTriangleBackdrop(
            other.path ?? "", { x: o.x, y: positions[other.id].y, width: o.w, height: h },
            { left: textLeft - 1, right: textRight + 1, top: pos.y - 1, bottom: pos.y + height + 1 },
          );
          if (classification) {
            triangleBackdrop.set(other.id, classification);
            return classification !== "outside";
          }
        }
        return (
          o.opacity > 0 &&
          Math.min(textRight, o.x + o.w) > Math.max(textLeft, o.x) &&
          Math.min(pos.y + height, positions[other.id].y + h) >
            Math.max(pos.y, positions[other.id].y)
        );
      });
      const split = art?.splitTextBackdrop;
      if (split?.field === b.id) {
        if (
          !measured?.unwrappedGlyphs || measured.lines !== 1 || s.bg || overlaps.length ||
          b.lines.length !== 1 || typeof b.lines[0] !== "string" ||
          !["left", "center", "right"].includes(alignment) ||
          s.x < 0 || s.x + s.w > page.widthMm || pos.y < split.topMm ||
          pos.y + height > split.bottomMm || split.topMm >= split.bottomMm
        )
          throw Error("DOCX Next: Die Datumszeile verlässt das geprüfte zweifarbige Titelband: " + id);
        const t = (pos.y + height / 2 - split.topMm) / (split.bottomMm - split.topMm);
        const paper = textPaper ?? "FFFFFF";
        splitBackdrop = {
          edgeMm: split.edgeAtTopMm + (split.edgeAtBottomMm - split.edgeAtTopMm) * t,
          left: context.color(cover.colors[split.leftSlot], paper),
          right: context.color(cover.colors[split.rightSlot], paper),
        };
      }
      const reading = art?.readingBackdrop;
      if (reading?.fields.includes(b.id)) {
        const { leftMm, rightMm, topMm, bottomMm } = reading.bounds;
        if (!measured?.lines || textLeft - 1 < leftMm || textRight + 1 > rightMm ||
          pos.y < topMm || pos.y + height > bottomMm || overlaps.length)
          throw Error("DOCX Next: Faded title-page copy leaves its measured reading surface: " + id);
        const paper = textPaper ?? "FFFFFF";
        textPaper = compositeTextColor(context.color(cover.colors[reading.slot], paper), paper, reading.opacity);
      }
      if (gradient?.boundedMasthead && art) {
        const motifs = art.structuralMotifs ?? [];
        const [masthead, ...overlays] = motifs;
        if (!masthead || masthead.shape !== "rect" || !masthead.heightMm ||
          masthead.topMm !== 0 || masthead.xFraction !== 0 || masthead.widthFraction !== 1 ||
          !masthead.fillSlot || (!masthead.endSlot && !masthead.linearVeil) || masthead.angleDeg === undefined ||
          masthead.stroke || masthead.gradientStops || masthead.radialFade || (masthead.opacity ?? 1) !== 1 || overlaps.length)
          throw Error("DOCX Next: Das Titelband kann nicht sicher vermessen werden: " + id);
        const bottom = pos.y + height, cap = masthead.heightMm;
        const layerPaper = textPaper ?? "FFFFFF";
        const layers = overlays.flatMap((overlay) => {
          const x = overlay.xFraction * page.widthMm, width = overlay.widthFraction * page.widthMm;
          const y = overlay.topMm, h = overlay.heightMm;
          const clip = overlay.clipFrame;
          if (clip && h && pos.y < cap) {
            if (overlay.shape !== "circle" || !overlay.fillSlot || Math.abs(width - h) > 0.001 ||
              overlay.endSlot || overlay.gradientStops || overlay.radialFade || overlay.stroke ||
              clip.xMm !== 0 || clip.yMm !== 0 ||
              clip.widthMm !== page.widthMm || clip.heightMm !== cap ||
              !clip.cornerRadiiMm || clip.cornerRadiiMm.some((v,i) => v !== (masthead.cornerRadiiMm?.[i] ?? 0)))
              throw Error("DOCX Next: Ungeprüfte geclipte Fläche hinter Titelblatttext: " + id);
            return [{ x, y, width, height: h, opacity: overlay.opacity ?? 1,
              fill: context.color(cover.colors[overlay.fillSlot], layerPaper) }];
          }
          if (clip || !h || textLeft >= x + width || textRight <= x || pos.y >= y + h || bottom <= y) return [];
          const radii = overlay.cornerRadiiMm ?? [0, 0, 0, 0];
          if (overlay.shape !== "rect" || !overlay.fillSlot || overlay.endSlot || overlay.stroke || overlay.gradientStops || overlay.radialFade ||
            radii.some((radius) => radius !== radii[0]) || y + h > cap)
            throw Error("DOCX Next: Titelblatttext schneidet ein nicht geprüftes Motiv: " + id);
          return [{
            x, y, width, height: h, roundedRectRadius: radii[0], opacity: overlay.opacity ?? 1,
            fill: context.color(cover.colors[overlay.fillSlot], layerPaper),
          }];
        });
        if (pos.y < cap) {
          const corner = Math.max(0, ...(masthead.cornerRadiiMm ?? []));
          if (pos.y < 0 || bottom > cap || measured?.lines !== 1 || !Number.isFinite(ink) ||
            (bottom > cap - corner && textRight > page.widthMm - corner))
            throw Error("DOCX Next: Transparenter Text schneidet die Kante des Titelbands: " + id);
          const local = boundedCoverGradientInkPaper({
            width: page.widthMm, height: cap, angle: masthead.angleDeg,
            start: context.color(cover.colors[masthead.fillSlot], layerPaper),
            end: context.color(cover.colors[masthead.endSlot ?? masthead.fillSlot], layerPaper),
            ...(masthead.linearVeil ? {
              stops: templateLinearVeilStops(masthead.linearVeil,
                context.color(cover.colors[masthead.fillSlot!], layerPaper)),
            } : {}),
          }, { left: textLeft, right: textRight, top: pos.y, bottom }, layers, alpha, true);
          if (!local)
            throw Error("DOCX Next: Die Farbe hinter diesem Titelbandtext wechselt zu stark: " + id);
          textPaper = local;
        }
      } else if (gradient?.structuralCircles && art) {
        const [base, ...overlays] = art.structuralMotifs ?? [];
        const paper = textPaper ?? "FFFFFF";
        if (!base || base.shape !== "rect" || !base.fillSlot || !base.gradientStops ||
            base.angleDeg === undefined || base.topMm !== 0 || base.xFraction !== 0 ||
            base.widthFraction !== 1 || base.heightMm !== page.heightMm ||
            base.stroke || base.linearVeil || base.radialFade || base.clipFrame ||
            base.cornerRadiiMm?.some(Boolean) || (base.opacity ?? 1) !== 1 ||
            gradient.paperCardMotif !== undefined || overlaps.length || overlays.length > 2 ||
            !measured?.lines || textLeft < 0 || textRight > page.widthMm ||
            pos.y < 0 || pos.y + height > page.heightMm) {
          throw Error("DOCX Next: Transparenter Titelblatttext verlässt die geprüfte Verlaufsfläche: " + id);
        }
        const layers = overlays.map((overlay) => {
          const width = overlay.widthFraction * page.widthMm;
          const opacity = overlay.opacity ?? 1;
          if (overlay.shape !== "circle" || !overlay.fillColor || overlay.fillSlot ||
              !overlay.heightMm || Math.abs(width - overlay.heightMm) > 0.001 ||
              overlay.clipFrame || overlay.stroke || overlay.gradientStops || overlay.radialFade ||
              overlay.endSlot || !Number.isFinite(opacity) || opacity < 0 || opacity > 1) {
            throw Error("DOCX Next: Nicht geprüftes Lichtmotiv hinter Titelblatttext: " + id);
          }
          return { x: overlay.xFraction * page.widthMm, y: overlay.topMm, width,
            height: overlay.heightMm, fill: overlay.fillColor, opacity, blurMm: overlay.blurMm };
        });
        const stops = resolveTemplateGradientStops(base.gradientStops, cover.colors, paper);
        const background = boundedCoverGradientInkPaper({
          width: page.widthMm, height: page.heightMm, angle: base.angleDeg,
          start: stops[0].color, end: stops.at(-1)!.color, stops,
        }, { left: textLeft, right: textRight, top: pos.y, bottom: pos.y + height }, layers, alpha, true);
        if (!background) throw Error("DOCX Next: Zu starker Farbwechsel hinter Titelblatttext: " + id);
        textPaper = background;
      } else if (gradient && art) {
        const motif = art.structuralMotifs?.[0];
        const paperCard = gradient.paperCardMotif === undefined
          ? undefined : art.structuralMotifs?.[gradient.paperCardMotif];
        const card = paperCard && (() => {
          if (paperCard.shape !== "rect" || !paperCard.fillSlot || !paperCard.heightMm ||
            paperCard.endSlot || paperCard.gradientStops || paperCard.radialFade || paperCard.stroke ||
            (paperCard.opacity ?? 1) !== 1)
            throw Error("DOCX Next: Titelblattkarte hat keine geprüfte Vollfarbe.");
          const left = paperCard.xFraction * page.widthMm;
          const right = left + paperCard.widthFraction * page.widthMm;
          const top = paperCard.topMm;
          const bottom = top + paperCard.heightMm;
          const inset = Math.max(0, ...(paperCard.cornerRadiiMm ?? []));
          return { left, right, top, bottom, inset, color: paperCard.fillSlot };
        })();
        const onCard = card && textLeft < card.right && textRight > card.left &&
          pos.y < card.bottom && pos.y + height > card.top;
        if (onCard && card) {
          if (textLeft < card.left || textRight > card.right ||
            pos.y < card.top || pos.y + height > card.bottom ||
            ((pos.y < card.top + card.inset || pos.y + height > card.bottom - card.inset) &&
              (textLeft < card.left + card.inset || textRight > card.right - card.inset)) || overlaps.length)
            throw Error("DOCX Next: Transparenter Titelblatttext schneidet den Kartenrand: " + id);
          textPaper = context.color(cover.colors[card.color], textPaper ?? "FFFFFF");
        } else {
          if (
            !motif?.fillSlot || !motif.endSlot || motif.angleDeg === undefined ||
            motif.heightMm !== page.heightMm || motif.topMm !== 0 ||
            motif.xFraction !== 0 || motif.widthFraction !== 1 ||
            (art.structuralMotifs?.length ?? 0) !== (card ? 2 : 1) ||
            (gradient.paperCardMotif !== undefined && !card) ||
            !measured || measured.lines !== 1 || (s.bg && !badgeInk)
          ) throw Error("DOCX Next: Der transparente Titelblatttext ist nicht vollständig gemessen: " + id);
          const circles = overlaps.map((block) => {
            const shape = block.style;
            if (
              block.shape !== "circle" || !gradient.decorationIds.includes(block.id) ||
              !shape.fill || shape.gradFrom || (shape.strokeWidth ?? 0) > 0 || shape.w <= 0 ||
              (shape.ratio ?? 1) !== 1
            ) throw Error("DOCX Next: Dieser Titelblatttext liegt auf einem nicht geprüften Motiv: " + id);
            return {
              x: shape.x, y: positions[block.id].y, width: shape.w, height: shape.w,
              opacity: shape.opacity,
              fill: context.color(cover.colors[shape.fill] ?? shape.fill, textPaper ?? "FFFFFF"),
            };
          });
          const background = boundedCoverGradientInkPaper({
            width: page.widthMm, height: page.heightMm, angle: motif.angleDeg,
            start: context.color(cover.colors[motif.fillSlot], textPaper ?? "FFFFFF"),
            end: context.color(cover.colors[motif.endSlot], textPaper ?? "FFFFFF"),
          }, { left: textLeft, right: textRight, top: pos.y, bottom: pos.y + height }, circles, alpha);
          if (!background)
            throw Error("DOCX Next: Die Farbe hinter diesem Titelblatttext wechselt zu stark: " + id);
          textPaper = background;
        }
      } else if (overlaps.length) {
        const profile = registeredAppCoverProfile(cover.template);
        const allowsStack = profile?.stackedBackdrop === true;
        const coveredIds = profile?.filledBackdropIds ?? [
          "decor-top-field",
          "decor-large-circle",
          "decor-small-circle",
        ];
        const containedBox =
          profile?.boundedBackdropFields?.includes(b.id) &&
          !!measured?.lines &&
          overlaps.every((item) => item.shape === "rect" && coveredIds.includes(item.id));
        // For explicitly reviewed rectangular paint it is sufficient to prove
        // the entire measured frame fits. Circles and other fields still need
        // measured unwrapped ink; all normal boundary checks remain below.
        if ((!containedBox && measured?.unwrappedInkWidthMm === undefined) ||
            (!allowsStack && overlaps.length !== 1))
          throw Error(
            "DOCX Next translucent cover text over artwork needs separate acceptance: " + id,
          );
        for (const backdrop of overlaps) {
          const o = backdrop.style;
          const y0 = positions[backdrop.id].y;
          const h = o.w * (o.ratio ?? 1);
          const corners = [textLeft - 1, textRight + 1].flatMap((x) =>
            [pos.y - 1, pos.y + height + 1].map((y) => ({ x, y })),
          );
          const insideTriangle = triangleBackdrop.get(backdrop.id) === "inside";
          // An inset ellipse also fits within the real CSS rounded capsule.
          const insideSimpleShape = backdrop.shape === "circle"
            ? corners.every(({ x, y }) =>
                ((x - o.x - o.w / 2) / (o.w / 2)) ** 2 + ((y - y0 - h / 2) / (h / 2)) ** 2 <= 1)
            : allowsStack && backdrop.shape === "rect" && !o.radius &&
              corners.every(({ x, y }) => x >= o.x && x <= o.x + o.w && y >= y0 && y <= y0 + h);
          const wholeInkOnSamePaint = insideTriangle || insideSimpleShape;
          if (
            !wholeInkOnSamePaint ||
            !o.fill ||
            o.gradFrom ||
            (o.strokeWidth ?? 0) > 0 ||
            (allowsStack && !coveredIds.includes(backdrop.id))
          )
            throw Error(
              "DOCX Next translucent cover text over artwork needs separate acceptance: " + id,
            );
          textPaper = compositeTextColor(
            context.color(cover.colors[o.fill] ?? o.fill, textPaper ?? "FFFFFF"),
            textPaper ?? "FFFFFF",
            o.opacity,
          );
        }
      }
    }
    let badge: { x: number; width: number; height: number } | undefined;
    let badgeSurface: Extract<DocBlock, { kind: "paragraph-frame" }>["surface"];
    if (s.bg) {
      // QA-only fallback: no fresh browser advance supplied by the saved-state
      // fixture. This is a prototype approximation, NOT Word pixel acceptance.
      const advance =
        measured?.badgeAdvanceMm ??
        (graphicFamilyQa
          ? Math.max(
              1,
              Math.min(
                s.w - 2 * s.padX,
                lineText(b.lines[0] ?? "").length * ((pos.size * 25.4) / 72) * 0.53,
              ),
            )
          : undefined);
      if (
        b.lines.length !== 1 ||
        (measured?.lines ?? (graphicFamilyQa ? 1 : undefined)) !== 1 ||
        advance === undefined ||
        !Number.isFinite(advance) ||
        advance <= 0 ||
        ![s.padX, s.padY, s.bgRadius].every((v) => Number.isFinite(v) && v >= 0) ||
        advance + 2 * s.padX > s.w ||
        !["left", "center", "right"].includes(alignment)
      )
        throw Error(
          "DOCX Next badge requires fresh single-line metrics within its authored width: " + id,
        );
      const width = advance + 2 * s.padX;
      const badgeColor = visual.style.bg ?? s.bg;
      const badgePaper = (gradientBacked ? textPaper : context.paper) ?? "FFFFFF";
      badge = {
        x:
          s.x +
          (alignment === "center" ? (s.w - width) / 2 : alignment === "right" ? s.w - width : 0),
        width,
        height: (pos.size * visual.style.lineHeight * 25.4) / 72 + 2 * s.padY,
      };
      const flattenPaperBadge =
        cover.template === "modern" ||
        (!graphicFamilyQa && registeredAppCoverProfile(cover.template)?.bodyBadge);
      const paint: Extract<DocBlock, { kind: "decorative-shape" }> = {
        kind: "decorative-shape",
        id: id + ".badge-paint",
        semanticText: false,
        shape: "rect",
        xMm: badge.x,
        yMm: pos.y,
        widthMm: width,
        heightMm: badge.height,
        radiusMm:
          s.bgRadius >= 999 ? badge.height / 2 : Math.min(s.bgRadius, badge.height / 2, width / 2),
        // Alpha over artwork is rejected above and semantic/photo overlaps are
        // rejected by check(). Flatten the solid-paper composite once so Word
        // cannot blend this badge differently from editable accent text.
        opacity: flattenPaperBadge ? 1 : visual.style.opacity * visual.paintOpacity,
        fill: {
          color: flattenPaperBadge
            ? compositeTextColor(
                context.color(cover.colors[badgeColor] ?? badgeColor, badgePaper),
                badgePaper,
                visual.style.opacity * visual.paintOpacity,
              )
            : context.color(cover.colors[badgeColor] ?? badgeColor, badgePaper),
        },
        stroke: { color: "000000", widthMm: 0 },
      };
      if (badgeComposition === "native-shape") {
        if (paint.opacity !== 1)
          throw Error("DOCX Next native badge requires opaque solid-paper paint: " + id);
        badgeSurface = {
          heightMm: badge.height,
          radiusMm: paint.radiusMm,
          fillColor: paint.fill!.color,
          paddingXMm: s.padX,
          paddingYMm: s.padY,
        };
      } else result.push(paint);
    }
    const colorOverride = hasUserStyle(b, "color") || !!cover.colors.coverInk;
    const lines = b.lines.map((line) =>
      typeof line === "string"
        ? line
        : line.map((segment) => ({
            ...segment,
            ...(colorOverride ? { color: undefined } : {}),
            ...(hasUserStyle(b, "weight") ? { weight: undefined } : {}),
          })),
    );
    const makeParagraphs = (textLines: typeof lines, field: string) => textElement(
      {
        ...b,
        lines: textLines,
        style: {
          ...visual.style,
          size: pos.size,
          // CSS group opacity fades text and fill together against the page.
          opacity: badge || splitBackdrop ? 1 : visual.style.opacity * visual.paintOpacity,
        },
      },
      field,
      { ...context, fontScale: 1, paper: textPaper },
      { beforeMm: 0, afterMm: 0, keepNext: false, keepLines: true },
    );
    const prefix = titlePrefix(b, pos.size);
    const paragraphs = prefix
      ? [...makeParagraphs([lines[0]], id + ".prefix"), ...makeParagraphs([lines[1]], id)]
      : makeParagraphs(lines, id);
    if (splitBackdrop) {
      const [paragraph] = paragraphs;
      if (alignment === "justify" || paragraphs.length !== 1 || !paragraph || paragraph.runs.length !== 1)
        throw Error("DOCX Next: Eine editierbare Datumszeile wird benötigt: " + id);
      paragraph.runs = coverSplitTextRuns(paragraph.runs[0], measured!.unwrappedGlyphs!,
        s.x, s.w, alignment, splitBackdrop.edgeMm, splitBackdrop.left, splitBackdrop.right, alpha);
    }
    if (badge)
      for (const p of paragraphs)
        for (const run of p.runs)
          run.style.color = compositeTextColor(
            run.style.color,
            (gradientBacked ? textPaper : context.paper) ?? "FFFFFF",
            visual.style.opacity * visual.paintOpacity,
          );
    if (measured)
      for (const p of paragraphs) {
        if (p.runs.some((r) => r.style.sizePt !== pos.size))
          throw Error("DOCX Next cover metrics do not include field size override: " + id);
        p.minimumLineHeightPt = Math.max(...p.runs.map((r) => r.style.sizePt)) * p.lineHeight;
      }
    if (prefix) {
      if (!measured || paragraphs.length !== 2 || badge || splitBackdrop)
        throw Error("DOCX Next title prefix requires two independently measured native paragraphs.");
      const first = paragraphs[0];
      first.lineHeight = prefix.lineHeight;
      first.minimumLineHeightPt = prefix.sizePt * prefix.lineHeight;
      first.afterMm = prefix.afterMm;
      for (const run of first.runs) Object.assign(run.style, {
        sizePt: prefix.sizePt, trackingPt: prefix.trackingPt, allCaps: true,
      });
    }
    const height = measured
      ? measuredHeightMm(b, measured.lines, pos.size, visual.style.lineHeight)
      : nativeTextHeightMm(paragraphs, s.w);
    const x = badge?.x ?? rail?.x ?? s.x;
    const width = badge?.width ?? rail?.width ?? s.w;
    const boxHeight = badge?.height ?? height;
    const region = graphicFamilyQa ? undefined : registeredAppCoverProfile(cover.template)?.containedText?.[b.id];
    if (region && (
      x < region.leftMm || x + width > region.rightMm ||
      pos.y < region.topMm || pos.y + boxHeight > region.bottomMm
    ))
      throw Error("DOCX Next: Der helle Titel passt nicht vollständig auf seine farbige Fläche: " + id);
    check(id, x, pos.y, width, boxHeight);
    result.push({
      kind: "paragraph-frame",
      id: id + ".frame",
      xMm: badgeSurface ? badge!.x : (rail?.x ?? s.x) + (badge ? s.padX : 0),
      yMm: pos.y + (badge && !badgeSurface ? s.padY : 0),
      widthMm: badgeSurface ? badge!.width : (rail?.width ?? s.w) - (badge ? 2 * s.padX : 0),
      ...(graphicFamilyQa ? { wrapMode: "none" as const } : {}),
      paragraphs: badgeSurface ? paragraphs.map((p) => ({ ...p, align: "left" })) : paragraphs,
      ...(badgeSurface ? { surface: badgeSurface } : {}),
    });
  }
  return result;
}

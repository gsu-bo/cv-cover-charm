import type { DecorativeArtwork, DecorativeShape, DocumentPart } from "./model";
import type { DecorationPaint } from "./decoration";
import { twips } from "./xml";

/** Word page sizes use integer twips, while picture extents use EMU. The
 * returned Word PDF floors the exact-mm picture and rounds the paper upward.
 * Snap decorative coverage to the page grid plus one native unit. Never use
 * this for semantic pictures, text or body margins. */
export function nativePagePaintGeometry(page: DocumentPart["page"]) {
  return {
    xMm: 0,
    yMm: 0,
    widthMm: ((twips(page.widthMm) + 1) * 25.4) / 1440,
    heightMm: ((twips(page.heightMm) + 1) * 25.4) / 1440,
  };
}
/** Map a bounded piece of the same decorative canvas onto its native page grid.
 * The drawing keeps the piece's real extent; transparent page-sized hit areas
 * must never be used for body-owned bands. */
export function nativePagePaintFragmentGeometry(
  shape: DecorativeShape,
  page: DocumentPart["page"],
) {
  const bounds = decorationPageGeometry(shape, page),
    native = nativePagePaintGeometry(page);
  const scaleX = native.widthMm / page.widthMm,
    scaleY = native.heightMm / page.heightMm;
  return {
    xMm: bounds.xMm * scaleX,
    yMm: bounds.yMm * scaleY,
    widthMm: bounds.widthMm * scaleX,
    heightMm: bounds.heightMm * scaleY,
  };
}
export function artworkApplies(value: Pick<DecorativeArtwork, "repeat">, first: boolean): boolean {
  return value.repeat === undefined || value.repeat === (first ? "first" : "continuation");
}
/** Pure page intersection of paint; semantic pictures use independent native crop. */
export function decorationPageGeometry(shape: DecorativeShape, page: DocumentPart["page"]) {
  const xMm = Math.max(0, shape.xMm),
    yMm = Math.max(0, shape.yMm);
  const right = Math.min(page.widthMm, shape.xMm + shape.widthMm),
    bottom = Math.min(page.heightMm, shape.yMm + shape.heightMm);
  if (right <= xMm || bottom <= yMm)
    throw new Error(`DOCX Next decoration has no page intersection ${shape.id}`);
  if (
    !shape.clipToPage &&
    (xMm !== shape.xMm ||
      yMm !== shape.yMm ||
      right !== shape.xMm + shape.widthMm ||
      bottom !== shape.yMm + shape.heightMm)
  )
    throw new Error(`DOCX Next decoration outside page ${shape.id}`);
  const percent = (length: number, full: number) => Math.round((length / full) * 100000);
  return {
    xMm,
    yMm,
    widthMm: right - xMm,
    heightMm: bottom - yMm,
    crop: {
      left: percent(xMm - shape.xMm, shape.widthMm),
      top: percent(yMm - shape.yMm, shape.heightMm),
      right: percent(shape.xMm + shape.widthMm - right, shape.widthMm),
      bottom: percent(shape.yMm + shape.heightMm - bottom, shape.heightMm),
    },
  };
}
/** Distinct first-page paint may accompany identical editable chrome content. */
export function ensureFirstHeader(part: DocumentPart): void {
  if (part.firstHeader) return;
  part.firstHeader = part.header.map((p) => ({
    ...p,
    id: `${p.id}.first`,
    runs: p.runs.map((run) => ({
      ...run,
      id: `${run.id}.first`,
      ...(p.controlPlacement === "field-runs" && run.fieldId
        ? { fieldId: `${run.fieldId}.first` }
        : {}),
    })),
  }));
}

/** Native importers must see anchors in the same order as their declared paint layers. */
export function orderedPagePaint(
  part: DocumentPart,
  first: boolean,
): (DecorativeArtwork | DecorativeShape)[] {
  const paint = [...part.artwork, ...(part.headerShapes ?? [])].filter((value) =>
    artworkApplies(value, first),
  );
  if (part.paintOrder === undefined) return paint;
  if (part.paintOrder !== "layer") throw new Error("DOCX Next unsupported page paint ordering");
  // Authored chrome without a layer remains above descriptor background paint.
  const top = Math.max(0, ...paint.map((value) => value.paintLayer ?? 0));
  if (paint.some((value) => value.paintLayer === undefined) && top + paint.length > 0x7fffffff)
    throw new Error("DOCX Next page paint ordering exceeds native layer range");
  return paint
    .map((value, index) => ({ ...value, paintLayer: value.paintLayer ?? top + index + 1 }))
    .sort((a, b) => a.paintLayer - b.paintLayer);
}

/** Flatten only decorative geometry, avoiding importer ordering between independent page anchors. */
export function compositePagePaint(
  part: DocumentPart,
  first: boolean,
): DecorationPaint | undefined {
  const values = orderedPagePaint(part, first);
  if (!values.length) return;
  const layers = values.map(
    (value): DecorativeShape =>
      value.kind === "decorative-artwork"
        ? {
            kind: "decorative-shape",
            id: value.id,
            semanticText: false,
            shape: "rect",
            xMm: value.xMm,
            yMm: value.yMm,
            widthMm: value.widthMm,
            heightMm: value.heightMm,
            radiusMm: 0,
            opacity: 1,
            fill: { ...value.fill, ...(value.fill.endColor ? { angleDeg: 180 } : {}) },
            stroke: { color: "000000", widthMm: 0 },
          }
        : { ...value, paintLayer: undefined },
  );
  return {
    kind: "decorative-shape",
    id: `${part.id}.page-paint.${first ? "first" : "continuation"}`,
    // The composed page is an underlay. Its XML emission order must never
    // put opaque reading planes above line-relative body decorations.
    paintLayer: 0,
    semanticText: false,
    shape: "rect",
    xMm: 0,
    yMm: 0,
    widthMm: part.page.widthMm,
    heightMm: part.page.heightMm,
    radiusMm: 0,
    opacity: 1,
    stroke: { color: "000000", widthMm: 0 },
    layers,
  };
}

/** Two tightly bounded source-owned bands. A transparent middle would still
 * create a page-sized selectable object in Word, so no body asset spans it. */
export function firstPageChromePaint(part: DocumentPart): {
  header?: DecorationPaint;
  body: DecorationPaint[];
} {
  const zoneFor = (id: string) => {
    for (const zone of ["header", "footer"] as const)
      for (const owner of ["compact", "artwork"]) {
        const base = `${part.id}.${owner}.${zone}`;
        if (
          id === base ||
          id === `${base}-edge` ||
          (owner === "compact" && id === `${base}-seal`) ||
          (zone === "header" && owner === "compact" && id.startsWith(`${base}.wash:`))
        )
          return zone;
      }
    return undefined;
  };
  const select = (bands: boolean) => ({
    ...part,
    artwork: part.artwork.filter((value) => !!zoneFor(value.id) === bands),
    headerShapes: (part.headerShapes ?? []).filter((value) => !!zoneFor(value.id) === bands),
  });
  const body = compositePagePaint(select(true), true);
  if (!body) throw Error("DOCX Next compact body paint has no source-owned bands");
  return {
    header: compositePagePaint(select(false), true),
    body: ["header", "footer"].map((zone) => {
      const layers = body.layers!.filter((layer) => zoneFor(layer.id) === zone);
      if (!layers.length) throw Error(`DOCX Next compact body paint is missing ${zone}`);
      // A clipped ornament does not enlarge the physical chrome sticker.
      const top = Math.min(...layers.map((layer) =>
        Math.max(layer.yMm, layer.clipFrame?.yMm ?? layer.yMm)));
      const bottom = Math.max(...layers.map((layer) =>
        Math.min(layer.yMm + layer.heightMm,
          layer.clipFrame ? layer.clipFrame.yMm + layer.clipFrame.heightMm : layer.yMm + layer.heightMm)));
      if (!(bottom > top) || bottom - top > part.page.heightMm / 4)
        throw Error(`DOCX Next compact body paint has invalid ${zone} bounds`);
      return {
        ...body,
        id: `${part.id}.chrome-paint.first.${zone}`,
        yMm: top,
        heightMm: bottom - top,
        layers: layers.map((layer) => ({
          ...layer, yMm: layer.yMm - top,
          ...(layer.clipFrame ? {
            clipFrame: { ...layer.clipFrame, yMm: layer.clipFrame.yMm - top },
          } : {}),
        })),
      };
    }),
  };
}

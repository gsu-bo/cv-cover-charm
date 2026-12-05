import type { DecorativeShape } from "./model";
import type { NormalizedImage } from "./images";

export type DecorationPaint = DecorativeShape & {
  viewport?: { leftMm: number; topMm: number; widthMm: number; heightMm: number };
  /** One immutable page-sized nonsemantic paint request, in declared back-to-front order. */
  layers?: readonly DecorativeShape[];
};
export type DecorationRasterizer = (shape: DecorationPaint) => Promise<NormalizedImage>;
/** Position/identity and unused shape properties never duplicate identical paint assets. */
export function decorationAssetKey(shape: DecorationPaint): string {
  return JSON.stringify({
    ...shape,
    id: "",
    xMm: 0,
    yMm: 0,
    clipToPage: undefined,
    repeat: undefined,
    paintLayer: undefined,
    radiusMm: shape.shape === "rect" ? shape.radiusMm : 0,
    stroke: { ...shape.stroke, color: shape.stroke.widthMm ? shape.stroke.color : "000000" },
    ...(shape.layers
      ? {
          layers: shape.layers.map((layer) => ({
            ...layer,
            id: "",
            repeat: undefined,
            paintLayer: undefined,
          })),
        }
      : {}),
  });
}
const hex = (value: string) => /^[0-9A-F]{6}$/.test(value);
/** The app's freehand grammar contains only M/L coordinates, never arbitrary SVG. */
export function shapePathPoints(path: string): { x: number; y: number }[] {
  const pattern = /([ML])\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g;
  const matches = [...path.matchAll(pattern)];
  if (
    matches.length < 2 ||
    matches.length > 10000 ||
    matches[0][1] !== "M" ||
    matches.slice(1).some((match) => match[1] !== "L") ||
    path.replace(pattern, "").trim() ||
    matches.some((match) =>
      [Number(match[2]), Number(match[3])].some(
        (value) => !Number.isFinite(value) || value < 0 || value > 100,
      ),
    )
  )
    throw new Error("DOCX Next invalid decorative path");
  return matches.map((match) => ({ x: Number(match[2]), y: Number(match[3]) }));
}
export type DecorationPathSegment = { command: "M" | "L" | "C"; coordinates: number[] };
/** Normalize authored absolute polygon shorthand, retaining semantic identity and saved geometry. */
export function authoredPolygonPath(path: string): string {
  if (!/[HVZ]/.test(path)) return path;
  const tokenPattern = /[MLHVZ]|-?\d+(?:\.\d+)?/g;
  const tokens = path.match(tokenPattern) ?? [];
  if (path.replace(tokenPattern, "").trim() || tokens[0] !== "M" || tokens.length > 30000)
    throw new Error("DOCX Next invalid authored polygon");
  const points: { x: number; y: number }[] = [];
  let index = 0,
    x = 0,
    y = 0;
  const coordinate = () => {
    const token = tokens[index++];
    if (!token || !/^-?\d+(?:\.\d+)?$/.test(token))
      throw new Error("DOCX Next invalid authored polygon");
    const value = Number(token);
    if (!Number.isFinite(value) || value < 0 || value > 100)
      throw new Error("DOCX Next invalid authored polygon");
    return value;
  };
  while (index < tokens.length) {
    const command = tokens[index++];
    if (command === "Z") {
      if (index !== tokens.length || points.length < 3)
        throw new Error("DOCX Next invalid authored polygon");
      points.push({ ...points[0] });
    } else {
      if ((!points.length && command !== "M") || (points.length && command === "M"))
        throw new Error("DOCX Next invalid authored polygon");
      if (command === "M" || command === "L") {
        x = coordinate();
        y = coordinate();
      } else if (command === "H") x = coordinate();
      else if (command === "V") y = coordinate();
      else throw new Error("DOCX Next invalid authored polygon");
      points.push({ x, y });
    }
  }
  const result = points.map((point, i) => `${i ? "L" : "M"} ${point.x} ${point.y}`).join(" ");
  shapePathPoints(result);
  return result;
}
/** Bounded absolute geometry only: cubic contours are reusable decoration, never SVG markup. */
export function decorationPathSegments(path: string): DecorationPathSegment[] {
  if (!path.includes("C"))
    return shapePathPoints(path).map((point, index) => ({
      command: index ? "L" : "M",
      coordinates: [point.x, point.y],
    }));
  const pattern = /([MLC])\s*((?:-?\d+(?:\.\d+)?\s*)+)/g;
  const matches = [...path.matchAll(pattern)];
  const segments = matches.map((match) => ({
    command: match[1] as DecorationPathSegment["command"],
    coordinates: match[2].trim().split(/\s+/).map(Number),
  }));
  if (
    segments.length < 2 ||
    segments.length > 10000 ||
    segments[0].command !== "M" ||
    path.replace(pattern, "").trim() ||
    segments.some(
      (segment, index) =>
        (index > 0 && segment.command === "M") ||
        segment.coordinates.length !== (segment.command === "C" ? 6 : 2) ||
        segment.coordinates.some((value) => !Number.isFinite(value) || value < 0 || value > 100),
    )
  )
    throw new Error("DOCX Next invalid decorative path");
  return segments;
}
/** CSS border-radius: 9999px on a non-square shape is a capsule, not an ellipse.
 * The stroke is centered on the same inset contour used by native paint.
 */
export function cssCapsuleContour(widthMm: number, heightMm: number, strokeWidthMm: number) {
  const insetMm = strokeWidthMm / 2;
  return {
    xMm: insetMm,
    yMm: insetMm,
    widthMm: widthMm - strokeWidthMm,
    heightMm: heightMm - strokeWidthMm,
    radiusMm: Math.max(0, (Math.min(widthMm, heightMm) - strokeWidthMm) / 2),
  };
}

export function validateDecoration(shape: DecorationPaint): void {
  if (shape.layers) {
    if (
      shape.shape !== "rect" ||
      shape.fill ||
      shape.opacity !== 1 ||
      shape.stroke.widthMm ||
      !Array.isArray(shape.layers) ||
      shape.layers.length < 1 ||
      shape.layers.length > 256 ||
      shape.layers.some((layer) => "layers" in layer)
    )
      throw new Error(`DOCX Next invalid composite paint ${shape.id}`);
    for (const layer of shape.layers) validateDecoration(layer);
  }
  if (
    shape.paintLayer !== undefined &&
    (!Number.isSafeInteger(shape.paintLayer) ||
      // Zero is the page underlay, matching the native picture renderer.
      shape.paintLayer < 0 ||
      shape.paintLayer > 2147483647)
  )
    throw new Error(`DOCX Next invalid decoration paint layer ${shape.id}`);
  const fill = shape.fill;
  if (
    shape.blurMm !== undefined &&
    (!Number.isFinite(shape.blurMm) || shape.blurMm <= 0 || shape.blurMm > 20 ||
      shape.shape !== "circle" || Math.abs(shape.widthMm - shape.heightMm) > 0.001 ||
      !fill || fill.endColor || fill.stops || fill.radialFade || shape.stroke.widthMm)
  )
    throw new Error(`DOCX Next invalid blurred light motif ${shape.id}`);
  if (
    fill?.stops &&
    (fill.endColor ||
      fill.radialFade ||
      fill.startPct !== undefined ||
      fill.endPct !== undefined ||
      fill.stops.length < 2 ||
      fill.stops.length > 32 ||
      fill.stops.some(
        (stop, index) =>
          !hex(stop.color) ||
          !Number.isFinite(stop.offsetPct) ||
          stop.offsetPct < -100 ||
          stop.offsetPct > 200 ||
          (index > 0 && stop.offsetPct <= fill.stops![index - 1].offsetPct),
      ))
  )
    throw new Error(`DOCX Next invalid gradient stops ${shape.id}`);
  if (
    fill?.radialFade &&
    (fill.endColor ||
      fill.angleDeg !== undefined ||
      fill.startPct !== undefined ||
      fill.endPct !== undefined ||
      ![fill.radialFade.innerPct, fill.radialFade.outerPct].every(Number.isFinite) ||
      fill.radialFade.innerPct < 0 ||
      fill.radialFade.outerPct > 100 ||
      fill.radialFade.innerPct >= fill.radialFade.outerPct)
  )
    throw new Error(`DOCX Next invalid radial fade ${shape.id}`);
  const radialPlacement = fill?.radialFade?.placement;
  if (radialPlacement && (
    ![radialPlacement.xMm, radialPlacement.yMm, radialPlacement.radiusMm].every(Number.isFinite) ||
    radialPlacement.xMm < 0 || radialPlacement.xMm > shape.widthMm ||
    radialPlacement.yMm < 0 || radialPlacement.yMm > shape.heightMm ||
    radialPlacement.radiusMm <= 0 || radialPlacement.radiusMm > 300
  )) throw Error("DOCX Next invalid radial motif placement");
  if (
    shape.cornerRadiiMm &&
    (shape.shape !== "rect" ||
      shape.cornerRadiiMm.length !== 4 ||
      shape.cornerRadiiMm.some((radius) => !Number.isFinite(radius) || radius < 0))
  )
    throw new Error(`DOCX Next invalid decoration corners ${shape.id}`);
  if (
    shape.semanticText !== false ||
    !["rect", "circle", "line", "path"].includes(shape.shape) ||
    ![
      shape.xMm,
      shape.yMm,
      shape.widthMm,
      shape.heightMm,
      shape.radiusMm,
      shape.opacity,
      shape.stroke.widthMm,
    ].every(Number.isFinite) ||
    (!shape.clipToPage && Math.min(shape.xMm, shape.yMm) < 0) ||
    (shape.clipToPage !== undefined && shape.clipToPage !== true) ||
    (shape.repeat !== undefined && !["first", "continuation"].includes(shape.repeat)) ||
    Math.min(shape.radiusMm, shape.stroke.widthMm, shape.opacity) < 0 ||
    Math.min(shape.widthMm, shape.heightMm) <= 0 ||
    shape.opacity > 1 ||
    shape.stroke.widthMm >= Math.min(shape.widthMm, shape.heightMm) ||
    !hex(shape.stroke.color) ||
    (fill &&
      (!hex(fill.color) ||
        !hex(fill.endColor ?? fill.color) ||
        ![fill.angleDeg ?? 0, fill.startPct ?? 0, fill.endPct ?? 100].every(Number.isFinite) ||
        (fill.startPct ?? 0) < 0 ||
        (fill.endPct ?? 100) > 100 ||
        (fill.startPct ?? 0) > (fill.endPct ?? 100)))
  )
    throw new Error(`DOCX Next invalid decoration ${shape.id}`);
  const frame = shape.clipFrame;
  const boundedClipPaint =
    (shape.shape === "circle" && Math.abs(shape.widthMm - shape.heightMm) <= 0.001 &&
      !fill?.endColor && !fill?.stops) ||
    (shape.shape === "rect" && !!shape.cornerRadiiMm);
  const boundedRingStroke = shape.shape === "circle" &&
    Math.abs(shape.widthMm - shape.heightMm) <= 0.001 && !!shape.stroke.widthMm &&
    !fill && !frame?.path && frame?.cornerRadiiMm?.length === 4 &&
    frame.cornerRadiiMm.every((radius) => radius === 0);
  if (frame && ((!boundedClipPaint || shape.stroke.widthMm || !fill || fill.radialFade) &&
      !boundedRingStroke ||
    ![frame.xMm, frame.yMm, frame.widthMm, frame.heightMm].every(Number.isFinite) ||
    Math.min(frame.widthMm, frame.heightMm) <= 0 || Math.max(frame.widthMm, frame.heightMm) > 300 ||
    (!!frame.path === !!frame.cornerRadiiMm) ||
    (frame.cornerRadiiMm && (frame.cornerRadiiMm.length !== 4 || frame.cornerRadiiMm.some(r =>
      !Number.isFinite(r) || r < 0 || r > Math.min(frame.widthMm, frame.heightMm))))))
    throw new Error(`DOCX Next invalid rounded decoration clip ${shape.id}`);
  if (frame?.path) {
    const segments = decorationPathSegments(frame.path);
    const first = segments[0].coordinates, last = segments[segments.length - 1].coordinates.slice(-2);
    if (first[0] !== last[0] || first[1] !== last[1])
      throw new Error(`DOCX Next invalid closed decoration clip ${shape.id}`);
  }
  const viewport = shape.viewport;
  if (
    viewport &&
    (!Object.values(viewport).every(Number.isFinite) ||
      Math.min(viewport.leftMm, viewport.topMm) < 0 ||
      Math.min(viewport.widthMm, viewport.heightMm) <= 0 ||
      viewport.leftMm + viewport.widthMm > shape.widthMm + 0.001 ||
      viewport.topMm + viewport.heightMm > shape.heightMm + 0.001)
  )
    throw new Error(`DOCX Next invalid decoration viewport ${shape.id}`);
  if (shape.shape === "path") decorationPathSegments(shape.path ?? "");
  else if (shape.path !== undefined) throw new Error(`DOCX Next unexpected path ${shape.id}`);
}
/** Only nonsemantic geometry is rasterized; all dossier text stays in Word. */
export const rasterizeDecoration: DecorationRasterizer = async (shape) => {
  validateDecoration(shape);
  if (typeof document === "undefined")
    throw new Error("DOCX Next decoration requires a browser or explicit raster adapter.");
  const viewport = shape.viewport ?? {
    leftMm: 0,
    topMm: 0,
    widthMm: shape.widthMm,
    heightMm: shape.heightMm,
  };
  const scale = Math.min(
    8,
    (shape.layers ? 2400 : 1600) / Math.max(viewport.widthMm, viewport.heightMm),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(viewport.widthMm * scale));
  canvas.height = Math.max(1, Math.round(viewport.heightMm * scale));
  const context = canvas.getContext("2d", { colorSpace: "srgb" });
  if (!context) throw new Error("DOCX Next could not allocate decoration canvas.");
  context.scale(canvas.width / viewport.widthMm, canvas.height / viewport.heightMm);
  context.translate(-viewport.leftMm, -viewport.topMm);
  for (const layer of shape.layers ?? [shape]) {
    context.save();
    if (layer.clipFrame) {
      if (!shape.layers) throw Error("DOCX Next a clipped layer requires a composite page.");
      const frame = layer.clipFrame;
      context.beginPath();
      if (frame.path)
        traceDecorationContour(context, frame.path, frame.widthMm, frame.heightMm, 0, frame.xMm, frame.yMm);
      else context.roundRect(frame.xMm, frame.yMm, frame.widthMm, frame.heightMm, [...frame.cornerRadiiMm!]);
      context.clip();
    }
    if (shape.layers) context.translate(layer.xMm, layer.yMm);
    if (layer.blurMm !== undefined) {
      if (!shape.layers) throw Error("DOCX Next a blurred motif requires composite page paint.");
      // Canvas filters operate in device pixels, unlike the drawing coordinates.
      context.filter = `blur(${layer.blurMm * context.getTransform().a}px)`;
    }
    drawDecoration(context, layer);
    context.restore();
  }
  const encoded = atob(canvas.toDataURL("image/png").split(",")[1]);
  return {
    bytes: Uint8Array.from(encoded, (char) => char.charCodeAt(0)),
    widthPx: canvas.width,
    heightPx: canvas.height,
    extension: "png",
    contentType: "image/png",
  };
};
function traceDecorationContour(
  context: CanvasRenderingContext2D,
  path: string,
  width: number,
  height: number,
  inset: number,
  x = 0,
  y = 0,
) {
  for (const segment of decorationPathSegments(path)) {
    const v = segment.coordinates.map((value, index) => {
      const vertical = index % 2;
      const extent = vertical ? height : width;
      return (vertical ? y : x) + Math.max(inset, Math.min(extent - inset, (value * extent) / 100));
    });
    if (segment.command === "C") context.bezierCurveTo(v[0], v[1], v[2], v[3], v[4], v[5]);
    else if (segment.command === "L") context.lineTo(v[0], v[1]);
    else context.moveTo(v[0], v[1]);
  }
}
function drawDecoration(context: CanvasRenderingContext2D, shape: DecorativeShape): void {
  context.globalAlpha = shape.opacity;
  let paint: string | CanvasGradient = "transparent";
  if (shape.fill) {
    paint = `#${shape.fill.color}`;
    if (shape.fill.radialFade) {
      const { xMm, yMm, radiusMm } = shape.fill.radialFade.placement ?? {
        xMm: shape.widthMm / 2, yMm: shape.heightMm / 2,
        radiusMm: Math.min(shape.widthMm, shape.heightMm) / 2,
      };
      const gradient = context.createRadialGradient(xMm, yMm, 0, xMm, yMm, radiusMm);
      gradient.addColorStop(shape.fill.radialFade.innerPct / 100, `#${shape.fill.color}`);
      gradient.addColorStop(shape.fill.radialFade.outerPct / 100, `#${shape.fill.color}00`);
      paint = gradient;
    } else if (shape.fill.stops) {
      const angle = ((shape.fill.angleDeg ?? 135) * Math.PI) / 180;
      const dx = Math.sin(angle),
        dy = -Math.cos(angle);
      const half = (Math.abs(dx) * shape.widthMm + Math.abs(dy) * shape.heightMm) / 2;
      const first = shape.fill.stops[0].offsetPct / 100;
      const last = shape.fill.stops[shape.fill.stops.length - 1].offsetPct / 100;
      const gradient = context.createLinearGradient(
        shape.widthMm / 2 + dx * half * (2 * first - 1),
        shape.heightMm / 2 + dy * half * (2 * first - 1),
        shape.widthMm / 2 + dx * half * (2 * last - 1),
        shape.heightMm / 2 + dy * half * (2 * last - 1),
      );
      for (const stop of shape.fill.stops)
        gradient.addColorStop((stop.offsetPct / 100 - first) / (last - first), `#${stop.color}`);
      paint = gradient;
    } else if (shape.fill.endColor) {
      const angle = ((shape.fill.angleDeg ?? 135) * Math.PI) / 180;
      const dx = Math.sin(angle),
        dy = -Math.cos(angle);
      const half = (Math.abs(dx) * shape.widthMm + Math.abs(dy) * shape.heightMm) / 2;
      const cx = shape.widthMm / 2,
        cy = shape.heightMm / 2;
      const gradient = context.createLinearGradient(
        cx - dx * half,
        cy - dy * half,
        cx + dx * half,
        cy + dy * half,
      );
      gradient.addColorStop((shape.fill.startPct ?? 0) / 100, `#${shape.fill.color}`);
      gradient.addColorStop((shape.fill.endPct ?? 100) / 100, `#${shape.fill.endColor}`);
      paint = gradient;
    }
  }
  context.fillStyle = paint;
  context.strokeStyle = `#${shape.stroke.color}`;
  if (shape.stroke.widthMm > 0) context.lineWidth = shape.stroke.widthMm;
  const inset = shape.stroke.widthMm / 2;
  context.beginPath();
  if (shape.shape === "line") {
    context.fillStyle = shape.fill ? paint : context.strokeStyle;
    context.fillRect(0, 0, shape.widthMm, shape.heightMm);
  } else {
    if (shape.shape === "circle") {
      // Web ShapeElement uses border-radius:9999px. For a non-square frame
      // this is a rounded capsule, whereas canvas.ellipse() pinches its sides.
      const capsule = cssCapsuleContour(shape.widthMm, shape.heightMm, shape.stroke.widthMm);
      context.roundRect(
        capsule.xMm,
        capsule.yMm,
        capsule.widthMm,
        capsule.heightMm,
        capsule.radiusMm,
      );
    } else if (shape.shape === "rect")
      context.roundRect(
        inset,
        inset,
        shape.widthMm - shape.stroke.widthMm,
        shape.heightMm - shape.stroke.widthMm,
        shape.cornerRadiiMm
          ? [...shape.cornerRadiiMm]
          : Math.min(
              shape.radiusMm,
              (Math.min(shape.widthMm, shape.heightMm) - shape.stroke.widthMm) / 2,
            ),
      );
    else {
      traceDecorationContour(context, shape.path!, shape.widthMm, shape.heightMm, inset);
      context.lineCap = "round";
      context.lineJoin = "round";
    }
    if (shape.fill) context.fill();
    if (shape.stroke.widthMm > 0) context.stroke();
  }
}

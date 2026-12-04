import type { DecorativeShape, DocumentPart } from "./model";
import type { TemplateMotif } from "./templates";
import { color, compositeTextColor } from "./colors";
import { ensureFirstHeader } from "./page-artwork";

/** Convert an optional tonal shade and tint to source palette-relative stops. */
export function templateLinearVeilStops(veil: NonNullable<TemplateMotif["linearVeil"]>, base: string) {
  return veil.stops.map(({ offsetPct, opacity, shade }) => ({
    offsetPct, color: compositeTextColor(veil.tint, shade ? compositeTextColor("000000", base, shade) : base, opacity),
  }));
}

/** Resolve the same slot mixtures for native paint and editable cover ink. */
export function resolveTemplateGradientStops(
  stops: NonNullable<TemplateMotif["gradientStops"]>,
  colors: Record<string, string>,
  fallback: string,
) {
  return stops.map(({ slot, offsetPct, blend }) => {
    const base = color(colors[slot], fallback);
    if (
      blend &&
      (!Number.isFinite(blend.fraction) || blend.fraction < 0 || blend.fraction > 1)
    )
      throw Error("DOCX Next invalid gradient stop blend");
    return {
      offsetPct,
      color: blend ? compositeTextColor(color(colors[blend.slot], fallback), base, blend.fraction) : base,
    };
  });
}

/** Configuration becomes existing paint primitives, never XML or semantic pictures. */
export function templateMotifs(
  part: DocumentPart,
  policies: readonly TemplateMotif[],
  colors: Record<string, string>,
  fallback: string,
  bandHeightMm?: number,
  repeat?: "first" | "continuation",
  strength = 1,
): DecorativeShape[] {
  return policies
    .filter((policy) => !repeat || !policy.repeat || policy.repeat === repeat)
    .map((policy, index) => {
      const hasFill = !!(policy.fillSlot || policy.fillColor);
      const tint = policy.gradientTint;
      const veil = policy.linearVeil;
      if (veil && (!hasFill || tint || policy.gradientStops || policy.endSlot || policy.radialFade ||
        !/^[0-9A-F]{6}$/.test(veil.tint) || veil.stops.length < 2 || veil.stops.length > 16 ||
        veil.stops[0].offsetPct !== 0 || veil.stops[veil.stops.length - 1].offsetPct !== 100 ||
        veil.stops.some(({ offsetPct, opacity, shade = 0 }, i) =>
          !Number.isFinite(offsetPct) || !Number.isFinite(opacity) || opacity < 0 || opacity > 1 ||
          !Number.isFinite(shade) || shade < 0 || shade > 1 ||
          (i > 0 && offsetPct <= veil.stops[i - 1].offsetPct))))
        throw Error("DOCX Next invalid configured linear veil");
      if (
        tint &&
        (!hasFill ||
          policy.gradientStops ||
          policy.endSlot ||
          policy.radialFade ||
          !/^[0-9A-F]{6}$/.test(tint.tint) ||
          !Number.isFinite(tint.fadeAtPct) ||
          tint.fadeAtPct <= 0 ||
          tint.fadeAtPct >= 100)
      )
        throw Error("DOCX Next invalid configured gradient tint");
      const base = policy.fillColor ?? color(colors[policy.fillSlot!], fallback);
      const tinted = tint ? compositeTextColor(tint.tint, base, tint.opacity) : undefined;
      if (
        (policy.fillSlot && policy.fillColor) ||
        (policy.fillColor && !/^[0-9A-F]{6}$/.test(policy.fillColor)) ||
        (policy.stroke && "fixedColor" in policy.stroke && !/^[0-9A-F]{6}$/.test(policy.stroke.fixedColor)) ||
        (!hasFill && !(policy.stroke && policy.stroke.widthMm > 0)) ||
        (!hasFill && (policy.endSlot || policy.radialFade || policy.gradientStops))
      )
        throw new Error(
          "DOCX Next motif requires a fill or visible outline; gradients require a fill.",
        );
      const curve = policy.strengthCurve;
      if (curve && (policy.opacity !== undefined || !Number.isFinite(curve.gain) || curve.gain <= 0 ||
          !Number.isFinite(curve.maximum) || curve.maximum <= 0 || curve.maximum > 1))
        throw Error("DOCX Next invalid motif strength curve");
      const opacity = curve ? Math.min(curve.maximum, strength * curve.gain) : (policy.opacity ?? 1) * strength;
      return {
        kind: "decorative-shape",
        ...(policy.paintLayer !== undefined ? { paintLayer: policy.paintLayer } : {}),
        id: `${part.id}.artwork.motif.${repeat ?? "first"}:${index}`,
        semanticText: false,
        shape: policy.shape,
        ...(policy.blurMm === undefined ? {} : { blurMm: policy.blurMm }),
        ...(policy.path ? { path: policy.path } : {}),
        repeat: repeat ?? policy.repeat ?? "first",
        clipToPage: true,
        ...(policy.clipFrame ? { clipFrame: policy.clipFrame } : {}),
        xMm: part.page.widthMm * policy.xFraction,
        yMm: policy.topMm,
        widthMm: part.page.widthMm * policy.widthFraction,
        heightMm: policy.heightMm ?? bandHeightMm ?? 0,
        radiusMm: 0,
        ...(policy.cornerRadiiMm ? { cornerRadiiMm: [...policy.cornerRadiiMm] } : {}),
        opacity,
        ...(hasFill
          ? {
              fill: {
                color: base,
                ...(tint && tinted
                  ? {
                      stops: [
                        { color: tinted, offsetPct: 0 },
                        { color: base, offsetPct: tint.fadeAtPct },
                        { color: base, offsetPct: 100 },
                      ],
                      angleDeg: policy.angleDeg ?? 135,
                    }
                  : {}),
                ...(veil ? {
                  stops: templateLinearVeilStops(veil, base),
                  angleDeg: policy.angleDeg ?? 135,
                } : {}),
                ...(policy.gradientStops
                  ? {
                      stops: resolveTemplateGradientStops(policy.gradientStops, colors, fallback),
                      angleDeg: policy.angleDeg ?? 135,
                    }
                  : {}),
                ...(policy.radialFade ? { radialFade: { ...policy.radialFade } } : {}),
                ...(policy.endSlot
                  ? {
                      endColor: color(colors[policy.endSlot], fallback),
                      angleDeg: policy.angleDeg ?? 135,
                    }
                  : {}),
              },
            }
          : {}),
        stroke: {
          color: policy.stroke
            ? "slot" in policy.stroke
              ? color(colors[policy.stroke.slot], fallback)
              : color(policy.stroke.fixedColor, fallback)
            : fallback,
          widthMm: policy.stroke?.widthMm ?? 0,
        },
      };
    });
}

/** Paint belongs to each part's native first/default story, independently of header text. */
export function composePageMotifs(
  part: DocumentPart,
  policies: readonly TemplateMotif[],
  colors: Record<string, string>,
  fallback: string,
  opacity = 1,
  baseLayer = false,
): void {
  if (!Number.isFinite(opacity) || opacity < 0 || opacity > 1)
    throw new Error("DOCX Next page motif opacity must be between zero and one.");
  if (!opacity || !policies.length) return;
  const explicitLayers = policies.filter((policy) => policy.paintLayer !== undefined);
  if (explicitLayers.length) {
    if (explicitLayers.length !== policies.length)
      throw new Error("DOCX Next page paint must declare every layer or none");
    const topLayer = Math.max(...explicitLayers.map((policy) => policy.paintLayer!));
    // Authored foreground geometry stays above the declared page background.
    part.headerShapes = part.headerShapes?.map((shape, index) => ({
      ...shape,
      paintLayer: shape.paintLayer ?? topLayer + index + 1,
    }));
  }
  ensureFirstHeader(part);
  for (const repeat of ["first", "continuation"] as const)
    part.headerShapes = [
      ...(part.headerShapes ?? []),
      ...templateMotifs(part, policies, colors, fallback, undefined, repeat, opacity).map((shape) => ({
        ...shape,
        ...(baseLayer ? { id: `${shape.id}.base` } : {}),
      })),
    ];
}

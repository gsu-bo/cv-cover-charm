import type { DecorativeShape } from "./model";
import { color, compositeTextColor } from "./colors";

/** A paper band with an optional tinted spine and clipped writing rules. */
export type RuledCompactHeaderPolicy = {
  leftTint: { widthMm: number; opacity: number };
  rule: { xMm: number; widthMm: number; opacity: number };
  writingRules: readonly { xMm: number; rightMm: number; topMm: number; heightMm: number; opacity: number }[];
  bottomRule: { heightMm: number; opacity: number };
};

export function paintRuledCompactHeader(
  base: DecorativeShape,
  policy: RuledCompactHeaderPolicy,
  palette: { primary?: string; secondary?: string; paper?: string },
): DecorativeShape[] {
  const paper = color(palette.paper, "FFFFFF");
  const ink = color(palette.primary, base.fill?.color ?? "111111");
  const tint = color(palette.secondary, paper);
  const rect = (id: string, left: number, top: number, width: number, height: number, fill: string, alpha: number) => {
    const clipped = Math.min(height, base.heightMm - top);
    if (clipped <= 0 || width <= 0) return [];
    return [{ ...base, id: `${base.id}.${id}`, xMm: left, yMm: top, widthMm: width,
      heightMm: clipped, fill: { color: fill }, opacity: alpha }];
  };
  const { leftTint, rule, writingRules, bottomRule } = policy;
  return [
    { ...base, fill: { color: paper } },
    ...rect("tint", 0, 0, leftTint.widthMm, base.heightMm, tint, leftTint.opacity),
    ...rect("spine", rule.xMm, 0, rule.widthMm, base.heightMm, ink, rule.opacity),
    ...writingRules.flatMap((r, i) =>
      rect(`rule:${i}`, r.xMm, r.topMm, base.widthMm - r.xMm - r.rightMm, r.heightMm, ink, r.opacity)),
    ...rect("bottom", 0, Math.max(0, base.heightMm - bottomRule.heightMm),
      base.widthMm, bottomRule.heightMm, ink, bottomRule.opacity),
  ];
}

/** The authored compact Prism surface clips two gradients to the band. */
export function paintPrismCompactMasthead(
  base: DecorativeShape,
  palette: { primary?: string; secondary?: string; accent?: string },
): DecorativeShape[] {
  const navy = color(palette.primary, base.fill?.color ?? "172554");
  const blue = color(palette.secondary, "2F66E6");
  const accent = color(palette.accent, blue);
  const gradient = (angleDeg: number, stops: NonNullable<NonNullable<DecorativeShape["fill"]>["stops"]>) =>
    ({ color: stops[0].color, angleDeg, stops });
  return [
    { ...base, fill: gradient(104, [
      { offsetPct: 0, color: compositeTextColor("09132F", navy, 0.06) },
      { offsetPct: 57, color: navy },
      { offsetPct: 100, color: compositeTextColor(blue, navy, 0.82) },
    ]) },
    { ...base, id: `${base.id}.wash:navy`, shape: "path", path: "M 0 0 L 100 0 L 78 100 L 0 72 L 0 0",
      xMm: -1, widthMm: base.widthMm * 0.68, clipToPage: true,
      fill: gradient(108, [
        { offsetPct: 0, color: compositeTextColor("09132F", navy, 0.1) },
        { offsetPct: 100, color: navy },
      ]) },
    { ...base, id: `${base.id}.wash:blue`, shape: "path", path: "M 28 0 L 100 0 L 100 100 L 0 78 L 28 0",
      xMm: base.widthMm * 0.61 + 1, widthMm: base.widthMm * 0.39, clipToPage: true,
      fill: gradient(132, [
        { offsetPct: 0, color: blue },
        { offsetPct: 100, color: compositeTextColor(accent, blue, 0.22) },
      ]) },
  ];
}

/** Orbit's right-aligned rings are physically clipped to the compact band. */
export function paintOrbitCompactMasthead(
  base: DecorativeShape,
  palette: { secondary?: string; accent?: string },
  strength: number,
): DecorativeShape[] {
  const primary = base.fill?.color ?? "24204F";
  const secondary = color(palette.secondary, "625FE8");
  const accent = color(palette.accent, secondary);
  const clipFrame = {
    xMm: 0, yMm: 0, widthMm: base.widthMm, heightMm: base.heightMm,
    cornerRadiiMm: [0, 0, 0, 0] as [number, number, number, number],
  };
  const ring = (id: string, right: number, diameter: number, width: number, color: string, opacity: number): DecorativeShape =>
    ({ ...base, id: `${base.id}.wash:${id}`, shape: "circle",
      xMm: base.widthMm - right - diameter, yMm: (base.heightMm - diameter) / 2,
      widthMm: diameter, heightMm: diameter, fill: undefined,
      stroke: { widthMm: width, color }, opacity: opacity * strength, clipFrame, clipToPage: true });
  return [{ ...base, fill: { color: primary, angleDeg: 102, stops: [
    { offsetPct: 0, color: primary }, { offsetPct: 68, color: primary },
    { offsetPct: 100, color: compositeTextColor(secondary, primary, 0.22) },
  ] } }, ...(strength ? [
    ring("outer", -8, 42, 2.1, secondary, 0.42),
    ring("inner", 25, 13, 0.7, accent, 0.66),
  ] : [])];
}

/** Cove's compact letter uses its own rounded coral cap above the sheet motifs. */
export function paintCoveCompactMasthead(
  base: DecorativeShape,
  palette: { primary?: string; secondary?: string },
): DecorativeShape[] {
  const primary = color(palette.primary, base.fill?.color ?? "5A244F");
  const secondary = color(palette.secondary, "E36D5A");
  const widthMm = Math.min(48, base.widthMm);
  return [
    { ...base, fill: { color: primary } },
    {
      ...base, id: `${base.id}.wash:coral`, xMm: base.widthMm - widthMm, widthMm, heightMm: 8,
      cornerRadiiMm: [0, 0, 0, 8], fill: { color: secondary }, opacity: 0.94,
    },
  ];
}

/** Exact hard colour split, with the paper-tinted inset hairline on both sides. */
export function paintCoveCompactFooter(
  base: DecorativeShape,
  palette: { primary?: string; secondary?: string; bg?: string },
): DecorativeShape[] {
  const paper = color(palette.bg, "FFF8F5");
  const x = base.widthMm * 0.76;
  const rule = Math.min(base.heightMm, 0.35);
  return [color(palette.primary, "5A244F"), color(palette.secondary, "E36D5A")]
    .flatMap((fill, i) => {
      const bounds = { xMm: i ? x : 0, widthMm: i ? base.widthMm - x : x };
      return [
        { ...base, ...bounds, id: `${base.id}.wash:slot:${i}`, fill: { color: fill } },
        {
          ...base, ...bounds, id: `${base.id}.wash:edge:${i}`,
          heightMm: rule, fill: { color: compositeTextColor(paper, fill, 0.4) },
        },
      ];
    });
}

type Point = [number, number];
type Wash = {
  rightMm: number;
  topMm?: number;
  bottomMm?: number;
  widthMm: number;
  heightMm: number;
  /** Percentage radii in CSS clockwise order, starting at top left. */
  radii: readonly [number, number, number, number];
  angleDeg: number;
  slot: "secondary" | "paper";
  opacity: number;
};
export type CompactMastheadPolicy = {
  angleDeg: number;
  startPct: number;
  endMix: number;
  washes: readonly Wash[];
};

/** Resolve the CSS percentage corner radii, rotate the shape, then clip it to
 * the band. Only the non-semantic paint is rasterized; text stays in Word. */
function washContour(wash: Wash, width: number, height: number) {
  const { widthMm: w, heightMm: h } = wash;
  const left = width - wash.rightMm - w;
  const top = wash.topMm ?? height - (wash.bottomMm ?? 0) - h;
  const angle = (wash.angleDeg * Math.PI) / 180;
  const scale = 1 / Math.max(100, ...wash.radii.map((r, i) => r + wash.radii[(i + 1) % 4]));
  let points: Point[] = wash.radii.flatMap((r, i) => {
    const rx = r * w * scale;
    const ry = r * h * scale;
    const cx = (i === 0 || i === 3 ? rx : w - rx) - w / 2;
    const cy = (i < 2 ? ry : h - ry) - h / 2;
    return Array.from({ length: 25 }, (_, j): Point => {
      const t = (Math.PI / 2) * (i + 2 + j / 24);
      const x = cx + rx * Math.cos(t);
      const y = cy + ry * Math.sin(t);
      return [
        left + w / 2 + x * Math.cos(angle) - y * Math.sin(angle),
        top + h / 2 + x * Math.sin(angle) + y * Math.cos(angle),
      ];
    });
  });
  const clip = (axis: 0 | 1, edge: number, direction: 1 | -1) => {
    const next: Point[] = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const aIn = (a[axis] - edge) * direction >= 0;
      const bIn = (b[axis] - edge) * direction >= 0;
      if (aIn) next.push(a);
      if (aIn === bIn) continue;
      const t = (edge - a[axis]) / (b[axis] - a[axis]);
      next.push(axis === 0 ? [edge, a[1] + (b[1] - a[1]) * t] : [a[0] + (b[0] - a[0]) * t, edge]);
    }
    points = next;
  };
  clip(0, 0, 1);
  clip(0, width, -1);
  clip(1, 0, 1);
  clip(1, height, -1);
  if (points.length < 3) return null;
  const pct = (value: number, extent: number) =>
    Math.min(100, Math.max(0, (100 * value) / extent)).toFixed(5);
  return points.map(([x, y], i) => `${i ? "L" : "M"} ${pct(x, width)} ${pct(y, height)}`).join(" ");
}

export function paintDefaultCompactMasthead(
  base: DecorativeShape,
  policy: CompactMastheadPolicy,
  palette: { secondary: string; paper: string },
  motifOpacity: number,
): DecorativeShape[] {
  if (!base.fill) throw Error("DOCX Next default compact masthead needs a base colour");
  const { color: primary } = base.fill;
  const secondary = color(palette.secondary, primary);
  const paper = color(palette.paper, "FFFFFF");
  const baseGradient: DecorativeShape = {
    ...base,
    fill: {
      color: primary,
      endColor: compositeTextColor(secondary, primary, policy.endMix),
      angleDeg: policy.angleDeg,
      startPct: policy.startPct,
    },
  };
  return [
    baseGradient,
    ...policy.washes.flatMap((wash, index): DecorativeShape[] => {
      const opacity = wash.opacity * motifOpacity;
      const path = opacity ? washContour(wash, base.widthMm, base.heightMm) : null;
      if (!path) return [];
      return [
        {
          ...base,
          id: `${base.id}.wash:${index}`,
          shape: "path",
          path,
          fill: { color: wash.slot === "paper" ? paper : secondary },
          opacity,
        },
      ];
    }),
  ];
}

/** Glow's short luminous trace is clipped to the selected compact masthead. */
export function paintGlowCompactMasthead(
  base: DecorativeShape,
  palette: { secondary: string; paper: string },
): DecorativeShape[] {
  if (!base.fill || base.widthMm < 49 || base.heightMm < 3)
    throw Error("DOCX Next Glow compact trace does not fit the masthead.");
  const primary = base.fill.color;
  const secondary = color(palette.secondary, primary);
  const paper = color(palette.paper, "FFFFFF");
  const [gradient] = paintDefaultCompactMasthead(base, {
    angleDeg: 104, startPct: 64, endMix: 0.28, washes: [],
  }, palette, 1);
  const xMm = base.widthMm - 49;
  const yMm = base.heightMm - 3;
  const theta = 104 * Math.PI / 180;
  const dx = Math.sin(theta), dy = -Math.cos(theta);
  const span = Math.abs(dx) * base.widthMm + Math.abs(dy) * base.heightMm;
  const stops = ([ [0, paper, 0], [44, paper, 0.72], [72, secondary, 0.70], [100, secondary, 0] ] as const)
    .map(([offsetPct, tint, alpha]) => {
      const x = xMm + 34 * (offsetPct / 100);
      const t = 0.5 + ((x - base.widthMm / 2) * dx + (yMm + 0.35 - base.heightMm / 2) * dy) / span;
      const mix = 0.28 * Math.max(0, Math.min(1, (t - 0.64) / 0.36));
      return { offsetPct, color: compositeTextColor(tint, compositeTextColor(secondary, primary, mix), alpha) };
    });
  return [gradient, {
    ...base, id: `${base.id}.wash:trace`, xMm, yMm, widthMm: 34, heightMm: 0.7, radiusMm: 0.35,
    fill: { color: stops[0].color, angleDeg: 90, stops },
  }];
}

/** The default Horizont chrome has a navy-gradient sheet, copper horizon and a paper glint.
 * Composite each opaque stop against the underlying local navy gradient.
 */
export function paintHorizonCompactMasthead(
  base: DecorativeShape,
  palette: { secondary: string; paper: string },
  motifOpacity = 1,
): DecorativeShape[] {
  if (!base.fill || base.widthMm <= 36 || base.heightMm < 3.63)
    throw Error("DOCX Next: Der kompakte Horizont-Kopf braucht mindestens 3,63 mm Höhe.");
  const { color: primary } = base.fill;
  const secondary = color(palette.secondary, primary);
  const paper = color(palette.paper, "FFFFFF");
  const at = (pct: number) => compositeTextColor(secondary, primary, (pct * 0.12) / 100);
  const fill = (stops: readonly { color: string; offsetPct: number }[]) => ({
    color: stops[0].color,
    angleDeg: 90,
    stops,
  });
  const stripe = (
    id: string,
    xMm: number,
    yMm: number,
    widthMm: number,
    heightMm: number,
    tint: string,
    points: [number, number][],
  ): DecorativeShape => ({
    ...base,
    id: base.id + ".wash:" + id,
    xMm,
    yMm,
    widthMm,
    heightMm,
    fill: fill(
      points.map(([offsetPct, alpha]) => ({
        color: compositeTextColor(
          tint,
          at((100 * (xMm + (widthMm * offsetPct) / 100)) / base.widthMm),
          alpha * Math.max(0, Math.min(1, motifOpacity)),
        ),
        offsetPct,
      })),
    ),
  });
  return [
    {
      ...base,
      fill: fill([
        { offsetPct: 0, color: primary },
        { offsetPct: 100, color: at(100) },
      ]),
    },
    stripe("horizon", 0, base.heightMm - 3.2, base.widthMm, 3.2, secondary, [
      [0, 0.2],
      [18, 0.72],
      [78, 0.72],
      [100, 0.28],
    ]),
    stripe("glint", 18, base.heightMm - 3.63, base.widthMm - 36, 0.38, paper, [
      [0, 0],
      [18, 0.64],
      [82, 0.64],
      [100, 0],
    ]),
  ];
}

/** Pale slate-to-paper field with a clipped canopy and a short native rule. */
export function paintPaleCanopyMasthead(
  base: DecorativeShape,
  source: { secondary: string; paper: string; accent: string },
): DecorativeShape[] {
  if (!base.fill || base.widthMm < 52 || base.heightMm < 3.2)
    throw Error("DOCX Next pale compact canopy does not fit the masthead.");
  const primary = base.fill.color;
  const secondary = color(source.secondary, primary);
  const paper = color(source.paper, "FFFFFF");
  const accent = color(source.accent, secondary);
  const path = washContour({
    rightMm: base.widthMm - 35,
    topMm: -9,
    widthMm: 42,
    heightMm: 32,
    radii: [50, 50, 50, 50],
    angleDeg: 0,
    slot: "secondary",
    opacity: 0.24,
  }, base.widthMm, base.heightMm);
  const start = compositeTextColor(primary, paper, 0.11);
  const mid = compositeTextColor(secondary, paper, 0.07);
  return [
    {
      ...base,
      fill: { color: start, angleDeg: 90, stops: [
        { color: start, offsetPct: 0 },
        { color: mid, offsetPct: 34 },
        { color: paper, offsetPct: 72 },
        { color: paper, offsetPct: 100 },
      ] },
    },
    ...(path ? [{
      ...base,
      id: base.id + ".canopy",
      shape: "path" as const,
      path,
      fill: { color: secondary },
      opacity: 0.24,
    }] : []),
    {
      ...base,
      id: base.id + ".line",
      xMm: 18,
      yMm: base.heightMm - 3.2,
      widthMm: 34,
      heightMm: 1.2,
      cornerRadiiMm: [0, 0.6, 0.6, 0],
      fill: { color: accent },
      opacity: 0.9,
    },
    {
      ...base,
      id: base.id + ".edge",
      yMm: base.heightMm - 0.35,
      heightMm: 0.35,
      fill: { color: accent },
      opacity: 0.6,
    },
  ];
}

/**
 * Decorative derivative of the blank Neon header in chrome-template-surfaces.css.
 * Native paint samples only the decorative CSS layers at submillimetre steps;
 * no text, borders selected by the author, or neighbouring content is sampled.
 * Verify against actual browser and BOTH Writer builds before enabling.
 */
export function paintNeonCompactMasthead(
  base: DecorativeShape,
  palette: { primary: string; secondary: string; paper: string },
): DecorativeShape[] {
  const { widthMm: w, heightMm: h } = base;
  const primary = color(palette.primary, "E11D8F");
  const secondary = color(palette.secondary, "7C3AED");
  const paper = color(palette.paper, "0D0B2B");
  const first = compositeTextColor(primary, paper, 0.16);
  const mid = compositeTextColor(primary, paper, 0.58);
  const last = compositeTextColor(secondary, paper, 0.88);
  const glow = compositeTextColor(secondary, "FFFFFF", 0.72);
  const spark = compositeTextColor(primary, "FFFFFF", 0.38);
  const spans = (r: number, target: number) => Math.max(0, Math.min(1, r / target));
  const angle = (112 * Math.PI) / 180;
  const dx = Math.sin(angle);
  const dy = -Math.cos(angle);
  const r = Math.hypot(w * 0.82, h * 0.82);
  const corner = Math.hypot(31, 19);
  const height = h - 0.35;
  const bands = Math.ceil(height / 0.75);
  const steps = 30;
  const sample = (x: number, y: number) => {
    const t = spans(x * dx + y * dy, w * dx + h * dy);
    let rgb = t <= 0.42
      ? compositeTextColor(mid, first, t / 0.42)
      : compositeTextColor(last, mid, (t - 0.42) / 0.58);
    const v = Math.hypot(x - 0.82 * w, y - 0.18 * h) / r;
    if (v < 0.16) {
      const t = v / 0.16;
      const a = 1 - 0.46 * t;
      rgb = compositeTextColor(compositeTextColor(secondary, glow, (0.54 * t) / a), rgb, a);
    } else if (v < 0.34) {
      rgb = compositeTextColor(secondary, rgb, 0.54 * (1 - (v - 0.16) / 0.18));
    }
    const x2 = x - (w - 19);
    const y2 = y - 7;
    if ((x2 / 31) ** 2 + (y2 / 19) ** 2 <= 1) {
      const v2 = Math.hypot(x2, y2) / corner;
      if (v2 < 0.38) {
        const t = v2 / 0.38;
        const a = 1 - 0.58 * t;
        rgb = compositeTextColor(compositeTextColor(secondary, spark, (0.42 * t) / a), rgb, a * 0.56);
      } else if (v2 < 0.72) {
        rgb = compositeTextColor(secondary, rgb, 0.42 * (1 - (v2 - 0.38) / 0.34) * 0.56);
      }
    }
    if (y >= height) rgb = compositeTextColor("FFFFFF", rgb, 0.22);
    return rgb;
  };
  return Array.from({ length: bands + 1 }, (_, index) => {
    const edge = index === bands;
    const row = edge ? height : (index * height) / bands;
    const thickness = edge ? 0.35 : height / bands;
    const stops = Array.from({ length: steps + 1 }, (_, stop) => ({
      offsetPct: (stop * 100) / steps,
      color: sample((stop * w) / steps, row + thickness / 2),
    }));
    return {
      ...base,
      id: `${base.id}.wash:neon-${index}`,
      yMm: base.yMm + row,
      heightMm: thickness,
      fill: { color: stops[0].color, angleDeg: 90, stops },
    };
  });
}

/** The visible slice of the Citrus ornament stays clipped to the shared strip. */
export function paintCitrusCompactMasthead(
  base: DecorativeShape,
  palette: { primary: string; secondary: string; paper: string },
  motif: number,
  defaultSurface: boolean,
): DecorativeShape[] {
  const { widthMm: width, heightMm: height } = base;
  if (height <= 0.35 || height > 8 || width < 44)
    throw Error("DOCX Next: Der Citrus-Kopf braucht eine geprüfte kompakte Höhe.");
  const primary = color(palette.primary, "FB7185");
  const secondary = color(palette.secondary, "FBBF24");
  const paper = color(palette.paper, "FFFDF9");
  const skin: DecorativeShape = defaultSurface ? {
    ...base,
    fill: { color: primary, angleDeg: 112, stops: [
      { color: primary, offsetPct: 0 },
      { color: primary, offsetPct: 48 },
      { color: secondary, offsetPct: 100 },
    ] },
  } : base;
  if (!motif) return [skin];
  const arc = (radius: number) => Array.from({ length: 17 }, (_, index) => {
    const y = (height * index) / 16;
    return [width - 12.5 - Math.sqrt(radius ** 2 - (y - height / 2) ** 2), y] as const;
  });
  const ring = [...arc(21.5), ...arc(18.3).reverse()]
    .map(([x, y], index) => `${index ? "L" : "M"} ${100 * x / width} ${100 * y / height}`)
    .join(" ");
  const shape = (id: string, path: string, opacity: number): DecorativeShape => ({
    ...base, id: `${base.id}.wash:${id}`, shape: "path", path, fill: { color: paper }, opacity,
  });
  const radians = (24 * Math.PI) / 180;
  const spokes = [-7, 0, 7].flatMap((shift, index) => {
    const path = washContour({
      rightMm: 5 - shift * Math.cos(radians),
      topMm: height / 2 - 14 + shift * Math.sin(radians),
      widthMm: 0.55, heightMm: 28, radii: [50, 50, 50, 50],
      angleDeg: 24, slot: "paper", opacity: 1,
    }, width, height);
    return path ? [shape(`citrus-spoke-${index}`, path, motif * (shift ? 0.48 : 0.76))] : [];
  });
  return [skin, shape("citrus-ring", ring, motif * 0.8 * 0.82), ...spokes];
}

export function paintCitrusCompactFooter(
  base: DecorativeShape,
  palette: { primary: string; secondary: string; paper: string },
): DecorativeShape[] {
  const primary = color(palette.primary, "FB7185");
  const secondary = color(palette.secondary, "FBBF24");
  const paper = color(palette.paper, "FFFDF9");
  if (base.heightMm <= 0.35)
    throw Error("DOCX Next: Die Citrus-Fussleiste ist zu flach.");
  return [
    { ...base, fill: { color: secondary, endColor: primary, angleDeg: 90 } },
    {
      ...base, id: `${base.id}-edge`, heightMm: 0.35,
      fill: {
        color: compositeTextColor(paper, secondary, 0.48),
        endColor: compositeTextColor(paper, primary, 0.48), angleDeg: 90,
      },
    },
  ];
}

/** First-page Sonne symbol extends beyond the compact band, clipped by paper. */
export function paintSolarSeal(
  base: DecorativeShape,
  palette: { ink?: string },
  strength: number,
): DecorativeShape[] {
  const opacity = Math.max(0, Math.min(1, strength * 3));
  if (!opacity) return [];
  const ink = color(palette.ink, "111827");
  const primary = base.fill?.color ?? "FACC15";
  const origin = { x: base.widthMm - 21.5, y: 2.9 };
  const ring = (id: string, diameter: number, stroke: number, fill: string): DecorativeShape => ({
    ...base,
    id: `${base.id}.wash:solar-${id}`,
    shape: "circle",
    xMm: origin.x - diameter / 2,
    yMm: origin.y - diameter / 2,
    widthMm: diameter,
    heightMm: diameter,
    clipToPage: true,
    repeat: "first",
    fill: stroke ? undefined : { color: fill },
    stroke: { color: fill, widthMm: stroke },
    opacity,
  });
  // Nonoverlapping regions use the same single alpha as the Web's radial stop.
  return [ring("outer", 13, 0.8, ink), ring("light", 11.4, 0.45, primary),
    ring("centre", 10.5, 0, ink)];
}

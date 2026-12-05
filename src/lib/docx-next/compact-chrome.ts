import {
  dossierFooterVisualHeightMmForOptions,
  dossierHeaderVisualHeightMmForOptions,
  effectiveDossierHeaderModeForOptions,
  type DossierChromeOptions,
} from "@/lib/dossier-chrome";
import type { DossierChromeDocumentContent } from "@/lib/dossier-chrome-content";
import { automaticBorderColor, dossierChromePaletteDefaults } from "@/lib/dossier-chrome-colors";
import { cvPalette } from "@/components/cv/palette";
import type { DocumentPart } from "./model";
import { color } from "./colors";
import {
  paintDefaultCompactMasthead,
  paintRuledCompactHeader,
  paintPrismCompactMasthead,
  paintOrbitCompactMasthead,
  paintCoveCompactMasthead,
  paintCoveCompactFooter,
  type RuledCompactHeaderPolicy,
  paintHorizonCompactMasthead,
  paintSolarSeal,
  paintGlowCompactMasthead,
  paintPaleCanopyMasthead,
  paintNeonCompactMasthead,
  paintCitrusCompactMasthead,
  paintCitrusCompactFooter,
  type CompactMastheadPolicy,
} from "./compact-masthead";
import { applyCvPaintedFooterReserve } from "./cv-painted-footer";

export type SourceCompactBandPolicy = {
  footerOpacity: number;
  defaultColors?: { header: string; footer: string };
  preserveUnsupportedChrome?: true;
  useResolvedPaletteDefaults?: true;
  motifsBelowBands?: true;
  /** In classic CV, keep the required empty footer story outside the body reserve. */
  emptyNativeFooterAtPageEdge?: true;
  /** The browser reserves compact chrome but deliberately suppresses its decoration. */
  geometryOnly?: true;
  /** Edge CV repeats its opaque chrome slice of the stationery rail. */
  edgeCvRail?: true;
  /** Warm-white stationery with a fine accent edge and an outlined central seal. */
  stationerySeal?: true;
  horizonBand?: true;
  solarSeal?: true;
  paleCanopy?: true;
  neonGlowMasthead?: true;
  glowMasthead?: true;
  defaultMasthead?: CompactMastheadPolicy;
  ruledCompactHeader?: RuledCompactHeaderPolicy;
  prismMasthead?: true;
  orbitMasthead?: true;
  coveCompactChrome?: "letter" | "cv";
  cornerCompactChrome?: true;
  transparentDefaultChrome?: true;
  /** Template gradient stops apply only to the shared default surface. */
  defaultGradient?: { angleDeg: number; middlePct: number };
  citrusChrome?: true;
  /** A distinct first-page template surface replaces the shared compact head. */
  headerContinuationOnly?: true;
};

/** Source-owned decorative bands. Word story distances never enlarge their paint.
 * Empty compact Web chrome has no implicit name. CV uses the shared band reserve.
 * Semantic/custom chrome requires a separate measured acceptance gate.
 */
export function composeSourceCompactBands(
  part: DocumentPart,
  options: DossierChromeOptions,
  content: DossierChromeDocumentContent,
  policy: SourceCompactBandPolicy,
  palette?: { template: string; colors: Record<string, string>; motifOpacity?: number },
) {
  const source = options.resolvedPalette ?? palette;
  const defaults =
    policy.useResolvedPaletteDefaults && source
      ? dossierChromePaletteDefaults(source.template, source.colors)
      : policy.defaultColors;
  const stationery = policy.stationerySeal && source ? cvPalette(source.colors) : undefined;
  const headerColor = options.headerBackgroundColor ?? stationery?.paper ?? defaults?.header;
  const footerColor = options.footerBackgroundColor ?? stationery?.paper ?? defaults?.footer;
  const incompatible = (reason: string) => {
    if (!policy.preserveUnsupportedChrome) throw Error(`DOCX Next compact chrome: ${reason}`);
  };
  if (
    options.headerMode !== "compact" ||
    effectiveDossierHeaderModeForOptions(options, 1) !== "compact" ||
    options.footerMode !== "compact" ||
    Object.values(content).some((text) => text?.trim()) ||
    options.headerGradientColor ||
    options.footerGradientColor ||
    !headerColor ||
    !footerColor
  )
    return incompatible(
      "Leere kompakte Kopf- und Fussstreifen benötigen eine Vollfarbe. Benutzertexte und andere Modi benötigen eine eigene Layoutprüfung.",
    );
  if (
    !Number.isFinite(policy.footerOpacity) ||
    policy.footerOpacity < 0 ||
    policy.footerOpacity > 1
  )
    throw Error("DOCX Next invalid compact footer opacity");
  const headerHeight = dossierHeaderVisualHeightMmForOptions(options);
  const continuationHeight = dossierHeaderVisualHeightMmForOptions(options, 1);
  const footerHeight = dossierFooterVisualHeightMmForOptions(options);
  const border = options.borderEnabled ? options.borderWidthMm : 0;
  if (
    ![headerHeight, continuationHeight, footerHeight, border].every(Number.isFinite) ||
    headerHeight !== continuationHeight ||
    headerHeight <= 0 ||
    footerHeight <= 0 ||
    headerHeight + footerHeight >= part.page.heightMm ||
    border < 0 ||
    border > Math.min(headerHeight, footerHeight)
  )
    return incompatible("Streifen und Trennlinien überschreiten die unterstützte Geometrie.");

  // Retain the renderer's existing empty header carrier: it owns page paint.
  // Replacing it with the renderer's exact-height empty story changes import
  // ordering of opaque page paper in supplementary Writer rendering.
  if ([...part.header, ...(part.firstHeader ?? [])].some((p) => p.runs.some((r) => r.text.trim())))
    return incompatible("Nichtleere Kopfzeile benötigt eine eigene Layoutprüfung.");
  part.footer = [];
  applyCvPaintedFooterReserve(part, options);
  if (policy.emptyNativeFooterAtPageEdge && part.id === "cv" && part.layout.mode === "classic") {
    // The painted surface is already reserved. Writer also reserves a native
    // story's distance even if the story carries no text. Its empty, exact
    // line stays below the visible body rather than taking space twice.
    part.page.footerDistanceMm = 0;
  }
  // Word PDF output can scale separately anchored shallow paint differently
  // despite equal saved extents. Reuse the existing single decorative page
  // asset so compact surfaces and their edge rules share one native transform.
  part.pagePaintComposition = "single-asset";
  part.pagePaintCoverage = "native-grid";
  // Source borders are horizontal band edges, never a full Word page border.
  part.chrome.borderColor = undefined;
  part.artwork = part.artwork.filter(
    (paint) => ![`${part.id}.artwork.header`, `${part.id}.artwork.footer`].includes(paint.id),
  );
  if (policy.geometryOnly) {
    if (policy.edgeCvRail && part.id === "cv" && source) {
      const colors = source.colors;
      part.headerShapes = [
        ...(part.headerShapes ?? []),
        ...[
          { id: "rail", xMm: 0, widthMm: 7, heightMm: headerHeight, fill: colors.primary ?? colors.accent ?? colors.secondary ?? colors.ink },
          { id: "signal", xMm: 7, widthMm: 1.2, heightMm: Math.min(29, headerHeight), fill: colors.accent ?? colors.secondary ?? colors.primary ?? colors.ink },
        ].map((shape) => ({
          kind: "decorative-shape" as const, id: `cv.compact.edge.${shape.id}`,
          semanticText: false as const, shape: "rect" as const,
          xMm: shape.xMm, yMm: 0, widthMm: shape.widthMm, heightMm: shape.heightMm,
          radiusMm: 0, opacity: 1, fill: { color: color(shape.fill, "111111") },
          stroke: { color: "000000", widthMm: 0 },
        })),
      ];
    }
    return;
  }
  const paint = (suffix: string, yMm: number, heightMm: number, fill: string, opacity: number) => {
    part.headerShapes = [
      ...(part.headerShapes ?? []),
      {
        kind: "decorative-shape",
        id: `${part.id}.compact.${suffix}`,
        semanticText: false,
        shape: "rect",
        xMm: 0,
        yMm,
        widthMm: part.page.widthMm,
        heightMm,
        radiusMm: 0,
        opacity,
        ...(policy.transparentDefaultChrome ? { paintLayer: 3 } : {}),
        ...(policy.headerContinuationOnly && suffix.startsWith("header")
          ? { repeat: "continuation" as const }
          : {}),
        fill: { color: fill },
        stroke: { color: "000000", widthMm: 0 },
      },
    ];
  };
  if (stationery) {
    if (headerHeight < 2 || footerHeight < 2 || border)
      return incompatible(
        "Das kompakte Rahmendekor braucht mindestens 2 mm und keine zusätzliche Trennlinie.",
      );
    const accent = color(stationery.accent, "8D6B2D");
    const paper = color(stationery.paper, "FCFBF8");
    for (const [zone, height, picked] of [
      ["header", headerHeight, options.headerBackgroundColor],
      ["footer", footerHeight, options.footerBackgroundColor],
    ] as const) {
      const isHeader = zone === "header";
      const top = isHeader ? 0 : part.page.heightMm - height;
      const edge = picked ? border : 0.28;
      paint(
        zone,
        top + (isHeader ? 0 : edge),
        height - edge,
        color(isHeader ? headerColor : footerColor, paper),
        1,
      );
      if (edge) paint(zone + "-edge", isHeader ? height - edge : top, edge, accent, 1);
      const center = isHeader ? height - edge - 0.17 : top + edge + 0.17;
      const diameter = 2.2 * Math.SQRT2 - 0.28;
      part.headerShapes!.push({
        kind: "decorative-shape",
        id: `${part.id}.compact.${zone}-seal`,
        semanticText: false,
        shape: "path",
        path: "M 50 0 L 100 50 L 50 100 L 0 50 L 50 0",
        xMm: (part.page.widthMm - diameter) / 2,
        yMm: center - diameter / 2,
        widthMm: diameter,
        heightMm: diameter,
        radiusMm: 0,
        opacity: 1,
        fill: { color: paper },
        stroke: { color: accent, widthMm: 0.28 },
      });
    }
    return;
  }
  const neonDefaultMasthead = policy.neonGlowMasthead && !options.headerBackgroundColor;
  if (neonDefaultMasthead && (headerHeight <= 0.35 || border))
    return incompatible("Das Neon-Band benötigt genügend Höhe und keine zusätzliche Trennlinie.");
  const defaultGradient =
    policy.defaultGradient &&
    (!options.headerBackgroundColor ||
      options.headerBackgroundColor.toLowerCase() === defaults?.header.toLowerCase())
      ? policy.defaultGradient
      : undefined;
  const citrus = policy.citrusChrome && source ? {
    primary: source.colors.primary ?? defaults?.header ?? headerColor,
    secondary: source.colors.secondary ?? defaults?.footer ?? footerColor,
    paper: source.colors.bg ?? "#fffdf9",
  } : undefined;
  if (citrus && (border || headerHeight <= 0.35 || headerHeight > 8 || footerHeight <= 0.35))
    return incompatible("Citrus unterstützt hier nur geprüfte kompakte Leisten ohne Zusatzrahmen.");
  if ((policy.cornerCompactChrome || policy.transparentDefaultChrome) && border &&
      (!options.headerBackgroundColor || !options.footerBackgroundColor))
    return incompatible("Die dekorativen Grundflächen benötigen bei Standardfarben keinen zusätzlichen Rahmen.");
  const headerBorder = defaultGradient ? 0 : border;
  // CSS border-box edges replace the surface in their strip; avoid double alpha.
  if (headerHeight > headerBorder && !(policy.paleCanopy && options.headerBackgroundColor)) {
    paint("header", 0, headerHeight - headerBorder, color(headerColor, "FFFFFF"),
      policy.transparentDefaultChrome && !options.headerBackgroundColor ? 0 : 1);
    if (citrus) {
      const shapes = part.headerShapes!;
      const base = shapes.pop()!;
      shapes.push(...paintCitrusCompactMasthead(
        base, citrus, palette?.motifOpacity ?? 1, !options.headerBackgroundColor,
      ));
    } else if (defaultGradient && source) {
      const shape = part.headerShapes!.at(-1)!;
      const { angleDeg, middlePct } = defaultGradient;
      const first = color(defaults?.header, "FFFFFF");
      const fallback = color(defaults?.footer, "FFFFFF");
      shape.fill = {
        color: first,
        angleDeg,
        stops: [
          { color: first, offsetPct: 0 },
          { color: color(source.colors.secondary, fallback), offsetPct: middlePct },
          { color: color(source.colors.accent, fallback), offsetPct: 100 },
        ],
      };
    } else if (!options.headerBackgroundColor && policy.glowMasthead && source) {
      const shapes = part.headerShapes!;
      const band = shapes.pop()!;
      shapes.push(...paintGlowCompactMasthead(band, {
        secondary: source.colors.secondary ?? cvPalette(source.colors).accent,
        paper: source.colors.bg ?? cvPalette(source.colors).paper,
      }));
    } else if (neonDefaultMasthead && source) {
      const shapes = part.headerShapes!;
      const band = shapes.pop()!;
      shapes.push(...paintNeonCompactMasthead(band, {
        primary: source.colors.primary ?? headerColor,
        secondary: source.colors.secondary ?? footerColor,
        paper: source.colors.bg ?? "#0d0b2b",
      }));
    } else if (policy.paleCanopy && source) {
      const shapes = part.headerShapes!;
      const band = shapes.pop()!;
      const colors = source.colors;
      shapes.push(...paintPaleCanopyMasthead(band, {
        secondary: colors.secondary ?? cvPalette(colors).accent,
        paper: cvPalette(colors).paper,
        accent: colors.accent ?? cvPalette(colors).accent,
      }));
    } else if (!options.headerBackgroundColor && policy.solarSeal && source) {
      const shapes = part.headerShapes!;
      shapes.push(...paintSolarSeal(shapes.at(-1)!, source.colors, palette?.motifOpacity ?? 0.25));
    } else if (!options.headerBackgroundColor && policy.horizonBand && source) {
      const shapes = part.headerShapes!;
      const band = shapes.pop()!;
      const colors = source.colors;
      shapes.push(
        ...paintHorizonCompactMasthead(
          band,
          {
            secondary: colors.secondary ?? defaults?.footer ?? cvPalette(colors).accent,
            paper: colors.bg ?? cvPalette(colors).paper,
          },
          // Match the authored CV motif opacity without changing letter paint.
          part.id === "cv" ? (palette?.motifOpacity ?? 1) : 1,
        ),
      );
    } else if (!options.headerBackgroundColor && policy.cornerCompactChrome) {
      const shapes = part.headerShapes!;
      const base = shapes.pop()!;
      const width = Math.min(20, base.widthMm / 2);
      shapes.push(
        { ...base, id: `${base.id}.wash:corner-left`, widthMm: width,
          shape: "path", path: "M 0 0 L 100 0 L 0 100" },
        { ...base, id: `${base.id}.wash:corner-right`, xMm: base.widthMm - width, widthMm: width,
          shape: "path", path: "M 100 0 L 100 100 L 0 100" },
      );
    } else if (!options.headerBackgroundColor && policy.coveCompactChrome === "letter" && source) {
      const shapes = part.headerShapes!;
      shapes.push(...paintCoveCompactMasthead(shapes.pop()!, source.colors));
    } else if (!options.headerBackgroundColor && policy.coveCompactChrome === "cv" && source) {
      const band = part.headerShapes!.at(-1)!;
      band.fill = { color: color(source.colors.primary, headerColor) };
    } else if (!options.headerBackgroundColor && policy.orbitMasthead && source) {
      const shapes = part.headerShapes!;
      shapes.push(...paintOrbitCompactMasthead(shapes.pop()!, source.colors, palette?.motifOpacity ?? 1));
    } else if (!options.headerBackgroundColor && policy.prismMasthead && source) {
      const shapes = part.headerShapes!;
      shapes.push(...paintPrismCompactMasthead(shapes.pop()!, source.colors));
    } else if (!options.headerBackgroundColor && policy.ruledCompactHeader && source) {
      const shapes = part.headerShapes!;
      shapes.push(...paintRuledCompactHeader(shapes.pop()!, policy.ruledCompactHeader, {
        primary: source.colors.primary,
        secondary: source.colors.secondary,
        paper: source.colors.bg ?? cvPalette(source.colors).paper,
      }));
    } else if (!options.headerBackgroundColor && policy.defaultMasthead && source) {
      const shapes = part.headerShapes!;
      const band = shapes.pop()!;
      const colors = source.colors;
      shapes.push(
        ...paintDefaultCompactMasthead(
          band,
          policy.defaultMasthead,
          {
            secondary: colors.secondary ?? defaults?.footer ?? cvPalette(colors).accent,
            paper: colors.bg ?? cvPalette(colors).paper,
          },
          palette?.motifOpacity ?? 1,
        ),
      );
    }
  }
  if (footerHeight > border)
    paint(
      "footer",
      part.page.heightMm - footerHeight + border,
      footerHeight - border,
      color(footerColor, "FFFFFF"),
      (policy.cornerCompactChrome || policy.transparentDefaultChrome) && !options.footerBackgroundColor
        ? 0 : policy.footerOpacity,
    );
  if (citrus && !options.footerBackgroundColor) {
    const shapes = part.headerShapes!;
    shapes.push(...paintCitrusCompactFooter(shapes.pop()!, citrus));
  }
  if (policy.coveCompactChrome && source && !options.footerBackgroundColor && footerHeight > border) {
    const shapes = part.headerShapes!;
    shapes.push(...paintCoveCompactFooter(shapes.pop()!, source.colors));
  }
  if (border) {
    const colors = options.resolvedPalette?.colors ?? {};
    const edge = color(
      options.borderColor ??
        automaticBorderColor({
          colors,
          palette: cvPalette(colors),
          headerBackground: headerColor,
          footerBackground: footerColor,
          headerGradient: null,
          footerGradient: null,
        }),
      "000000",
    );
    if (headerBorder) paint("header-edge", headerHeight - headerBorder, headerBorder, edge, 1);
    paint("footer-edge", part.page.heightMm - footerHeight, border, edge, policy.footerOpacity);
  }
}

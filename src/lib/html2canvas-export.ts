import { NEON_SHEET_FADE, NEON_SHEET_SPOTS } from "./neon-sheet-background";

const JPEG_DATA_URL = /^data:image\/jpe?g(?:;|,)/i;
const JPEG_HEADER_SCAN_BYTES = 64 * 1024;
const ICC_MARKER = "ICC_PROFILE";
const normalizedJpegCache = new Map<string, string>();
const clonedJpegSources = new WeakMap<HTMLImageElement, { input: string; output: string }>();

/** The raster checks can accept only a compatibility conversion actually made to this image. */
export function authoredRasterImageSource(image: HTMLImageElement): string | null {
  const src = image.getAttribute("src");
  const conversion = clonedJpegSources.get(image);
  return conversion && conversion.output === src ? conversion.input : src;
}

export const PDF_RASTER_CANVAS_EVENT = "cv-cover-charm:pdf-raster-canvas";

/**
 * Opt-in diagnostic at the exact html2canvas -> jsPDF boundary. Browser tests
 * and local investigations can inspect or save the raw raster without changing
 * normal exports or trying to patch a canvas prototype in html2canvas' iframe.
 */
export function emitPdfRasterCanvasDiagnostic(canvas: HTMLCanvasElement, page: HTMLElement) {
  if (typeof window === "undefined") return;
  if (document.documentElement.dataset.pdfRasterDiagnostics !== "true") return;
  window.dispatchEvent(
    new CustomEvent(PDF_RASTER_CANVAS_EVENT, {
      detail: { canvas, page },
    }),
  );
}

/**
 * Canvas-generated JPEGs are already browser-normalized and do not carry the
 * embedded ICC chunk that triggered the black-photo rasterization seen in
 * legacy/imported dossiers. Scan only the small JPEG header area so an old
 * multi-megabyte JSON photo does not have to be fully decoded just to decide
 * whether the compatibility guard is needed.
 */
export function jpegDataUrlHasIccProfile(src: string) {
  if (!JPEG_DATA_URL.test(src)) return false;
  const comma = src.indexOf(",");
  if (comma < 0) return false;

  const meta = src.slice(0, comma);
  const body = src.slice(comma + 1);
  try {
    if (/;base64/i.test(meta)) {
      const compact = body.replace(/\s/g, "");
      const maxChars = Math.ceil(JPEG_HEADER_SCAN_BYTES / 3) * 4;
      let chunk = compact.slice(0, maxChars);
      chunk = chunk.slice(0, chunk.length - (chunk.length % 4));
      if (!chunk) return false;
      return atob(chunk).includes(ICC_MARKER);
    }

    // URI-encoded JPEG data URLs are unusual here, but keep the detector safe
    // for imported hand-written JSON instead of assuming base64 unconditionally.
    return decodeURIComponent(body.slice(0, JPEG_HEADER_SCAN_BYTES * 3)).includes(ICC_MARKER);
  } catch {
    return false;
  }
}

function loadedLiveImageForClone(image: HTMLImageElement, src: string) {
  const frameElement = image.ownerDocument.defaultView?.frameElement;
  const liveDocument = frameElement?.ownerDocument;
  if (!liveDocument || liveDocument === image.ownerDocument) return null;

  for (const candidate of liveDocument.querySelectorAll<HTMLImageElement>("img")) {
    const candidateSrc = candidate.getAttribute("src") ?? candidate.src;
    if (candidateSrc !== src) continue;
    if (!candidate.complete || candidate.naturalWidth <= 0 || candidate.naturalHeight <= 0)
      continue;
    return candidate;
  }
  return null;
}

/**
 * html2canvas-pro arbeitet beim PDF-Export mit einem geklonten Dokument.
 * Einige ältere/importierte JPEG-Data-URLs enthalten ein eingebettetes
 * ICC-Farbprofil. Genau diese Bilder werden im Wegwerf-Clone einmal über den
 * Browser-Canvas in die bereits sichtbare RGB-Darstellung normalisiert.
 *
 * Neue Uploads laufen bereits durch readPhoto() und haben dieses Profil nicht
 * mehr. Sie werden hier bewusst NICHT nochmals als JPEG komprimiert. Für ein
 * mehrfach verwendetes Legacy-Foto wird das normalisierte Ergebnis gecacht.
 *
 * Wichtig: Der Clone kann beim onclone-Hook noch kein naturalWidth haben,
 * obwohl dasselbe Foto im Live-Dokument längst dekodiert und sichtbar ist.
 * Dann wird genau dieses bereits geladene Original als Rasterquelle benutzt.
 */
export function normalizeDataUrlJpegsForHtml2Canvas(root: HTMLElement) {
  const images: HTMLImageElement[] = [];
  if (root.tagName === "IMG") images.push(root as HTMLImageElement);
  images.push(...root.querySelectorAll<HTMLImageElement>("img"));

  for (const image of images) {
    const src = image.getAttribute("src") ?? image.src;
    if (!JPEG_DATA_URL.test(src)) continue;

    const cached = normalizedJpegCache.get(src);
    if (cached) {
      clonedJpegSources.set(image, { input: src, output: cached });
      image.src = cached;
      continue;
    }

    // Avoid a second lossy JPEG pass for normal uploads. The compatibility
    // re-encode is only needed for legacy ICC-bearing JPEG data URLs.
    if (!jpegDataUrlHasIccProfile(src)) continue;

    const rasterSource =
      image.complete && image.naturalWidth > 0 && image.naturalHeight > 0
        ? image
        : loadedLiveImageForClone(image, src);
    if (!rasterSource) continue;

    try {
      const canvas = image.ownerDocument.createElement("canvas");
      canvas.width = rasterSource.naturalWidth;
      canvas.height = rasterSource.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(rasterSource, 0, 0, canvas.width, canvas.height);
      const normalized = canvas.toDataURL("image/jpeg", 0.94);
      if (!normalized || normalized === "data:,") continue;

      normalizedJpegCache.set(src, normalized);
      clonedJpegSources.set(image, { input: src, output: normalized });
      image.src = normalized;
    } catch {
      // PDF-Export nie wegen eines optionalen Kompatibilitäts-Guards stoppen.
      // html2canvas erhält im Fehlerfall einfach das ursprüngliche Bild.
    }
  }
}

/**
 * Combined dossier exports can contain different templates at the same time.
 * Cover/Letter legacy CSS still reads html[data-dossier-template], so scope that
 * global selector only inside html2canvas' throw-away clone. The live document
 * keeps the editor route's own template and can no longer be hijacked by a
 * hidden renderer immediately before capture. CV identity and layout already
 * exist locally before pagination; its capture must not supply missing identity.
 */
export function scopeDossierTemplateForHtml2Canvas(root: HTMLElement) {
  if (root.closest('[data-dossier-document="cv"]')) return;
  const scope = root.closest<HTMLElement>("[data-dossier-template]");
  const template = scope?.dataset.dossierTemplate?.trim();
  if (!template) return;
  root.ownerDocument.documentElement.dataset.dossierTemplate = template;
}

/**
 * html2canvas-pro measures text ranges after CSS `zoom` has already affected
 * their coordinates and then applies the same zoom again while painting the
 * stacking context. Words therefore drift into the following spaces.
 *
 * CSS transforms do not have that problem because html2canvas temporarily
 * neutralizes them while measuring the cloned DOM. Preserve the visual scale
 * by translating zoom into an equivalent transform inside the throw-away
 * capture clone only.
 */
export function cssZoomAsTransform(zoom: number, transform: string) {
  return `scale(${zoom})${transform === "none" ? "" : ` ${transform}`}`;
}

/** Only an opacity filter has the same group-compositing semantics as opacity. */
export function cssOpacityFilterValue(filter: string): number | null {
  const match = /^opacity\(\s*(\d*\.?\d+)(%)?\s*\)$/.exec(filter);
  if (!match) return null;
  const value = Number(match[1]) / (match[2] ? 100 : 1);
  return Math.min(1, value);
}

/**
 * html2canvas does not implement CSS filters, including their stacking context.
 * Translate a lone opacity filter into equivalent group opacity in the clone.
 * This preserves both motif intensity and its position below later paper planes.
 * Mixed blur/contrast/saturation filters are not equivalent and remain untouched.
 */
export function normalizeOpacityFiltersForHtml2Canvas(root: HTMLElement) {
  const view = root.ownerDocument.defaultView;
  if (!view) return;
  for (const element of [root, ...root.querySelectorAll<HTMLElement>("*")]) {
    const style = view.getComputedStyle(element);
    const filterOpacity = cssOpacityFilterValue(style.filter);
    if (filterOpacity === null) continue;
    const opacity = Number(style.opacity) * filterOpacity;
    element.style.setProperty("opacity", String(opacity), "important");
    element.style.setProperty("filter", "none", "important");
    // Even opacity(1) establishes a stacking context in the browser. A neutral
    // transform makes that boundary explicit to html2canvas without moving it.
    if (opacity === 1 && style.transform === "none")
      element.style.setProperty("transform", "matrix(1, 0, 0, 1, 0, 0)", "important");
  }
}

/** A sharp horizontal inset shadow is exactly a stripe above the background. */
export function cssSharpInsetShadowGradient(shadow: string): string | null {
  const match = /^([a-z-]+\([^()]*\)) 0px (-?\d+(?:\.\d+)?)px 0px 0px inset$/i.exec(shadow);
  if (!match || Number(match[2]) === 0) return null;
  const offset = Number(match[2]);
  const direction = offset < 0 ? "top" : "bottom";
  const width = Math.abs(offset);
  return `linear-gradient(to ${direction}, ${match[1]} 0px, ${match[1]} ${width}px, transparent ${width}px, transparent 100%)`;
}

/** html2canvas interprets gradient dimensions as pixels, ignoring physical units. */
export function cssGradientAbsoluteLengths(image: string): string {
  const units: Record<string, number> = {
    mm: 96 / 25.4,
    cm: 96 / 2.54,
    in: 96,
    pt: 96 / 72,
    pc: 16,
    q: 96 / 101.6,
  };
  let result = "",
    depth = 0,
    quote = "";
  for (let i = 0; i < image.length; ) {
    const character = image[i];
    if (!quote && depth === 0) {
      const match = /^(?:repeating-)?(?:linear|radial|conic)-gradient\(/i.exec(image.slice(i));
      if (match) {
        let end = i + match[0].length,
          nesting = 1;
        while (end < image.length && nesting) {
          if (image[end] === "(") nesting++;
          if (image[end] === ")") nesting--;
          end++;
        }
        result += image
          .slice(i, end)
          .replace(
            /(^|[\s,(])(-?\d*\.?\d+)(mm|cm|in|pt|pc|q)\b/gi,
            (_match, prefix: string, value: string, unit: string) =>
              `${prefix}${Number((Number(value) * units[unit.toLowerCase()]).toFixed(6))}px`,
          );
        i = end;
        continue;
      }
    }
    result += character;
    if (quote) {
      if (character === "\\" && i + 1 < image.length) result += image[++i];
      else if (character === quote) quote = "";
    } else if (character === '"' || character === "'") quote = character;
    else if (character === "(") depth++;
    else if (character === ")") depth--;
    i++;
  }
  return result;
}

/** Preserve physical gradient stops and sharp inset stripes without layout changes. */
export function normalizeCssBackgroundsForHtml2Canvas(root: HTMLElement) {
  const view = root.ownerDocument.defaultView;
  if (!view) return;
  for (const element of [root, ...root.querySelectorAll<HTMLElement>("*")]) {
    const style = view.getComputedStyle(element);
    const backgroundImage = cssGradientAbsoluteLengths(style.backgroundImage);
    if (backgroundImage !== style.backgroundImage)
      element.style.setProperty("background-image", backgroundImage, "important");
    const gradient = cssSharpInsetShadowGradient(style.boxShadow);
    if (!gradient) continue;
    const layers = backgroundImage === "none" ? "" : `, ${backgroundImage}`;
    const properties = {
      "background-image": `${gradient}${layers}`,
      "background-size": `auto, ${style.backgroundSize}`,
      "background-position": `0% 0%, ${style.backgroundPosition}`,
      "background-repeat": `no-repeat, ${style.backgroundRepeat}`,
      "background-origin": `padding-box, ${style.backgroundOrigin}`,
      "background-clip": `padding-box, ${style.backgroundClip}`,
      "box-shadow": "none",
    };
    for (const [property, value] of Object.entries(properties))
      element.style.setProperty(property, value, "important");
  }
}

/** Preserve already rendered plain lines; this never assigns content to pages. */
function snapshotZoomedLines(roots: HTMLElement[], view: Window) {
  const lines: {
    span: HTMLElement;
    runs: { ink: HTMLElement; width: number; top: number; whitespace: boolean; zoom: number }[];
  }[] = [];
  const replacements: { element: HTMLElement; fragment: DocumentFragment; height: string }[] = [];
  const seen = new Set<HTMLElement>();
  const zoomedRoots = new Set(roots);
  for (const root of roots) {
    for (const element of [root, ...root.querySelectorAll<HTMLElement>("*")]) {
      if (seen.has(element)) continue;
      seen.add(element);
      const node = element.firstChild;
      if (element.childNodes.length !== 1 || node?.nodeType !== Node.TEXT_NODE) continue;
      const text = node.textContent ?? "";
      const style = view.getComputedStyle(element);
      // Complex inline formatting, justification, RTL and indents
      // retain the existing renderer. Ordinary plain blocks keep native widths.
      if (
        style.display !== "block" ||
        style.direction !== "ltr" ||
        !["left", "start"].includes(style.textAlign) ||
        Number.parseFloat(style.textIndent) !== 0
      )
        continue;
      const parts = [{ text: "", top: NaN, left: Infinity, right: -Infinity }];
      let offset = 0;
      const range = element.ownerDocument.createRange();
      for (const character of text) {
        range.setStart(node, offset);
        offset += character.length;
        range.setEnd(node, offset);
        const rect = range.getBoundingClientRect();
        let part = parts[parts.length - 1];
        if (rect.width > 0 && rect.height > 0) {
          if (Number.isFinite(part.top) && Math.abs(rect.top - part.top) > 1) {
            part = { text: "", top: NaN, left: Infinity, right: -Infinity };
            parts.push(part);
          }
          part.top = rect.top;
          part.left = Math.min(part.left, rect.left);
          part.right = Math.max(part.right, rect.right);
        }
        part.text += character;
      }
      if (
        parts.some((part) => !Number.isFinite(part.left) || Math.abs(part.left - parts[0].left) > 1)
      )
        continue;
      // New line/run spans also match broad native-role descendant selectors.
      // Preserve the measured typography explicitly: inheriting after wrapping
      // can otherwise turn an authored Georgia name into the dossier's Cabin.
      // This affects only html2canvas's disposable clone, never the live editor.
      const typography = [
        "font-family",
        "font-size",
        "font-weight",
        "font-style",
        "font-stretch",
        "font-variant",
        "font-kerning",
        "font-feature-settings",
        "font-variation-settings",
        "line-height",
        "letter-spacing",
        "word-spacing",
        "text-transform",
      ].map((property) => [property, style.getPropertyValue(property)] as const);
      const preserveTypography = (span: HTMLElement) => {
        for (const [property, value] of typography) {
          if (value) span.style.setProperty(property, value, "important");
        }
      };
      let zoom = 1;
      for (
        let ancestor: HTMLElement | null = element;
        ancestor;
        ancestor = ancestor.parentElement
      ) {
        if (!zoomedRoots.has(ancestor)) continue;
        const value = Number.parseFloat(view.getComputedStyle(ancestor).zoom);
        if (value > 0 && Number.isFinite(value)) zoom *= value;
      }
      const fragment = element.ownerDocument.createDocumentFragment();
      let lineOffset = 0;
      for (const [index, part] of parts.entries()) {
        if (index) fragment.append(element.ownerDocument.createElement("br"));
        const span = element.ownerDocument.createElement("span");
        span.style.cssText = "display:inline-block;white-space:nowrap";
        preserveTypography(span);
        const tokens = Array.from(part.text.matchAll(/\S+|\s+/gu)).map((match) => {
          range.setStart(node, lineOffset + match.index!);
          range.setEnd(node, lineOffset + match.index! + match[0].length);
          return {
            text: match[0],
            rect: range.getBoundingClientRect(),
            whitespace: !match[0].trim(),
          };
        });
        const runs = tokens.map((token, tokenIndex) => {
          const ink = element.ownerDocument.createElement("span");
          ink.style.cssText = "display:inline-block;white-space:pre;transform-origin:left top";
          preserveTypography(ink);
          ink.textContent = token.text;
          span.append(ink);
          const previous = tokens[tokenIndex - 1],
            next = tokens[tokenIndex + 1];
          const width = token.whitespace
            ? previous && next
              ? Math.max(0, next.rect.left - previous.rect.right)
              : 0
            : token.rect.width;
          if (token.whitespace) {
            ink.style.whiteSpace = "normal";
            ink.style.height = "0px";
          }
          // CSS zoom shapes glyphs at the used font size. A transform alone
          // shapes at the original size, then stretches a different glyph run.
          // Retain that used size and cancel only the removed zoom below.
          if (!token.whitespace && Math.abs(zoom - 1) > 0.0001) {
            for (const property of ["font-size", "letter-spacing", "word-spacing"]) {
              const value = Number.parseFloat(style.getPropertyValue(property));
              if (Number.isFinite(value))
                ink.style.setProperty(property, `${value * zoom}px`, "important");
            }
          }
          return { ink, width, top: token.rect.top, whitespace: token.whitespace, zoom };
        });
        fragment.append(span);
        lines.push({ span, runs });
        lineOffset += part.text.length;
      }
      // Preserve the measured flow footprint, including authored blank lines.
      replacements.push({ element, fragment, height: style.height });
    }
  }
  // Read every original line before changing intrinsic grid/flex sizing.
  for (const { element, fragment, height } of replacements) {
    element.style.setProperty("height", height, "important");
    element.replaceChildren(fragment);
  }
  return lines;
}

/** html2canvas omits box shadows. Paint the cover's zero-blur photo rings as borders. */
function normalizeCoverImageFramesForHtml2Canvas(root: HTMLElement, view: Window) {
  for (const image of root.querySelectorAll<HTMLElement>("[data-cover-image-frame]")) {
    const style = view.getComputedStyle(image);
    if (style.boxShadow === "none") continue;
    const shadows = style.boxShadow.split(/,(?![^(]*\))/).map((shadow) => {
      const parts = shadow.trim().match(/rgba?\([^)]*\)|-?[\d.]+px/g) ?? [];
      const [color, x, y, blur, spread] = parts;
      return {
        color,
        x: parseFloat(x),
        y: parseFloat(y),
        blur: parseFloat(blur),
        spread: parseFloat(spread),
      };
    });
    if (
      shadows.some(
        ({ color, x, y, blur, spread }) =>
          !color || x !== 0 || y !== 0 || blur !== 0 || !Number.isFinite(spread) || spread <= 0,
      )
    )
      continue;
    for (const { color, spread } of shadows.reverse()) {
      const ring = image.ownerDocument.createElement("div");
      ring.dataset.pdfImageFrame = "true";
      Object.assign(ring.style, {
        position: "absolute",
        pointerEvents: "none",
        opacity: style.opacity,
        inset: `-${spread}px`,
        boxSizing: "border-box",
        border: `${spread}px solid ${color}`,
        borderRadius: `${parseFloat(style.borderTopLeftRadius) + spread}px`,
      });
      image.parentElement?.append(ring);
    }
    image.style.boxShadow = "none";
  }
}

/**
 * CSS composites Neon's complete motif before applying its group opacity.
 * html2canvas instead applies that opacity to each background paint, darkening
 * the base and both radial layers separately. Precompose just this marked
 * background, retaining its original box and all ancestor opacity settings.
 */
function normalizeNeonBackgroundsForHtml2Canvas(root: HTMLElement, view: Window) {
  for (const element of root.querySelectorAll<HTMLElement>("[data-dossier-neon-background]")) {
    const style = view.getComputedStyle(element);
    const width = parseFloat(style.width),
      height = parseFloat(style.height);
    const colors = [element.dataset.neonPrimary, element.dataset.neonSecondary];
    if (!(width > 0 && height > 0) || colors.some((color) => !color)) continue;
    const canvas = element.ownerDocument.createElement("canvas");
    canvas.width = Math.ceil(width * 2);
    canvas.height = Math.ceil(height * 2);
    const context = canvas.getContext("2d");
    if (!context) continue;
    context.scale(2, 2);
    // Canvas gradients interpolate unpremultiplied colour. Fade each stop to
    // its own transparent RGB, matching CSS's premultiplied interpolation.
    const transparentColors = colors.map((color) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color!;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
      return `rgba(${r}, ${g}, ${b}, 0)`;
    });
    context.clearRect(0, 0, width, height);
    context.fillStyle = style.backgroundColor;
    context.fillRect(0, 0, width, height);
    for (let index = NEON_SHEET_SPOTS.length - 1; index >= 0; index--) {
      const x = NEON_SHEET_SPOTS[index].x * width;
      const y = NEON_SHEET_SPOTS[index].y * height;
      const radius = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) * NEON_SHEET_FADE;
      const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, colors[index]!);
      gradient.addColorStop(1, transparentColors[index]);
      context.fillStyle = gradient;
      context.fillRect(0, 0, width, height);
    }
    element.style.setProperty(
      "background-image",
      `url(${canvas.toDataURL("image/png")})`,
      "important",
    );
    element.style.setProperty("background-color", "transparent", "important");
    element.style.setProperty("background-size", "100% 100%", "important");
    element.style.setProperty("background-repeat", "no-repeat", "important");
  }
}

export function normalizeCssZoomForHtml2Canvas(root: HTMLElement) {
  // Every PDF path already runs this hook on html2canvas' cloned document.
  // Resolve the document-local template there before any computed-style reads,
  // then apply the existing image and CSS zoom compatibility normalization.
  scopeDossierTemplateForHtml2Canvas(root);
  normalizeDataUrlJpegsForHtml2Canvas(root);
  normalizeOpacityFiltersForHtml2Canvas(root);
  normalizeCssBackgroundsForHtml2Canvas(root);

  const view = root.ownerDocument.defaultView;
  if (!view) return;
  normalizeNeonBackgroundsForHtml2Canvas(root, view);
  normalizeCoverImageFramesForHtml2Canvas(root, view);

  // Snapshot every zoomed box before changing an ancestor. CSS zoom contributes
  // to used width and normal-flow height; transforms only affect painting.
  const boxes = [root, ...root.querySelectorAll<HTMLElement>("*")].flatMap((element) => {
    const style = view.getComputedStyle(element);
    const zoom = Number.parseFloat(style.zoom);
    if (!Number.isFinite(zoom) || zoom <= 0 || Math.abs(zoom - 1) < 0.0001) return [];
    const px = (value: string) => Number.parseFloat(value) || 0;
    const width = px(style.width);
    const height = px(style.height);
    const borderWidth =
      width +
      (style.boxSizing === "border-box"
        ? 0
        : px(style.paddingLeft) +
          px(style.paddingRight) +
          px(style.borderLeftWidth) +
          px(style.borderRightWidth));
    const borderHeight =
      height +
      (style.boxSizing === "border-box"
        ? 0
        : px(style.paddingTop) +
          px(style.paddingBottom) +
          px(style.borderTopWidth) +
          px(style.borderBottomWidth));
    return [
      {
        element,
        zoom,
        transform: style.transform,
        width: style.width,
        height: style.height,
        marginTop: px(style.marginTop) * zoom,
        marginLeft: px(style.marginLeft) * zoom,
        marginRight: px(style.marginRight) * zoom + borderWidth * (zoom - 1),
        marginBottom: px(style.marginBottom) * zoom + borderHeight * (zoom - 1),
      },
    ];
  });
  // CSS zoom rounds text metrics differently from a transform. Keep the live
  // line breaks and ink widths before converting zoom in this disposable clone.
  const lines = snapshotZoomedLines(
    boxes.map((box) => box.element),
    view,
  );
  for (const box of boxes) {
    const { element, zoom, transform } = box;
    element.style.setProperty("width", box.width, "important");
    element.style.setProperty("height", box.height, "important");
    for (const key of ["marginTop", "marginRight", "marginBottom", "marginLeft"] as const) {
      element.style.setProperty(
        key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`),
        `${box[key]}px`,
        "important",
      );
    }
    element.style.setProperty("zoom", "1", "important");
    element.style.setProperty("transform-origin", "0 0", "important");
    element.style.setProperty("transform", cssZoomAsTransform(zoom, transform), "important");
  }
  const adjustments = lines.flatMap(({ span, runs }) => {
    const cssWidth = Number.parseFloat(view.getComputedStyle(span).width);
    const scale = span.getBoundingClientRect().width / cssWidth;
    if (!(scale > 0) || !Number.isFinite(scale)) return [];
    return runs.map((run) => {
      const range = run.ink.ownerDocument.createRange();
      range.selectNodeContents(run.ink);
      return { ...run, scale, rect: range.getBoundingClientRect() };
    });
  });
  for (const { ink, width, scale, rect, whitespace, zoom } of adjustments) {
    if (whitespace) ink.style.width = `${width / scale}px`;
    else if (rect.width > 0) {
      ink.style.marginRight = `${(width - rect.width) / scale}px`;
      ink.style.transform = `scale(${width / rect.width}, ${1 / zoom})`;
      ink.style.position = "relative";
    }
  }
  // Read vertical positions after counter-scaling the glyphs; their text
  // ranges no longer have the original inline block's ascent.
  for (const { ink, top, scale, whitespace } of adjustments) {
    if (!whitespace) {
      const range = ink.ownerDocument.createRange();
      range.selectNodeContents(ink);
      ink.style.top = `${(top - range.getBoundingClientRect().top) / scale}px`;
    }
  }
}

import { hasReviewedDefaultOnlyStraightRubrics, registeredAppCvProfile } from "./docx-next/templates";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { CvCanvas } from "@/components/cv/CvCanvas";
import { cvSectionLayout, cvSectionOrder } from "@/components/cv/types";
import { FONT_STACKS } from "@/components/cover/types";
import { resolveDossierChromeSnapshot } from "./dossier-resolved-chrome";
import type { DossierAppSnapshot } from "./docx-next/source";
import {
  interiorMetricsKey,
  type ClassicCvBodyMetrics,
  type CvPersonalHeaderMetrics,
  type InteriorTextMetrics,
} from "./docx-next/interior-metrics";
import { cvDocumentZoom, cvReadingFlowZoom } from "./docx-next-cv-zoom.browser";
import { isolateMeasurementZoom } from "./docx-next-measurement-host.browser";
import { briefFontTextSupported } from "./docx-next/brief-fonts.browser";

const mm = (px: number) => (px * 25.4) / 96;

/** Measure the actual Web header's columns and text roles at the app boundary.
 * No PDF renderer, page screenshots, template-name geometry or fixed row heights.
 */
export async function captureCvPersonalHeaderMetrics(
  source: DossierAppSnapshot,
  profile: string,
  options: { allowMeasuredAutoPortrait?: true } = {},
): Promise<CvPersonalHeaderMetrics | undefined> {
  const personLayout = cvSectionLayout(source.cv.data, "person");
  if (
    source.settings.cvLayout !== "classic" ||
    source.cv.design.useElements ||
    cvSectionOrder(source.cv.data)[0] !== "person" ||
    personLayout.page !== 1 ||
    personLayout.width !== "full" ||
    personLayout.positioning !== "flow" ||
    personLayout.packing !== "rows"
  )
    return;
  if (
    (source.cv.data.person.foto && !options.allowMeasuredAutoPortrait) ||
    source.cv.design.personalInfoAligned === false
  )
    return;
  const fontKey = registeredAppCvProfile(source.cv.design.template)?.font ?? "sans";
  const wordFace = fontKey === "times" ? "Times New Roman" : "Arial";
  if (source.cv.design.font !== fontKey) return;
  if (!source.settings.chrome || !profile.startsWith(`brief-${fontKey}-v1;`))
    throw Error("DOCX Next: Persönliche Angaben benötigen frische Schriftmesswerte.");
  return withMeasuredClassicCv(source, (host) => {
    const header = host.querySelector<HTMLElement>("[data-cv-header]");
    const grid = header?.querySelector<HTMLElement>("[data-cv-contact-grid]");
    if (!header || !grid || getComputedStyle(grid).display !== "grid") return;
    // Bounding rectangles include editor preview transforms. CSS grid tracks
    // retain physical document geometry; exporting transformed widths wrapped
    // labels even though their unscaled Web text fitted on one line.
    const gridCss = getComputedStyle(grid);
    const firstTrackPx = parseFloat(gridCss.gridTemplateColumns);
    const columnGapPx = parseFloat(gridCss.columnGap) || 0;
    if (!Number.isFinite(firstTrackPx) || firstTrackPx <= 0) return;
    if (options.allowMeasuredAutoPortrait) {
      const widthPx = parseFloat(gridCss.width);
      // Keep headroom for the native picture rail and long contact labels.
      // Optional measurements never replace a flowing fallback in tight space.
      if (!Number.isFinite(widthPx) || firstTrackPx + columnGapPx > widthPx * 0.6) return;
    }
    const value = Array.from(
      grid.querySelectorAll<HTMLElement>("[data-cv-contact-value], [data-cv-personal-value]"),
    ).find((el) => el.getBoundingClientRect().left > grid.getBoundingClientRect().left + 1);
    if (!value) return;
    const personalGap = grid.querySelector("[data-cv-contact-grid-gap]");
    const result: CvPersonalHeaderMetrics = {
      version: 1,
      sourceKey: interiorMetricsKey(source),
      profile,
      valueOffsetMm: mm(firstTrackPx + columnGapPx),
      personalGapMm: personalGap ? mm(parseFloat(getComputedStyle(personalGap).height) || 0) : 0,
      contactTopGapMm: Math.max(0, mm(parseFloat(gridCss.marginTop) || 0)),
      paragraphs: {},
    };
    const canvas = document.createElement("canvas").getContext("2d");
    if (!canvas) throw Error("DOCX Next: Schriftmessung für persönliche Angaben fehlt.");
    const capture = (id: string, el: HTMLElement | null) => {
      if (!el) return;
      const css = getComputedStyle(el),
        text = el.textContent ?? "";
      if (!briefFontTextSupported(text))
        throw Error("DOCX Next: Nicht unterstützte persönliche Schriftzeichen.");
      const weight = Number(css.fontWeight);
      canvas.font = `${weight} 48px ${css.fontFamily}`;
      const actual = canvas.measureText(text).width;
      canvas.font = `${weight >= 600 ? 700 : 400} 48px ${FONT_STACKS[fontKey]}`;
      if (Math.abs(actual - canvas.measureText(text).width) > 0.001)
        throw Error("DOCX Next: Nicht unterstützte Ersatzschrift in persönlichen Angaben.");
      const channels = css.color
        .match(/[\d.]+/g)
        ?.slice(0, 3)
        .map(Number);
      if (!channels || channels.length !== 3)
        throw Error("DOCX Next: Ungültige persönliche Textfarbe.");
      const sizePt = parseFloat(css.fontSize) * 0.75;
      result.paragraphs[id] = {
        style: {
          font: wordFace,
          sizePt,
          color: channels
            .map((v) => Math.round(v).toString(16).padStart(2, "0"))
            .join("")
            .toUpperCase(),
          bold: weight >= 600,
          italic: css.fontStyle === "italic",
          underline: css.textDecorationLine.includes("underline"),
          trackingPt: (parseFloat(css.letterSpacing) || 0) * 0.75,
        },
        lineHeightPt: parseFloat(css.lineHeight) * 0.75,
        afterMm: mm(parseFloat(css.marginBottom) || 0),
      };
    };
    for (const el of grid.querySelectorAll<HTMLElement>("[data-dossier-field-id]")) {
      const id = el.dataset.dossierFieldId!;
      capture(id, el);
      if (el.hasAttribute("data-cv-personal-value"))
        capture(id + ".label", el.previousElementSibling as HTMLElement);
    }
    return result;
  });
}

/** Automatic Classic portraits use CSS shape dimensions, not the saved free-frame width. */
export async function captureClassicCvAutoPhotoWidth(source: DossierAppSnapshot): Promise<number> {
  if (
    !source.settings.chrome ||
    (!["brief", "serioes", "modern"].includes(source.cv.design.template) &&
      !registeredAppCvProfile(source.cv.design.template)) ||
    source.settings.cvLayout !== "classic"
  )
    throw Error("DOCX Next: Keine Classic-CV-Messfläche für das automatische Foto.");
  return withMeasuredClassicCv(source, (host) => {
    const photo = host.querySelector<HTMLElement>(
      '[data-cv-page="0"] [data-cv-photo]:not([data-cv-photo-free])',
    );
    // Sheet-relative rectangles include row-level CSS zoom but cancel
    // any preview scale applied to the entire A4 sheet.
    const sheet = photo?.closest("[data-cv-page]")?.getBoundingClientRect();
    const width =
      photo && sheet?.width ? (photo.getBoundingClientRect().width * 210) / sheet.width : NaN;
    if (!Number.isFinite(width) || width < 15 || width > 60)
      throw Error("DOCX Next: Ungültige Classic-CV-Fotobreite.");
    return width;
  });
}

/** The live first header can have its own lead and a narrower photo row than the body. */
export async function captureClassicCvBody(
  source: DossierAppSnapshot,
): Promise<ClassicCvBodyMetrics> {
  if (!source.settings.chrome || source.settings.cvLayout !== "classic")
    throw Error("DOCX Next: Classic-CV-Messfläche fehlt.");
  return withMeasuredClassicCv(source, (host) => {
    const sheet = host.querySelector<HTMLElement>('[data-cv-page="0"]')!;
    const main = sheet?.querySelector<HTMLElement>("[data-cv-main]");
    const header = main?.querySelector<HTMLElement>("[data-cv-header]");
    const frame = sheet?.getBoundingClientRect();
    const body = main?.getBoundingClientRect();
    const heading = header?.getBoundingClientRect();
    if (!frame?.width || !frame.height || !body?.width || !heading?.height)
      throw Error("DOCX Next: Classic-CV-Seitengeometrie fehlt.");
    const horizontal = 210 / frame.width;
    const vertical = 297 / frame.height;
    const photo = header?.querySelector<HTMLElement>("[data-cv-photo]")?.getBoundingClientRect();
    const headerCss = getComputedStyle(header!);
    const rightPhoto = headerCss.flexDirection === "row-reverse";
    return {
      firstTopMm: (heading.top - frame.top) * vertical,
      headerHeightMm: heading.height * vertical,
      headerAfterMm: Math.max(0, mm(parseFloat(headerCss.marginBottom) || 0)),
      headerContentInsetLeftMm: mm(
        parseFloat(headerCss.paddingLeft) + parseFloat(headerCss.borderLeftWidth),
      ),
      headerContentInsetRightMm: mm(
        parseFloat(headerCss.paddingRight) + parseFloat(headerCss.borderRightWidth),
      ),
      leftMm: (body.left - frame.left) * horizontal,
      rightMm: (frame.right - body.right) * horizontal,
      ...(photo
        ? {
            ...(rightPhoto
              ? { rightPhotoInsetMm: Math.max(0, (body.right - photo.right) * horizontal) }
              : { leftPhotoInsetMm: Math.max(0, (photo.left - body.left) * horizontal) }),
            photoYOffsetMm: Math.max(0, (photo.top - heading.top) * vertical),
          }
        : {}),
    };
  });
}

/** Positive, physical DOM gaps on a continuous classic two-track dated entry.
 * The native table owns the gap, not the editor's visual scaling or text. */
export async function captureClassicDatedEntryGaps(
  source: DossierAppSnapshot,
): Promise<InteriorTextMetrics["cvDatedEntryGaps"]> {
  if (
    !registeredAppCvProfile(source.cv.design.template)?.measureDefaultDatedEntryGaps ||
    source.settings.cvLayout !== "classic" || source.cv.design.useElements ||
    !cvSectionOrder(source.cv.data).every((key) => {
      const l = cvSectionLayout(source.cv.data, key);
      return l.width === "full" && l.positioning === "flow" && l.packing === "rows";
    })
  ) return;
  return withMeasuredClassicCv(source, (host) => {
    const result: NonNullable<InteriorTextMetrics["cvDatedEntryGaps"]> = {};
    const visited = new Set<string>();
    for (const row of host.querySelectorAll<HTMLElement>("[data-cv-page] [data-cv-entry]")) {
      const css = getComputedStyle(row);
      if (css.display !== "flex" || css.flexDirection !== "row" || row.children.length !== 2) continue;
      const [date, content] = Array.from(row.children) as HTMLElement[];
      const dateId = date.dataset.dossierFieldId;
      if (!dateId?.startsWith("cv.entry.") || !dateId.endsWith(".date") || !date.textContent?.trim()) continue;
      const id = dateId.slice(0, -5);
      if (visited.has(id)) {
        delete result[id];
        continue;
      }
      visited.add(id);
      const box = row.closest("[data-cv-page]")?.getBoundingClientRect();
      if (!box?.height) continue;
      const contentNodes = Array.from(content.children) as HTMLElement[];
      if (!contentNodes.length || contentNodes.some((node) => !node.dataset.dossierFieldId?.startsWith(id + "."))) continue;
      const bounds = contentNodes.map((n) => n.getBoundingClientRect());
      const scale = 297 / box.height;
      const rowZoom = cvDocumentZoom(row);
      const tailMm = (parseFloat(css.marginBottom) || 0) * (25.4 / 96) * rowZoom;
      const fields = contentNodes.map((node, index) => ({
        id: node.dataset.dossierFieldId!,
        text: (node.textContent ?? "").trim(),
        afterMm: index === bounds.length - 1 ? 0 : (bounds[index + 1].top - bounds[index].bottom) * scale,
      }));
      if (!Number.isFinite(tailMm) || tailMm < 0 || tailMm > 5 ||
          fields.some((f) => !f.text || !Number.isFinite(f.afterMm) || f.afterMm < -0.05 || f.afterMm > 4))
        continue;
      result[id] = { tailMm, fields: fields.map((f) => ({ ...f, afterMm: Math.max(0, f.afterMm) })) };
    }
    return result;
  });
}

/** Measure supported, unwrapped entry glyph advance without changing the native
 * paragraph settings or attempting to imitate wrapping with the browser. */
export async function captureClassicEntryAdvances(
  source: DossierAppSnapshot,
): Promise<InteriorTextMetrics["cvEntryAdvances"]> {
  const profile = registeredAppCvProfile(source.cv.design.template);
  const measuredFont = profile?.font ?? "sans";
  if (!profile?.measureDefaultEntryAdvance ||
      source.cv.design.font !== measuredFont || source.settings.cvLayout !== "classic" ||
      source.cv.design.useElements || !cvSectionOrder(source.cv.data).every((key) => {
        const layout = cvSectionLayout(source.cv.data, key);
        return layout.width === "full" && layout.positioning === "flow" && layout.packing === "rows";
      })) return;
  return withMeasuredClassicCv(source, (host) => {
    const result: NonNullable<InteriorTextMetrics["cvEntryAdvances"]> = {};
    const seen = new Set<string>();
    const canvas = document.createElement("canvas").getContext("2d");
    if (!canvas) return result;
    for (const node of host.querySelectorAll<HTMLElement>("[data-cv-page] [data-dossier-field-id]")) {
      const id = node.dataset.dossierFieldId!;
      if (!id.startsWith("cv.entry.") ||
          (id.endsWith(".date") && !profile.measureDefaultEntryDateAdvance)) continue;
      if (seen.has(id)) { delete result[id]; continue; }
      seen.add(id);
      const text = (node.textContent ?? "").trim();
      if (!text || text.length < 6 || /[\r\n\t]/.test(text) || !briefFontTextSupported(text)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const glyph = range.getBoundingClientRect(), width = node.parentElement?.getBoundingClientRect().width;
      if (range.getClientRects().length !== 1 || !width || !glyph.width || glyph.width > width * 0.74)
        continue;
      const css = getComputedStyle(node), weight = Number(css.fontWeight);
      const bold = weight >= 600, italic = css.fontStyle === "italic";
      const sizePt = parseFloat(css.fontSize) * 0.75 * cvDocumentZoom(node);
      if (!Number.isFinite(sizePt) || sizePt < 8 || sizePt > 16 ||
          !Number.isFinite(weight) || Math.abs(parseFloat(css.letterSpacing) || 0) > 0.02) continue;
      canvas.font = `${italic ? "italic" : "normal"} ${weight} 48px ${css.fontFamily}`;
      const widthSource = canvas.measureText(text).width;
      canvas.font = `${italic ? "italic" : "normal"} ${bold ? 700 : 400} 48px ${FONT_STACKS[measuredFont]}`;
      if (Math.abs(widthSource - canvas.measureText(text).width) > 0.01) continue;
      result[id] = { text, sizePt, bold, italic };
    }
    return result;
  });
}

/** Capture opted-in display properties without changing any printable value. */
export async function captureDefaultCvRubricDisplay(
  source: DossierAppSnapshot,
): Promise<InteriorTextMetrics["cvRubricDisplay"]> {
  const policy = registeredAppCvProfile(source.cv.design.template)?.reviewedDefaultRubricCasing ??
    (hasReviewedDefaultOnlyStraightRubrics(source.cv.design.template) ? "caps" : undefined);
  if (!policy || source.settings.cvLayout !== "classic" || source.cv.design.useElements ||
      source.cv.design.sectionTitlePill || !cvSectionOrder(source.cv.data).every((key) => {
        const shape = cvSectionLayout(source.cv.data, key);
        return shape.positioning === "flow" && shape.packing === "rows" && shape.width === "full";
      })) return;
  return withMeasuredClassicCv(source, (host) => {
    const result: NonNullable<InteriorTextMetrics["cvRubricDisplay"]> = {};
    const seen = new Set<string>();
    for (const node of host.querySelectorAll<HTMLElement>(
      "[data-cv-page] [data-cv-section-title][data-dossier-field-id]",
    )) {
      const id = node.dataset.dossierFieldId!;
      if (seen.has(id)) { delete result[id]; continue; }
      seen.add(id);
      const text = node.textContent?.trim();
      if (!text || text.length > 40 || !briefFontTextSupported(text) || text.toUpperCase().length !== text.length)
        continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const css = getComputedStyle(node);
      if (css.textTransform !== "uppercase" || range.getClientRects().length !== 1) continue;
      const trackingPt = parseFloat(css.letterSpacing) * 0.75 * cvDocumentZoom(node);
      result[id] = { text, ...(policy === "caps-and-tracking" &&
        Number.isFinite(trackingPt) && trackingPt >= 0 && trackingPt <= 1.6 ? { trackingPt } : {}) };
    }
    return result;
  });
}

/** Character and baseline metrics from the regular Classic flow. Unsupported
 * fonts, duplicate fragments and mismatched semantic text keep native defaults. */
export async function capturePlainClassicTextMetrics(
  source: DossierAppSnapshot,
  profile: string,
  options: { includeFlowScale?: true; entriesOnly?: true; rulesOnly?: true } = {},
): Promise<InteriorTextMetrics | undefined> {
  const classicProfile = registeredAppCvProfile(source.cv.design.template);
  const classicFont = source.cv.design.template === "brief" && source.cv.design.font === "freundlich"
    ? "freundlich" : (classicProfile?.font ?? "sans");
  const wordFace = classicFont === "freundlich" ? "Trebuchet MS" : classicFont === "times" ? "Times New Roman" : "Arial";
  if (
    (!["brief", "modern"].includes(source.cv.design.template) &&
      !classicProfile?.measurePlainClassicFlow &&
      !(options.entriesOnly && classicProfile?.measureClassicEntriesOnly) &&
      !(options.rulesOnly && (classicProfile?.reviewedDefaultStraightRubricRuleLeadMm !== undefined ||
        hasReviewedDefaultOnlyStraightRubrics(source.cv.design.template)))) ||
    source.settings.cvLayout !== "classic" ||
    source.cv.design.useElements ||
    (!options.entriesOnly && source.cv.design.sectionTitlePill) ||
    !cvSectionOrder(source.cv.data).every((key) => {
      const layout = cvSectionLayout(source.cv.data, key);
      return layout.width === "full" && layout.positioning === "flow" && layout.packing === "rows";
    }) ||
    source.cv.design.font !== classicFont ||
    !profile.startsWith(`brief-${classicFont}-v1;`) ||
    !source.settings.chrome
  )
    return;
  return withMeasuredClassicCv(
    source,
    (host) => {
      const textRoles: NonNullable<InteriorTextMetrics["textRoles"]> = {};
      const result: InteriorTextMetrics = {
        version: 1,
        sourceKey: interiorMetricsKey(source),
        profile,
        headers: {},
        textRoles,
        ...(options.includeFlowScale ? { cvFlowScale: cvReadingFlowZoom(host) } : {}),
      };
      const canvas = document.createElement("canvas").getContext("2d");
      if (!canvas) return result;
      const naturalLineHeights = new Map<string, number>();
      const seen = new Set<string>();
      const plainCvRules: NonNullable<InteriorTextMetrics["plainCvRules"]> = {};
      result.plainCvRules = plainCvRules;
      const reviewedInk: NonNullable<InteriorTextMetrics["reviewedStraightCvRuleInk"]> = {};
      if (options.rulesOnly && classicFont === "sans" && classicProfile?.measureDefaultStraightRubricInk)
        result.reviewedStraightCvRuleInk = reviewedInk;
      for (const node of host.querySelectorAll<HTMLElement>(
        "[data-cv-page] [data-dossier-field-id]",
      )) {
        const id = node.dataset.dossierFieldId!;
        if (!/^(cv\.(entry|section)\.|cv\.documentTitle$|cv\.person\.name$)/.test(id)) continue;
        if (options.entriesOnly && !id.startsWith("cv.entry.")) continue;
        if (options.rulesOnly && !node.hasAttribute("data-cv-section-title")) continue;
        if (seen.has(id)) {
          delete textRoles[id];
          delete plainCvRules[id];
          delete reviewedInk[id];
          continue;
        }
        seen.add(id);
        const css = getComputedStyle(node);
        const text = (node.textContent ?? "").trim();
        if (!text || !briefFontTextSupported(text) || !node.getBoundingClientRect().width) continue;
        const weight = Number(css.fontWeight);
        const scale = cvDocumentZoom(node);
        const sizePt = parseFloat(css.fontSize) * 0.75 * scale;
        const lineHeightPt = parseFloat(css.lineHeight) * 0.75 * scale;
        const syntax = css.fontStyle === "italic" ? "italic" : "normal";
        if (
          (![400, 500, 600, 700, 800, 900].includes(weight) &&
            !(options.includeFlowScale &&
              (weight === 650 || registeredAppCvProfile(source.cv.design.template)
                ?.extraClassicTextWeights?.includes(weight))) &&
            !(options.rulesOnly && [650, 750, 760, 780].includes(weight))) ||
          !Number.isFinite(sizePt) ||
          sizePt < 5 ||
          sizePt > 72 ||
          !Number.isFinite(lineHeightPt) ||
          lineHeightPt <= 0
        )
          continue;
        canvas.font = `${syntax} ${weight} 48px ${css.fontFamily}`;
        const actual = canvas.measureText(text).width;
        canvas.font = `${syntax} ${weight >= 600 ? 700 : 400} 48px ${FONT_STACKS[classicFont]}`;
        if (Math.abs(actual - canvas.measureText(text).width) > 0.01) continue;
        const channels = css.color.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\)$/);
        if (!channels) continue;
        const fontKey = `${syntax} ${weight} ${css.fontSize} ${css.fontFamily}`;
        let normalLinePx = naturalLineHeights.get(fontKey);
        if (normalLinePx === undefined) {
          // Word's proportional leading is relative to the font's own line box,
          // not to the point size. Measure native browser leading for this face.
          const normalLine = document.createElement("span");
          normalLine.style.cssText =
            "position:fixed;display:block;white-space:nowrap;line-height:normal";
          normalLine.style.fontFamily = css.fontFamily;
          normalLine.style.fontWeight = css.fontWeight;
          normalLine.style.fontSize = css.fontSize;
          normalLine.style.fontStyle = syntax;
          normalLine.textContent = "Äg";
          host.append(normalLine);
          normalLinePx = normalLine.getBoundingClientRect().height;
          normalLine.remove();
          naturalLineHeights.set(fontKey, normalLinePx);
        }
        textRoles[id] = {
          ...(normalLinePx > 0
            ? { relativeLeading: parseFloat(css.lineHeight) / normalLinePx }
            : {}),
          text,
          style: {
            font: wordFace,
            sizePt,
            color: channels
              .slice(1)
              .map((v) => Number(v).toString(16).padStart(2, "0"))
              .join("")
              .toUpperCase(),
            bold: weight >= 600,
            italic: syntax === "italic",
            underline: css.textDecorationLine.includes("underline"),
            trackingPt: (parseFloat(css.letterSpacing) || 0) * 0.75 * scale,
            allCaps: css.textTransform === "uppercase",
          },
          lineHeightPt,
        };
        if (
          // The flowing paint surface below is an Arial-only measured
          // contract. Other fonts retain their existing native Word borders.
          classicFont !== "sans" ||
          !node.hasAttribute("data-cv-section-title") ||
          source.cv.design.headingRule === "short" ||
          (!options.rulesOnly && source.cv.design.headingRule === "none")
        )
          continue;
        const rule = node.parentElement?.querySelector<HTMLElement>('[data-cv-accent="section"]');
        const sheet = node.closest("[data-cv-page]")?.getBoundingClientRect();
        const main = node.closest("[data-cv-main]")?.getBoundingClientRect();
        if (!rule || !sheet?.width || !sheet.height || !main) continue;
        const title = node.getBoundingClientRect(),
          bar = rule.getBoundingClientRect();
        const rs = getComputedStyle(rule);
        const fill = rs.backgroundColor.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\)$/);
        const opacity = Number(rs.opacity);
        const range = document.createRange();
        range.selectNodeContents(node);
        if (
          !fill ||
          !opacity ||
          !bar.width ||
          !bar.height ||
          range.getClientRects().length !== 1 ||
          (!options.rulesOnly && Math.abs(node.parentElement!.getBoundingClientRect().left - main.left) > 1) ||
          Math.abs(bar.right - main.right) > 1
        )
          continue;
        if (result.reviewedStraightCvRuleInk) {
          // Measure the same native face at a fixed 10pt; the model then
          // applies the actual native half-point size and explicit tracking.
          // Use both glyph extent and cursor advance so no line touches ink.
          const width = (value: string, bold: boolean) => {
            canvas.font = (bold ? "700" : "400") + " 13.333333px " + FONT_STACKS.sans;
            const m = canvas.measureText(value);
            return mm(Math.max(m.width, m.actualBoundingBoxLeft + m.actualBoundingBoxRight));
          };
          reviewedInk[id] = { text, regularMm: width(text, false), boldMm: width(text, true),
            capsMm: width(text.toUpperCase(), false), capsBoldMm: width(text.toUpperCase(), true) };
        }
        const xMm = 210 / sheet.width,
          yMm = 297 / sheet.height;
        const gapMm = Math.max(0, bar.left - title.right) * xMm;
        plainCvRules[id] = {
          variant: "rule",
          widthMm: title.width * xMm,
          rowWidthMm: (bar.right - title.left) * xMm,
          heightMm: title.height * yMm,
          paddingXMm: 0,
          paddingYMm: 0,
          outlineMm: 0,
          ink: textRoles[id].style.color,
          rule: {
            color: fill
              .slice(1)
              .map((v) => Number(v).toString(16).padStart(2, "0"))
              .join("")
              .toUpperCase(),
            gapMm,
            heightMm: bar.height * yMm,
            opacity,
          },
        };
      }
      return result;
    },
    { isolateZoom: true },
  );
}

async function withMeasuredClassicCv<T>(
  source: DossierAppSnapshot,
  measure: (host: HTMLElement) => T,
  options: { isolateZoom?: boolean } = {},
): Promise<T> {
  const chrome = resolveDossierChromeSnapshot(source, source.settings.chrome!).cv;
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-20000px;top:0;width:210mm;pointer-events:none";
  document.body.append(host);
  if (options.isolateZoom) isolateMeasurementZoom(host);
  const root = createRoot(host);
  try {
    flushSync(() =>
      root.render(
        <CvCanvas
          data={source.cv.data}
          design={source.cv.design}
          elements={source.cv.elements}
          elementStyles={source.cv.elementStyles}
          chromeOptions={chrome.options}
          chromeContact={chrome.contact}
          manageGlobalTemplateScope={false}
          exportMode
        />,
      ),
    );
    await document.fonts.ready;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    return measure(host);
  } finally {
    flushSync(() => root.unmount());
    host.remove();
  }
}

import { authoredRasterImageSource } from "@/lib/html2canvas-export";
import { letterPageOverflows, printableTextClips } from "@/components/letter/preflight";
import { readPdfChromeTextContract, type PdfChromeTextField } from "@/lib/pdf-chrome-text-contract";
import { readCvPdfTextContract } from "@/lib/cv-pdf-text-contract";
import { readCoverPdfTextContract } from "@/lib/cover-pdf-text-contract";

import {
  pdfImageSourceKey,
  readPdfVisualContract,
  type PdfVisualBlock,
  type PdfVisualContract,
} from "@/lib/pdf-visual-contract";

export type PdfPreflightStatus = "pending" | "pass" | "advisory" | "blocked";
export type PdfDocumentKind = "letter" | "dossier";
export type PdfPreflightIssue = {
  code: string;
  documentKind: "letter" | "cv" | "cover";
  pageIndex?: number;
  severity: "pending" | "advisory" | "blocked";
  element?: string;
  message: string;
  overridePermitted: boolean;
};
export type PdfPreflightResult = {
  status: PdfPreflightStatus;
  issues: PdfPreflightIssue[];
  /** Current DOM, physical geometry and computed typography; never stored. */
  signature: string;
};

export function pdfContentHash(text: string): string {
  let hash = 2166136261;
  for (const char of text.replace(/\s+/g, ""))
    hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619);
  return (hash >>> 0).toString(16);
}

const outside = (a: DOMRect, b: DOMRect) =>
  a.left < b.left - 1.5 ||
  a.right > b.right + 1.5 ||
  a.top < b.top - 1.5 ||
  a.bottom > b.bottom + 1.5;

function pdfAssetFramesOutsidePage(page: HTMLElement, pageRect = page.getBoundingClientRect()) {
  const frames = page.hasAttribute("data-cv-page")
    ? Array.from(
        page.querySelectorAll<HTMLElement>(
          "[data-cv-free-section], [data-cv-elements] [data-block-id], [data-cv-photo]",
        ),
      )
    : page.hasAttribute("data-letter-page")
      ? Array.from(
          page.querySelectorAll<HTMLElement>("[data-letter-free-elements] [data-block-id]"),
        )
      : Array.from(page.querySelectorAll<HTMLImageElement>("[data-block-id] img")).map(
          // The cover image can deliberately extend beyond its crop frame.
          (image) => image.closest<HTMLElement>("[data-block-id]")!,
        );
  return frames.some((frame) => outside(frame.getBoundingClientRect(), pageRect));
}

const transparentInk = (color: string) =>
  /^rgba\([^)]*,\s*0(?:\.0+)?\)$|\/\s*0(?:\.0+)?\s*\)$/.test(color);

function letterBodyText(sheet: HTMLElement) {
  return sheet.querySelector<HTMLElement>('[data-letter-pdf-richtext="body"]')?.innerText ?? "";
}

function requiredLetterTextIsHidden(sheet: HTMLElement) {
  for (const container of sheet.querySelectorAll<HTMLElement>(
    '[data-letter-pdf-richtext="body"], [data-letter-footer-attachments]',
  )) {
    const walker = sheet.ownerDocument.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (!node.textContent?.trim()) continue;
      for (let parent = node.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (
          style.display === "none" ||
          style.visibility === "hidden" ||
          Number(style.opacity) === 0 ||
          transparentInk(style.color)
        )
          return true;
        if (parent === sheet) break;
      }
    }
  }
  return false;
}

/** Read the same production renderer's semantic text, ignoring only the
 * offscreen probe wrapper. Page-context selectors still apply inside it. */
function semanticText(element: HTMLElement, boundary: HTMLElement, source = false): string {
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const text: string[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    let hidden = false;
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      const css = getComputedStyle(parent);
      // Page-context display:none deliberately suppresses first/final sections.
      // Invisible ink inside a source probe must not erase its required value.
      if (
        css.display === "none" ||
        (!source &&
          (css.visibility === "hidden" || Number(css.opacity) === 0 || transparentInk(css.color)))
      )
        hidden = true;
      if (parent === boundary) break;
    }
    if (!hidden) text.push(node.textContent ?? "");
  }
  return text.join("").replace(/\s+/g, "");
}

function missingLetterSemantics(
  letter: HTMLElement,
  sheet: HTMLElement,
  index: number,
  final: boolean,
) {
  const name = `${index === 0 ? "first" : "continuation"}-${final ? "final" : "flow"}`;
  const probe = letter.querySelector<HTMLElement>(`[data-letter-pagination-probe="${name}"]`);
  if (!probe) return ["measurement-source"];
  const missing: string[] = [];
  for (const attribute of [
    "data-letter-pdf-text",
    "data-letter-integrated-contact",
    "data-dossier-continuation-contact",
    "data-dossier-header",
    "data-dossier-footer",
    "data-dossier-field-id",
  ]) {
    const expectedNodes = Array.from(probe.querySelectorAll<HTMLElement>(`[${attribute}]`));
    for (const expected of expectedNodes) {
      const text = semanticText(expected, probe, true);
      if (!text) continue;
      const value = expected.getAttribute(attribute)!;
      const actual = Array.from(
        sheet.querySelectorAll<HTMLElement>(`[${attribute}="${CSS.escape(value)}"]`),
      );
      if (!actual.some((node) => semanticText(node, sheet) === text))
        missing.push(value || attribute);
    }
  }
  return missing;
}

export function pdfLetterCloneGuard(page: HTMLElement) {
  const letter = page.closest<HTMLElement>("[data-letter-document-root]");
  const index = Number(page.dataset.letterPageIndex);
  const final = page.dataset.letterFinalPage === "true";
  const bodyHash = pdfContentHash(letterBodyText(page));
  return (clone: HTMLElement) => {
    if (
      pdfContentHash(letterBodyText(clone)) !== bodyHash ||
      requiredLetterTextIsHidden(clone) ||
      (letter && missingLetterSemantics(letter, clone, index, final).length)
    )
      throw new Error(
        "Im PDF-Raster fehlen erforderliche Angaben des Motivationsschreibens. Bitte das Layout prüfen.",
      );
  };
}

function requiredLetterImages(source: string | undefined): string[] | null {
  if (source === undefined) return null;
  try {
    const ids: unknown = JSON.parse(source);
    return Array.isArray(ids) && ids.every((id) => typeof id === "string" && id.length > 0)
      ? ids
      : null;
  } catch {
    return null;
  }
}

function blockTextMatches(block: HTMLElement, page: HTMLElement, lines: readonly string[]) {
  return lines.every((text, index) => {
    if (!text) return true;
    const nodes = block.querySelectorAll<HTMLElement>(`[data-block-text-line="${index}"]`);
    // List markers are renderer-owned prefixes. The entire authored line is required.
    return nodes.length === 1 && semanticText(nodes[0], page).endsWith(text);
  });
}

function matchingBlock(
  page: HTMLElement,
  id: string,
  marker = "data-block-id",
): HTMLElement | null {
  const nodes = page.querySelectorAll<HTMLElement>(`[${marker}="${CSS.escape(id)}"]`);
  return nodes.length === 1 ? nodes[0] : null;
}

function missingCoverText(cover: HTMLElement, sourceContract: string | undefined): string[] | null {
  const expected = readCoverPdfTextContract(sourceContract);
  if (!expected) return null;
  return expected
    .filter(({ id, lines }) => {
      const block = matchingBlock(cover, id);
      return !block || !blockTextMatches(block, cover, lines);
    })
    .map(({ id }) => id);
}

function assetIsVisible(node: Element, page: HTMLElement) {
  for (let ancestor: Element | null = node; ancestor; ancestor = ancestor.parentElement) {
    const css = getComputedStyle(ancestor);
    if (css.display === "none" || css.visibility !== "visible" || Number(css.opacity) === 0)
      return false;
    if (ancestor === page) return true;
  }
  return false;
}

function assetHasBox(node: Element, page: HTMLElement) {
  const rect = node.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && assetIsVisible(node, page);
}

function requiredImageMatches(
  container: HTMLElement,
  selector: string,
  source: string,
  page: HTMLElement,
  raster: boolean,
) {
  const images = container.querySelectorAll<HTMLImageElement>(selector);
  if (images.length !== 1) return false;
  const image = images[0];
  const url = raster ? authoredRasterImageSource(image) : image.getAttribute("src");
  return (
    !!url &&
    pdfImageSourceKey(url) === source &&
    assetHasBox(image, page) &&
    (!raster || (image.complete && image.naturalWidth > 0))
  );
}

function visualBlockMatches(
  page: HTMLElement | undefined,
  expected: PdfVisualBlock,
  raster = false,
  marker = "data-block-id",
) {
  if (!page) return false;
  const block = matchingBlock(page, expected.id, marker);
  if (!block) return false;
  if (expected.lines && !blockTextMatches(block, page, expected.lines)) return false;
  if (expected.image && !requiredImageMatches(block, "img", expected.image, page, raster))
    return false;
  if (expected.shape) {
    const shape = block.querySelector(":scope > [data-pdf-shape]");
    if (!shape || !assetHasBox(shape, page)) return false;
    if (expected.shape === "path") {
      const path = shape.querySelector('path[d]:not([d=""])');
      if (!path || !assetIsVisible(path, page)) return false;
    }
  }
  return true;
}

const cvPortraitSelector = "[data-cv-photo] img";

function missingPdfVisuals(pages: readonly HTMLElement[], contract: PdfVisualContract) {
  const missing = contract.blocks
    .filter((block) => !visualBlockMatches(pages[block.page], block))
    .map((block) => block.id);
  const { portrait } = contract;
  if (
    portrait &&
    !pages.some((page) => requiredImageMatches(page, cvPortraitSelector, portrait, page, false))
  )
    missing.push("portrait");
  return missing;
}

/** Capture expectations from the live source before the raster iframe exists. */
export function pdfVisualCloneGuard(page: HTMLElement) {
  const letter = page.hasAttribute("data-letter-page");
  const cv = page.hasAttribute("data-cv-page");
  const label = letter ? "das Motivationsschreiben" : cv ? "den Lebenslauf" : "das Titelblatt";
  const marker = letter ? "data-letter-flow-image" : "data-block-id";
  const error = () =>
    new Error(
      `Im PDF-Raster für ${label} fehlen Bilder oder freie Elemente. Bitte das Layout prüfen.`,
    );
  let blocks: PdfVisualBlock[];
  let portrait: string | null = null;
  let freeLetterBlocks: PdfVisualBlock[] = [];
  if (letter) {
    const raw = page.closest<HTMLElement>("[data-letter-document-root]")?.dataset.pdfVisualContract;
    const contract = readPdfVisualContract(raw);
    if (raw && !contract) throw error();
    freeLetterBlocks =
      contract?.blocks.filter((block) => block.page === Number(page.dataset.letterPageIndex)) ?? [];
    // The live preflight already verified the source IDs across physical pages.
    // Keep each page's actual image source when projecting them into the clone.
    blocks = Array.from(
      page.querySelectorAll<HTMLElement>("[data-letter-flow-image]"),
      (block) => ({
        id: block.dataset.letterFlowImage ?? "",
        page: 0,
        image: pdfImageSourceKey(block.querySelector("img")?.getAttribute("src") ?? ""),
      }),
    );
  } else {
    const root = cv ? page.closest<HTMLElement>('[data-dossier-document="cv"]') : page;
    const contract = readPdfVisualContract(root?.dataset.pdfVisualContract);
    if (!contract) throw error();
    const index = cv ? Array.from(root?.querySelectorAll("[data-cv-page]") ?? []).indexOf(page) : 0;
    blocks = contract.blocks.filter((block) => block.page === index);
    if (cv && page.querySelector(cvPortraitSelector)) portrait = contract.portrait;
  }
  return async (clone: HTMLElement) => {
    if (portrait || [...blocks, ...freeLetterBlocks].some((block) => block.image)) {
      await Promise.all(
        Array.from(clone.querySelectorAll<HTMLImageElement>("img"), (image) =>
          image.complete ? undefined : image.decode().catch(() => undefined),
        ),
      );
    }
    if (
      blocks.some((block) => !visualBlockMatches(clone, block, true, marker)) ||
      freeLetterBlocks.some((block) => !visualBlockMatches(clone, block, true)) ||
      (portrait && !requiredImageMatches(clone, cvPortraitSelector, portrait, clone, true))
    )
      throw error();
    if (pdfAssetFramesOutsidePage(clone))
      throw new Error(
        `Im PDF-Raster für ${label} liegt ein freies Element oder Foto ausserhalb der Seite. Bitte das Layout prüfen.`,
      );
  };
}

/** The raster clone must retain the original page's complete source text too. */
export function assertCoverPdfTextContent(cover: HTMLElement, sourceContract: string | undefined) {
  const missing = missingCoverText(cover, sourceContract);
  if (missing === null || missing.length)
    throw new Error(
      "Text des Titelblatts fehlt in der PDF-Rasteransicht oder ist unsichtbar. Bitte das Layout prüfen.",
    );
}

/** Only physical pages count: the full, invisible measurement tree cannot
 * establish that source text made it into the actual paginated document. */
function missingCvText(cv: HTMLElement): string[] | null {
  const expected = readCvPdfTextContract(cv.dataset.cvTextContract);
  if (!expected) return null;
  const pages = Array.from(cv.querySelectorAll<HTMLElement>("[data-cv-page]"));
  return expected
    .filter((field) => {
      const actual = pages.flatMap((page) =>
        Array.from(
          page.querySelectorAll<HTMLElement>(`[data-dossier-field-id="${CSS.escape(field.id)}"]`),
        ).map((node) => semanticText(node, page)),
      );
      // Labels (e.g. birth date) may precede a value. Descriptions can be split
      // across physical pages, but every source character must survive in order.
      return (
        !actual.some((text) => text.endsWith(field.text)) &&
        !(field.split && actual.join("") === field.text)
      );
    })
    .map((field) => field.id);
}

/** Capture each page's validated, visible fragments before html2canvas creates
 * its iframe. A clone must retain those fragments, including repeated headings. */
export function cvPdfPageTextSnapshot(page: HTMLElement): Array<{ id: string; text: string }> {
  return Array.from(page.querySelectorAll<HTMLElement>("[data-dossier-field-id]"))
    .map((node) => ({ id: node.dataset.dossierFieldId!, text: semanticText(node, page) }))
    .filter((field) => field.text.length > 0);
}

export function assertCvPdfPageTextContent(
  page: HTMLElement,
  expected: ReturnType<typeof cvPdfPageTextSnapshot>,
) {
  const actual = cvPdfPageTextSnapshot(page);
  if (
    actual.length !== expected.length ||
    expected.some(
      (field, index) => actual[index]?.id !== field.id || actual[index]?.text !== field.text,
    )
  )
    throw new Error(
      "Text des Lebenslaufs fehlt in der PDF-Rasteransicht oder ist unsichtbar. Bitte das Layout prüfen.",
    );
}

function chromeScope(page: HTMLElement) {
  if (page.hasAttribute("data-cv-page")) return "cv";
  if (page.hasAttribute("data-letter-canvas")) return "letter";
  return null;
}

function chromeRoot(page: HTMLElement, scope: "cv" | "letter") {
  const nodes = page.querySelectorAll<HTMLElement>("[data-dossier-chrome]");
  return nodes.length === 1 && nodes[0].dataset.dossierChrome === scope ? nodes[0] : null;
}

function missingChromeText(
  page: HTMLElement,
  scope: "cv" | "letter",
  expected: readonly PdfChromeTextField[] | null,
) {
  if (!expected || !chromeRoot(page, scope)) return ["chrome-source"];
  return expected
    .filter(({ selector, text }) => {
      try {
        const nodes = page.querySelectorAll<HTMLElement>(selector);
        return nodes.length !== 1 || semanticText(nodes[0], page) !== text;
      } catch {
        return true;
      }
    })
    .map(({ selector }) => selector);
}

/** Validate the raster clone against the original page's authored chrome. */
export function pdfChromeCloneGuard(page: HTMLElement) {
  const scope = chromeScope(page);
  if (!scope) return null;
  const source = readPdfChromeTextContract(chromeRoot(page, scope)?.dataset.pdfChromeText);
  return (clone: HTMLElement) => {
    if (!missingChromeText(clone, scope, source).length) return;
    const label = scope === "cv" ? "Lebenslauf" : "Motivationsschreiben";
    throw new Error(
      `Im PDF-Raster fehlen Kopf- oder Fusszeilenangaben für ${label}. Bitte das Layout prüfen.`,
    );
  };
}

/** One safety policy for menu eligibility, explicit consent and final export. */
export function inspectPdfPreflight(
  root: HTMLElement | null,
  kind: PdfDocumentKind,
): PdfPreflightResult {
  const issues: PdfPreflightIssue[] = [];
  // This cache belongs to one synchronous inspection, never to a saved state
  // or consent. Every subsequent guard re-reads current computed styles.
  const styles = new WeakMap<HTMLElement, CSSStyleDeclaration>();
  const styleFor = (node: HTMLElement) => {
    let style = styles.get(node);
    if (!style) styles.set(node, (style = getComputedStyle(node)));
    return style;
  };
  const add = (
    code: string,
    severity: PdfPreflightIssue["severity"],
    message: string,
    documentKind: PdfPreflightIssue["documentKind"] = "letter",
    pageIndex?: number,
    element?: string,
  ) =>
    issues.push({
      code,
      severity,
      message,
      documentKind,
      pageIndex,
      element,
      overridePermitted: code === "measurement-advisory" && severity === "advisory",
    });
  if (!root || !root.isConnected)
    return {
      status: "pending",
      issues: [
        {
          code: "render-pending",
          severity: "pending",
          documentKind: "letter",
          message: "Die Exportansicht wird noch vorbereitet.",
          overridePermitted: false,
        },
      ],
      signature: "pending",
    };
  const letter = root.matches("[data-letter-document-root]")
    ? root
    : root.querySelector<HTMLElement>("[data-letter-document-root]");
  const pages = root.matches("[data-letter-page]")
    ? [root]
    : Array.from(
        root.querySelectorAll<HTMLElement>("[data-letter-document-pages] [data-letter-page]"),
      );
  const cover =
    kind === "dossier" ? root.querySelector<HTMLElement>('[data-dossier-document="cover"]') : null;
  const cv =
    kind === "dossier" ? root.querySelector<HTMLElement>('[data-dossier-document="cv"]') : null;
  const cvPages =
    kind === "dossier" ? Array.from(root.querySelectorAll<HTMLElement>("[data-cv-page]")) : [];
  const physical = [...(cover ? [cover] : []), ...pages, ...cvPages];
  if (!letter && !root.matches("[data-letter-page]"))
    add(
      "document-structure",
      "blocked",
      "Die kanonische Briefstruktur fehlt. Bitte die Exportansicht erneut öffnen.",
    );
  if (!pages.length || (letter && letter.dataset.letterPaginationReady !== "true"))
    add(
      "pagination-pending",
      "pending",
      "Der Seitenumbruch wird noch vermessen. Bitte kurz warten.",
    );
  if (letter?.dataset.letterPaginationError)
    add(
      "pagination-unsafe",
      "blocked",
      letter.dataset.letterPaginationErrorMessage || "Der Seitenumbruch ist nicht sicher.",
    );
  if (letter && pages.length !== Number(letter.dataset.letterPageCount))
    add(
      "page-count-mismatch",
      "blocked",
      "Die Briefseiten sind nicht vollständig. Bitte den Seitenumbruch abwarten.",
    );
  if (kind === "dossier") {
    const checkVisuals = (document: HTMLElement, sheets: HTMLElement[], kind: "cover" | "cv") => {
      const contract = readPdfVisualContract(document.dataset.pdfVisualContract);
      const label = kind === "cover" ? "das Titelblatt" : "den Lebenslauf";
      if (!contract) {
        add(
          "visual-content-contract",
          "blocked",
          `Die Bild- und Elementprüfung für ${label} fehlt. Bitte die Exportansicht erneut öffnen.`,
          kind,
        );
        return;
      }
      const missing = missingPdfVisuals(sheets, contract);
      if (missing.length)
        add(
          "visual-content-missing",
          "blocked",
          `Im Drucksatz für ${label} fehlen Bilder oder freie Elemente. Bitte die Exportansicht erneut öffnen.`,
          kind,
          undefined,
          missing.join(","),
        );
    };
    if (cover) {
      checkVisuals(cover, [cover], "cover");
      const missing = missingCoverText(cover, cover.dataset.coverTextContract);
      if (missing === null)
        add(
          "cover-content-contract",
          "blocked",
          "Die Textprüfung des Titelblatts fehlt. Bitte die Exportansicht erneut öffnen.",
          "cover",
          0,
        );
      else if (missing.length)
        add(
          "cover-content-missing",
          "blocked",
          "Text des Titelblatts fehlt im Drucksatz oder ist unsichtbar. Bitte die Exportansicht erneut öffnen.",
          "cover",
          0,
          missing.join(","),
        );
    }
    if (root.dataset.dossierCvReady === "true") {
      if (cv) checkVisuals(cv, cvPages, "cv");
      const missing = cv ? missingCvText(cv) : null;
      if (missing === null)
        add(
          "cv-content-contract",
          "blocked",
          "Die Textprüfung des Lebenslaufs fehlt. Bitte die Exportansicht erneut öffnen.",
          "cv",
        );
      else if (missing.length)
        add(
          "cv-content-missing",
          "blocked",
          "Text des Lebenslaufs fehlt im Drucksatz oder ist unsichtbar. Bitte die Exportansicht erneut öffnen.",
          "cv",
          undefined,
          missing.join(","),
        );
    }
    const actualOrder = Array.from(
      root.querySelectorAll<HTMLElement>(
        '[data-dossier-document="cover"], [data-letter-document-pages] [data-letter-page], [data-cv-page]',
      ),
    );
    if (
      actualOrder.length !== physical.length ||
      actualOrder.some((sheet, index) => sheet !== physical[index])
    )
      add(
        "document-order",
        "blocked",
        "Die Dossierseiten sind nicht vollständig oder in der falschen Reihenfolge.",
      );
    if (!cover || !cvPages.length)
      add(
        "missing-document",
        "blocked",
        "Titelblatt, Brief und Lebenslauf müssen vollständig vorhanden sein.",
      );
    if (root.dataset.dossierCvReady !== "true")
      add("cv-pending", "pending", "Der Lebenslauf wird noch vermessen.", "cv");
    if (
      root.dataset.dossierCvReady === "true" &&
      cvPages.length !== Number(root.dataset.dossierCvPageCount)
    )
      add(
        "cv-page-count-mismatch",
        "blocked",
        "Die Lebenslaufseiten sind nicht vollständig.",
        "cv",
      );
  }
  // A provisional fallback can contain the entire long source before the
  // paginator splits it. Scanning its glyphs here delays that very measurement
  // and cannot authorize export. Settled pages are always fully inspected.
  if (issues.some((issue) => issue.severity === "pending" || issue.severity === "blocked")) {
    return {
      status: issues.some((issue) => issue.severity === "blocked") ? "blocked" : "pending",
      issues,
      signature: JSON.stringify(issues),
    };
  }
  const requiredFonts = new Map<string, string>();
  for (const sheet of physical) {
    const walker = root.ownerDocument.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (!node.textContent?.trim() || !node.parentElement) continue;
      let hidden = false;
      for (
        let parent: HTMLElement | null = node.parentElement;
        parent;
        parent = parent.parentElement
      ) {
        const css = styleFor(parent);
        if (css.display === "none" || css.visibility === "hidden") {
          hidden = true;
          break;
        }
        if (parent === sheet) break;
      }
      if (hidden) continue;
      const style = styleFor(node.parentElement);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const font =
        style.font ||
        `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      requiredFonts.set(font, (requiredFonts.get(font) ?? "") + node.textContent);
    }
  }
  if (
    root.ownerDocument.fonts &&
    [...requiredFonts].some(([font, text]) => !root.ownerDocument.fonts.check(font, text))
  )
    add(
      "fonts-pending",
      "pending",
      "Schriften für den Drucksatz werden noch geladen. Bitte kurz warten.",
    );
  for (const face of root.ownerDocument.fonts ?? [])
    if (
      face.status === "error" &&
      [...requiredFonts.keys()].some((font) => font.includes(face.family.replace(/["']/g, "")))
    )
      add(
        "font-missing",
        "blocked",
        "Eine Schrift für den Drucksatz konnte nicht geladen werden. Wähle eine andere Schrift oder lade die Ansicht neu.",
      );
  for (const sheet of physical) {
    const documentKind = sheet.hasAttribute("data-letter-page")
      ? "letter"
      : sheet.hasAttribute("data-cv-page")
        ? "cv"
        : "cover";
    const pageIndex =
      documentKind === "letter"
        ? pages.indexOf(sheet)
        : documentKind === "cv"
          ? cvPages.indexOf(sheet)
          : 0;
    const rect = sheet.getBoundingClientRect();
    if (
      rect.width <= 0 ||
      rect.height <= 0 ||
      Math.abs(rect.width / rect.height - 794 / 1123) > 0.005
    )
      add(
        "page-geometry",
        "blocked",
        `Seite ${pageIndex + 1}: Die A4-Seitengeometrie ist ungültig.`,
        documentKind,
        pageIndex,
      );
    const scope = chromeScope(sheet);
    if (scope) {
      const source = readPdfChromeTextContract(chromeRoot(sheet, scope)?.dataset.pdfChromeText);
      const missing = missingChromeText(sheet, scope, source);
      if (missing.length) {
        const label = scope === "cv" ? "Lebenslauf" : "Motivationsschreiben";
        add(
          "chrome-content-missing",
          "blocked",
          `Bei ${label} auf Seite ${pageIndex + 1} fehlen Kopf- oder Fusszeilenangaben. Bitte die Exportansicht erneut öffnen.`,
          scope,
          pageIndex,
          missing.join(","),
        );
      }
    }
    for (const image of sheet.querySelectorAll<HTMLImageElement>("img")) {
      for (let ancestor: HTMLElement | null = image; ancestor; ancestor = ancestor.parentElement) {
        const css = styleFor(ancestor);
        if (css.display === "none" || css.visibility === "hidden" || Number(css.opacity) === 0) {
          add(
            "image-content-hidden",
            "blocked",
            `Seite ${pageIndex + 1}: Ein erforderliches Bild ist unsichtbar. Blende es ein oder entferne es aus dem Dokument.`,
            documentKind,
            pageIndex,
            "image",
          );
          break;
        }
        if (ancestor === sheet) break;
      }
      if (!image.complete)
        add(
          "image-pending",
          "pending",
          `Seite ${pageIndex + 1}: Ein Bild wird noch geladen.`,
          documentKind,
          pageIndex,
          "image",
        );
      else if (!image.naturalWidth)
        add(
          "image-missing",
          "blocked",
          `Seite ${pageIndex + 1}: Ein Bild konnte nicht geladen werden. Ersetze oder entferne es.`,
          documentKind,
          pageIndex,
          "image",
        );
    }
    if (documentKind === "letter") {
      if (letter) {
        const missing = missingLetterSemantics(
          letter,
          sheet,
          pageIndex,
          pageIndex === pages.length - 1,
        );
        if (missing.length)
          add(
            "semantic-content-missing",
            "blocked",
            `Motivationsschreiben Seite ${pageIndex + 1}: Eine erforderliche Briefangabe fehlt oder ist unsichtbar. Prüfe Angaben und Textfarben oder öffne die Ansicht erneut.`,
            documentKind,
            pageIndex,
            missing.join(","),
          );
      }
      if (requiredLetterTextIsHidden(sheet))
        add(
          "content-hidden",
          "blocked",
          `Motivationsschreiben Seite ${pageIndex + 1}: Erforderlicher Text ist unsichtbar. Prüfe Brieftext, Beilagen und Textfarben.`,
          documentKind,
          pageIndex,
          "body/attachments",
        );
      if (letterPageOverflows(sheet))
        add(
          "physical-overflow",
          "blocked",
          `Motivationsschreiben Seite ${pageIndex + 1} enthält Inhalt, der abgeschnitten wird oder Kopf/Fuss überlappt. Passe Bildgrösse, Abstände oder Inhalt an.`,
          documentKind,
          pageIndex,
          "text/chrome/image",
        );
      if (
        letter &&
        (Number(sheet.dataset.letterPageIndex) !== pageIndex ||
          sheet.dataset.letterFinalPage !== String(pageIndex === pages.length - 1))
      )
        add(
          "page-structure",
          "blocked",
          `Briefseite ${pageIndex + 1}: Die Seitenfolge ist ungültig.`,
          documentKind,
          pageIndex,
        );
    } else {
      if (printableTextClips(sheet))
        add(
          "physical-overflow",
          "blocked",
          `${documentKind === "cv" ? "Lebenslauf" : "Titelblatt"} Seite ${pageIndex + 1}: Text wird abgeschnitten oder überlappt.`,
          documentKind,
          pageIndex,
          "text",
        );
      if (pdfAssetFramesOutsidePage(sheet, rect))
        add(
          "physical-overflow",
          "blocked",
          `${documentKind === "cv" ? "Lebenslauf" : "Titelblatt"} Seite ${pageIndex + 1}: Ein freies Element oder Foto liegt ausserhalb der Seite.`,
          documentKind,
          pageIndex,
          "free-element/image",
        );
    }
  }
  if (letter) {
    const freeElementSource = letter.dataset.pdfVisualContract;
    if (freeElementSource) {
      const contract = readPdfVisualContract(freeElementSource);
      if (!contract || missingPdfVisuals(pages, contract).length)
        add(
          "letter-free-elements-missing",
          "blocked",
          "Im Drucksatz fehlen freie Elemente. Bitte prüfe ihre Seitenzuordnung im Anschreiben.",
        );
      if (pages.some((page) => pdfAssetFramesOutsidePage(page)))
        add(
          "letter-free-elements-outside",
          "blocked",
          "Ein freies Element im Anschreiben liegt ausserhalb der Seite. Bitte passe seine Position an.",
        );
    }
    if (!letter.dataset.letterContentHash)
      add(
        "letter-content-contract",
        "blocked",
        "Die Textprüfung des Motivationsschreibens fehlt. Bitte die Exportansicht erneut öffnen.",
      );
    else if (
      pdfContentHash(pages.map(letterBodyText).join("")) !== letter.dataset.letterContentHash
    )
      add(
        "content-missing",
        "blocked",
        "Der Brieftext ist im Drucksatz nicht vollständig. Bitte den Brief erneut prüfen.",
      );
    const expected = requiredLetterImages(letter.dataset.letterRequiredImages);
    const actual = pages.flatMap((sheet) =>
      Array.from(sheet.querySelectorAll<HTMLElement>("[data-letter-flow-image]"))
        .filter((block) => block.querySelectorAll('img[src]:not([src=""])').length === 1)
        .map((block) => block.dataset.letterFlowImage),
    );
    if (!expected)
      add(
        "letter-image-contract",
        "blocked",
        "Die Bildprüfung des Motivationsschreibens fehlt oder ist ungültig. Bitte die Exportansicht erneut öffnen.",
      );
    else if (JSON.stringify([...expected].sort()) !== JSON.stringify(actual.sort()))
      add(
        "image-content-missing",
        "blocked",
        "Ein erforderliches Bild des Motivationsschreibens fehlt im Drucksatz.",
        "letter",
        undefined,
        expected.filter((id) => !actual.includes(id)).join(","),
      );
  }
  const warning = letter?.dataset.letterPaginationWarning;
  // Only the complete single-page fallback can be confirmed. The status still
  // gives hard errors and pending resources priority across the whole export.
  const completeFallback = warning === "measurement-failed" && pages.length === 1;
  if (warning)
    add(
      completeFallback ? "measurement-advisory" : "pagination-unsafe",
      completeFallback ? "advisory" : "blocked",
      completeFallback
        ? "Briefseite 1: Die Umbruchmessung war uneindeutig. Der vollständige Brief passt auf eine A4-Seite. Bitte prüfe die Vorschau vor dem Download."
        : letter?.dataset.letterPaginationWarningMessage || "Die Seitenaufteilung ist unsicher.",
      "letter",
      0,
    );
  const status = issues.some((i) => i.severity === "blocked")
    ? "blocked"
    : issues.some((i) => i.severity === "pending")
      ? "pending"
      : issues.some((i) => i.severity === "advisory")
        ? "advisory"
        : "pass";
  const geometry = physical
    .flatMap((sheet) => [
      sheet,
      ...Array.from(
        sheet.querySelectorAll<HTMLElement>(
          "[data-letter-text-layer], [data-letter-pdf-text], [data-letter-pdf-richtext], [data-letter-pdf-richtext] *, [data-letter-chrome] *, [data-dossier-chrome] *, [data-dossier-field-id], [data-dossier-header], [data-dossier-footer], [data-cv-main], [data-cv-sidebar], [data-cv-entry], [data-cv-body], [data-cv-photo], [data-block-id], [data-block-id] *, img",
        ),
      ),
    ])
    .map((node) => {
      const r = node.getBoundingClientRect(),
        s = styleFor(node);
      return [
        r.left,
        r.top,
        r.width,
        r.height,
        s.font,
        s.lineHeight,
        s.letterSpacing,
        s.color,
        s.backgroundColor,
        s.backgroundImage,
        s.opacity,
        s.border,
        s.padding,
        s.margin,
        s.transform,
        s.clipPath,
        s.filter,
        s.objectFit,
        s.objectPosition,
        s.textDecoration,
        s.wordSpacing,
        s.display,
        s.visibility,
        s.overflowX,
        s.overflowY,
      ];
    });
  const signature = JSON.stringify([
    physical.map((p) => p.outerHTML),
    geometry,
    letter?.dataset,
    root.dataset.dossierCvReady,
    root.dataset.dossierCvPageCount,
    cv?.dataset.cvTextContract,
    cv?.dataset.pdfVisualContract,
    issues,
  ]);
  return { status, issues, signature };
}

declare const consentBrand: unique symbol;
export type PdfAdvisoryConsent = { readonly [consentBrand]: true };
const consents = new WeakMap<
  PdfAdvisoryConsent,
  { root: HTMLElement; kind: PdfDocumentKind; signature: string }
>();

/** Called only from an explicit secondary download action. One-use DOM lease. */
export function createPdfAdvisoryConsent(
  root: HTMLElement,
  kind: PdfDocumentKind,
): PdfAdvisoryConsent {
  const result = inspectPdfPreflight(root, kind);
  if (result.status !== "advisory" || !result.issues.every((issue) => issue.overridePermitted))
    throw new Error("Ein Override ist nur für eine vollständig geprüfte Layoutwarnung verfügbar.");
  const consent = Object.freeze({}) as PdfAdvisoryConsent;
  consents.set(consent, { root, kind, signature: result.signature });
  return consent;
}

export function beginPdfSafetyValidation(
  root: HTMLElement,
  kind: PdfDocumentKind,
  consent?: PdfAdvisoryConsent,
): () => void {
  const approved = consent ? consents.get(consent) : undefined;
  if (consent) consents.delete(consent);
  const initial = inspectPdfPreflight(root, kind);
  const enforce = (current: PdfPreflightResult) => {
    if (current.status === "blocked" || current.status === "pending")
      throw new Error(
        current.issues.find((i) => i.severity === current.status)?.message ||
          "Die PDF-Ansicht ist noch nicht sicher.",
      );
    if (current.signature !== initial.signature)
      throw new Error(
        "Inhalt oder Layout wurde während des PDF-Exports verändert. Bitte erneut herunterladen.",
      );
    if (
      consent &&
      (!approved ||
        approved.root !== root ||
        approved.kind !== kind ||
        approved.signature !== current.signature)
    )
      throw new Error(
        "Die Layoutbestätigung ist abgelaufen. Bitte den aktuellen Stand erneut prüfen.",
      );
    if (current.status === "advisory" && !approved)
      throw new Error(
        current.issues[0]?.message || "Bitte die Layoutwarnung ausdrücklich bestätigen.",
      );
  };
  // No asynchronous work separates the initial inspection from enforcement.
  // Every later call still measures the current DOM independently.
  enforce(initial);
  return () => enforce(inspectPdfPreflight(root, kind));
}

/** Observes the canonical renderer, not an independent pagination model. */
export function observePdfPreflight(
  getRoot: () => HTMLElement | null,
  kind: PdfDocumentKind,
  onResult: (result: PdfPreflightResult) => void,
) {
  let frame = 0,
    previous = "",
    cancelled = false;
  const resizeObserver = new ResizeObserver(() => schedule());
  let observedRoot: HTMLElement | null = null;
  const measure = () => {
    frame = 0;
    if (cancelled) return;
    const root = getRoot();
    if (root !== observedRoot) {
      resizeObserver.disconnect();
      observedRoot = root;
      if (root) resizeObserver.observe(root);
    }
    const result = inspectPdfPreflight(root, kind),
      key = JSON.stringify(result);
    if (key !== previous) {
      previous = key;
      onResult(result);
    }
  };
  const schedule = () => {
    if (!frame && !cancelled) frame = requestAnimationFrame(measure);
  };
  const observer = new MutationObserver((records) => {
    const root = getRoot();
    if (!root || root !== observedRoot) {
      schedule();
      return;
    }
    if (
      records.some((record) => {
        // Global styles and inherited ancestor attributes can change the print
        // layout. Unrelated UI widgets and html2canvas's own iframe cannot.
        if (document.head?.contains(record.target) || root.contains(record.target)) return true;
        if (
          record.type === "attributes" &&
          record.target instanceof Element &&
          record.target.contains(root)
        )
          return true;
        const targetElement =
          record.target instanceof Element ? record.target : record.target.parentElement;
        if (targetElement?.closest("style")) return true;
        return [...record.addedNodes, ...record.removedNodes].some(
          (node) =>
            node instanceof Element &&
            (node.matches('style,link[rel="stylesheet"]') ||
              !!node.querySelector('style,link[rel="stylesheet"]')),
        );
      })
    )
      schedule();
  });
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  const resourceChanged = (event: Event) => {
    const target = event.target;
    if (
      target instanceof Element &&
      (getRoot()?.contains(target) || target.matches('link[rel="stylesheet"]'))
    )
      schedule();
  };
  document.addEventListener("load", resourceChanged, true);
  document.addEventListener("error", resourceChanged, true);
  document.fonts?.addEventListener("loading", schedule);
  document.fonts?.addEventListener("loadingdone", schedule);
  document.fonts?.addEventListener("loadingerror", schedule);
  window.addEventListener("resize", schedule);
  void document.fonts?.ready.then(schedule);
  measure();
  return () => {
    cancelled = true;
    cancelAnimationFrame(frame);
    observer.disconnect();
    resizeObserver.disconnect();
    document.removeEventListener("load", resourceChanged, true);
    document.removeEventListener("error", resourceChanged, true);
    document.fonts?.removeEventListener("loading", schedule);
    document.fonts?.removeEventListener("loadingdone", schedule);
    document.fonts?.removeEventListener("loadingerror", schedule);
    window.removeEventListener("resize", schedule);
  };
}

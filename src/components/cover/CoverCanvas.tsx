import { pdfVisualContract } from "@/lib/pdf-visual-contract";
import { TEMPLATES } from "./types";
import { normalizedCoverLabels } from "./presentation";
import { forwardRef, useLayoutEffect, useMemo, useRef } from "react";
import type { Block, BlockStyle, CoverData, FontKey, TemplateId } from "./types";
import { CoverBackground } from "./CoverBackground";
import { BlockLayer, type Point } from "./BlockLayer";
import { hasUserStyle } from "./user-style-precedence";
import { PAGE } from "@/default-config";
import { resolveBackgroundPaint } from "@/lib/dossier-background-paint";
import { coverPdfTextContract } from "@/lib/cover-pdf-text-contract";
import {
  dossierDefaultFontKey,
  dossierThemeCssVariables,
  effectiveDossierFont,
} from "@/lib/dossier-theme";
import "@/components/dossier/document-paint.css";
import "./cover-text-color.css";
import "./cover-user-style-precedence.css";

/** Ganzzahlige Blattmasse – siehe PAGE in default-config. */
const { WIDTH: PAGE_W, HEIGHT: PAGE_H } = PAGE;

export type { Point };
export { crop, photoRadius } from "./BlockLayer";

const DOSSIER_TEXT_IDS = new Set([
  "name",
  "beruf",
  "eyebrow",
  "kicker",
  "kontaktTitel",
  "anTitel",
  "beilagenTitel",
  "ortDatum",
  "lehrbeginn",
  "kontakt",
  "empfaenger",
  "beilagen",
]);

function sharedDossierBlockFont(blocks: Block[]): FontKey | null {
  const fonts = new Set(
    blocks
      .filter(
        (block) =>
          block.kind === "text" && DOSSIER_TEXT_IDS.has(block.id) && !hasUserStyle(block, "font"),
      )
      .map((block) => block.style.font),
  );
  if (fonts.size !== 1) return null;
  return [...fonts][0];
}

/**
 * Kontakt + Beilagen are one semantic footer pair. Legacy templates used
 * different default copy (for example "So erreichen Sie mich") and Beilagen
 * carried a colon while Kontakt did not. Normalize the generated defaults at
 * the shared cover boundary so all templates render one convention.
 *
 * A user-supplied Kontakt label remains authoritative.
 */

/**
 * The automatic pair is deliberately opt-out. Dragging Beilagen in the editor
 * clears these links/anchors, after which the user's explicit Y position wins.
 */
function usesAutomaticFooterPair(blocks: Block[]): boolean {
  const title = blocks.find((block) => block.id === "beilagenTitel");
  const body = blocks.find((block) => block.id === "beilagen");
  return Boolean(
    title &&
    body &&
    title.style.above === "beilagen" &&
    !title.style.follows &&
    body.style.anchorBottom === true,
  );
}

type Props = {
  template: TemplateId;
  data: CoverData;
  colors: Record<string, string>;
  blocks: Block[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onMove: (id: string, patch: Partial<BlockStyle>) => void;
  /** Explizite gemeinsame Dossier-Schrift; null = Vorlage/Familie. */
  fontOverride?: FontKey | null;
  /** Globale Schriftskalierung (1 = Vorlagen-Standard). */
  fontScale?: number;
  editable?: boolean;
  /** Hidden multi-document renderers must not seize the live html template scope. */
  manageGlobalTemplateScope?: boolean;
  /** Zeichenmodus: Ziehen erzeugt eine Freihandform statt zu verschieben. */
  drawing?: boolean;
  onDrawn?: (points: Point[]) => void;
};

/**
 * Das A4-Titelblatt: Hintergrund der Vorlage, darüber die bedienbare Ebene.
 *
 * Zeichnen, Auswählen und Verschieben stecken in `BlockLayer`, weil der
 * Lebenslauf dieselbe Bedienung braucht.
 */
export const CoverCanvas = forwardRef<HTMLDivElement, Props>(function CoverCanvas(
  {
    template,
    data,
    colors,
    blocks,
    selected,
    onSelect,
    onMove,
    fontOverride,
    manageGlobalTemplateScope = true,
    ...rest
  },
  ref,
) {
  const { editable = true, drawing = false, fontScale = 1 } = rest;
  const canvasRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const background = canvasRef.current?.firstElementChild;
    if (background instanceof HTMLElement) resolveBackgroundPaint(background);
  }, [colors, template]);
  const renderBlocks = useMemo(
    () => normalizedCoverLabels(blocks, data.labelKontakt),
    [blocks, data.labelKontakt],
  );
  const visualContract = useMemo(
    () =>
      rest.editable === false
        ? pdfVisualContract({ kind: "cover", blocks: renderBlocks, photo: data.foto })
        : undefined,
    [rest.editable, renderBlocks, data.foto],
  );
  const automaticFooterPair = usesAutomaticFooterPair(renderBlocks);
  const synchronizeFooterPair =
    automaticFooterPair &&
    renderBlocks.some((block) => block.id === "kontaktTitel" && block.lines.length > 0);

  const setCanvasRef = (node: HTMLDivElement | null) => {
    canvasRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  };

  // Keep the visible editor shell's legacy identity lifecycle. Document styling
  // uses this canvas's local identity/palette; combined rendering opts out.
  useLayoutEffect(() => {
    if (!manageGlobalTemplateScope) return;
    const root = document.documentElement;
    const previous = root.dataset.dossierTemplate;
    root.dataset.dossierTemplate = template as string;

    return () => {
      if (previous === undefined) delete root.dataset.dossierTemplate;
      else root.dataset.dossierTemplate = previous;
    };
  }, [manageGlobalTemplateScope, template]);

  /*
   * Resolve the final rendered geometry, not only the data-model geometry.
   * A few legacy/Fresh template styles still move Kontakt with late CSS
   * `top`/transform rules (Forest Flow was the visible regression). The earlier
   * resolver-level sync could therefore be correct numerically while the PDF
   * was still visibly misaligned.
   *
   * Kontakt is the visual anchor. In the untouched automatic footer state move
   * the complete Beilagen column by the same render-time delta: its heading lands
   * on the exact Kontakt baseline and the body keeps its intended gap below the
   * heading. This preserves each template's intentional Kontakt placement and
   * also covers future CSS transforms. Explicitly dragged Beilagen opt out via
   * `usesAutomaticFooterPair` above.
   */
  useLayoutEffect(() => {
    if (!synchronizeFooterPair) return;
    const root = canvasRef.current;
    if (!root) return;

    const contact = root.querySelector<HTMLElement>('[data-block-id="kontaktTitel"]');
    const attachmentsTitle = root.querySelector<HTMLElement>('[data-block-id="beilagenTitel"]');
    const attachmentsBody = root.querySelector<HTMLElement>('[data-block-id="beilagen"]');
    if (!contact || !attachmentsTitle || !attachmentsBody) return;

    const rootRect = root.getBoundingClientRect();
    const scale = rootRect.width > 0 ? rootRect.width / PAGE_W : 1;
    const contactRect = contact.getBoundingClientRect();
    const titleRect = attachmentsTitle.getBoundingClientRect();
    const titleTop = Number.parseFloat(getComputedStyle(attachmentsTitle).top);
    const bodyTop = Number.parseFloat(getComputedStyle(attachmentsBody).top);
    if (!Number.isFinite(titleTop) || !Number.isFinite(bodyTop) || scale <= 0) return;

    const deltaCssPx = (contactRect.top - titleRect.top) / scale;
    const previousTitleTop = attachmentsTitle.style.getPropertyValue("top");
    const previousTitlePriority = attachmentsTitle.style.getPropertyPriority("top");
    const previousBodyTop = attachmentsBody.style.getPropertyValue("top");
    const previousBodyPriority = attachmentsBody.style.getPropertyPriority("top");

    attachmentsTitle.style.setProperty("top", `${titleTop + deltaCssPx}px`, "important");
    attachmentsBody.style.setProperty("top", `${bodyTop + deltaCssPx}px`, "important");

    return () => {
      if (previousTitleTop) {
        attachmentsTitle.style.setProperty("top", previousTitleTop, previousTitlePriority);
      } else {
        attachmentsTitle.style.removeProperty("top");
      }
      if (previousBodyTop) {
        attachmentsBody.style.setProperty("top", previousBodyTop, previousBodyPriority);
      } else {
        attachmentsBody.style.removeProperty("top");
      }
    };
  }, [fontScale, renderBlocks, synchronizeFooterPair, template]);

  // The route writes the document-wide font into every standard block. A
  // deliberate per-element font must not make that shared selection disappear,
  // so only non-overridden semantic blocks participate in the inference.
  const liveFont = sharedDossierBlockFont(renderBlocks);
  const inferredOverride =
    liveFont && liveFont !== dossierDefaultFontKey(template) ? liveFont : null;
  const resolvedOverride = fontOverride === undefined ? inferredOverride : fontOverride;
  const dossierFont = effectiveDossierFont(template, resolvedOverride);
  const paper = colors.coverPaper || colors.bg || "#ffffff";
  const renderColors = colors.coverPaper ? { ...colors, bg: paper } : colors;
  const primary = colors.primary ?? colors.accent ?? colors.ink ?? paper;
  const secondary = colors.secondary ?? colors.accent ?? primary;
  const accent = colors.accent ?? secondary;
  const ink = colors.ink ?? "#111111";
  const coverTextOverride = colors.coverInk || "";

  return (
    <div
      ref={setCanvasRef}
      data-dossier-document="cover"
      data-dossier-template={template}
      data-cover-template={template}
      data-cover-text-contract={coverPdfTextContract(renderBlocks)}
      data-pdf-visual-contract={visualContract}
      data-cover-text-override={coverTextOverride ? "true" : undefined}
      data-dossier-font-source={resolvedOverride ? "override" : "family"}
      data-dossier-footer-sync={automaticFooterPair ? "automatic" : "manual"}
      className="relative overflow-hidden shadow-2xl"
      style={{
        ...dossierThemeCssVariables(template, resolvedOverride),
        width: `${PAGE_W}px`,
        height: `${PAGE_H}px`,
        backgroundColor: paper,
        ["--dossier-font" as string]: dossierFont,
        // Palette roles live on the common cover ancestor so acceptance CSS can
        // repair contrast without freezing a template to one hard-coded colour.
        ["--cover-paper" as string]: paper,
        ["--cover-primary" as string]: primary,
        ["--cover-secondary" as string]: secondary,
        ["--cover-accent" as string]: accent,
        ["--cover-ink" as string]: ink,
        ["--cover-text-override" as string]: coverTextOverride || ink,
        // Photo initials are not a semantic text role, but still belong to the
        // dossier type system. Keep one unshadowed token for that renderer edge.
        ["--dossier-resolved-font" as string]: dossierFont,
      }}
      onPointerDown={(e) => {
        if (drawing) return;
        if (editable && !(e.target as HTMLElement).closest("[data-block-id]")) {
          onSelect(null);
        }
      }}
    >
      <CoverBackground template={template} colors={renderColors} />
      <BlockLayer
        blocks={renderBlocks}
        colors={renderColors}
        selected={selected}
        onSelect={onSelect}
        onMove={onMove}
        dossierFont={dossierFont}
        textPresentationTemplate={
          TEMPLATES.find((t) => t.id === template)?.authoredCoverPresentation === "semantic-roles"
            ? template
            : undefined
        }
        data={data}
        {...rest}
      />
    </div>
  );
});

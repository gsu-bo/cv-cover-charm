import { BlockLayer, type Point } from "@/components/cover/BlockLayer";
import type { BlockStyle } from "@/components/cover/types";
import { pdfVisualContract } from "@/lib/pdf-visual-contract";
import { letterElementBlocks } from "./free-elements";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ScaledPreview } from "@/components/cover/ScaledPreview";
import type { DossierChromeContact, DossierChromeOptions } from "@/lib/dossier-chrome";
import { getDossierPageMargins, subscribeDossierPageMargins } from "@/lib/dossier-page-margins";
import { LetterCanvas } from "./LetterCanvas";
import { withLetterPaginationPageContext } from "./letter-page-context";
import {
  paginateMeasuredLetter,
  type LetterPageFragment,
  type LetterPaginationIssue,
} from "./letter-pagination";
import { letterPageOverflows } from "./preflight";
import { pdfContentHash } from "@/lib/pdf-preflight";
import { letterRichHtml, plainTextToRichHtml, richHtmlToPlainText } from "./rich-text";
import type { LetterData, LetterDesign, LetterFlowImage } from "./types";
import "./letter-pagination.css";

const PLACEHOLDER =
  "Hier entsteht dein persönliches Motivationsschreiben. Erkläre, weshalb du dich für diesen Beruf und diesen Lehrbetrieb interessierst und was du mitbringst.";
const PROBE_BODY_HTML = '<div data-align="justify">Messzeile für den Seitenumbruch</div>';
const EMPTY_BODY_HTML = '<div data-align="justify"><br></div>';
const letterMarginsSnapshot = () => JSON.stringify(getDossierPageMargins("letter"));

type LetterPhysicalOverflowIssue = {
  code: "physical-overflow";
  message: string;
  blockType?: string;
};

type LetterBlockingIssue = LetterPaginationIssue | LetterPhysicalOverflowIssue;

export type LetterPaginationState = {
  ready: boolean;
  pageCount: number;
  /** Only a measured physical overflow blocks PDF export. */
  issue: LetterBlockingIssue | null;
  /** Pagination uncertainty is advisory when the rendered A4 page itself fits. */
  warning?: LetterPaginationIssue | null;
};

type Props = {
  data: LetterData;
  design: LetterDesign;
  exportMode?: boolean;
  chromeOptions?: DossierChromeOptions;
  chromeContact?: DossierChromeContact;
  onPaginationChange?: (state: LetterPaginationState) => void;
  onImageChange?: (id: string, patch: Partial<LetterFlowImage>) => void;
  onImageRemove?: (id: string) => void;
  /** Visible editor mode: each physical A4 page gets the established responsive scaler. */
  scaledPreview?: boolean;
  ariaLabel?: string;
  elementEditor?: {
    selected: string | null;
    drawing: boolean;
    onSelect: (id: string | null) => void;
    onMove: (id: string, patch: Partial<BlockStyle>) => void;
    onDrawn: (points: Point[], page: number) => void;
  };
};

function resolvedBodyHtml(data: LetterData, exportMode: boolean): string {
  if (data.richTextHtml?.trim()) return letterRichHtml(data.richTextHtml, data.text);
  if (data.text) return plainTextToRichHtml(data.text);
  return exportMode ? "" : plainTextToRichHtml(PLACEHOLDER);
}

function pageChromeOptions(
  options: DossierChromeOptions | undefined,
  finalPage: boolean,
): DossierChromeOptions | undefined {
  if (!options || finalPage || options.footerMode !== "details") return options;
  return { ...options, footerMode: "compact" };
}

function pageDesign(design: LetterDesign, pageIndex: number, finalPage: boolean): LetterDesign {
  const resolved =
    !finalPage && design.footerMode === "attachments"
      ? { ...design, footerMode: "compact" as const }
      : design;
  return withLetterPaginationPageContext(resolved, { pageIndex, finalPage });
}

function pageData(
  data: LetterData,
  bodyHtml: string,
  images: LetterFlowImage[],
  finalPage: boolean,
): LetterData {
  return {
    ...data,
    text: richHtmlToPlainText(bodyHtml),
    richTextHtml: bodyHtml || EMPTY_BODY_HTML,
    images,
    showBeilagen: finalPage ? data.showBeilagen : false,
  };
}

function LetterPageShell({
  fragment,
  data,
  design,
  chromeOptions,
  chromeContact,
  exportMode,
  onOverflowChange,
  onImageChange,
  onImageRemove,
  ariaLabel,
  freeElementLayer,
}: {
  fragment: LetterPageFragment;
  data: LetterData;
  design: LetterDesign;
  chromeOptions?: DossierChromeOptions;
  chromeContact?: DossierChromeContact;
  exportMode: boolean;
  onOverflowChange?: (pageIndex: number, overflow: boolean) => void;
  onImageChange?: (id: string, patch: Partial<LetterFlowImage>) => void;
  onImageRemove?: (id: string) => void;
  ariaLabel: string;
  freeElementLayer?: React.ReactNode;
}) {
  const contextualDesign = useMemo(
    () => pageDesign(design, fragment.pageIndex, fragment.finalPage),
    [design, fragment.pageIndex, fragment.finalPage],
  );
  const contextualChrome = useMemo(
    () => pageChromeOptions(chromeOptions, fragment.finalPage),
    [chromeOptions, fragment.finalPage],
  );
  const contextualData = useMemo(
    () => pageData(data, fragment.bodyHtml, fragment.images, fragment.finalPage),
    [data, fragment.bodyHtml, fragment.images, fragment.finalPage],
  );
  const reportOverflow = useCallback(
    (overflow: boolean) => onOverflowChange?.(fragment.pageIndex, overflow),
    [fragment.pageIndex, onOverflowChange],
  );

  return (
    <div
      data-letter-document-page
      data-letter-document-page-index={fragment.pageIndex}
      data-letter-document-final-page={fragment.finalPage ? "true" : "false"}
      data-letter-continuation-page={fragment.pageIndex > 0 ? "true" : undefined}
      data-letter-nonfinal-page={!fragment.finalPage ? "true" : undefined}
    >
      <LetterCanvas
        data={contextualData}
        design={contextualDesign}
        chromeOptions={contextualChrome}
        chromeContact={chromeContact}
        exportMode={exportMode}
        onOverflowChange={onOverflowChange ? reportOverflow : undefined}
        onImageChange={onImageChange}
        onImageRemove={onImageRemove}
        ariaLabel={ariaLabel}
        freeElementLayer={freeElementLayer}
      />
    </div>
  );
}

function MeasurementProbe({
  name,
  pageIndex,
  finalPage,
  bodyHtml,
  images,
  data,
  design,
  chromeOptions,
  chromeContact,
}: {
  name: string;
  pageIndex: number;
  finalPage: boolean;
  bodyHtml: string;
  images: LetterFlowImage[];
  data: LetterData;
  design: LetterDesign;
  chromeOptions?: DossierChromeOptions;
  chromeContact?: DossierChromeContact;
}) {
  const fragment: LetterPageFragment = { pageIndex, finalPage, bodyHtml, images };
  return (
    <div data-letter-pagination-probe={name} aria-hidden="true">
      <LetterPageShell
        fragment={fragment}
        data={data}
        design={design}
        chromeOptions={chromeOptions}
        chromeContact={chromeContact}
        exportMode
        ariaLabel="Messseite Motivationsschreiben"
      />
    </div>
  );
}

async function settleMeasurementImages(root: HTMLElement) {
  const images = Array.from(root.querySelectorAll<HTMLImageElement>("img"));
  await Promise.all(
    images.map(async (image) => {
      if (image.complete) {
        try {
          await image.decode();
        } catch {
          // A decoded data URL is preferable, but the browser still exposes
          // measurable dimensions for already-complete images when decode fails.
        }
        return;
      }
      await new Promise<void>((resolve) => {
        image.addEventListener("load", () => resolve(), { once: true });
        image.addEventListener("error", () => resolve(), { once: true });
      });
    }),
  );
}

export function LetterDocument({
  data,
  design,
  exportMode = false,
  chromeOptions,
  chromeContact,
  onPaginationChange,
  onImageChange,
  onImageRemove,
  scaledPreview = false,
  elementEditor,
  ariaLabel = "Vorschau Motivationsschreiben",
}: Props) {
  const freeBlocks = useMemo(() => {
    const blocks = letterElementBlocks(design);
    const pages: ReturnType<typeof letterElementBlocks>[] = [];
    design.freeElements?.items.forEach((element, index) => {
      (pages[element.page - 1] ??= []).push(blocks[index]);
    });
    return pages;
  }, [design]);
  const freeElementContract = useMemo(
    () =>
      freeBlocks.length ? pdfVisualContract({ kind: "letter", pages: freeBlocks }) : undefined,
    [freeBlocks],
  );
  const editor = exportMode ? undefined : elementEditor;
  const marginsSnapshot = useSyncExternalStore(
    subscribeDossierPageMargins,
    letterMarginsSnapshot,
    () => "null",
  );
  const bodyHtml = useMemo(() => resolvedBodyHtml(data, exportMode), [data, exportMode]);
  const allImages = useMemo(() => data.images ?? [], [data.images]);
  const freeImages = useMemo(
    () => allImages.filter((image) => typeof image.xMm === "number" && Number.isFinite(image.xMm)),
    [allImages],
  );
  const flowImages = useMemo(
    () => allImages.filter((image) => typeof image.xMm !== "number" || !Number.isFinite(image.xMm)),
    [allImages],
  );
  const documentRootRef = useRef<HTMLDivElement>(null);
  const measurementRef = useRef<HTMLDivElement>(null);
  const fallback = useMemo<LetterPageFragment[]>(
    () => [
      {
        pageIndex: 0,
        finalPage: true,
        bodyHtml: bodyHtml || EMPTY_BODY_HTML,
        images: allImages,
      },
    ],
    [allImages, bodyHtml],
  );
  const [pages, setPages] = useState<LetterPageFragment[]>(fallback);
  const [algorithmIssue, setAlgorithmIssue] = useState<LetterPaginationIssue | null>(null);
  const [measurementReady, setMeasurementReady] = useState(false);
  const measurementKey = useMemo(() => {
    const { freeElements: _overlays, ...flowDesign } = design;
    return JSON.stringify([
      bodyHtml,
      data,
      flowDesign,
      chromeOptions,
      chromeContact,
      marginsSnapshot,
    ]);
  }, [bodyHtml, data, design, chromeOptions, chromeContact, marginsSnapshot]);
  const [measuredKey, setMeasuredKey] = useState<string | null>(null);
  const [pageOverflow, setPageOverflow] = useState<Record<number, boolean>>({});
  // Measurement already waits for fonts, images and two animation frames.
  // Invalidate after commit so reporting pagination cannot replay a parent's
  // pending design update inside a synchronous layout-effect render loop.
  useEffect(() => {
    let cancelled = false;
    setAlgorithmIssue(null);
    setMeasurementReady(false);
    setPageOverflow({});

    const measure = async () => {
      const root = measurementRef.current;
      if (!root) return;
      await document.fonts?.ready;
      await settleMeasurementImages(root);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      if (cancelled || !measurementRef.current) return;

      // Probe canvases are real LetterCanvas instances so typography and chrome
      // are exact, but they are not document pages and must never enter PDF page
      // collection or page-count assertions.
      for (const page of root.querySelectorAll<HTMLElement>("[data-letter-page]")) {
        page.removeAttribute("data-letter-page");
        page.setAttribute("data-letter-measurement-page", "true");
      }

      // Free images are page overlays, not flow content. Only left/right images
      // reduce text capacity; free images stay on the first page at their x/y.
      const result = paginateMeasuredLetter(root, flowImages);
      if (cancelled) return;
      setPageOverflow({});

      if (result.issue) {
        // A pagination heuristic failure is not proof that the A4 output is bad.
        // Render the complete fallback page and let the final rendered-page
        // geometry decide whether PDF export is actually unsafe.
        setAlgorithmIssue(result.issue);
        setPages(fallback);
        setMeasuredKey(measurementKey);
        setMeasurementReady(true);
        return;
      }

      const resolvedPages = result.pages.map((fragment) =>
        fragment.pageIndex === 0
          ? { ...fragment, images: [...fragment.images, ...freeImages] }
          : fragment,
      );
      setAlgorithmIssue(null);
      setPages(resolvedPages);
      setMeasuredKey(measurementKey);
      setMeasurementReady(true);
    };

    void measure();
    return () => {
      cancelled = true;
    };
  }, [
    bodyHtml,
    chromeContact,
    chromeOptions,
    data,
    fallback,
    flowImages,
    freeImages,
    marginsSnapshot,
    measurementKey,
  ]);

  // Pagination owns the page assignment, while interactive image geometry must
  // follow pointer updates immediately. Keep each image on its last valid page
  // during measurement, but render its newest saved geometry.
  const renderedPages = useMemo(() => {
    const latestImages = new Map(allImages.map((image) => [image.id, image]));
    return pages.map((fragment) => ({
      ...fragment,
      images: fragment.images.flatMap((image) => {
        const latest = latestImages.get(image.id);
        return latest ? [latest] : [];
      }),
    }));
  }, [allImages, pages]);

  const recordPageOverflow = useCallback((pageIndex: number, reportedOverflow: boolean) => {
    const page = documentRootRef.current?.querySelector<HTMLElement>(
      `[data-letter-document-page-index="${pageIndex}"] [data-letter-page]`,
    );
    const overflow = page ? letterPageOverflows(page) : reportedOverflow;
    setPageOverflow((current) =>
      current[pageIndex] === overflow ? current : { ...current, [pageIndex]: overflow },
    );
  }, []);

  // A safe complete fallback can reuse the initial page fragments. In that
  // case LetterCanvas has no changed props/size and need not emit a second
  // callback after the paginator clears its old measurements. Measure the
  // committed physical pages once whenever the measurement finishes.
  useEffect(() => {
    if (!measurementReady) return;
    const frame = requestAnimationFrame(() => {
      for (const fragment of renderedPages) recordPageOverflow(fragment.pageIndex, false);
    });
    return () => cancelAnimationFrame(frame);
  }, [measurementReady, recordPageOverflow, renderedPages]);

  // Readiness is derived from the measured pages rather than maintained by a
  // second effect that can invalidate and re-enable itself in the same commit.
  const pagination = useMemo<LetterPaginationState>(() => {
    const pending = { ready: false, pageCount: renderedPages.length, issue: null, warning: null };
    // Invalidate during the edit's render, before an effect or observer can
    // report an old settled result for newly changed margins/type/content.
    if (!measurementReady || measuredKey !== measurementKey) return pending;
    const pageIndexes = renderedPages.map((fragment) => fragment.pageIndex);
    if (
      !pageIndexes.length ||
      pageIndexes.some((pageIndex) => pageOverflow[pageIndex] === undefined)
    )
      return pending;
    const issue: LetterBlockingIssue | null = pageIndexes.some(
      (pageIndex) => pageOverflow[pageIndex],
    )
      ? {
          code: "physical-overflow",
          message:
            "Mindestens eine A4-Seite enthält sichtbaren Inhalt ausserhalb des verfügbaren Seitenbereichs. Verkleinere den Inhalt oder passe die Abstände an.",
        }
      : null;
    return {
      ready: true,
      pageCount: renderedPages.length,
      issue,
      warning: issue ? null : algorithmIssue,
    };
  }, [algorithmIssue, measurementReady, measuredKey, measurementKey, pageOverflow, renderedPages]);

  const reportedPagination = useRef<LetterPaginationState | null>(null);
  useEffect(() => {
    if (!onPaginationChange) return;
    const current = reportedPagination.current;
    if (
      current &&
      current.ready === pagination.ready &&
      current.pageCount === pagination.pageCount &&
      current.issue?.code === pagination.issue?.code &&
      current.issue?.message === pagination.issue?.message &&
      current.warning?.code === pagination.warning?.code &&
      current.warning?.message === pagination.warning?.message
    )
      return;
    reportedPagination.current = pagination;
    onPaginationChange(pagination);
  }, [onPaginationChange, pagination]);

  return (
    <div
      ref={documentRootRef}
      data-letter-document-root
      data-dossier-document="letter"
      data-dossier-template={design.template}
      data-letter-pagination-ready={pagination.ready ? "true" : "false"}
      data-letter-page-count={renderedPages.length}
      data-letter-content-hash={pdfContentHash(richHtmlToPlainText(bodyHtml))}
      data-pdf-visual-contract={freeElementContract}
      data-letter-required-images={JSON.stringify(allImages.map((image) => image.id))}
      data-letter-pagination-error={pagination.issue?.code}
      data-letter-pagination-error-message={pagination.issue?.message}
      data-letter-pagination-warning={pagination.warning?.code}
      data-letter-pagination-warning-message={pagination.warning?.message}
      data-letter-physical-overflow={
        pagination.issue?.code === "physical-overflow" ? "true" : undefined
      }
    >
      {/* Storage-backed margins can differ from SSR. Remount both real pages and
          probes together so retained hydration styles cannot change capacity. */}
      <div
        key={marginsSnapshot}
        data-letter-document-pages
        className={scaledPreview ? "grid w-full gap-6" : undefined}
      >
        {renderedPages.map((fragment) => {
          const page = (
            <LetterPageShell
              key={`letter-page-${fragment.pageIndex}`}
              fragment={fragment}
              data={data}
              design={design}
              chromeOptions={chromeOptions}
              chromeContact={chromeContact}
              exportMode={exportMode}
              onOverflowChange={recordPageOverflow}
              onImageChange={onImageChange}
              onImageRemove={onImageRemove}
              ariaLabel={`${ariaLabel} – Seite ${fragment.pageIndex + 1}`}
              freeElementLayer={
                freeBlocks[fragment.pageIndex]?.length || editor?.drawing ? (
                  <div
                    data-letter-free-elements
                    className="absolute inset-0"
                    style={{ pointerEvents: editor?.drawing ? "auto" : "none" }}
                  >
                    <BlockLayer
                      blocks={freeBlocks[fragment.pageIndex] ?? []}
                      colors={design.colors}
                      editable={!!editor}
                      passThrough
                      selected={editor?.selected ?? null}
                      onSelect={editor?.onSelect ?? (() => {})}
                      onMove={editor?.onMove ?? (() => {})}
                      drawing={editor?.drawing}
                      onDrawn={
                        editor
                          ? (points) => editor.onDrawn(points, fragment.pageIndex + 1)
                          : undefined
                      }
                    />
                  </div>
                ) : undefined
              }
            />
          );
          return scaledPreview ? (
            <ScaledPreview key={`scaled-letter-page-${fragment.pageIndex}`} max={1}>
              {page}
            </ScaledPreview>
          ) : (
            page
          );
        })}
      </div>

      <div
        key={`measurements:${marginsSnapshot}`}
        ref={measurementRef}
        data-letter-pagination-measurements
        aria-hidden="true"
      >
        <MeasurementProbe
          name="source"
          pageIndex={1}
          finalPage={false}
          bodyHtml={bodyHtml || EMPTY_BODY_HTML}
          images={[]}
          data={data}
          design={design}
          chromeOptions={chromeOptions}
          chromeContact={chromeContact}
        />
        <MeasurementProbe
          name="first-flow"
          pageIndex={0}
          finalPage={false}
          bodyHtml={bodyHtml || EMPTY_BODY_HTML}
          images={[]}
          data={data}
          design={design}
          chromeOptions={chromeOptions}
          chromeContact={chromeContact}
        />
        <MeasurementProbe
          name="first-final"
          pageIndex={0}
          finalPage
          bodyHtml={PROBE_BODY_HTML}
          images={[]}
          data={data}
          design={design}
          chromeOptions={chromeOptions}
          chromeContact={chromeContact}
        />
        <MeasurementProbe
          name="continuation-flow"
          pageIndex={1}
          finalPage={false}
          bodyHtml={bodyHtml || EMPTY_BODY_HTML}
          images={[]}
          data={data}
          design={design}
          chromeOptions={chromeOptions}
          chromeContact={chromeContact}
        />
        <MeasurementProbe
          name="continuation-final"
          pageIndex={1}
          finalPage
          bodyHtml={PROBE_BODY_HTML}
          images={[]}
          data={data}
          design={design}
          chromeOptions={chromeOptions}
          chromeContact={chromeContact}
        />
        <MeasurementProbe
          name="image-source"
          pageIndex={1}
          finalPage={false}
          bodyHtml={PROBE_BODY_HTML}
          images={flowImages}
          data={data}
          design={design}
          chromeOptions={chromeOptions}
          chromeContact={chromeContact}
        />
      </div>
    </div>
  );
}

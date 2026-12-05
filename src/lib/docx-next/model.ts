/** Word-independent document data. Units are millimetres and typographic points. */
import type { FontPolicyResult } from "./fonts";
import type { CvWordLayout } from "./layouts";
export type TextStyle = {
  font: string;
  sizePt: number;
  color: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  /** Formatting only: preserve the original editable text. */
  allCaps?: boolean;
  trackingPt?: number;
  /** Native horizontal glyph scale; does not change relative leading. */
  horizontalScalePct?: number;
  /** Explicit source kerning; absent preserves the existing native default. */
  kerning?: boolean;
  /** Native editable run shading, used for Word-oriented heading badges. */
  backgroundColor?: string;
};
export type Alignment = "left" | "center" | "right" | "justify";
export const SEMANTIC_LIST_KINDS = ["bullet", "number", "dash", "plus", "dot"] as const;
export type TextRun = { id: string; fieldId?: string; text: string; style: TextStyle };
export type Paragraph = {
  kind: "paragraph";
  id: string;
  role: "body" | "title" | "heading" | "contact" | "caption";
  runs: TextRun[];
  align: Alignment;
  beforeMm: number;
  afterMm: number;
  lineHeight: number;
  /** Intrinsic normal-line advance / font size, for measured proportional flow estimates. */
  fontLineHeightFactor?: number;
  /** Absolute minimum leading in points; content may grow to avoid clipping. */
  minimumLineHeightPt?: number;
  keepNext: boolean;
  keepLines: boolean;
  list?: (typeof SEMANTIC_LIST_KINDS)[number];
  listGroupId?: string;
  /** Source-sized native hanging list; absent retains the shared numbering default. */
  listIndentMm?: number;
  /** Marker formatting is independent of the editable list item's text. */
  listMarkerStyle?: Pick<TextStyle, "color" | "bold">;
  ruleColor?: string;
  /** Full-width native paragraph border following a wrapped Sidebar heading. */
  bottomRule?: { color: string; heightMm: number; gapMm: number };
  /** Native side accent of a flowing heading. */
  leadingRule?: { color: string; widthMm: number; gapMm: number };
  indentMm?: number;
  rightIndentMm?: number;
  /** QA-only native placement: row identity, or independent fields in a header row. */
  controlPlacement?: "inline" | "field-runs";
  /** Authored native tab stops within one measured line; no spacer paragraphs. */
  tabStopsMm?: number[];
  /** Native inline controls retain each source field inside an authored row. */
  fieldControls?: boolean;
  /** Explicit flow candidate. Native heading text owns a line-relative
   * decorative capsule; it does not become a fixed-page textbox. */
  flowSurface?: {
    /** Plain native heading with a decorative rule; absent keeps the capsule. */
    variant?: "rule";
    /** Explicit trial: a preceding flow block or the cell/page origin owns the before-gap. */
    spacingOwner?: "previous-block" | "origin";
    widthMm: number;
    rowWidthMm: number;
    heightMm: number;
    paddingXMm: number;
    paddingYMm: number;
    ink: string;
    outlineMm: number;
    radiusMm?: number;
    fillOpacity?: number;
    fillColor?: string;
    /** Reviewed solid-on-paper stops for a non-semantic leading rubric wash. */
    gradientFill?: readonly { color: string; offsetPct: number }[];
    outlineOpacity?: number;
    rule?: { color: string; gapMm: number; heightMm: number; opacity: number; opticalOffsetMm?: number };
  };
};
export type ImageBlock = {
  /** Measured inset of a right-aligned portrait from the right content edge. */
  rightInsetMm?: number;
  leftInsetMm?: number;
  contentYOffsetMm?: number;
  /** Extra clearance above/below a native auto-portrait, independent of its text rail. */
  verticalWrapGapMm?: number;
  /** Authored alpha is retained; anything except full opacity currently blocks export. */
  opacity?: number;
  kind: "image";
  id: string;
  source: string;
  alt: string;
  widthMm: number;
  maxHeightMm: number;
  placement: "left" | "right" | "inline" | "free";
  align?: Alignment;
  xMm: number;
  yMm: number;
  gapMm: number;
  /** Framing is geometry; normalized pixels are reused independently. */
  frame?: {
    heightRatio: number;
    radiusMm: number;
    zoom: number;
    xPct: number;
    yPct: number;
    borderWidthMm: number;
    borderColor: string;
  };
  coordinateOrigin?: "content" | "page";
  /** Sidebar page image: legacy picture frame, or ordinary unwrapped body picture. */
  nativeOwner?: "page-frame" | "page-picture";
  /** Ordinary photos can follow the opening paragraph or the section's top margin. */
  verticalOrigin?: "paragraph" | "margin";
  /** Project measured page coordinates onto native page or section-relative anchors. */
  measuredPageAnchor?: true;
  /** The body flow reserves space for the picture independently of text wrap. */
  wrapMode?: "none";
  sourceLayout?: ElementSourceLayout;
};
/** Unaccepted automatic-height native paragraph frame; diagnostic flow only. */
export type ParagraphFrameBlock = {
  kind: "paragraph-frame";
  id: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  paragraphs: Paragraph[];
  /** Gated native page-frame text can opt out of Word text wrapping. */
  wrapMode?: "none";
  /** Explicit candidate: one native editable shape owns text and its solid surface. */
  surface?: {
    heightMm: number;
    radiusMm: number;
    /** Optional fill: absence means transparent, never painted page white. */
    fillColor?: string;
    borderColor?: string;
    borderWidthMm?: number;
    verticalAlign?: "top" | "center";
    /** Unaccepted Writer-compatible VML diagnostic owner; never standard. */
    diagnosticShapeFormat?: "legacy-vml";
    paddingXMm: number;
    paddingYMm: number;
  };
};
/** An editable picture in a native flow zone; authored coordinates remain inspectable. */
export type ImageZoneBlock = {
  kind: "image-zone";
  id: string;
  image: ImageBlock;
  leftInsetMm: number;
  topInsetMm: number;
  sourceLayout: ElementSourceLayout;
};
export type SectionBlock = {
  kind: "section";
  id: string;
  heading?: Paragraph;
  blocks: DocBlock[];
  placement: "main" | "side";
  width: "full" | "half";
  startPage: 1 | 2;
  contentIndentMm?: number;
};
export type TableBlock = {
  kind: "table";
  id: string;
  /** Unaccepted native ID annotation on the existing first-cell ending; no added text/paragraph. */
  identityCarrier?: "cell-ending";
  widths: number[];
  /** Fixed millimetre tracks; null tracks share remaining width by weights. */
  columnWidthsMm?: (number | null)[];
  /** Guarded body-table serialization of shared column edges, conserving the whole width. */
  columnRounding?: "cumulative";
  rows: {
    cells: DocBlock[][];
    keepTogether: boolean;
    /** Unaccepted growable native minimum; never an exact row height. */
    minimumHeightMm?: number;
    cellDecorations?: (CellDecoration | undefined)[];
    /** Semantic vertical cell spans; absent cells each occupy one row. */
    cellRowSpans?: number[];
    /** Unaccepted diagnostic cell-ending attachment; null preserves the native default. */
    cellEndKeepNext?: (boolean | null)[];
  }[];
  /** Flowing boxes keep width/padding, with no fixed height or text clipping. */
  widthMm?: number;
  indentMm?: number;
  /** Keep required untagged paragraphs without adding visible CV row spacing. */
  compactReadingBoundaries?: "one-twip" | "half-point";
  /** Spacing after the existing native table-ending paragraph; no new paragraph. */
  afterMm?: number;
  /** A one-twip untagged paragraph before content in the first cell. */
  firstCellStartParagraph?: "one-twip";
  /** Guarded body start: legacy preceding paragraph or a table directly at section start. */
  bodyBoundary?: "paragraph" | "section-start";
  /** Guarded preceding-paragraph attachment; false detaches section-start cell anchors. */
  bodyBoundaryKeepNext?: boolean;
  /** First-page inset on the body paragraph or the first cell-start paragraphs. */
  bodyBoundaryLeadMm?: number;
  /** Candidate first-page cell starts; continuation padding remains independent. */
  bodyBoundaryLeadByCellMm?: number[];
  /** Unaccepted diagnostic native floating table; physical page coordinates, no fixed height. */
  position?: {
    xMm: number;
    yMm: number;
    /** Guarded native body boundary before the floating owner; never semantic text. */
    leadingBoundary?: "paragraph";
    /** Diagnostic native logical anchor: the following whole semantic paragraph. */
    anchorParagraphId?: string;
    /** Diagnostic adjacent floating owner; import creates a separate native anchor. */
    nextFloatingTableId?: string;
  };
  sourceLayout?: ElementSourceLayout;
  decoration?: {
    fillColor?: string;
    borderColor: string;
    borderWidthMm: number;
    borderSides?: ("top" | "left" | "bottom" | "right")[];
    paddingXMm: number;
    paddingYMm: number;
  };
};
/** Native cell paint/padding. No user text or absolute page coordinates. */
export type CellDecoration = {
  fillColor?: string;
  paddingXMm: number;
  paddingYMm: number;
  /** Optional asymmetric native cell insets; absent retains symmetric padding. */
  paddingLeftMm?: number;
  paddingRightMm?: number;
  paddingTopMm?: number;
  paddingBottomMm?: number;
  border?: { color: string; widthMm: number; side: "left" | "right" };
};
/** Editable tracks sharing natural Word pagination, with explicit row alignment. */
export type ParallelFlowBlock = {
  kind: "parallel-flow";
  id: string;
  gapMm: number;
  /** Absent: independent cells. Semantic: pair content groups in native rows. */
  rowAlignment?: "semantic";
  /** Native top inset owned by the first semantic row, never continuation rows. */
  leadingInsetMm?: number;
  /** Tracks occupying a continuous cell beside the semantic rows of other tracks. */
  spanningTracks?: number[];
  tracks: { weight: number; blocks: DocBlock[]; decoration?: CellDecoration }[];
};
/** Source geometry remains inspectable; semantic text/images use natural Word flow. */
export type ElementSourceLayout = {
  xMm: number;
  yMm: number;
  widthMm: number;
  minimumHeightMm?: number;
};
/** Nonsemantic shape assets. No text, SVG markup or package parts in the model. */
export type DecorationClipFrame = {
  xMm: number; yMm: number; widthMm: number; heightMm: number;
} & (
  | { cornerRadiiMm: readonly [number, number, number, number]; path?: never }
  | { path: string; cornerRadiiMm?: never }
);
export type DecorativeShape = {
  /** Explicit background stacking independent of global DrawingML identity. */
  paintLayer?: number;
  /** Explicit page intersection; only visible nonsemantic paint is rasterized. */
  clipToPage?: boolean;
  /** Bounded opaque or translucent plane paint inside the authored cover mask. */
  clipFrame?: DecorationClipFrame;
  repeat?: "first" | "continuation";
  kind: "decorative-shape";
  id: string;
  semanticText: false;
  shape: "rect" | "circle" | "line" | "path";
  /** Gaussian blur for nonsemantic solid light motifs on composite pages. */
  blurMm?: number;
  path?: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  radiusMm: number;
  opacity: number;
  /** Clockwise top-left, top-right, bottom-right, bottom-left; nonsemantic rectangles only. */
  cornerRadiiMm?: readonly [number, number, number, number];
  fill?: {
    color: string;
    endColor?: string;
    angleDeg?: number;
    startPct?: number;
    endPct?: number;
    /** Ordered nonsemantic stops; authored percentages may extend beyond the painted box. */
    stops?: readonly { color: string; offsetPct: number }[];
    /** Circular, nonsemantic color-to-transparency bloom. */
    radialFade?: { innerPct: number; outerPct: number; placement?: { xMm: number; yMm: number; radiusMm: number } };
  };
  stroke: { color: string; widthMm: number };
};
export type DocBlock =
  | Paragraph
  | ImageBlock
  | ImageZoneBlock
  | SectionBlock
  | TableBlock
  | ParagraphFrameBlock
  | ParallelFlowBlock
  | DecorativeShape
  | { kind: "entry"; id: string; blocks: DocBlock[]; keepTogether?: boolean }
  | { kind: "group"; id: string; blocks: DocBlock[]; startPage?: 1 | 2 }
  | { kind: "columns"; id: string; columns: DocBlock[][]; widths: number[] }
  | { kind: "column-flow"; id: string; count: 2 | 3; gapMm: number; blocks: DocBlock[] }
  | { kind: "spacer"; id: string; heightMm: number }
  | {
      kind: "rule";
      /** Optional authored native border thickness; absent retains the existing half-point rule. */
      strokeWidthMm?: number;
      id: string;
      color: string;
      lengthMm: number;
      afterMm: number;
      keepNext: boolean;
      indentMm?: number;
    }
  | { kind: "page-break"; id: string; pageBreakBefore?: true };
export type PageMargins = { top: number; right: number; bottom: number; left: number };
/** Nonsemantic paint only. Geometry is page-relative; user text never enters an asset. */
export type DecorativeArtwork = {
  paintLayer?: number;
  repeat?: "first" | "continuation";
  kind: "decorative-artwork";
  id: string;
  semanticText: false;
  fill: { color: string; endColor?: string };
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
};
export type DocumentPart = {
  /** Optional native anchor order; absent retains original package serialization. */
  paintOrder?: "layer";
  /** Opt-in decorative composition; semantic text/pictures are never included. */
  pagePaintComposition?: "single-asset";
  /** Controlled chrome trial: cover the serialized native page plus one twip
   * of rounding allowance at its right/bottom edges. Semantic content is unchanged. */
  pagePaintCoverage?: "native-grid";
  /** Only the first page's compact bands are
   * anchored in the body. Backgrounds and continuation paint retain their header. */
  firstPageChromePaintOwner?: "body";
  id: "cover" | "letter" | "cv";
  blocks: DocBlock[];
  page: {
    widthMm: number;
    heightMm: number;
    margins: PageMargins;
    headerDistanceMm: number;
    footerDistanceMm: number;
  };
  artwork: DecorativeArtwork[];
  headerShapes?: DecorativeShape[];
  /** Explicit measured chrome candidate; same native frames as the cover. */
  headerFrames?: (ParagraphFrameBlock & { repeat: "first" | "continuation" })[];
  /** Nonsemantic contact icons only; header text always remains native. */
  headerImages?: (ImageBlock & { repeat: "first" | "continuation" })[];
  header: Paragraph[];
  firstHeader?: Paragraph[];
  footer: Paragraph[];
  /** Guarded first-page footer with independent native story identities. */
  firstFooter?: Paragraph[];
  chrome: {
    headerBackground?: string;
    footerBackground?: string;
    borderColor?: string;
    borderWidthMm: number;
  };
  layout: {
    mode: "classic" | "sidebar";
    variant?: CvWordLayout;
    side: "left" | "right";
    sidebarFraction: number;
    pagination?: {
      firstTopMarginMm: number;
      continuationTopMarginMm: number;
      firstPageLeadMm: number;
    };
  };
};
export type ModelIssue = { code: string; fieldId?: string; message: string };
export type DossierDocModel = {
  /** A partial model can export only the document that was built. */
  exportPart?: DocumentPart["id"];
  version: 1;
  /** Unaccepted document-wide native floating-table continuation policy; diagnostic only. */
  floatingTableTextFlow?: "all-pages";
  metadata: { title: string; author: string; subject: string; keywords: string };
  templateId: string;
  theme: { font: string; ink: string; accent: string; paper: string };
  fonts: FontPolicyResult;
  cover: DocumentPart;
  letter: DocumentPart;
  cv: DocumentPart;
  issues: ModelIssue[];
};
export function walkBlocks(blocks: DocBlock[]): DocBlock[] {
  return blocks.flatMap((block) => [
    block,
    ...(block.kind === "paragraph-frame"
      ? block.paragraphs
      : block.kind === "section"
        ? [...(block.heading ? [block.heading] : []), ...walkBlocks(block.blocks)]
        : block.kind === "entry" || block.kind === "group" || block.kind === "column-flow"
          ? walkBlocks(block.blocks)
          : block.kind === "columns"
            ? block.columns.flatMap(walkBlocks)
            : block.kind === "table"
              ? block.rows.flatMap((row) => row.cells.flatMap(walkBlocks))
              : block.kind === "parallel-flow"
                ? block.tracks.flatMap((track) => walkBlocks(track.blocks))
                : block.kind === "image-zone"
                  ? [block.image]
                  : []),
  ]);
}

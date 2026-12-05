import { PAGE } from "@/default-config";
import { DOSSIER_SHEET_MOTIF_FALLBACK } from "@/lib/neon-sheet-background";
import { normalizeLetterMotifOpacity } from "@/components/letter/motif-opacity";
import { usesCompleteLetterFlow } from "@/components/letter/complete-body";
import {
  cvLineFieldId,
  semanticListItemIds,
  CV_PERSON_FIELD_IDS,
  referenceContactFields,
  referenceHasContent,
  dossierChromeFieldId,
  dossierElementFieldId,
} from "@/lib/dossier-semantic-fields";
import {
  CV_SECTION_LABELS,
  DEFAULT_CV_PLACEMENTS,
  cvSectionOrder,
  cvSectionLayout,
  customSectionForKey,
  entryFilled,
  isCustomSectionKey,
  type CvEntry,
  type CvLayoutSectionKey,
} from "@/components/cv/types";
import { cvPersonalInfoRows } from "@/lib/cv-personal-info";
import { resolveCvRubricOptions } from "@/components/cv/citrus-rubric";
import { coverAttachmentValues } from "@/components/cover/types";
import { buildCustomBlocks } from "@/components/cover/layouts-base";
import { coverTemplateSlots } from "@/components/cover/template-slots";
import { resolveDossierChromeSnapshot } from "@/lib/dossier-resolved-chrome";
import type {
  DossierDocModel,
  DocumentPart,
  DocBlock,
  Paragraph,
  TextStyle,
  Alignment,
  ModelIssue,
} from "./model";
import { walkBlocks } from "./model";
import {
  nextTemplate,
  registeredAppLetterProfile,
  registeredAppCoverProfile,
  registeredAppCvProfile,
  registeredAppDossierProfile,
} from "./templates";
import { nativeCoverPagination } from "./native-cover-pagination";
import { color, compositeTextColor } from "./colors";
export { color } from "./colors";
import { composeAuthoredCover } from "./cover-authored";
import { composeSourceCompactBands } from "./compact-chrome";
import { composeMeasuredHeaders } from "./interior-composition";
import { ownFlowSurfaceSpacing } from "./flow-surface-spacing";
import { composeCvReadingColumns } from "./cv-reading-columns";
import { scaleCvReadingFlow } from "./cv-flow-scale";
import { applyDatedRowGaps } from "./cv-dated-row-gaps";
import { applyMeasuredCvHeaderGap } from "./cv-classic-header-gap";
import type { InteriorTextMetrics, CvPersonalHeaderMetrics } from "./interior-metrics";
import type { CoverTextMetrics } from "@/components/cover/text-metrics";
import { composeCover } from "./cover-composition";
import { applyContinuationMargin, applyFlowPageTops } from "./continuation-margin";
import { composeCvSidebar } from "./cv-sidebar-composition";
import { composeSharedCvSidebar, continueCvSidebarAtExperience } from "./cv-sidebar-shared";
import { applyCvSidebarTypography } from "./cv-sidebar-typography";
import { composeTwoPageCvSidebar } from "./cv-sidebar-two-page";
import { canMeasureCabinSidebar, type CvSidebarTextMetrics } from "./cv-sidebar-text-metrics";
import { cvSidebarGeometry, cvSidebarPhotoWidthMm } from "@/components/cv/sidebar-geometry";
import { sidebarPlan, smartNameSize } from "@/components/cv/intelligence";
import { cvContentBox, cvFrameFor, cvSurface } from "@/components/cv/archetype";
import {
  chromeTextHeight,
  composeCompactMasthead,
  composeHeaderBands,
  composeLetterTail,
  templateBandInk,
} from "./template-composition";
import { ensureFirstHeader } from "./page-artwork";
import { templateMotifs, composePageMotifs } from "./template-motifs";
import {
  DEFAULT_DOSSIER_CHROME_STATE,
  dossierFooterVisualHeightMmForOptions,
  dossierHeaderVisualHeightMmForOptions,
  effectiveDossierHeaderModeForOptions,
} from "@/lib/dossier-chrome";
import { CV_FLOW_LAYOUTS, cvWordLayout, datedEntryBlocks, nativeTextWidthMm } from "./layouts";
import { wordFont as fontForKey, createFontResolver } from "./fonts";
import { richLetterBlocks } from "./rich-text";
import { composeSourceLetterFlow } from "./letter-source-flow";
import { textElement, imageElement, shapeElement, flowingElementBox } from "./elements";
import {
  dossierPhotoRatio,
  dossierPhotoStyleFromBlockStyle,
  normalizeDossierPhotoStyle,
} from "@/lib/dossier-photo";
import { normalizeCvPhotoPlacement, resolveCvPhotoPosition } from "@/components/cv/photo-place";
import { resolveLetterPalette, resolveLetterPaperColor } from "@/components/letter/letter-paper";
import { letterPageGeometry } from "@/components/letter/layout-system";
import { resolveCvPalette } from "@/components/cv/cv-paper";

import type { DossierAppSnapshot } from "./source";
import { DOSSIER_CV_RUBRIC_PX, DOSSIER_LETTER_BODY_PT } from "@/lib/dossier-reading-settings";
export type { DossierAppSnapshot } from "./source";
const name = (first: string, last: string) => [first, last].filter(Boolean).join(" ");

export type BuildModelOptions = {
  /** Build one document only; unrelated stories remain empty. */
  exportPart?: DocumentPart["id"];
  /** Compatibility alias for the reviewed CV-only composition. */
  cvOnly?: true;
  /** Unaccepted bounded Modern/Sans plain-letter CSS-flow candidate. */
  letterFlowComposition?:
    | "source-lines"
    | "source-lines-with-recipient-guard"
    | "brief-source-lines"
    | "brief-dossier-source-lines"
    | "template-app-source-lines"
    | "serioes-source-lines"
    | "serioes-dossier-source-lines";
  /** Calibrate editable compact application letters to the live text baselines. */
  calibrateCompactLetterBody?: true;
  /** Shared flowing-CV trial: native date/language rows and semantic lists. */
  cvContentComposition?: "reading-rows";
  compactCvReadingBoundaries?: true;
  /** Compact native spacing in explicitly selected QA reading previews only. */
  cvReadingRhythm?:
    | "brief-preview"
    | "serioes-regular"
    | "template-app-classic"
    | "graphic-gallery"
    | "grouped-gallery-contact"
    | "warm-variants-gallery"
    | "native-pagination-qa";
  /** Fresh CSS width for the supported automatic Classic picture. */
  cvAutoPhotoWidthMm?: number;
  cvClassicBodyMetrics?: import("./interior-metrics").ClassicCvBodyMetrics;
  /** Use the Web reserve for an empty painted footer in the explicit CV reading trial. */
  cvFooterComposition?: "painted-compact";
  /** Explicit one-template Word trial; no default serialization change. */
  cvRubricSpacing?: "previous-block";
  /** Separate measured header candidate, captured at the app boundary. */
  interiorTextMetrics?: InteriorTextMetrics;
  cvPersonalHeaderMetrics?: CvPersonalHeaderMetrics;
  /** Explicit candidate only: source-sized empty compact chrome, declared per template. */
  compactChromeComposition?: "source-bands";
  /** Guarded fixed-page candidate; not a production export switch. */
  coverComposition?: "authored-frames" | "graphic-family-qa";
  /** Independent internal native title-page pagination candidate. */
  coverPagination?: "native-gallery";
  /** Independent internal Letter flow, with the source’s plain paragraph spacing. */
  letterPagination?: "native-gallery";
  /** Explicit candidate: keep authored text badge paint in the active body story. */
  coverBadgePlacement?: "body";
  /** Explicit candidate: one native shape contains badge paint and editable text. */
  coverBadgeComposition?: "native-shape";
  /** Diagnostic no-photo candidate: one anchored Word shape owns outline and editable initials. */
  nativeAvatarComposition?: "writer-vml" | "writer-frame";
  /** Explicit three-family QA only: respect saved photo page positioning. */
  coverPhotoPlacement?: "authored-page";
  /** Explicit classic-CV candidate: one shared native content-sized contact grid. */
  cvContactComposition?: "compact-grid";
  /** Diagnostic font measurements only; source/renderer never read live browser state. */
  coverTextMetrics?: CoverTextMetrics;
  /** Unaccepted shared native Sidebar body composition; renderer opt-in is also required. */
  cvSidebarComposition?: "body-stories" | "shared-body-stories";
  /** Ordinary body-anchored picture, outside table cells and content controls. */
  cvPhotoComposition?: "ordinary-picture";
  /** Fresh source-bound Web typography; internal shared Sidebar candidate only. */
  cvSidebarTextMetrics?: CvSidebarTextMetrics;
  /** Start a second flowing table row at a measured experience entry in the internal trial. */
  cvSidebarContinuationEntryId?: string;
  /** Explicit QA only. Requires fresh semantic page membership for the Sidebar body. */
  cvTwoPage?: true;
  /** Unaccepted native identity separation for first-page header/footer stories. */
  chromeFirstPageIdentity?: "distinct-stories";
};

/** Pure and synchronous: all ambient editor state must be captured before calling. */
export function buildDossierDocModel(
  input: DossierAppSnapshot,
  options: BuildModelOptions = {},
): DossierDocModel {
  const { cover, letter, cv, settings } = input;
  if (options.cvOnly !== undefined && options.cvOnly !== true)
    throw Error("DOCX Next invalid CV-only composition");
  const exportPart = options.exportPart ?? (options.cvOnly ? "cv" : undefined);
  if (
    (exportPart !== undefined && !["cover", "letter", "cv"].includes(exportPart)) ||
    (options.cvOnly && exportPart !== "cv")
  )
    throw Error("DOCX Next invalid single-document composition");
  const includes = (id: DocumentPart["id"]) => !exportPart || exportPart === id;
  const includeCover = includes("cover"),
    includeLetter = includes("letter"),
    includeCv = includes("cv");
  const capturedInteriorMetrics = options.interiorTextMetrics;
  const capturedSidebarMetrics = options.cvSidebarTextMetrics;
  const cabinSidebar = capturedSidebarMetrics?.cabin === true;
  if (
    cabinSidebar &&
    (!options.cvSidebarContinuationEntryId ||
      !capturedSidebarMetrics?.opening ||
      !canMeasureCabinSidebar(input))
  )
    throw Error("DOCX Next: Cabin benötigt die interne Prüfung einer gespiegelten CV-Sidebar.");
  const twoPageMembership = options.cvTwoPage ? capturedSidebarMetrics?.fieldPages : undefined;
  if (options.cvTwoPage && (!includeCv || !twoPageMembership))
    throw Error("DOCX Next two-page export requires measured CV pages");
  const personalMetrics = options.cvPersonalHeaderMetrics;
  const personalFont = registeredAppCvProfile(cv.design.template)?.font ?? "sans";
  if (
    personalMetrics &&
    (personalMetrics.version !== 1 ||
      personalMetrics.sourceKey !== JSON.stringify(input) ||
      !personalMetrics.profile.startsWith(`brief-${personalFont}-v1;`) ||
      options.cvContactComposition !== "compact-grid" ||
      ![
        personalMetrics.valueOffsetMm,
        personalMetrics.personalGapMm,
        personalMetrics.contactTopGapMm,
      ].every((v) => Number.isFinite(v) && v >= 0 && v < 170) ||
      personalMetrics.valueOffsetMm <= 0 ||
      Object.entries(personalMetrics.paragraphs).some(
        ([id, v]) =>
          (personalFont === "times" && v.style.font !== "Times New Roman") ||
          !id.startsWith("cv.person.") ||
          ["cv.person.name", "cv.person.subtitle"].includes(id) ||
          !Number.isFinite(v.lineHeightPt) ||
          v.lineHeightPt <= 0 ||
          !Number.isFinite(v.style.sizePt) ||
          v.style.sizePt < 5 ||
          v.style.sizePt > 72 ||
          !Number.isFinite(v.afterMm) ||
          v.afterMm < 0,
      ))
  )
    throw Error("DOCX Next: Persönliche Header-Messwerte fehlen oder sind veraltet.");
  // A declared serif Classic profile may carry only editable CV text roles.
  // Existing native rubric borders stay authoritative. Serif data cannot
  // authorize chrome, letter, Sidebar or Masonry measurements.
  const serifClassicRolePacket =
    capturedInteriorMetrics?.profile.startsWith("brief-times-v1;") &&
    includeCv && settings.cvLayout === "classic" &&
    options.cvContentComposition === "reading-rows" &&
    cv.design.font === "times" &&
    registeredAppCvProfile(cv.design.template)?.font === "times" &&
    registeredAppCvProfile(cv.design.template)?.measurePlainClassicFlow &&
    !!capturedInteriorMetrics.plainCvRules &&
    Object.keys(capturedInteriorMetrics.plainCvRules).length === 0 &&
    !!capturedInteriorMetrics.textRoles &&
    Object.keys(capturedInteriorMetrics.headers).length === 0 &&
    !capturedInteriorMetrics.cvMasonryColumns &&
    !capturedInteriorMetrics.rubrics &&
    Object.entries(capturedInteriorMetrics.textRoles).every(([id,role]) =>
      /^(cv\.(entry|section)\.|cv\.documentTitle$|cv\.person\.name$)/.test(id) &&
      role.style.font === "Times New Roman");
  // This packet adjusts only the horizontal advance of editable serif body
  // text. It never grants permission to supply layout or chrome measurements.
  const serifEntryAdvancePacket =
    capturedInteriorMetrics?.profile.startsWith("brief-times-v1;") &&
    includeCv && settings.cvLayout === "classic" &&
    options.cvContentComposition === "reading-rows" &&
    cv.design.font === "times" && registeredAppCvProfile(cv.design.template)?.font === "times" &&
    registeredAppCvProfile(cv.design.template)?.measureDefaultEntryAdvance &&
    Object.keys(capturedInteriorMetrics.headers).length === 0 &&
    Object.keys(capturedInteriorMetrics).every((key) =>
      ["version", "sourceKey", "profile", "headers", "cvEntryAdvances"].includes(key)) &&
    !!Object.keys(capturedInteriorMetrics.cvEntryAdvances ?? {}).length &&
    Object.entries(capturedInteriorMetrics.cvEntryAdvances ?? {}).every(([id, v]) =>
      id.startsWith("cv.entry.") &&
      (!id.endsWith(".date") || registeredAppCvProfile(cv.design.template)?.measureDefaultEntryDateAdvance) &&
      !!v.text.trim() &&
      v.sizePt >= 8 && v.sizePt <= 16 &&
      typeof v.bold === "boolean" && typeof v.italic === "boolean");
  const reviewedBriefCvFontPacket =
    capturedInteriorMetrics?.profile.startsWith("brief-freundlich-v1;") &&
    includeCv &&
    options.cvReadingRhythm === "brief-preview" &&
    fontForKey(cv.design.font, "Arial") === "Trebuchet MS" &&
    Object.keys(capturedInteriorMetrics.headers).length === 0 &&
    Object.keys(capturedInteriorMetrics.plainCvRules ?? {}).length === 0 &&
    Object.entries(capturedInteriorMetrics.textRoles ?? {}).every(
      ([id, role]) => id.startsWith("cv.") && role.style.font === "Trebuchet MS",
    );
  if (
    capturedInteriorMetrics &&
    (capturedInteriorMetrics.version !== 1 ||
      capturedInteriorMetrics.sourceKey !== JSON.stringify(input) ||
      (!capturedInteriorMetrics.profile.startsWith("brief-sans-v1;") &&
        !reviewedBriefCvFontPacket &&
        !serifClassicRolePacket &&
        !serifEntryAdvancePacket))
  )
    throw Error("DOCX Next: Innenlayout-Messwerte fehlen oder sind veraltet.");
  if (options.interiorTextMetrics && options.coverComposition !== "authored-frames")
    throw Error("DOCX Next measured headers require an authored candidate");
  if (options.coverTextMetrics && options.coverComposition !== "authored-frames")
    throw Error("DOCX Next cover metrics require authored frame composition");
  const cvVariant = cvWordLayout(settings.cvLayout);
  if (
    options.cvPhotoComposition !== undefined &&
    (options.cvPhotoComposition !== "ordinary-picture" ||
      options.cvSidebarComposition !== "shared-body-stories")
  )
    throw Error("DOCX Next ordinary CV picture requires shared Sidebar composition");
  if (options.cvSidebarTextMetrics && options.cvSidebarComposition !== "shared-body-stories")
    throw Error("DOCX Next: Sidebar-Schriftwerte benötigen den expliziten gemeinsamen Kandidaten.");
  if (
    options.cvSidebarContinuationEntryId !== undefined &&
    (exportPart !== "cv" ||
      !capturedSidebarMetrics ||
      options.cvTwoPage ||
      !["terracotta", "studio3"].includes(cv.design.template))
  )
    throw Error(
      "DOCX Next Sidebar-Fortsetzung benötigt die interne CV-Prüfung mit frischen Messwerten.",
    );
  if (
    options.chromeFirstPageIdentity !== undefined &&
    options.chromeFirstPageIdentity !== "distinct-stories"
  )
    throw new Error("DOCX Next invalid diagnostic first-page story identity");
  if (
    options.cvSidebarComposition !== undefined &&
    (!["body-stories", "shared-body-stories"].includes(options.cvSidebarComposition) ||
      cvVariant !== "sidebar")
  )
    throw new Error("DOCX Next invalid diagnostic Sidebar composition");
  if (
    options.coverComposition !== undefined &&
    !["authored-frames", "graphic-family-qa"].includes(options.coverComposition)
  )
    throw Error("DOCX Next invalid authored cover composition");
  if (
    options.coverBadgePlacement !== undefined &&
    (options.coverBadgePlacement !== "body" || options.coverComposition !== "authored-frames")
  )
    throw Error("DOCX Next body badge paint requires an authored candidate");
  const readingRows = options.cvContentComposition === "reading-rows";
  if (
    options.cvContentComposition !== undefined &&
    (!readingRows || cvVariant !== "classic" || cv.design.useElements)
  )
    throw Error("DOCX Next: Lesefluss-Test benötigt ein klassisches CV ohne freie Elemente.");
  const usePaintedReadingFooter = options.cvFooterComposition === "painted-compact";
  if (
    options.cvFooterComposition !== undefined &&
    (!usePaintedReadingFooter || !includeCv || !readingRows)
  )
    throw Error("DOCX Next: Gemalte CV-Fusszeile benötigt den expliziten Lesefluss-Test.");
  if (readingRows) {
    const personLayout = cvSectionLayout(cv.data, "person");
    if (
      cvSectionOrder(cv.data)[0] !== "person" ||
      personLayout.page !== 1 ||
      personLayout.width !== "full" ||
      personLayout.positioning !== "flow" ||
      personLayout.packing !== "rows"
    )
      throw Error(
        "DOCX Next: Verschobene persönliche Angaben benötigen eine eigene Lesefluss-Prüfung.",
      );
  }
  const cvFlow = readingRows
    ? {
        ...CV_FLOW_LAYOUTS.classic,
        entryGapMm: 0.6,
        sectionGapMm: 1.2,
        dateRail: {
          textWidthMm: 27,
          paddingXMm: 0,
          axisWidthMm: 0,
          contentGapMm: 5,
          allowSplit: true,
        },
      }
    : CV_FLOW_LAYOUTS[cvVariant];
  if (
    options.coverBadgeComposition !== undefined &&
    (options.coverBadgeComposition !== "native-shape" ||
      options.coverComposition !== "authored-frames" ||
      !options.coverTextMetrics)
  )
    throw Error("DOCX Next native badge requires fresh authored cover metrics");
  if (
    options.cvContactComposition !== undefined &&
    (options.cvContactComposition !== "compact-grid" || cvVariant !== "classic")
  )
    throw Error("DOCX Next compact contact grid requires a classic CV candidate");
  const placements =
    cvVariant === "sidebar"
      ? { ...DEFAULT_CV_PLACEMENTS, ...settings.placements }
      : settings.placements;
  const sourceTemplate = nextTemplate(
    String(
      exportPart === "cv"
        ? cv.design.template
        : exportPart === "letter"
          ? letter.design.template
          : cover.template,
    ),
  );
  if (
    options.coverPagination !== undefined &&
    (options.coverPagination !== "native-gallery" ||
      exportPart !== "cover" ||
      options.coverComposition)
  )
    throw Error("DOCX Next native pagination requires an independent flowing cover");
  const template = options.coverPagination ? nativeCoverPagination(sourceTemplate) : sourceTemplate;
  const groupedGalleryCv = options.cvReadingRhythm === "grouped-gallery-contact";
  const warmVariantsGalleryCv = options.cvReadingRhythm === "warm-variants-gallery";
  const serioesCv = options.cvReadingRhythm === "serioes-regular";
  const sameTemplateDossier = (id: string) =>
    exportPart === undefined &&
    [cover.template, letter.design.template, cv.design.template].every((partId) => partId === id);
  const reviewedTemplateDossier =
    registeredAppDossierProfile(template.id) && sameTemplateDossier(template.id);
  const appCvProfile =
    options.cvReadingRhythm === "template-app-classic" &&
    (exportPart === "cv" || reviewedTemplateDossier) &&
    cvVariant === "classic"
      ? registeredAppCvProfile(template.id)
      : undefined;
  const nativeClassicCv = serioesCv || !!appCvProfile;
  const cvClassicBody = options.cvClassicBodyMetrics;
  const measuredModernClassic =
    cv.design.template === "modern" &&
    cvVariant === "classic" &&
    readingRows &&
    !!capturedInteriorMetrics?.plainCvRules;
  const measuredPlainClassic =
    measuredModernClassic ||
    options.cvReadingRhythm === "brief-preview" ||
    (!!appCvProfile?.measurePlainClassicFlow && !!capturedInteriorMetrics?.plainCvRules);
  if (
    Boolean(appCvProfile?.measureClassicBody || measuredModernClassic) !== Boolean(cvClassicBody) ||
    (cvClassicBody &&
      (Object.values(cvClassicBody).some((value) => !Number.isFinite(value) || value < 0 || value > 120) ||
        cvClassicBody.leftMm + cvClassicBody.rightMm > 100))
  )
    throw Error("DOCX Next: Ungültige Classic-CV-Messgeometrie.");
  const nativePaginationCv = options.cvReadingRhythm === "native-pagination-qa";
  // Relative Word spacing uses the target font’s full line box. These
  // galleries use denser body rows to match the authored Web baseline spacing,
  // without fixing the line height or shrinking editable text.
  const compactGalleryEntryLineHeight = 0.88;
  const modernClassicMeasuredPhoto =
    cvVariant === "classic" && cv.design.template === "modern" &&
    options.cvAutoPhotoWidthMm !== undefined;
  const compactReadingFlow =
    nativePaginationCv ||
    nativeClassicCv ||
    warmVariantsGalleryCv ||
    groupedGalleryCv ||
    options.cvReadingRhythm === "brief-preview" ||
    options.cvReadingRhythm === "graphic-gallery";
  if (options.cvReadingRhythm !== undefined) {
    const supported =
      (options.cvReadingRhythm === "brief-preview" && template.id === "brief") ||
      (serioesCv &&
        template.id === "serioes" &&
        cvVariant === "classic" &&
        (exportPart === "cv" || sameTemplateDossier("serioes"))) ||
      !!appCvProfile ||
      (nativePaginationCv && exportPart === "cv" && cv.design.template === template.id) ||
      (warmVariantsGalleryCv &&
        ["warm2", "warm3"].includes(template.id) &&
        cv.design.template === template.id &&
        cover.template === template.id &&
        letter.design.template === template.id) ||
      ((options.cvReadingRhythm === "graphic-gallery" || groupedGalleryCv) &&
        options.coverComposition === "graphic-family-qa");
    if (!supported || !readingRows || !includeCv)
      throw Error("DOCX Next compact spacing requires the corresponding reading preview");
  }
  if (
    options.coverComposition === "graphic-family-qa" &&
    template.cover.nativePhotoPlaceholder !== "editable-initials"
  )
    throw Error(
      "DOCX Next graphic-family page positions require a declared editable cover capability",
    );
  if (
    options.nativeAvatarComposition !== undefined &&
    (!["writer-vml", "writer-frame"].includes(options.nativeAvatarComposition) ||
      options.coverComposition !== undefined ||
      template.cover.nativePhotoPlaceholder !== "editable-initials" ||
      !!cover.data.foto)
  )
    throw Error("DOCX Next native avatar trial requires an approved no-photo flow family");
  if (
    options.coverPhotoPlacement !== undefined &&
    (options.coverPhotoPlacement !== "authored-page" ||
      options.coverComposition !== undefined ||
      template.cover.nativePhotoPlaceholder !== "editable-initials" ||
      !cover.data.foto)
  )
    throw Error("DOCX Next authored photo positioning requires an approved photo QA candidate");
  const appLetterProfile =
    (exportPart === "letter" || reviewedTemplateDossier) &&
    options.letterFlowComposition === "template-app-source-lines"
      ? registeredAppLetterProfile(template.id)
      : undefined;
  if (
    options.compactChromeComposition !== undefined &&
    (options.compactChromeComposition !== "source-bands" ||
      options.coverComposition !== "authored-frames" ||
      (!template.chrome.sourceCompactBands &&
        ((!includeLetter && !includeCv) ||
          (includeLetter && !appLetterProfile?.chrome) ||
          (includeCv && !appCvProfile?.chrome))))
  )
    throw Error("DOCX Next source compact chrome requires a declared authored candidate");
  const sourceCompactBands = options.compactChromeComposition === "source-bands";
  if (
    capturedSidebarMetrics?.contactHeaders &&
    (sourceCompactBands ||
      !capturedInteriorMetrics?.headers.cv ||
      (includeLetter && !capturedInteriorMetrics.headers.letter))
  )
    throw Error(
      "DOCX Next: Sidebar-Kontaktkopf benötigt frische Header-Messwerte für CV und Anschreiben.",
    );
  if (
    !exportPart &&
    (String(letter.design.template) !== template.id || String(cv.design.template) !== template.id)
  )
    throw new Error("DOCX Next requires matching dossier templates.");
  const fonts = createFontResolver(settings.fontPolicy);
  const wordFont = (key: Parameters<typeof fontForKey>[0], fallback: string) =>
    fonts.resolve(fontForKey(key, fallback));
  const cvFont = cabinSidebar ? "sans" : (cv.design.font ?? letter.design.fontOverride);
  const theme = {
    font: wordFont(
      exportPart === "cover"
        ? undefined
        : exportPart === "letter"
          ? (letter.design.fontOverride ?? letter.design.font)
          : cvFont,
      template.typography.font,
    ),
    ink: color(cover.colors.ink, template.colors.ink),
    accent: color(cover.colors.accent ?? cover.colors.primary, template.colors.accent),
    paper: color(cover.colors.bg, template.colors.paper),
  };
  // These shared app functions consume authored colors only, never browser/PDF geometry.
  const letterPalette =
    template.interiorPaletteSource === "dossier" || appLetterProfile
      ? resolveLetterPalette(letter.design)
      : undefined;
  const authoredLetterPaper =
    !letter.design.paperColor && appLetterProfile?.defaultPaper
      ? appLetterProfile.defaultPaper
      : resolveLetterPaperColor(letter.design);
  const cvPalette =
    template.interiorPaletteSource === "dossier" || appCvProfile
      ? resolveCvPalette(cv.design)
      : undefined;
  const letterFont = includeLetter
    ? wordFont(
        template.letter.fontSource === "standalone"
          ? letter.design.font
          : letter.design.fontOverride,
        theme.font,
      )
    : theme.font;
  const issues: ModelIssue[] = (settings.unresolvedTypography ?? [])
    .filter(
      (id) =>
        !exportPart ||
        !["cover.", "letter.", "cv."].some(
          (prefix) => id.startsWith(prefix) && prefix !== `${exportPart}.`,
        ),
    )
    .map((id) => ({
      code: "unresolved-legacy-typography",
      fieldId: id,
      message: "Legacy field identity needs explicit semantic binding before migration.",
    }));
  const style = (id: string, patch: Partial<TextStyle> = {}): TextStyle => {
    const result = {
      font: id.startsWith("letter.") ? letterFont : theme.font,
      sizePt: template.typography.bodyPt,
      color: color(
        id.startsWith("letter.")
          ? letterPalette?.ink
          : id.startsWith("cv.")
            ? cvPalette?.ink
            : undefined,
        theme.ink,
      ),
      bold: false,
      italic: false,
      underline: false,
      ...patch,
      ...personalMetrics?.paragraphs[id]?.style,
      ...settings.fieldStyles?.[id],
    };
    return {
      ...result,
      font: fonts.resolve(result.font),
      sizePt: Number.isFinite(result.sizePt)
        ? Math.max(5, Math.min(72, result.sizePt))
        : template.typography.bodyPt,
      color: color(result.color, theme.ink),
    };
  };
  // These Classic templates use denser CSS baseline spacing for editable body
  // entries. Calibrate the native font's proportional leading, not font scale
  // or the height of any paragraph, contact header, or rubric heading.
  const standardEntryLeading =
    readingRows && appCvProfile?.reviewedDefaultEntryLeading &&
    !cv.design.paperColor && !Object.keys(cv.design.colors).length &&
    (cv.design.bodyScale ?? 1) === 1 && !Object.keys(cv.elementStyles ?? {}).length &&
    !Object.keys(settings.margins?.cv ?? {}).length &&
    !Object.keys(settings.fieldStyles ?? {}).some((id) => id.startsWith("cv."))
      ? appCvProfile.reviewedDefaultEntryLeading : undefined;
  const classicEntryLeading = readingRows && (nativeClassicCv || appCvProfile)
    ? (standardEntryLeading ?? template.cv.classicEntryLeading)
    : undefined;
  const p = (
    id: string,
    text: string,
    patch: Partial<TextStyle> = {},
    layout: Partial<Omit<Paragraph, "id" | "kind" | "runs">> = {},
  ): Paragraph => ({
    kind: "paragraph",
    id,
    role: "body",
    runs: text ? [{ id: `${id}.value`, fieldId: id, text, style: style(id, patch) }] : [],
    align: "left",
    beforeMm: 0,
    afterMm: 1.5,
    lineHeight:
      id.startsWith("cv.") && appCvProfile?.classicTextLineHeight !== undefined
        ? appCvProfile.classicTextLineHeight
        : classicEntryLeading !== undefined && /^(cv\.(entry\.|line\.|hobbys|staerken))/.test(id)
          ? classicEntryLeading
          : (groupedGalleryCv || warmVariantsGalleryCv || nativePaginationCv) &&
            id.startsWith("cv.entry.")
          ? compactGalleryEntryLineHeight
          : 1.2,
    keepNext: false,
    keepLines: false,
    ...layout,
    ...(personalMetrics?.paragraphs[id]
      ? {
          minimumLineHeightPt: personalMetrics.paragraphs[id].lineHeightPt,
          lineHeight:
            personalMetrics.paragraphs[id].lineHeightPt /
            personalMetrics.paragraphs[id].style.sizePt,
          afterMm: personalMetrics.paragraphs[id].afterMm,
        }
      : {}),
    ...(personalMetrics &&
    ((id === "cv.person.name" && !input.cv.data.person.untertitel) || id === "cv.person.subtitle")
      ? {
          afterMm: personalMetrics.contactTopGapMm,
        }
      : {}),
  });
  const compound = (
    paragraph: Paragraph,
    fields: { id: string; text: string }[],
    separator: string,
  ): Paragraph => {
    const baseStyle = paragraph.runs[0]?.style ?? style(paragraph.id);
    paragraph.runs = fields
      .filter((field) => field.text.trim())
      .flatMap((field, index) => [
        ...(index
          ? [{ id: `${paragraph.id}.separator:${index}`, text: separator, style: baseStyle }]
          : []),
        {
          id: `${field.id}.value`,
          fieldId: field.id,
          text: field.text,
          style: style(field.id, baseStyle),
        },
      ]);
    return paragraph;
  };
  const nativePaginationLetter = options.letterPagination === "native-gallery";
  if (
    options.letterPagination !== undefined &&
    (!nativePaginationLetter || exportPart !== "letter" || options.letterFlowComposition)
  )
    throw Error("DOCX Next native pagination requires an independent flowing Letter");
  const nativeLetterContentBox =
    nativePaginationLetter && settings.chrome
      ? letterPageGeometry(letter.data, letter.design, {
          chromeOptions: resolveDossierChromeSnapshot({ cover, letter, cv }, settings.chrome).letter
            .options,
          pageMargins: settings.margins?.letter ?? null,
        }).content
      : undefined;
  const nativeCvContentBox =
    (nativePaginationCv || nativeClassicCv) && settings.chrome
      ? cvContentBox(
          cvFrameFor(cv.design.template),
          0,
          "classic",
          cv.design.sidebarPct,
          resolveDossierChromeSnapshot({ cover, letter, cv }, settings.chrome).cv.options,
          {
            pageMargins: settings.margins?.cv ?? null,
            continuationTopMarginMm: settings.cvContinuationTopMarginMm ?? null,
          },
        )
      : undefined;
  const structuralCoverMotifs = options.coverComposition === "authored-frames"
    ? registeredAppCoverProfile(cover.template)?.structuralMotifs
    : undefined;
  const part = (id: DocumentPart["id"]): DocumentPart => ({
    id,
    blocks: [],
    page: {
      widthMm: 210,
      heightMm: 297,
      margins: {
        ...template.margins,
        ...(id === "cover" ? template.cover.margins : settings.margins?.[id]),
        ...(id === "cv" && (nativeCvContentBox || cvClassicBody)
          ? {
              left: cvClassicBody?.leftMm ?? nativeCvContentBox?.left ?? template.margins.left,
              right: cvClassicBody?.rightMm ?? nativeCvContentBox?.right ?? template.margins.right,
              ...(appCvProfile && nativeCvContentBox ? { top: nativeCvContentBox.top } : {}),
            }
          : {}),
        ...(id === "letter" && nativeLetterContentBox
          ? { left: nativeLetterContentBox.left, right: nativeLetterContentBox.right }
          : {}),
      },
      headerDistanceMm: template.chrome.headerDistanceMm,
      footerDistanceMm: template.chrome.footerDistanceMm,
    },
    ...(id === "cover" && structuralCoverMotifs
      ? { paintOrder: "layer" as const }
      : template.pagePaintOrder ? { paintOrder: template.pagePaintOrder } : {}),
    ...((id === "cover" && structuralCoverMotifs) || (id === "cv" && appCvProfile?.compositeMotifs)
      ? { pagePaintComposition: "single-asset" as const }
      : template.pagePaintComposition
        ? { pagePaintComposition: template.pagePaintComposition }
        : {}),
    artwork: [],
    header: [],
    footer: [],
    chrome: { borderWidthMm: 0 },
    layout: {
      mode: id === "cv" && includeCv && cvVariant === "sidebar" ? "sidebar" : "classic",
      ...(id === "cv" ? { variant: includeCv ? cvVariant : ("classic" as const) } : {}),
      side: settings.sidebarSide ?? "left",
      sidebarFraction: cv.design.sidebarPct ?? template.cv.sidebarFraction,
    },
  });
  const coverPart = part("cover"),
    letterPart = part("letter"),
    cvPart = part("cv");
  const cvFirstTopMargin = cvPart.page.margins.top;
  let cvHeaderReserveMm = 0;
  let cvMinimumFirstTopMm: number | undefined;
  const elementContext = (
    colors: Record<string, string>,
    font: string,
    fontScale = 1,
    paper = theme.paper,
  ) => ({
    colors,
    font,
    fontScale,
    paper,
    ink: theme.ink,
    color,
    style,
    fieldStyles: settings.fieldStyles,
  });
  if (includeCover) {
    coverPart.blocks =
      options.coverComposition === "authored-frames" ||
      options.coverComposition === "graphic-family-qa"
        ? composeAuthoredCover(
            cover,
            coverPart.page,
            elementContext(cover.colors, theme.font, cover.fontScale),
            options.coverTextMetrics,
            template.cover.hiddenDecorationIds?.filter(
              (id) =>
                options.coverComposition === "graphic-family-qa" ||
                !registeredAppCoverProfile(cover.template)?.authoredVisibleDecorationIds?.includes(id),
            ),
            options.coverBadgeComposition,
            options.coverComposition === "graphic-family-qa",
          )
        : composeCover(
            cover,
            template,
            coverPart.page,
            elementContext(cover.colors, theme.font, cover.fontScale),
            theme.accent,
            color,
            p("cover.fullName", name(cover.data.vorname, cover.data.nachname), {
              sizePt: template.typography.namePt,
              bold: true,
            }),
            options.nativeAvatarComposition,
            options.coverPhotoPlacement,
          );

    if (template.cover.decorationPlacement === "first-header") {
      // composeAuthoredCover owns this generated identity; user shapes retain their
      // existing header placement. Only the explicitly selected candidate changes story.
      const bodyBadge = (block: DocBlock) =>
        options.coverBadgePlacement === "body" &&
        block.kind === "decorative-shape" &&
        block.id.endsWith(".badge-paint");
      coverPart.headerShapes = coverPart.blocks.flatMap((block) =>
        block.kind === "decorative-shape" && !bodyBadge(block)
          ? [{ ...block, repeat: "first" as const }]
          : [],
      );
      coverPart.blocks = coverPart.blocks.filter(
        (block) => block.kind !== "decorative-shape" || bodyBadge(block),
      );
      ensureFirstHeader(coverPart);
    }
    const coverMotifs = structuralCoverMotifs ?? template.cover.motifs;
    if (coverMotifs) {
      coverPart.headerShapes = [
        ...(coverPart.headerShapes ?? []).map((shape, index) => structuralCoverMotifs
          ? { ...shape, paintLayer: (structuralCoverMotifs.length + 1) + index }
          : shape),
        ...templateMotifs(coverPart, coverMotifs, cover.colors, theme.accent),
      ];
      ensureFirstHeader(coverPart);
    }
  }
  const ld = letter.data,
    design = letter.design;
  const letterInk = color(letterPalette?.ink ?? design.textColor ?? design.colors.ink, theme.ink);
  const letterAccent = color(letterPalette?.accent ?? design.colors.accent, theme.accent);
  if (includeLetter) {
    const role = (key: "sender" | "recipient" | "subject"): Partial<TextStyle> => {
      const value = design[`${key}Typography`];
      return {
        color: letterInk,
        ...(value
          ? {
              ...value,
              font: wordFont(value.font, letterFont),
              sizePt: value.fontSizePt ?? template.typography.bodyPt,
            }
          : {}),
      };
    };
    const letterLines = (
      prefix: string,
      fields: Record<string, string>,
      typography: Partial<TextStyle>,
      alignment: Alignment = "left",
    ) => {
      const values = Object.entries(fields).filter(([, value]) => value.trim());
      return values.map(([key, value], index) =>
        p(`letter.${prefix}.${key}`, value, typography, {
          align: alignment,
          keepNext: index < values.length - 1,
          afterMm: index === values.length - 1 ? 5 : 0.5,
          ...(index === values.length - 1 &&
          (prefix === "sender" ? design.ruleAfterSender : design.ruleAfterRecipient)
            ? { ruleColor: letterAccent }
            : {}),
        }),
      );
    };
    letterPart.blocks.push(
      ...letterLines(
        "sender",
        {
          name: ld.absenderName,
          address: ld.absenderAdresse,
          place: ld.absenderPlzOrt,
          phone: ld.absenderTelefon,
          email: ld.absenderEmail,
        },
        role("sender"),
        design.senderAlign,
      ),
    );
    letterPart.blocks.push(
      ...letterLines(
        "recipient",
        {
          company: ld.empfaengerFirma,
          name: ld.empfaengerName,
          address: ld.empfaengerAdresse,
          place: ld.empfaengerPlzOrt,
        },
        role("recipient"),
        design.recipientAlign,
      ),
    );
    letterPart.blocks.push(
      compound(
        p(
          "letter.date",
          [ld.ort, ld.datum].filter(Boolean).join(", "),
          {
            color: letterInk,
            font: wordFont(design.dateFont, letterFont),
            sizePt: design.dateFontSizePt ?? 10.5,
          },
          { align: design.dateAlign ?? "right", afterMm: 5 },
        ),
        [
          { id: "letter.date.place", text: ld.ort },
          { id: "letter.date.value", text: ld.datum },
        ],
        ", ",
      ),
    );
    if (ld.betreff)
      letterPart.blocks.push(
        p(
          "letter.subject",
          ld.betreff,
          { bold: true, ...role("subject") },
          {
            role: "heading",
            keepNext: true,
            afterMm: 5,
            ...(design.ruleAfterSubject ? { ruleColor: letterAccent } : {}),
          },
        ),
      );
    if (!usesCompleteLetterFlow(ld) && ld.anrede)
      letterPart.blocks.push(
        p(
          "letter.salutation",
          ld.anrede,
          {
            color: letterInk,
            font: wordFont(design.salutationFont, letterFont),
            sizePt: design.salutationFontSizePt ?? 10.5,
          },
          { keepNext: true, afterMm: 3 },
        ),
      );
    const bodyStyle = style("letter.body", {
      color: letterInk,
      font: wordFont(design.bodyFont, letterFont),
      sizePt: design.bodyFontSizePt ?? DOSSIER_LETTER_BODY_PT,
    });
    letterPart.blocks.push(
      ...(ld.images ?? []).map((image) => ({
        kind: "image" as const,
        id: `letter.image:${image.id}`,
        source: image.src,
        alt: "Letter image",
        widthMm: image.widthMm,
        maxHeightMm: 120,
        placement: image.xMm !== undefined ? ("free" as const) : image.side,
        xMm: image.xMm ?? 0,
        yMm: image.topMm,
        gapMm: image.gapMm,
      })),
    );
    const letterBody = richLetterBlocks(
      ld.richTextHtml,
      ld.text,
      bodyStyle,
      // In plain Web letters authored blank lines already separate prose.
      // Do not add a native margin on both sides of those empty lines.
      nativePaginationLetter && !ld.richTextHtml?.trim() ? 0 : template.letter.paragraphSpaceMm,
      template.letter.lineHeight,
    );
    letterPart.blocks.push(...letterBody);
    if (!usesCompleteLetterFlow(ld) && ld.gruss)
      letterPart.blocks.push(
        p(
          "letter.closing",
          ld.gruss,
          {
            color: letterInk,
            font: wordFont(design.closingFont, letterFont),
            sizePt: design.closingFontSizePt ?? 10.5,
          },
          { beforeMm: ld.grussAbstandMm ?? 4, keepNext: true },
        ),
      );
    if (!usesCompleteLetterFlow(ld) && ld.unterschrift)
      letterPart.blocks.push(
        p(
          "letter.signature",
          ld.unterschrift,
          {
            color: letterInk,
            font: wordFont(design.signatureFont, letterFont),
            sizePt: design.signatureFontSizePt ?? 10.5,
          },
          { beforeMm: ld.unterschriftAbstandMm ?? 1, afterMm: 5 },
        ),
      );
    const visibleAttachments = (ld.beilagen ?? ["Lebenslauf", "Zeugnis"])
      .map((text, index) => ({ text, index }))
      .filter(({ text }) => text.trim());
    if (ld.showBeilagen !== false && visibleAttachments.length) {
      const attachmentStyle = {
        color: letterInk,
        font: wordFont(design.attachmentsFont, letterFont),
        sizePt: design.attachmentsFontSizePt ?? 9,
      };
      letterPart.blocks.push(
        p(
          "letter.attachments-heading",
          "Beilagen",
          { ...attachmentStyle, bold: true },
          {
            beforeMm: 1.8,
            afterMm: 0.7,
            keepNext: true,
          },
        ),
      );
      const ids = semanticListItemIds(
        (ld.beilagen ?? ["Lebenslauf", "Zeugnis"]).length,
        ld.attachmentIds,
      );
      for (const { text, index } of visibleAttachments)
        letterPart.blocks.push(p(`letter.attachment:${ids[index]}`, text, attachmentStyle));
    }

    if (template.letter.keepTailTogether) composeLetterTail(letterPart);
  }
  const data = cv.data,
    cd = cv.design,
    person = data.person;
  let reviewedMeasuredTitleAfterMm: number | undefined;
  let reviewedFirstPageLeadMm = 0;
  let reviewedOpeningOptics: typeof template.cv.reviewedOpeningOptics;
  let reviewedExperienceLeadMm = 0;
  let reviewedOpeningBodyLeadMm = 0;
  let useReviewedDatedRowBoundaries = false;
  let reviewedRubricPaintOffsetMm = 0;
  let reviewedDefaultNameLeadTwips: number | undefined;
  let reviewedDatedWindow: NonNullable<ReturnType<typeof registeredAppCvProfile>>["reviewedDefaultDatedWindow"];
  let reviewedLanguageAndValue: NonNullable<ReturnType<typeof registeredAppCvProfile>>["reviewedDefaultLanguageAndValue"];
  let useReviewedDatedOpeningCadence = false;
  const nativeRubricLeads = new Map<string, number>();
  const opticalRubricMargins = new Map<string, { before?: number; after?: number }>();
  const cvInk = color(cvPalette?.ink ?? cd.colors.ink, theme.ink),
    cvAccent = color(cvPalette?.accent ?? cd.colors.accent ?? cd.colors.primary, theme.accent);
  if (includeCv) {
    const body = { sizePt: template.typography.bodyPt * (cd.bodyScale ?? 1), color: cvInk };
    const rubric = resolveCvRubricOptions(cd, template.cv.headingBadge);
    if (appCvProfile?.measureRubricPaint && !capturedInteriorMetrics?.rubrics)
      throw Error("DOCX Next: Gemessene Classic-Rubriken fehlen.");
    const headingHasRule =
      !appCvProfile?.leadingRubricRule && cd.headingRule !== "none" && template.cv.headingRule;
    const palettePaper = color(cvPalette?.paper, theme.paper);
    const headingRuleColor =
      appCvProfile?.quietRubricRuleOpacity === undefined
        ? cvAccent
        : compositeTextColor(
            color(cd.sectionTitleColor, cvAccent),
            palettePaper,
            appCvProfile.quietRubricRuleOpacity,
          );
    const sectionGapMm =
      typeof settings.cvSectionGapMm === "number" && Number.isFinite(settings.cvSectionGapMm)
        ? Math.max(0, Math.min(12, settings.cvSectionGapMm))
        : (cvFlow.sectionGapMm ?? template.cv.sectionSpaceMm);
    const heading = (id: string, text: string) =>
      p(
        id,
        text,
        {
          sizePt:
            (cd.sectionTitleFontSizePx !== undefined
              ? cd.sectionTitleFontSizePx * 0.75
              : template.typography.headingPt) * (cd.headingScale ?? 1),
          color: color(cd.sectionTitleColor, cvAccent),
          bold: cd.sectionTitleBold ?? true,
          italic: cd.sectionTitleItalic ?? false,
          underline: cd.sectionTitleUnderline ?? false,
        },
        {
          role: "heading",
          beforeMm: sectionGapMm,
          // The compact preview uses a native bottom border where Web draws the
          // rule alongside the title. Avoid charging default space twice;
          // an explicit margin (including zero) still takes precedence.
          afterMm:
            readingRows && cd.sectionTitleMarginBottomPx == null
              ? compactReadingFlow && headingHasRule && cd.headingRule !== "short"
                ? 0
                : 0.5
              : ((cd.sectionTitleMarginBottomPx ?? 7) * 25.4) / 96,
          ...(compactReadingFlow ? { lineHeight: 1 } : {}),
          keepNext: true,
          keepLines: true,
          ...(headingHasRule ? { ruleColor: headingRuleColor } : {}),
        },
      );
    const headerContentInsetLeft = cvClassicBody?.headerContentInsetLeftMm ?? 0;
    const headerContentInsetRight = cvClassicBody?.headerContentInsetRightMm ?? 0;
    const photoPlacement = normalizeCvPhotoPlacement(settings.cvPhotoPlacement);
    const photoPosition = resolveCvPhotoPosition(photoPlacement, {
      template: template.id,
      layout: cvPart.layout.mode === "sidebar" ? "modern" : "classic",
      legacyMirrored: settings.sidebarSide === "right",
    });

    const rhythm = template.cv.reviewedNativeRubricRhythm;
    const templateRubricRhythm = rhythm?.owner === template.id ? rhythm.lead : undefined;
    const legacyDated = options.cvReadingRhythm === "brief-preview" &&
      template.cv.reviewedLegacyDatedWindow?.owner === cd.template
        ? template.cv.reviewedLegacyDatedWindow : undefined;
    const cvChromeForReviewedLead = settings.chrome && (appCvProfile?.reviewedRubricLeadMm || appCvProfile?.reviewedClassicEntryGapsMm ||
      template.cv.reviewedDefaultCvPortraitGapMm !== undefined || template.cv.reviewedDefaultCvMasthead ||
      template.cv.reviewedDefaultCvTitleAfterMm !== undefined || template.cv.reviewedOpeningOptics ||
      appCvProfile?.reviewedDefaultContactLeading !== undefined ||
      appCvProfile?.reviewedDefaultNameLeadTwips !== undefined ||
      appCvProfile?.reviewedDefaultNameAdvancePct !== undefined ||
      appCvProfile?.reviewedDefaultDatedWindow !== undefined || legacyDated !== undefined ||
      appCvProfile?.reviewedDefaultPhotoOffsetMm !== undefined ||
      appCvProfile?.reviewedDefaultDateContentGapMm !== undefined ||
      appCvProfile?.reviewedFamilyAndLanguageFlow || appCvProfile?.reviewedDefaultRubricLeadTwips ||
      appCvProfile?.reviewedNativeRubricBeforeTwips || appCvProfile?.reviewedDefaultFirstPageLeadMm ||
      appCvProfile?.reviewedOpeningBodyLeadMm || appCvProfile?.reviewedDatedRowBoundaries ||
      templateRubricRhythm || appCvProfile?.reviewedRubricOpticalMargins)
      ? resolveDossierChromeSnapshot(input, settings.chrome).cv.options
      : undefined;
    const useReviewedRhythm =
      readingRows && cvVariant === "classic" && options.cvReadingRhythm !== "native-pagination-qa" &&
      cvChromeForReviewedLead?.headerMode === "compact" && !cvChromeForReviewedLead.headerDifferentFirstPage &&
      settings.cvSectionGapMm == null && cd.sectionTitleMarginBottomPx == null &&
      (cd.sectionTitleFontSizePx ?? DOSSIER_CV_RUBRIC_PX) === DOSSIER_CV_RUBRIC_PX &&
      (cd.headingScale ?? 1) === 1 && (cd.bodyScale ?? 1) === 1 &&
      !Object.keys(settings.margins?.cv ?? {}).length &&
      !Object.keys(settings.fieldStyles ?? {}).some((id) => id.startsWith("cv.")) &&
      !Object.keys(cv.elementStyles ?? {}).length &&
      photoPosition !== "free" &&
      cvSectionOrder(data).every((key) => {
        const layout = cvSectionLayout(data, key);
        return layout.positioning === "flow" && layout.width === "full" && layout.packing === "rows";
      });
    const rubricLeadProfile = appCvProfile?.reviewedRubricLeadMm;
    const reviewedRubricLead =
      useReviewedRhythm &&
      (!rubricLeadProfile?.defaultPaletteOnly || (!cd.paperColor && !Object.keys(cd.colors).length))
        ? rubricLeadProfile
        : undefined;
    const entryGapProfile = appCvProfile?.reviewedClassicEntryGapsMm;
    const reviewedEntryGaps =
      useReviewedRhythm &&
      (!entryGapProfile?.defaultPaletteOnly || (!cd.paperColor && !Object.keys(cd.colors).length))
        ? entryGapProfile
        : undefined;
    const reviewedPortraitGapCap =
      nativeClassicCv && useReviewedRhythm && !cd.paperColor && !Object.keys(cd.colors).length
        ? template.cv.reviewedDefaultCvPortraitGapMm : undefined;
    const mastheadProfile = template.cv.reviewedDefaultCvMasthead;
    const reviewedDefaultMasthead =
      useReviewedRhythm && !cd.paperColor && !Object.keys(cd.colors).length &&
      !Object.keys(person.nameStyle ?? {}).length && (cd.titleScale ?? 1) === 1 &&
      (!mastheadProfile?.requireDefaultLeftPortrait ||
        (person.foto && photoPosition === "left" && !!data.titel?.trim() &&
          cd.showDocumentTitle !== false && cd.docTitleFontSizePx == null &&
          cd.docTitleMarginBottomPx == null && !person.untertitel))
        ? mastheadProfile : undefined;
    const defaultVisibleFlow =
      useReviewedRhythm && !cd.paperColor && !Object.keys(cd.colors).length;
    if (defaultVisibleFlow && !cd.useElements && (cd.bgOpacity ?? 0.25) === 0.25 &&
        appCvProfile?.owner === cd.template && (appCvProfile.font ?? "sans") === cd.font)
      reviewedDatedWindow = appCvProfile.reviewedDefaultDatedWindow;
    if (legacyDated && defaultVisibleFlow && !cd.useElements && cd.font === "sans" &&
        (cd.bgOpacity ?? 0.25) === 0.25)
      reviewedDatedWindow = { from: "dated", leadTwips: legacyDated.leadTwips };
    if (defaultVisibleFlow && !cd.useElements && photoPosition === "left" && !!person.foto)
      reviewedLanguageAndValue = appCvProfile?.reviewedDefaultLanguageAndValue;
    if (defaultVisibleFlow && !cd.useElements && !person.untertitel &&
        !Object.keys(person.nameStyle ?? {}).length && (cd.titleScale ?? 1) === 1 &&
        person.foto && photoPosition === "left" &&
        appCvProfile?.owner === cd.template && (appCvProfile.font ?? "sans") === "sans" &&
        cd.font === "sans" && Array.from(name(person.vorname, person.nachname)).length <= 28 &&
        cd.showDocumentTitle !== false && !!data.titel?.trim() &&
        cd.docTitleFontSizePx == null && cd.docTitleMarginBottomPx == null &&
        cd.docTitleBold == null && cd.docTitleItalic == null && cd.docTitleUnderline == null &&
        (cd.bgOpacity ?? 0.25) === 0.25)
      reviewedDefaultNameLeadTwips = appCvProfile.reviewedDefaultNameLeadTwips;
    if (defaultVisibleFlow && !cd.useElements && cd.headingRule == null &&
        appCvProfile?.owner === template.id) {
      reviewedRubricPaintOffsetMm = (appCvProfile.reviewedDefaultRubricPaintOffsetPt ?? 0) * 25.4 / 72;
    }
    useReviewedDatedOpeningCadence = defaultVisibleFlow && !!appCvProfile?.reviewedDefaultDatedOpeningCadence &&
      !cd.useElements && photoPosition === "left" && !!person.foto;
    if (defaultVisibleFlow && !cd.useElements && photoPosition === "left" && !!person.foto) {
      reviewedFirstPageLeadMm = appCvProfile?.reviewedDefaultFirstPageLeadMm ?? 0;
      reviewedExperienceLeadMm = appCvProfile?.reviewedExperienceLeadMm ?? 0;
      reviewedOpeningBodyLeadMm = appCvProfile?.reviewedOpeningBodyLeadMm ?? 0;
      const ordered = cvSectionOrder(data);
      if (!person.untertitel && !Object.keys(person.nameStyle ?? {}).length &&
          cd.font === "sans" && (cd.titleScale ?? 1) === 1 &&
          Array.from(name(person.vorname, person.nachname)).length <= 32 &&
          cd.showDocumentTitle !== false && !!data.titel?.trim() &&
          cd.docTitleFontSizePx == null && cd.docTitleMarginBottomPx == null &&
          cd.personalInfoAligned !== false && cvPersonalInfoRows(person).length > 0 &&
          ordered[0] === "person" && ordered[1] &&
          cvSectionLayout(data, "person").page === 1 &&
          cvSectionLayout(data, ordered[1]).page === 1)
        reviewedOpeningOptics = template.cv.reviewedOpeningOptics;
      reviewedFirstPageLeadMm += (reviewedOpeningOptics?.openingLeadTwips ?? 0) * 25.4 / 1440;
    }
    useReviewedDatedRowBoundaries = Boolean(defaultVisibleFlow && !cd.useElements &&
      appCvProfile?.reviewedDatedRowBoundaries);
    const reviewedDefaultContactLeading = defaultVisibleFlow
      ? appCvProfile?.reviewedDefaultContactLeading : undefined;
    const reviewedDateContentGapMm = defaultVisibleFlow
      ? appCvProfile?.reviewedDefaultDateContentGapMm ??
        (serioesCv && !cd.useElements ? template.cv.reviewedDefaultLegacyValueInsetMm : undefined)
      : undefined;
    const reviewedFamilyAndLanguageFlow = defaultVisibleFlow
      ? appCvProfile?.reviewedFamilyAndLanguageFlow : undefined;
    const reviewedDefaultTitleAfterMm =
      useReviewedRhythm && !cd.paperColor && !Object.keys(cd.colors).length
        ? reviewedDefaultMasthead?.titleAfterMm ?? template.cv.reviewedDefaultCvTitleAfterMm
        : undefined;
    if (cd.docTitleMarginBottomPx == null && template.cv.reviewedDefaultCvTitleAfterMm !== undefined)
      reviewedMeasuredTitleAfterMm = reviewedDefaultTitleAfterMm;
    const nativeContactLeading = reviewedDefaultMasthead?.contactLeading ?? reviewedDefaultContactLeading;
    const reviewedDefaultRubricLeadTwips = defaultVisibleFlow
      ? appCvProfile?.reviewedDefaultRubricLeadTwips : undefined;
    const reviewedNativeRubricBeforeTwips = defaultVisibleFlow
      ? appCvProfile?.reviewedNativeRubricBeforeTwips ?? templateRubricRhythm : undefined;
    const measuredPortraitCard = !!(appCvProfile?.measuredHeaderCard && cvClassicBody);
    // A left square anchor already pushes the glyphs out of the portrait rail.
    // A separate paragraph inset would then add the card's left padding twice.
    const nameInsetLeft = measuredPortraitCard && person.foto && photoPosition === "left"
      ? 0 : headerContentInsetLeft;
    const documentTitlePt = cd.docTitleFontSizePx == null && reviewedDefaultMasthead?.titleSizePt !== undefined
      ? reviewedDefaultMasthead.titleSizePt : (cd.docTitleFontSizePx ?? 18) * 0.75;
    if (cd.showDocumentTitle !== false && data.titel?.trim())
      cvPart.blocks.push(
        p(
          "cv.documentTitle",
          data.titel,
          {
            sizePt: documentTitlePt,
            bold: cd.docTitleBold ?? true,
            color: color(
              cd.docTitleColor,
              appCvProfile?.documentEyebrow
                ? compositeTextColor(color(cvPalette?.muted, cvInk), palettePaper, 0.85)
                : cvAccent,
            ),
            ...(appCvProfile?.documentEyebrow
              ? { allCaps: true, trackingPt: documentTitlePt * 0.16 }
              : {}),
            italic: cd.docTitleItalic ?? false,
            underline: cd.docTitleUnderline ?? false,
          },
          {
            role: "title",
            keepNext: true,
            afterMm: cd.docTitleMarginBottomPx == null && reviewedDefaultTitleAfterMm !== undefined
              ? reviewedDefaultTitleAfterMm : ((cd.docTitleMarginBottomPx ?? 10) * 25.4) / 96,
            indentMm: cvFlow.indentMm + nameInsetLeft,
            ...(headerContentInsetRight ? { rightIndentMm: headerContentInsetRight } : {}),
          },
        ),
      );
    const personName = name(person.vorname, person.nachname);
    const reviewedNameScale = reviewedDefaultMasthead?.nameScale ?? appCvProfile?.documentNameScale;
    const browserNameSize = reviewedNameScale
      ? smartNameSize(personName, "classic") * reviewedNameScale
      : undefined;
    const personNamePt = (browserNameSize ?? template.typography.namePt) * (cd.titleScale ?? 1);
    const reviewedNameAdvance = defaultVisibleFlow && !cd.useElements &&
      photoPosition === "left" && !!person.foto &&
      cd.font === (appCvProfile?.font ?? "sans") &&
      theme.font === (cd.font === "times" ? "Times New Roman" : "Arial") && !person.untertitel &&
      cd.showDocumentTitle !== false && !!data.titel?.trim() &&
      cd.docTitleFontSizePx == null && cd.docTitleMarginBottomPx == null &&
      cd.docTitleBold == null && cd.docTitleItalic == null && cd.docTitleUnderline == null &&
      (cd.titleScale ?? 1) === 1 && !Object.keys(person.nameStyle ?? {}).length &&
      Array.from(personName).length <= 28 && (cd.bgOpacity ?? 0.25) === 0.25
        ? appCvProfile?.reviewedDefaultNameAdvancePct : undefined;
    cvPart.blocks.push(
      compound(
        p(
          "cv.person.name",
          personName,
          {
            ...body,
            bold: true,
            sizePt: personNamePt,
            ...(browserNameSize ? { trackingPt: -0.02 * personNamePt } : {}),
            ...(reviewedNameAdvance ? { horizontalScalePct: reviewedNameAdvance } : {}),
            ...person.nameStyle,
            font: wordFont(person.nameStyle?.font, theme.font),
            ...(person.nameStyle?.fontSizePt !== undefined
              ? { sizePt: person.nameStyle.fontSizePt }
              : {}),
          },
          {
            role: "heading",
            keepNext: !!person.untertitel,
            indentMm: cvFlow.indentMm + nameInsetLeft,
            ...(headerContentInsetRight ? { rightIndentMm: headerContentInsetRight } : {}),
            afterMm: person.untertitel ? 1.5 : (reviewedDefaultMasthead?.nameAfterMm ?? cvFlow.headerGapMm),
          },
        ),
        [
          { id: CV_PERSON_FIELD_IDS.vorname, text: person.vorname },
          { id: CV_PERSON_FIELD_IDS.nachname, text: person.nachname },
        ],
        " ",
      ),
    );
    if (person.untertitel)
      cvPart.blocks.push(
        p("cv.person.subtitle", person.untertitel, body, {
          indentMm: cvFlow.indentMm + nameInsetLeft,
            ...(headerContentInsetRight ? { rightIndentMm: headerContentInsetRight } : {}),
          afterMm: cvFlow.headerGapMm,
        }),
      );
    if (person.foto) {
      const coverPhoto = cover.blocks.find((block) => block.kind === "photo");
      const photoStyle = normalizeDossierPhotoStyle(
        settings.cvPhotoStyle ?? dossierPhotoStyleFromBlockStyle(coverPhoto?.style),
      );
      const position = photoPosition;
      const autoWidth =
        (nativeClassicCv || modernClassicMeasuredPhoto) && position !== "free"
          ? options.cvAutoPhotoWidthMm
          : undefined;
      if (
        (nativeClassicCv || modernClassicMeasuredPhoto) &&
        position !== "free" &&
        (autoWidth === undefined || !Number.isFinite(autoWidth) || autoWidth < 15 || autoWidth > 60)
      )
        throw Error(`DOCX Next: Gemessene ${appCvProfile?.label ?? "Seriös"}-Fotobreite fehlt.`);
      const portraitGapMm = autoWidth === undefined ? 3 : 7;
      // Keep the Web's shorter vertical clearance for a measured heading. A
      // wider horizontal Word exclusion otherwise indents the first heading
      // without moving its separately painted inline rule.
      const measuredPortraitClearance =
        (measuredPlainClassic && appCvProfile?.measurePlainClassicFlow) || (measuredPortraitCard && position === "left")
          ? cvClassicBody?.headerAfterMm
          : undefined;
      const authoredPhotoOffset = cvClassicBody?.photoYOffsetMm ?? 0;
      const photoNudge =
        defaultVisibleFlow && !cd.useElements && (cd.bgOpacity ?? 0.25) === 0.25 &&
        appCvProfile?.owner === cd.template && (appCvProfile.font ?? "sans") === cd.font &&
        photoPlacement.mode === "auto" && position === "left" && autoWidth !== undefined &&
        photoStyle.shape === "portrait" && photoStyle.zoom === 1 && photoStyle.x === 50 &&
        photoStyle.y === 50 && !photoStyle.borderWidth && !photoPlacement.frameColor
          ? (appCvProfile.reviewedDefaultPhotoOffsetMm ?? 0) : 0;
      const reviewedPhotoOffset = authoredPhotoOffset + photoNudge >= 0
        ? authoredPhotoOffset + photoNudge : authoredPhotoOffset;
      cvPart.blocks.unshift({
        kind: "image",
        id: "cv.person.photo",
        source: person.foto,
        alt: "CV portrait",
        widthMm: autoWidth ?? photoPlacement.widthMm,
        maxHeightMm: cvPart.page.heightMm - cvPart.page.margins.top - cvPart.page.margins.bottom,
        placement: position,
        coordinateOrigin: position === "free" ? "page" : "content",
        xMm: photoPlacement.xMm,
        yMm: position === "free" ? photoPlacement.yMm : 0,
        gapMm: portraitGapMm,
        ...(position === "free" ? {} : measuredModernClassic
          ? { verticalWrapGapMm: 1 }
          : reviewedPortraitGapCap !== undefined
            ? { verticalWrapGapMm: Math.min(portraitGapMm, reviewedPortraitGapCap) }
            : reviewedRubricLead?.portraitGapCap !== undefined
            ? { verticalWrapGapMm: Math.min(portraitGapMm, measuredPortraitClearance ?? portraitGapMm, reviewedRubricLead.portraitGapCap) }
          : measuredPortraitClearance === undefined
            ? {}
            : { verticalWrapGapMm: Math.min(portraitGapMm, measuredPortraitClearance, appCvProfile?.maxVerticalPortraitGapMm ?? portraitGapMm) }),
        ...(position === "right" && cvClassicBody?.rightPhotoInsetMm
          ? { rightInsetMm: cvClassicBody.rightPhotoInsetMm }
          : {}),
        ...(position === "left" && cvClassicBody?.leftPhotoInsetMm
          ? { leftInsetMm: cvClassicBody.leftPhotoInsetMm }
          : {}),
        ...(position !== "free" && reviewedPhotoOffset
          ? { contentYOffsetMm: reviewedPhotoOffset }
          : {}),
        frame: {
          heightRatio: dossierPhotoRatio(photoStyle.shape),
          radiusMm: photoStyle.shape === "circle" ? 999 : 1.5,
          zoom: photoStyle.zoom,
          xPct: photoStyle.x,
          yPct: photoStyle.y,
          borderWidthMm: photoStyle.borderWidth,
          borderColor: color(photoPlacement.frameColor, cvAccent),
        },
      });
    }
    const dateContentGapMm = reviewedDateContentGapMm ?? appCvProfile?.dateContentGapMm;
    const entryFlow =
      cvFlow.dateRail && dateContentGapMm !== undefined
        ? { ...cvFlow, dateRail: { ...cvFlow.dateRail, contentGapMm: dateContentGapMm } }
        : cvFlow;
    const entries = (values: CvEntry[], section: CvLayoutSectionKey): DocBlock[] =>
      values.filter(entryFilled).map((entry) => {
        const id = `cv.entry.${section}:${entry.id}`;
        const fields = Object.entries({
          date: entry.zeit,
          title: entry.titel,
          place: entry.ort,
          description: entry.beschreibung,
        }).filter(([, text]) => text.trim());
        return {
          kind: "entry",
          id,
          ...(cvVariant === "sidebar" ? { keepTogether: true } : {}),
          blocks: datedEntryBlocks(
            id,
            fields.map(([key, text], index) =>
              p(
                `${id}.${key}`,
                text,
                { ...body, bold: key === "title", italic: key === "date" },
                {
                  align:
                    key === "description" || key === "place"
                      ? (settings.cvAlignment ?? "left")
                      : "left",
                  // Keep entry metadata with the start of its description. The final
                  // paragraph still has keepLines=false so long descriptions flow.
                  keepNext: index < fields.length - 1,
                  afterMm: index === fields.length - 1
                    ? (reviewedEntryGaps?.trailing ?? entryFlow.entryGapMm)
                    : key === "title" ? (reviewedEntryGaps?.title ?? 0.5) : 0.5,

                },
              ),
            ),
            readingRows && cvSectionLayout(data, section).width === "half"
              ? { ...entryFlow, dateRail: { ...entryFlow.dateRail!, textWidthMm: 20 } }
              : entryFlow,
            cvAccent,
          ),
        };
      });
    const cvSections = cvSectionOrder(data);
    const measuredMasonryColumns = readingRows
      ? capturedInteriorMetrics?.cvMasonryColumns
      : undefined;
    if (measuredMasonryColumns)
      cvSections.sort((a, b) => cvSectionLayout(data, a).page - cvSectionLayout(data, b).page);
    let initialBodyRubric = true;
    let previousFamilyRubric = false;
    let previousBodySection: CvLayoutSectionKey | undefined;
    for (const key of cvSections) {
      let blocks: DocBlock[] = [],
        title = "";
      if (key === "person") {
        title = data.labels.kontakt || "Kontakt";
        blocks = Object.entries({
          address: person.adresse,
          place: person.plzOrt,
          phone: person.telefon,
          email: person.email,
        })
          .filter(([, text]) => text.trim())
          .map(([field, text]) => p(`cv.person.${field}`, text, body));
        blocks.push(
          ...cvPersonalInfoRows(person).map((row) =>
            p(
              `cv.person.${row.key}`,
              `${row.label}${cd.personalInfoColons === false ? " " : ": "}${row.value}`,
              body,
            ),
          ),
        );
        if (
          cd.personalInfoAligned !== false &&
          !(cvVariant === "sidebar" && placements?.kontakt === "side")
        ) {
          const contactPairs = [
            ["address", "place"],
            ["phone", "email"],
          ]
            .map((pair) =>
              pair
                .map((field) => blocks.find((block) => block.id === `cv.person.${field}`))
                .map((block) => (block?.kind === "paragraph" ? [block] : [])),
            )
            .filter((cells) => cells.some((cell) => cell.length));
          const details = cvPersonalInfoRows(person).map((row) => [
            [
              p(
                `cv.person.${row.key}.label`,
                row.label + (cd.personalInfoColons === false ? "" : ":"),
                body,
              ),
            ],
            [p(`cv.person.${row.key}`, row.value, body)],
          ]);
          blocks = [
            ...(contactPairs.length
              ? [
                  {
                    kind: "table" as const,
                    id: "cv.person.contact",
                    widths: [1, 1],
                    rows: contactPairs.map((cells) => ({ cells, keepTogether: false })),
                    decoration: {
                      borderColor: cvAccent,
                      borderWidthMm: 0,
                      paddingXMm: 1.25,
                      paddingYMm: 0,
                    },
                  },
                ]
              : []),
            ...(details.length
              ? [
                  {
                    kind: "table" as const,
                    id: "cv.person.details",
                    widths: [0.3, 0.7],
                    rows: details.map((cells) => ({
                      cells,
                      keepTogether: false,
                    })),
                    decoration: {
                      borderColor: cvAccent,
                      borderWidthMm: 0,
                      paddingXMm: 1.25,
                      paddingYMm: 0,
                    },
                  },
                ]
              : []),
          ];
          if (options.cvContactComposition === "compact-grid") {
            const contactLayout = cvSectionLayout(data, "person");
            if (contactLayout.width !== "full" || contactLayout.positioning !== "flow")
              throw Error(
                "DOCX Next: Der Kontaktblock muss für diesen Test die ganze Breite verwenden und im Textfluss liegen.",
              );
            const pairedRows = contactPairs.map(([left, right]) =>
              left.length ? [left, right] : [right, []],
            );
            const rows = [...pairedRows, ...details].map((cells, index) => ({
              cells: cells.map((cell) =>
                cell.map((paragraph) => ({
                  ...paragraph,
                  beforeMm:
                    index === contactPairs.length && contactPairs.length
                      ? (personalMetrics?.personalGapMm ?? reviewedDefaultMasthead?.personalLeadMm ?? 1.35)
                      : 0,
                  afterMm: personalMetrics || reviewedDefaultContactLeading !== undefined
                    ? 0 : (reviewedDefaultMasthead?.contactAfterMm ?? 0.6),
                  ...(!personalMetrics && nativeContactLeading !== undefined
                    ? { lineHeight: nativeContactLeading }
                    : {}),
                })),
              ),
              keepTogether: false,
            }));
            // Fresh Web column geometry takes precedence when available. The
            // independent native composition retains its conservative fallback.
            // Rows always grow with text; no measured fixed row heights.
            const padding = 1.25;
            const columns = [0, 1].map((column) =>
              Math.max(
                10,
                ...rows.flatMap((row) =>
                  row.cells[column].map((paragraph) => nativeTextWidthMm(paragraph) + 2 * padding),
                ),
              ),
            );
            // An anchored photo wraps ordinary paragraphs but does not move
            // a native table in Writer. Reserve the left portrait rail in the
            // compact gallery explicitly, using its authored width and frame.
            const galleryPhoto =
              (modernClassicMeasuredPhoto || compactReadingFlow) &&
              options.cvReadingRhythm !== "brief-preview"
                ? cvPart.blocks.find(
                    (block) => block.kind === "image" && block.id === "cv.person.photo",
                  )
                : undefined;
            const portraitRailWidth =
              galleryPhoto?.kind === "image"
                ? galleryPhoto.widthMm /
                  (modernClassicMeasuredPhoto ? (capturedInteriorMetrics?.cvFlowScale ?? 1) : 1)
                : 0;
            const photoIndentMm =
              galleryPhoto?.kind === "image" && galleryPhoto.placement === "left"
                ? portraitRailWidth +
                  (galleryPhoto.leftInsetMm ?? 0) +
                  (galleryPhoto.gapMm ?? 0) +
                  (galleryPhoto.frame?.borderWidthMm ?? 0) / 2
                : 0;
            const contactIndentMm = Math.max(photoIndentMm, headerContentInsetLeft);
            const contactRightClearance =
              (cvClassicBody || modernClassicMeasuredPhoto) &&
              galleryPhoto?.kind === "image" &&
              galleryPhoto.placement === "right"
                ? portraitRailWidth + (galleryPhoto.rightInsetMm ?? 0) + (galleryPhoto.gapMm ?? 0)
                : headerContentInsetRight;
            const contentWidth =
              cvPart.page.widthMm -
              cvPart.page.margins.left -
              cvPart.page.margins.right -
              cvFlow.indentMm -
              contactIndentMm -
              contactRightClearance;
            if (personalMetrics && personalMetrics.valueOffsetMm >= contentWidth)
              throw Error("DOCX Next: Die gemessene Kontaktspalte überschreitet den Textbereich.");
            blocks = rows.length
              ? [
                  {
                    kind: "table",
                    id: "cv.person.contact",
                    widths: columns,
                    widthMm: Math.min(contentWidth, columns[0] + columns[1]),
                    ...(contactIndentMm ? { indentMm: contactIndentMm } : {}),
                    ...(personalMetrics
                      ? {
                          widthMm: contentWidth,
                          columnWidthsMm: [personalMetrics.valueOffsetMm, null],
                        }
                      : {}),
                    rows,
                    decoration: {
                      borderColor: cvAccent,
                      borderWidthMm: 0,
                      paddingXMm: personalMetrics ? 0 : 1.25,
                      paddingYMm: 0,
                    },
                  },
                ]
              : [];
          }
        }
      } else if (isCustomSectionKey(key)) {
        const section = customSectionForKey(data, key);
        if (!section) continue;
        title = section.title || "Weitere Angaben";
        blocks = entries(section.entries, key);
      } else {
        if (data.hidden[key]) continue;
        title = data.labels[key] || CV_SECTION_LABELS[key];
        if (key === "schule" || key === "erfahrung") blocks = entries(data[key], key);
        if (key === "sprachen") {
          blocks = data.sprachen
            .filter((e) => e.name.trim() || e.niveau.trim())
            .map((e) => ({
              kind: "entry",
              id: `cv.entry.sprachen:${e.id}`,
              blocks: [
                p(
                  `cv.entry.sprachen:${e.id}.name`,
                  e.name,
                  { ...body, bold: true },
                  {
                    keepNext: !!e.niveau,
                    ...(readingRows ? { afterMm: reviewedEntryGaps?.language ?? cvFlow.entryGapMm } : {}),
                    ...(compactReadingFlow && !groupedGalleryCv ? { lineHeight: 1 } : {}),
                  },
                ),
                ...(e.niveau
                  ? [
                      p(`cv.entry.sprachen:${e.id}.level`, e.niveau, body, {
                        ...(readingRows ? { afterMm: reviewedEntryGaps?.language ?? cvFlow.entryGapMm } : {}),
                        ...(compactReadingFlow && !groupedGalleryCv ? { lineHeight: 1 } : {}),
                      }),
                    ]
                  : []),
              ],
            }));
          if (readingRows)
            blocks = blocks.map((entry) => {
              if (entry.kind !== "entry") return entry;
              const [language, level] = entry.blocks;
              if (language?.kind !== "paragraph" || level?.kind !== "paragraph") return entry;
              return {
                ...entry,
                blocks: [
                  {
                    kind: "table",
                    id: `${entry.id}.languageRow`,
                    ...(reviewedFamilyAndLanguageFlow
                      ? { compactReadingBoundaries: "one-twip" as const }
                      : {}),
                    widths: [1, 1],
                    columnWidthsMm: [cvSectionLayout(data, key).width === "half" ? 24 : 27, null],
                    rows: [
                      {
                        cells: [
                          [{ ...language, keepNext: false }],
                          [{ ...level,
                            indentMm: reviewedFamilyAndLanguageFlow?.languageLevelInsetMm ?? reviewedDateContentGapMm ?? 5,
                            keepNext: false }],
                        ],
                        keepTogether: false,
                      },
                    ],
                    decoration: {
                      borderColor: cvAccent,
                      borderWidthMm: 0,
                      paddingXMm: 0,
                      paddingYMm: 0,
                    },
                  },
                ],
              };
            });
        }
        if (key === "hobbys" || key === "staerken")
          blocks = data[key]
            .map((text, index) => ({ text, index }))
            .filter(({ text }) => text.trim())
            .map(({ text, index }) =>
              p(cvLineFieldId(key, index, data.lineIds?.[key]), text, body, {
                ...(readingRows
                  ? {
                      list: "bullet",
                      listGroupId: `cv.section.${key}.list`,
                      afterMm: reviewedEntryGaps?.list ?? cvFlow.entryGapMm,
                    }
                  : {}),
              }),
            );
        if (key === "referenzen")
          blocks = data.referenzen.filter(referenceHasContent).map((e) => ({
            kind: "entry",
            id: `cv.entry.referenzen:${e.id}`,
            blocks: Object.entries({
              name: e.name,
              role: e.funktion,
              ...referenceContactFields(e),
            })
              .filter(([, text]) => text.trim())
              .map(([field, text], index) =>
                p(
                  `cv.entry.referenzen:${e.id}.${field}`,
                  text,
                  { ...body, bold: field === "name" },
                  { keepNext: index === 0, ...(readingRows ? { afterMm: 0.35 } : {}) },
                ),
              ),
          }));
      }
      if (!blocks.length) continue;
      const layout = cvSectionLayout(data, key);
      if (
        key === "referenzen" &&
        data.referencesSideBySide !== false &&
        layout.width === "full" &&
        (cvVariant !== "sidebar" || placements?.referenzen === "main")
      ) {
        blocks = Array.from({ length: Math.ceil(blocks.length / 2) }, (_, index) => {
          const pair = blocks.slice(index * 2, index * 2 + 2);
          // A single reference is a normal full-width flow item on the Web.
          // A one-cell native table can move an otherwise fitting closing section.
          if (pair.length === 1 && appCvProfile?.singleReferenceFlow) return pair[0];
          return {
            kind: "table",
            id: `cv.section.referenzen.pair:${pair.map((entry) => entry.id).join("|")}`,
            // An unpaired reference owns the full row, just as in the preview.
            widths: pair.length === 1 ? [1] : [1, 1, 1],
            columnWidthsMm: pair.length === 1 ? [null] : [null, 6, null],
            rows: [
              {
                cells: pair.length === 1 ? [pair] : [pair.slice(0, 1), [], pair.slice(1)],
                keepTogether: false,
              },
            ],
            decoration: { borderColor: cvAccent, borderWidthMm: 0, paddingXMm: 0, paddingYMm: 0 },
          };
        });
      }
      if (layout.positioning === "free")
        issues.push({
          code: "free-section-converted-to-flow",
          fieldId: `cv.section.${key}`,
          message:
            "Word CV sections flow to preserve editing; absolute section positioning requires explicit acceptance.",
        });
      if (
        cvVariant === "classic" &&
        key !== "person" &&
        layout.positioning === "flow" &&
        layout.width === "half" &&
        layout.packing === "masonry" &&
        !readingRows
      )
        issues.push({
          code: "masonry-section-converted-to-rows",
          fieldId: `cv.section.${key}`,
          message:
            "Word half-width sections use paired rows; independent Masonry packing requires explicit acceptance.",
        });
      const sectionHeading = heading(`cv.section.${key}.heading`, title);
      if (key !== "person" && reviewedDefaultMasthead?.rubricBeforeMm !== undefined)
        sectionHeading.beforeMm = reviewedDefaultMasthead.rubricBeforeMm;
      sectionHeading.indentMm =
        cvFlow.indentMm +
        (layout.width === "half" ? Math.max(0, rubric.horizontalMm) : rubric.horizontalMm);
      const sideRule = appCvProfile?.leadingRubricRule;
      if (sideRule) {
        sectionHeading.indentMm += sideRule.widthMm + sideRule.gapMm;
        sectionHeading.leadingRule = {
          color: color(sideRule.fixedFill ?? cd.colors[sideRule.fillSlot], cvAccent),
          widthMm: sideRule.widthMm,
          gapMm: sideRule.gapMm,
        };
        for (const run of sectionHeading.runs) {
          run.style.color = color(sideRule.fixedInk ?? cd.colors[sideRule.inkSlot], cvAccent);
          if (sideRule.defaultSizePt !== undefined && cd.sectionTitleFontSizePx === undefined)
            run.style.sizePt = sideRule.defaultSizePt * (cd.headingScale ?? 1);
          run.style.bold = true;
          run.style.trackingPt = run.style.sizePt * sideRule.trackingEm;
          run.style.allCaps = false;
        }
      } else if ((rubric.pill || appCvProfile?.measureRubricPaint) && capturedInteriorMetrics?.rubrics) {
        const measured = capturedInteriorMetrics.rubrics[sectionHeading.id];
        // The generic native CV retains its contact metadata label. The Web
        // personal header is not one of the user's rubric capsules.
        if (!measured && key === "person") {
          // Preserve the existing native label and all personal fields as-is.
        } else {
          if (
            !measured ||
            (!readingRows && layout.width !== "full") ||
            layout.positioning !== "flow" ||
            sectionHeading.runs
              .map((r) => r.text)
              .join("")
              .toUpperCase() !== measured.text.toUpperCase()
          )
            throw Error(
              `DOCX Next: Rubrik-Messwerte stimmen nicht mit der fliessenden Rubrik «${sectionHeading.id}» überein (${JSON.stringify(sectionHeading.runs.map((r) => r.text).join(""))} / ${JSON.stringify(measured?.text)}).`,
            );
          sectionHeading.runs = sectionHeading.runs.map((run) => ({
            ...run,
            style: { ...measured.style },
          }));
          // The first body rubric follows the independently measured masthead.
          // Use the live section-to-section lead for subsequent heading rows.
          if (
            appCvProfile?.measureRubricLead && !initialBodyRubric &&
            settings.cvSectionGapMm == null &&
            measured.sectionLeadMm !== undefined && Number.isFinite(measured.sectionLeadMm) &&
            measured.sectionLeadMm >= 0 && measured.sectionLeadMm <= 12
          ) sectionHeading.beforeMm = measured.sectionLeadMm;
          if (key !== "person" && reviewedRubricLead) {
            const adjustment = initialBodyRubric ? reviewedRubricLead.first : reviewedRubricLead.following;
            if (adjustment !== undefined)
              sectionHeading.beforeMm = Math.max(0, (sectionHeading.beforeMm ?? 0) + adjustment);
          }
          sectionHeading.minimumLineHeightPt = measured.lineHeightPt;
          sectionHeading.lineHeight = measured.lineHeightPt / measured.style.sizePt;
          sectionHeading.flowSurface = {
            ...structuredClone(measured.surface),
            rowWidthMm:
              cvPart.page.widthMm -
              cvPart.page.margins.left -
              cvPart.page.margins.right -
              (sectionHeading.indentMm ?? 0),
          };
          delete sectionHeading.ruleColor;
        }
      } else if (rubric.pill) {
        for (const run of sectionHeading.runs) {
          const ink = run.style.color;
          const paper = color(cd.paperColor, "FFFFFF");
          run.style.backgroundColor = [0, 2, 4]
            .map((offset) =>
              Math.round(
                parseInt(ink.slice(offset, offset + 2), 16) * 0.14 +
                  parseInt(paper.slice(offset, offset + 2), 16) * 0.86,
              )
                .toString(16)
                .padStart(2, "0"),
            )
            .join("")
            .toUpperCase();
        }
      }
      if (key !== "person" && !sectionHeading.flowSurface && reviewedRubricLead?.includePlainHeadings) {
        const lead = initialBodyRubric ? reviewedRubricLead.first : reviewedRubricLead.following;
        if (lead !== undefined) sectionHeading.beforeMm = Math.max(0, sectionHeading.beforeMm + lead);
      }
      if (cd.headingRule === "short" && !sectionHeading.flowSurface && !sideRule) {
        const afterMm = sectionHeading.afterMm;
        sectionHeading.afterMm = 0;
        delete sectionHeading.ruleColor;
        blocks.unshift({
          kind: "rule",
          id: `${sectionHeading.id}.rule`,
          color: cvAccent,
          lengthMm: 18,
          afterMm,
          keepNext: true,
          indentMm: (sectionHeading.indentMm ?? 0) - cvFlow.indentMm - rubric.contentIndentMm,
        });
      }
      if (key !== "person" && blocks.length) {
        if (previousBodySection === "sprachen" && (key === "hobbys" || key === "staerken") &&
            reviewedRubricLead?.betweenLanguagesAndLists !== undefined)
          sectionHeading.beforeMm = Math.max(0, sectionHeading.beforeMm + reviewedRubricLead.betweenLanguagesAndLists);
        if (initialBodyRubric && reviewedDefaultMasthead?.firstRubricExtraMm !== undefined)
          sectionHeading.beforeMm += reviewedDefaultMasthead.firstRubricExtraMm;
        if (previousFamilyRubric && reviewedFamilyAndLanguageFlow)
          sectionHeading.beforeMm += reviewedFamilyAndLanguageFlow.familyAfterMm;
        previousFamilyRubric = isCustomSectionKey(key) &&
          customSectionForKey(data, key)?.preset === "familie";
        const role = previousFamilyRubric ? "family"
          : key === "schule" ? "school"
          : key === "erfahrung" ? "experience"
          : key === "sprachen" ? "languages"
          : key === "referenzen" ? "references"
          : key === "hobbys" || key === "staerken"
            ? (previousBodySection === "hobbys" || previousBodySection === "staerken"
              ? "listFollowing" : "listOpening")
            : undefined;
        const nativeLeadTwips = role ? reviewedNativeRubricBeforeTwips?.[role] : undefined;
        if (nativeLeadTwips !== undefined) nativeRubricLeads.set(sectionHeading.id, nativeLeadTwips);
        const opticalMargins = role && defaultVisibleFlow && !cd.useElements
          ? appCvProfile?.reviewedRubricOpticalMargins?.[role] : undefined;
        if (opticalMargins && layout.page === 1) opticalRubricMargins.set(sectionHeading.id, opticalMargins);
        const reviewedBeforeTwips = role ? reviewedDefaultRubricLeadTwips?.[role] : undefined;
        if (reviewedBeforeTwips !== undefined)
          sectionHeading.beforeMm = (reviewedBeforeTwips * 25.4) / 1440;
        previousBodySection = key;
        initialBodyRubric = false;
      }
      cvPart.blocks.push({
        kind: "section",
        id: `cv.section.${key}`,
        ...((readingRows || personalMetrics) &&
        key === "person" &&
        !((warmVariantsGalleryCv || nativePaginationCv) && data.labels.kontakt?.trim())
          ? {}
          : { heading: sectionHeading }),
        blocks,
        placement: placements?.[key === "person" ? "kontakt" : key] ?? "main",
        width: layout.width,
        startPage: layout.page,
        // Rubric content indentation belongs to the CV sections, not the
        // personal header. Its compact contact grid shares the name's origin.
        contentIndentMm:
          cvFlow.indentMm +
          (key === "person" && options.cvContactComposition === "compact-grid"
            ? 0
            : rubric.contentIndentMm),
      });
    }
    if (cv.design.useElements) {
      const slots = coverTemplateSlots(cv.design.template);
      const customBlocks = buildCustomBlocks(
        cv.design.template,
        cv.elements,
        cv.elementStyles,
        slots,
      );
      const context = elementContext(
        cv.design.colors,
        wordFont(cv.design.font, theme.font),
        1,
        color(cv.design.paperColor, theme.paper),
      );
      const firstPage: DocBlock[] = [],
        secondPage: DocBlock[] = [],
        firstArtwork: DocBlock[] = [],
        secondArtwork: DocBlock[] = [];
      const pages = new Map(cv.elements.map((element) => [element.id, element.page ?? 1]));
      for (const original of customBlocks) {
        if (original.style.hidden) continue;
        const block =
          cv.design.font && !cv.elementStyles[original.id]?.font
            ? { ...original, style: { ...original.style, font: cv.design.font } }
            : original;
        const id = dossierElementFieldId("cv", block.id);
        const target = pages.get(block.id) === 2 ? secondPage : firstPage;
        if (block.kind === "shape") {
          (target === firstPage ? firstArtwork : secondArtwork).push(
            shapeElement(block, id, context),
          );
        } else if (block.kind === "image") {
          const image = imageElement(block, id, context.colors, color, theme.accent);
          if (image) target.push(image);
        } else {
          target.push(
            ...flowingElementBox(block, id, textElement(block, id, context), context, cvPart.page),
          );
        }
      }
      const firstSection = cvPart.blocks.findIndex((block) => block.kind === "section");
      const sourceY = (block: DocBlock) =>
        block.kind === "table" || block.kind === "image" ? (block.sourceLayout?.yMm ?? 0) : 0;
      firstPage.sort((a, b) => sourceY(a) - sourceY(b));
      secondPage.sort((a, b) => sourceY(a) - sourceY(b));
      if (firstPage.length)
        cvPart.blocks.splice(firstSection < 0 ? cvPart.blocks.length : firstSection, 0, {
          kind: "group",
          id: "cv.elements.page:1",
          blocks: firstPage,
        });
      cvPart.blocks.unshift(...firstArtwork);
      if (secondPage.length || secondArtwork.length) {
        const nextPage = cvPart.blocks.findIndex(
          (block) => block.kind === "section" && block.startPage === 2,
        );
        cvPart.blocks.splice(nextPage < 0 ? cvPart.blocks.length : nextPage, 0, {
          kind: "group",
          id: "cv.elements.page:2",
          blocks: [...secondArtwork, ...secondPage],
          startPage: 2,
        });
      }
    }
  }
  const activeParts = [coverPart, letterPart, cvPart].filter((target) => includes(target.id));
  const interiorParts = [letterPart, cvPart].filter((target) => includes(target.id));
  const defaultChrome = template.chrome.defaultContact;
  const chromeState =
    settings.chrome ??
    (defaultChrome
      ? {
          ...structuredClone(DEFAULT_DOSSIER_CHROME_STATE),
          shared: {
            ...DEFAULT_DOSSIER_CHROME_STATE.shared,
            headerMode: "contact" as const,
            headerHeightMm: defaultChrome.heightMm,
            headerGapMm: defaultChrome.gapMm,
          },
        }
      : undefined);
  if (chromeState) {
    const resolved = resolveDossierChromeSnapshot({ cover, letter, cv }, chromeState);
    for (const target of interiorParts) {
      const scope = target.id as "letter" | "cv";
      const { options, contact, content } = resolved[scope];
      const paintedReadingFooter =
        scope === "cv" &&
        usePaintedReadingFooter &&
        options.footerMode === "compact" &&
        !content.footerTitle?.trim() &&
        !content.footerText?.trim();
      const bandPolicy = template.chrome.band;
      const authoredChrome = chromeState.sync ? chromeState.shared : chromeState[scope];
      const groupedContactLook =
        groupedGalleryCv &&
        scope === "cv" &&
        options.headerTextLayout === "stacked" &&
        !content.headerTitle?.trim() &&
        !content.headerText?.trim();
      const explicitHeaderSurface =
        bandPolicy?.surfaceSource === "descriptor"
          ? !!(authoredChrome.headerBackgroundColor || authoredChrome.headerGradientColor)
          : !!(options.headerBackgroundColor || options.headerGradientColor);
      const partColors = options.resolvedPalette?.colors ?? input[scope].design.colors;
      const partInk =
        template.interiorPaletteSource === "dossier"
          ? scope === "letter"
            ? letterInk
            : cvInk
          : theme.ink;
      const bandFill = color(
        options.headerBackgroundColor ?? (bandPolicy ? partColors[bandPolicy.fillSlot] : undefined),
        theme.accent,
      );
      const headerInk =
        bandPolicy && (bandPolicy.surface !== "motifs" || explicitHeaderSurface)
          ? templateBandInk(bandFill, theme.paper)
          : partInk;
      const footerInk =
        template.chrome.footerSurfaceSlot &&
        (scope !== "cv" ||
          (cv.design.bgOpacity ?? 1) > 0 ||
          options.footerBackgroundColor ||
          options.footerGradientColor)
          ? templateBandInk(
              compositeTextColor(
                color(
                  options.footerBackgroundColor ?? partColors[template.chrome.footerSurfaceSlot],
                  theme.paper,
                ),
                scope === "cv"
                  ? color(cvPalette?.paper, theme.paper)
                  : color(authoredLetterPaper, theme.paper),
                scope === "cv" && !options.footerBackgroundColor && !options.footerGradientColor
                  ? (cv.design.bgOpacity ?? 1)
                  : 1,
              ),
              theme.paper,
            )
          : partInk;
      const font = wordFont(
        options.textFont ?? undefined,
        scope === "letter" ? letterFont : theme.font,
      );
      const customParagraph = (
        surface: "header" | "footer",
        key: "title" | "text",
        value: string,
        suffix = "",
      ): Paragraph => {
        const fieldId = dossierChromeFieldId(scope, surface, key);
        const result = p(
          `${scope}.${surface}${suffix}.${key}`,
          value,
          {
            font,
            sizePt:
              (surface === "header" ? options.headerFontSizePt : options.footerFontSizePt) ??
              (surface === "header" ? 10 : 8),
            color: color(
              surface === "header" ? options.headerTextColor : options.footerTextColor,
              surface === "header" ? headerInk : footerInk,
            ),
            bold: key === "title",
            ...settings.fieldStyles?.[fieldId],
          },
          { role: "contact", afterMm: 0.5 },
        );
        result.runs.forEach((run) => {
          run.fieldId = fieldId;
        });
        return result;
      };
      const inlineContact = (
        id: string,
        fields: Paragraph[],
        typography: Partial<TextStyle>,
        separator: string,
      ): Paragraph => {
        const result = p(id, "", typography, { role: "contact", afterMm: 0.5 });
        result.runs = fields.flatMap((field, index) => [
          ...(index
            ? [{ id: `${id}.separator:${index}`, text: separator, style: style(id, typography) }]
            : []),
          ...field.runs,
        ]);
        return result;
      };
      const headerFields = {
        name: options.headerShowName ? contact.name : "",
        address: options.headerShowAddress ? contact.address : "",
        place: options.headerShowAddress ? contact.place : "",
        phone: options.headerShowPhone ? contact.phone : "",
        email: options.headerShowEmail ? contact.email : "",
        title: content.headerTitle ?? "",
        text: content.headerText ?? "",
      };
      const headerSourceId = (key: string) => {
        if (["name", "address", "place", "phone", "email"].includes(key))
          return target.id === "letter" ? `letter.sender.${key}` : `cv.person.${key}`;
        return `${target.id}.header.${key}`;
      };
      const header = (mode: "compact" | "contact" | "none", suffix: string): Paragraph[] => {
        if (mode === "none") return [];
        const typography = {
          font,
          sizePt: options.headerFontSizePt ?? 10,
          color: color(options.headerTextColor, headerInk),
        };
        const custom = (["title", "text"] as const)
          .filter((key) => headerFields[key].trim())
          .map((key) => customParagraph("header", key, headerFields[key], suffix));
        if (mode === "compact")
          return custom.length
            ? custom
            : [
                p(`${target.id}.header${suffix}.surface`, "", typography, {
                  role: "caption",
                  afterMm: 0,
                }),
              ];
        const rows = Object.entries(headerFields).filter(
          ([key, value]) => !["title", "text"].includes(key) && value.trim(),
        );
        const contactFields = rows.map(([key, value]) => {
          const paragraph = p(
            `${target.id}.header${suffix}.${key}`,
            value,
            { ...typography, ...settings.fieldStyles?.[headerSourceId(key)] },
            { role: "contact", afterMm: 0.5 },
          );
          paragraph.runs.forEach((run) => {
            run.fieldId = headerSourceId(key);
          });
          return paragraph;
        });
        const separators = { dot: " · ", icons: " · ", slash: " / ", pipe: " | ", space: "   " };
        const separator = separators[options.headerInlineSeparator ?? "dot"];
        if (options.headerTextLayout === "inline") {
          return [
            ...custom,
            inlineContact(`${scope}.header${suffix}.contact`, contactFields, typography, separator),
          ];
        }
        if (groupedContactLook) {
          const byKey = new Map(rows.map(([key], index) => [key, contactFields[index]]));
          const groups = [["name"], ["address", "place"], ["phone", "email"]];
          return [
            ...custom,
            ...groups.flatMap((keys): Paragraph[] => {
              const group = keys.flatMap((key) => byKey.get(key) ?? []);
              if (group.length < 2) return group.map((field) => ({ ...field, lineHeight: 1.08 }));
              // The former stacked paragraphs each had a stable control tag.
              // Move these same identities into runs in the paired header rows.
              const fields = group.map((field) => ({
                ...field,
                runs: field.runs.map((run) => ({ ...run, fieldId: field.id })),
              }));
              return [
                {
                  ...inlineContact(
                    `${scope}.header${suffix}.${keys[0]}.row`,
                    fields,
                    typography,
                    separator,
                  ),
                  lineHeight: 1.08,
                  fieldControls: true,
                  controlPlacement: "field-runs",
                },
              ];
            }),
          ];
        }
        return [...custom, ...contactFields];
      };
      const firstMode = effectiveDossierHeaderModeForOptions(options, 0);
      const continuationMode = effectiveDossierHeaderModeForOptions(options, 1);
      if (firstMode === "contact") {
        const coveredIds = new Set<string>();
        const coverField = (
          id: string,
          enabled: boolean,
          bodyValue: string,
          headerValue: string,
        ) => {
          if (enabled && bodyValue === headerValue) coveredIds.add(id);
        };
        if (target.id === "letter") {
          coverField("letter.sender.name", options.headerShowName, ld.absenderName, contact.name);
          coverField(
            "letter.sender.address",
            options.headerShowAddress,
            ld.absenderAdresse,
            contact.address,
          );
          coverField(
            "letter.sender.place",
            options.headerShowAddress,
            ld.absenderPlzOrt,
            contact.place,
          );
          coverField(
            "letter.sender.phone",
            options.headerShowPhone,
            ld.absenderTelefon,
            contact.phone,
          );
          coverField(
            "letter.sender.email",
            options.headerShowEmail,
            ld.absenderEmail,
            contact.email,
          );
          target.blocks = target.blocks.filter((block) => !coveredIds.has(block.id));
        } else {
          coverField(
            "cv.person.address",
            options.headerShowAddress,
            person.adresse,
            contact.address,
          );
          coverField("cv.person.place", options.headerShowAddress, person.plzOrt, contact.place);
          coverField("cv.person.phone", options.headerShowPhone, person.telefon, contact.phone);
          coverField("cv.person.email", options.headerShowEmail, person.email, contact.email);
          target.blocks = target.blocks.flatMap((block) => {
            if (block.kind !== "section" || block.id !== "cv.section.person") return [block];
            const remaining = block.blocks.flatMap<DocBlock>((child) => {
              if (coveredIds.has(child.id)) return [];
              if (child.kind !== "table") return [child];
              const rows = child.rows
                .map((row) => ({
                  ...row,
                  cells: row.cells.map((cell) => cell.filter((field) => !coveredIds.has(field.id))),
                }))
                .filter((row) => row.cells.some((cell) => cell.length));
              return rows.length ? [{ ...child, rows }] : [];
            });
            return remaining.some((child) => child.kind !== "rule")
              ? [{ ...block, blocks: remaining }]
              : [];
          });
        }
      }
      target.header = header(continuationMode, "");
      if (options.headerDifferentFirstPage) target.firstHeader = header(firstMode, ".first");
      if (options.footerMode !== "none" && !paintedReadingFooter) {
        const typography = {
          font,
          sizePt: options.footerFontSizePt ?? 8,
          color: color(options.footerTextColor, footerInk),
        };
        const customFields = (["title", "text"] as const).flatMap((key) => {
          const value = key === "title" ? content.footerTitle : content.footerText;
          return value?.trim() ? [customParagraph("footer", key, value)] : [];
        });
        const fields = customFields.length
          ? customFields
          : contact.name
            ? [
                p(`${scope}.footer.name`, contact.name, typography, {
                  role: "contact",
                  afterMm: 0.5,
                }),
              ]
            : [];
        target.footer =
          options.footerTextLayout === "inline" && fields.length
            ? [inlineContact(`${scope}.footer.content`, fields, typography, " · ")]
            : fields;
      }
      target.chrome = {
        headerBackground: options.headerBackgroundColor
          ? color(options.headerBackgroundColor, theme.paper)
          : undefined,
        footerBackground: options.footerBackgroundColor
          ? color(options.footerBackgroundColor, theme.paper)
          : undefined,
        borderColor: options.borderEnabled ? color(options.borderColor, theme.accent) : undefined,
        borderWidthMm: options.borderWidthMm,
      };
      const width = target.page.widthMm - target.page.margins.left - target.page.margins.right;
      const headerHeight =
        firstMode === "none" && continuationMode === "none"
          ? 0
          : Math.max(
              options.headerHeightMm ?? 0,
              chromeTextHeight(
                template.chrome.ignoreEmptyHeader
                  ? target.header.filter((p) => p.runs.length)
                  : target.header,
                width,
                template.chrome.lineMetricFactor,
              ),
              chromeTextHeight(
                template.chrome.ignoreEmptyHeader
                  ? (target.firstHeader ?? []).filter((p) => p.runs.length)
                  : (target.firstHeader ?? []),
                width,
                template.chrome.lineMetricFactor,
              ),
            );
      const groupedContactBand =
        groupedContactLook && firstMode === "contact" && !explicitHeaderSurface
          ? {
              first: dossierHeaderVisualHeightMmForOptions(options),
              continuation: dossierHeaderVisualHeightMmForOptions(options, 1),
            }
          : undefined;
      if (groupedContactBand) {
        // The compact band is drawn from the Web height, but the editable
        // text originally kept the deeper native header inset. Center the
        // reserved text height before applying the author's vertical offset.
        const firstStory = target.firstHeader ?? target.header;
        const textHeight = chromeTextHeight(firstStory, width, template.chrome.lineMetricFactor);
        target.page.headerDistanceMm = Math.min(
          target.page.headerDistanceMm,
          Math.max(0, (groupedContactBand.first - textHeight) / 2),
        );
      }
      const footerHeight = paintedReadingFooter
        ? dossierFooterVisualHeightMmForOptions(options)
        : options.footerMode === "none"
          ? 0
          : Math.max(options.footerHeightMm ?? 0, chromeTextHeight(target.footer, width));
      target.page.headerDistanceMm += options.headerContentOffsetYMm ?? 0;
      target.page.footerDistanceMm = paintedReadingFooter
        ? 0
        : target.page.footerDistanceMm - (options.footerContentOffsetYMm ?? 0);
      if (headerHeight && !(scope === "cv" && appCvProfile))
        target.page.margins.top =
          Math.max(target.page.margins.top, target.page.headerDistanceMm) +
          headerHeight +
          (options.headerGapMm ?? 4);
      if (scope === "cv" && headerHeight)
        cvHeaderReserveMm = headerHeight + (options.headerGapMm ?? 4);
      const nativeContentBox = scope === "cv" ? nativeCvContentBox : nativeLetterContentBox;
      if (nativeContentBox && !paintedReadingFooter) {
        // Web already reserves the footer zone. Do not add its height again
        // to the old template text margin; separately reserve the editable
        // footer at its own native inset, even if it wraps to several lines.
        const insetMm = Math.max(0, target.page.footerDistanceMm);
        const textReserveMm = target.footer.length
          ? insetMm + chromeTextHeight(target.footer, width, 1.4) + 1
          : 0;
        const paintReserveMm = target.chrome.footerBackground ? insetMm + footerHeight : 0;
        target.page.margins.bottom = Math.max(
          nativeContentBox.bottom,
          textReserveMm,
          paintReserveMm,
        );
      } else if (paintedReadingFooter) {
        // The empty native story breaks section inheritance. Its distance is zero
        // so only the painted band's Web reserve consumes CV body space.
        target.page.margins.bottom = cvContentBox(
          cvFrameFor(cv.design.template),
          0,
          "classic",
          cv.design.sidebarPct,
          options,
          {
            pageMargins: settings.margins?.cv ?? null,
            continuationTopMarginMm: settings.cvContinuationTopMarginMm ?? null,
          },
        ).bottom;
      } else if (footerHeight)
        target.page.margins.bottom =
          Math.max(target.page.margins.bottom, target.page.footerDistanceMm) + footerHeight;
      const band = (surface: "header" | "footer", heightMm: number) => {
        const start = target.chrome[`${surface}Background`];
        const end = options[surface === "header" ? "headerGradientColor" : "footerGradientColor"];
        if (!heightMm || (!start && !end)) return;
        const distance =
          target.page[surface === "header" ? "headerDistanceMm" : "footerDistanceMm"];
        target.artwork.push({
          kind: "decorative-artwork",
          id: `${scope}.artwork.${surface}`,
          semanticText: false,
          fill: {
            color: start ?? theme.paper,
            ...(end ? { endColor: color(end, theme.paper) } : {}),
          },
          xMm: 0,
          yMm: surface === "header" ? 0 : target.page.heightMm - distance - heightMm,
          widthMm: target.page.widthMm,
          heightMm: distance + heightMm,
        });
      };
      if (bandPolicy?.surfaceSource !== "descriptor" || explicitHeaderSurface)
        band("header", headerHeight);
      band("footer", footerHeight);
      if (
        bandPolicy &&
        !(sourceCompactBands && (scope === "letter" ? appLetterProfile : appCvProfile))
      )
        composeHeaderBands(
          target,
          bandPolicy,
          partColors,
          theme.accent,
          firstMode,
          continuationMode,
          headerHeight,
          explicitHeaderSurface,
          scope === "cv" ? cv.design.bgOpacity : 1,
          groupedContactBand,
        );
      if (scope === "cv" && firstMode === "compact" && bandPolicy) {
        const firstBand = target.artwork.find((paint) => paint.repeat === "first");
        if (firstBand) cvMinimumFirstTopMm = firstBand.heightMm + (options.headerGapMm ?? 4);
      }
      if (
        scope === "letter" &&
        firstMode === "compact" &&
        template.letter.compactMasthead &&
        !appLetterProfile?.senderMasthead
      ) {
        const masthead = template.letter.compactMasthead;
        const fill = color(
          options.headerBackgroundColor ?? partColors[masthead.fillSlot],
          theme.accent,
        );
        composeCompactMasthead(target, masthead, fill, (p) => ({
          ...p,
          runs: p.runs.map((run) => ({
            ...run,
            style: {
              ...run.style,
              ...(!design.senderTypography?.color && !settings.fieldStyles?.[p.id]?.color
                ? { color: templateBandInk(fill, theme.paper) }
                : {}),
              ...(!design.senderTypography?.fontSizePt && !settings.fieldStyles?.[p.id]?.sizePt
                ? { sizePt: p.id.endsWith(".name") ? 11 : 9.3 }
                : {}),
            },
          })),
        }));
      }

      if (scope === "letter") {
        const recipient = target.blocks.findIndex((block) =>
          block.id.startsWith("letter.recipient."),
        );
        // Captured Web geometry already owns the leading content start. When
        // contact chrome removes the sender, do not add the old template lead
        // once more before the now-leading recipient. Explicit recipient
        // offsets retain their existing authored composition.
        const leadingStartOwned =
          settings.flowPageTops?.letter && recipient === 0 && !options.letterRecipientOffsetYMm;
        const gapMm = leadingStartOwned
          ? 0
          : template.letter.recipientGapMm + (options.letterRecipientOffsetYMm ?? 0);
        if (recipient >= 0 && gapMm > 0)
          target.blocks.splice(recipient, 0, {
            kind: "spacer",
            id: "letter.recipient.gap",
            heightMm: gapMm,
          });
      }
      // Fresh Sidebar metrics own the CV bands. The adjacent letter still
      // uses the current shared compact composition, never the legacy footer.
      if (sourceCompactBands && !(scope === "cv" && capturedSidebarMetrics))
        composeSourceCompactBands(
          target,
          options,
          content,
          (scope === "letter" ? appLetterProfile?.chrome : appCvProfile?.chrome) ??
            template.chrome.sourceCompactBands!,
          {
            template: design.template,
            colors: design.colors,
            ...(scope === "letter" && appLetterProfile
              ? { motifOpacity: normalizeLetterMotifOpacity(letter.design.bgOpacity) }
              : scope === "cv" && appCvProfile
                ? { motifOpacity: Math.min(1, Math.max(0, cv.design.bgOpacity ?? 0.25)) }
                : {}),
          },
        );
      if (capturedInteriorMetrics?.headers[scope]) {
        composeMeasuredHeaders(target, input, capturedInteriorMetrics, contact, options);
        if (scope === "cv") cvHeaderReserveMm = target.page.margins.top;
      }
    }
  }
  for (const target of interiorParts) {
    const tops = settings.flowPageTops?.[target.id as "letter" | "cv"];
    if (tops) {
      const measured = capturedInteriorMetrics?.headers[target.id as "letter" | "cv"];
      if (
        measured &&
        (measured.first.bodyTopMm !== tops.firstMm ||
          measured.continuation.bodyTopMm !== tops.continuationMm)
      )
        throw Error(
          "DOCX Next: Header-Messgeometrie stimmt nicht mit den gespeicherten Seitenrändern überein.",
        );
      const measuredFirst = target.id === "cv" ? cvClassicBody?.firstTopMm : undefined;
      // CSS rectangles include subpixel A4 scaling. Reconcile near-equal origins
      // before applying the native first/continuation margin constraint.
      const firstMm =
        measuredFirst === undefined
          ? tops.firstMm
          : Math.abs(measuredFirst - tops.continuationMm) <= 0.05
            ? tops.continuationMm
            : measuredFirst;
      // The descriptor only calibrates the editable opening line. Retain the
      // actual continuation geometry and every explicit saved setting.
      const initialLead = target.id === "cv" ? reviewedFirstPageLeadMm : 0;
      const calibratedFirstMm = initialLead < 0 && firstMm >= tops.continuationMm
        ? Math.max(tops.continuationMm, firstMm + initialLead)
        : firstMm + initialLead;
      applyFlowPageTops(target, { ...tops, firstMm: calibratedFirstMm });
    }
  }
  if (includeCv && !settings.flowPageTops?.cv && !capturedInteriorMetrics?.headers.cv)
    issues.push(
      ...applyContinuationMargin(
        cvPart,
        settings.cvContinuationTopMarginMm,
        cvFirstTopMargin,
        cvHeaderReserveMm,
        cvMinimumFirstTopMm,
      ),
    );
  if (includeCv) {
    if (options.cvSidebarComposition === "shared-body-stories") {
      const chrome = resolveDossierChromeSnapshot(
        { cover, letter, cv },
        chromeState ?? DEFAULT_DOSSIER_CHROME_STATE,
      );
      const personLayout = cvSectionLayout(cv.data, "person");
      const personCustomized =
        cvSectionOrder(cv.data)[0] !== "person" ||
        personLayout.page !== 1 ||
        personLayout.width !== "full" ||
        personLayout.positioning !== "flow" ||
        personLayout.packing !== "rows";
      const photoSide = resolveCvPhotoPosition(
        normalizeCvPhotoPlacement(settings.cvPhotoPlacement),
        {
          template: cv.design.template,
          layout: "modern",
          legacyMirrored: cvPart.layout.side === "right",
        },
      );
      const sidebarPhoto =
        !!cv.data.person.foto && !personCustomized && photoSide === cvPart.layout.side;
      const geometry = (pageIndex: number) =>
        cvSidebarGeometry(
          cvFrameFor(cv.design.template),
          pageIndex,
          cv.design.sidebarPct,
          chrome.cv.options,
          {
            pageMargins: settings.margins?.cv ?? null,
            continuationTopMarginMm: settings.cvContinuationTopMarginMm ?? null,
          },
          cvPart.layout.side,
          pageIndex === 0 && sidebarPhoto,
          personCustomized,
        );
      composeSharedCvSidebar(
        cvPart,
        geometry(0),
        geometry(1),
        cvAccent,
        color(cv.design.paperColor, color(cvPalette?.paper, theme.paper)),
        cv.design.bgOpacity,
        sidebarPhoto
          ? cvSidebarPhotoWidthMm(
              cvFrameFor(cv.design.template),
              cv.design.sidebarPct,
              sidebarPlan(cv.data).veryCompact,
            )
          : undefined,
        options.cvPhotoComposition === "ordinary-picture",
        twoPageMembership !== undefined,
        capturedSidebarMetrics?.contactHeaders === true &&
          effectiveDossierHeaderModeForOptions(chrome.cv.options, 1) !== "contact",
      );
    } else {
      composeCvSidebar(
        cvPart,
        cvAccent,
        color(cv.design.paperColor, color(cvPalette?.paper, theme.paper)),
        cv.design.bgOpacity,
        options.cvSidebarComposition,
      );
    }
  }
  let signatureChrome: ReturnType<typeof resolveDossierChromeSnapshot> | undefined;
  for (const target of activeParts) {
    // The Web CV's full-width writing surface covers the old stationery
    // outside the shared chrome. Do not restore those hidden stripes in Word.
    const letterProfile = target.id === "letter" ? appLetterProfile : undefined;
    const cvProfile = target.id === "cv" ? appCvProfile : undefined;
    const profile = letterProfile ?? cvProfile;
    const designColors = target.id === "cover" ? cover.colors : input[target.id].design.colors;
    // The authored cover already owns its structural paint. Historical
    // page motifs remain available to the other cover compositions.
    const policies =
      (target.id === "cover" && structuralCoverMotifs) || (serioesCv && target.id === "cv")
        ? undefined
        : (profile?.motifs ?? template.pageMotifs?.[target.id]);
    const compactForeground =
      sourceCompactBands &&
      (profile?.chrome ?? template.chrome.sourceCompactBands)?.motifsBelowBands &&
      target.pagePaintComposition === "single-asset"
        ? (target.headerShapes ?? [])
        : undefined;
    if (compactForeground) target.headerShapes = [];
    const motifColors =
      target.id === "cover"
        ? cover.colors
        : {
            ...input[target.id].design.colors,
            ...(profile
              ? {
                  primary:
                    designColors.primary ??
                    designColors.accent ??
                    designColors.secondary ??
                    designColors.ink ??
                    "#111111",
                  secondary:
                    designColors.secondary ??
                    designColors.accent ??
                    designColors.primary ??
                    designColors.ink ??
                    "#111111",
                  ...(profile?.useResolvedMotifAccent
                    ? {
                        accent:
                          designColors.accent ??
                          designColors.secondary ??
                          designColors.primary ??
                          designColors.ink ??
                          "#111111",
                      }
                    : {}),
                }
              : {}),
            sheet: color(
              template.interiorPaletteSource === "dossier"
                ? target.id === "letter"
                  ? (letterProfile?.paperCardColorSlot
                      ? letter.design.paperColor ?? designColors[letterProfile.paperCardColorSlot] ?? authoredLetterPaper
                      : authoredLetterPaper)
                  : cvPalette!.paper
                : input[target.id].design.paperColor,
              theme.paper,
            ),
          };
    if (profile?.baseMotifs) {
      const baseColors = { ...motifColors };
      const defaultColumnPaint = target.id === "cv" && cvProfile?.reviewedDefaultColumnPaint &&
        settings.cvLayout === "classic" && !cv.design.useElements &&
        !cv.design.paperColor && !Object.keys(cv.design.colors).length &&
        (cv.design.bgOpacity ?? 0.25) === 0.25;
      const reviewedBaseMotifs = defaultColumnPaint
        ? profile.baseMotifs.map((motif) => {
            if (motif.shape !== "rect" || motif.xFraction !== 0 || motif.topMm !== 0 ||
                motif.heightMm !== 297 || motif.fillSlot !== "primary") return motif;
            // The column meets an opaque paper plane in the Web preview. Keep
            // its inner edge on the inner preview pixel before baking the rail.
            const pxPerMm = 96 / 25.4;
            const cssPixelWidth = Math.round(motif.widthFraction * 210 * pxPerMm) - 1;
            return { ...motif, fillSlot: undefined, widthFraction: cssPixelWidth / PAGE.WIDTH,
              fillColor: compositeTextColor(color(baseColors.primary, theme.accent), "FFFFFF", 0.96) };
          })
        : profile.baseMotifs;
      // Blending each input colour with the same underlay commutes with
      // composing the gradient group. Keep the opaque writing card outside it.
      const motifGroup = letterProfile?.motifGroupColorSlots ?? cvProfile?.motifGroupColorSlots;
      for (const slot of motifGroup ?? []) {
        baseColors[slot] = compositeTextColor(
          color(baseColors[slot], slot === "bg" ? color(DOSSIER_SHEET_MOTIF_FALLBACK, theme.accent) : theme.accent),
          color(input[target.id === "cv" ? "cv" : "letter"].design.paperColor, "FFFFFF"),
          target.id === "cv"
            ? Math.min(1, Math.max(0, cv.design.bgOpacity ?? 0.25))
            : normalizeLetterMotifOpacity(letter.design.bgOpacity),
        );
      }
      const baseMotifs = letterProfile?.clampBaseBandToContentTop
        ? reviewedBaseMotifs.flatMap((motif) =>
            (["first", "continuation"] as const).flatMap((repeat) => {
              if (motif.repeat && motif.repeat !== repeat) return [];
              const tops = settings.flowPageTops?.letter;
              const topMm =
                (repeat === "first" ? tops?.firstMm : tops?.continuationMm) ??
                target.page.margins.top;
              const heightMm = Math.min(motif.heightMm ?? topMm, topMm);
              return heightMm > 0 ? [{ ...motif, repeat, heightMm }] : [];
            }),
          )
        : reviewedBaseMotifs;
      composePageMotifs(target, baseMotifs, baseColors, theme.accent, 1, true);
    }
    if (policies)
      composePageMotifs(
        target,
        policies,
        motifColors,
        theme.accent,
        target.id === "cv"
          ? cv.design.bgOpacity
          : letterProfile
            ? normalizeLetterMotifOpacity(letter.design.bgOpacity)
            : 1,
      );
    // Follow the interior document rather than the cover in mixed dossiers.
    const signature = target.id === "cover" ? undefined
      : nextTemplate(input[target.id].design.template).interiorCornerSignature;
    if (signature && target.id !== "cover" && chromeState) {
      signatureChrome ??= resolveDossierChromeSnapshot({ cover, letter, cv }, chromeState);
      const options = signatureChrome[target.id].options;
      const mode = options && effectiveDossierHeaderModeForOptions(options, 0);
      if (mode === "compact" || mode === "contact") {
        const compactCv = mode === "compact" && target.id === "cv";
        const geometry = compactCv ? signature.compactCv : signature.full;
        const width = target.page.widthMm;
        const x = (right: number, diameter: number) => (width - right - diameter) / width;
        const strength = mode === "contact" ? 1 : target.id === "letter"
          ? normalizeLetterMotifOpacity(letter.design.bgOpacity)
          : Math.min(1, Math.max(0, cv.design.bgOpacity ?? 0.25));
        const gold = color(options?.resolvedPalette?.colors.secondary ?? designColors.secondary, signature.fallback);
        const clipFrame = mode === "contact" && options
          ? { xMm: 0, yMm: 0, widthMm: width, heightMm: dossierHeaderVisualHeightMmForOptions(options), cornerRadiiMm: [0, 0, 0, 0] as const }
          : undefined;
        composePageMotifs(target, [
          ...(compactCv ? [] : [{
            shape: "circle" as const,
            xFraction: x(signature.ring.rightMm, signature.ring.diameterMm),
            widthFraction: signature.ring.diameterMm / width,
            topMm: signature.ring.topMm, heightMm: signature.ring.diameterMm,
            stroke: { fixedColor: gold, widthMm: signature.ring.strokeMm },
            ...(mode === "contact" ? { opacity: 0.78 } : { strengthCurve: signature.ringCurve }),
            repeat: "first" as const, clipFrame,
          }]),
          {
            shape: "circle", xFraction: x(geometry.rightMm, geometry.diameterMm),
            widthFraction: geometry.diameterMm / width,
            topMm: geometry.topMm, heightMm: geometry.diameterMm,
            fillColor: gold,
            ...(mode === "contact" ? { opacity: 0.9 } : { strengthCurve: signature.fillCurve }),
            repeat: "first", clipFrame,
          },
        ], motifColors, theme.accent, strength);
      }
    }
    const card = cvProfile?.measuredHeaderCard;
    if (card && cvClassicBody && cvPalette) {
      const { firstTopMm: top, headerHeightMm: height, leftMm: left, rightMm: right } = cvClassicBody;
      const width = target.page.widthMm - left - right;
      if (top + height > target.page.heightMm || width <= card.ruleWidthMm)
        throw Error("DOCX Next: Classic-CV-Kopfkarte überschreitet die Seite.");
      const paper = color(cv.design.paperColor, color(cvPalette.paper, theme.paper));
      const start = compositeTextColor(color(designColors[card.startSlot], cvAccent), "FFFFFF", card.startOpacity);
      const middle = compositeTextColor(color(designColors[card.middleSlot], cvAccent), "FFFFFF", card.middleOpacity);
      const rail = color(designColors[card.ruleSlot], cvAccent);
      const bounds = {
        kind: "decorative-shape" as const, shape: "rect" as const, semanticText: false as const,
        yMm: top, heightMm: height, radiusMm: 0, opacity: 1,
        stroke: { color: "000000", widthMm: 0 }, repeat: "first" as const,
      };
      target.headerShapes = [
        ...(target.headerShapes ?? []),
        { ...bounds, id: "cv.artwork.measured-header.rail", xMm: left, widthMm: card.ruleWidthMm, fill: { color: rail } },
        {
          ...bounds, id: "cv.artwork.measured-header.paint",
          xMm: left + card.ruleWidthMm, widthMm: width - card.ruleWidthMm,
          fill: { color: start, angleDeg: card.angleDeg, stops: [
            { color: start, offsetPct: 0 },
            { color: middle, offsetPct: 72 },
            { color: paper, offsetPct: 100 },
          ] },
        },
      ];
    }
    if (cvProfile?.quietPaperOverlay && cvPalette && settings.chrome) {
      const frame = cvFrameFor(cv.design.template);
      const chrome = resolveDossierChromeSnapshot(input, settings.chrome).cv.options;
      const opacity = Math.min(1, Math.max(0, cv.design.bgOpacity ?? 0.25));
      for (const [index, repeat] of ["first", "continuation"].entries()) {
        const { left, right, top, bottom } = cvSurface(
          frame,
          index,
          "classic",
          cv.design.sidebarPct,
          chrome,
        );
        if (left + right >= target.page.widthMm || top + bottom >= target.page.heightMm)
          throw Error("DOCX Next: Classic CV paper overlay exceeds the page.");
        target.headerShapes = [
          ...(target.headerShapes ?? []),
          {
            kind: "decorative-shape",
            id: `cv.artwork.quiet-surface.${repeat}`,
            semanticText: false,
            shape: "rect",
            xMm: left,
            yMm: top,
            widthMm: target.page.widthMm - left - right,
            heightMm: target.page.heightMm - top - bottom,
            radiusMm: 0,
            ...(cvProfile.quietPaperCornersMm ? { cornerRadiiMm: cvProfile.quietPaperCornersMm } : {}),
            fill: { color: color(cvPalette.paper, theme.paper) },
            opacity: Math.max(0.8, 1 - opacity * 0.5),
            stroke: { color: "000000", widthMm: 0 },
            repeat: repeat as "first" | "continuation",
          },
        ];
      }
    }
    if (compactForeground)
      target.headerShapes = [...(target.headerShapes ?? []), ...compactForeground];
  }
  for (const target of activeParts) {
    const paper =
      target.id === "cover"
        ? theme.paper
        : color(
            target.id === "letter" && letterPalette
              ? authoredLetterPaper
              : target.id === "cv" && cvPalette
                ? (!cv.design.paperColor && appCvProfile?.surroundingPaper) || cvPalette.paper
                : input[target.id].design.paperColor,
            theme.paper,
          );
    if (paper !== "FFFFFF")
      target.artwork.unshift({
        kind: "decorative-artwork",
        id: `${target.id}.artwork.paper`,
        ...(target.headerShapes?.some((shape) => shape.paintLayer !== undefined)
          ? { paintLayer: 0 }
          : {}),
        semanticText: false,
        fill: { color: paper },
        xMm: 0,
        yMm: 0,
        widthMm: target.page.widthMm,
        heightMm: target.page.heightMm,
      });
  }
  for (const target of activeParts) {
    for (const block of walkBlocks(target.blocks)) {
      if (block.kind === "image" && !block.source.trim())
        issues.push({
          code: "missing-image-source",
          fieldId: block.id,
          message: "An authored image has no source. Restore or remove the image before export.",
        });
      if (block.kind === "image" && block.opacity !== undefined && block.opacity !== 1)
        issues.push({
          code: "unsupported-image-opacity",
          fieldId: block.id,
          message:
            "Translucent semantic images require native alpha render/edit acceptance. Use full image opacity for this candidate.",
        });
    }
  }
  if (options.chromeFirstPageIdentity === "distinct-stories")
    for (const target of activeParts) {
      if (!target.firstHeader && target.header.length)
        target.firstHeader = target.header.map((paragraph) => ({
          ...structuredClone(paragraph),
          id: paragraph.id.replace(`${target.id}.header.`, `${target.id}.header.first.`),
          runs: paragraph.runs.map((run) => ({
            ...structuredClone(run),
            id: run.id.replace(`${target.id}.header.`, `${target.id}.header.first.`),
          })),
        }));
      if (target.firstHeader)
        target.firstFooter = target.footer.map((paragraph) => ({
          ...structuredClone(paragraph),
          id: paragraph.id.replace(`${target.id}.footer.`, `${target.id}.footer.first.`),
          runs: paragraph.runs.map((run) => ({
            ...structuredClone(run),
            id: run.id.replace(`${target.id}.footer.`, `${target.id}.footer.first.`),
          })),
        }));
    }
  if (includeCv && options.cvRubricSpacing) {
    if (
      template.id !== "modern" ||
      options.coverComposition !== "authored-frames" ||
      !capturedInteriorMetrics?.rubrics
    )
      throw Error("DOCX Next: Rubrik-Abstandstest benötigt Modern und frische Messwerte.");
    if (readingRows)
      composeCvReadingColumns(cvPart, data, capturedInteriorMetrics.cvMasonryColumns);
    ownFlowSurfaceSpacing(cvPart, { readingColumns: readingRows });
  } else if (includeCv && readingRows)
    composeCvReadingColumns(cvPart, data, capturedInteriorMetrics?.cvMasonryColumns);
  // Only use measured roles for complete, matching editable paragraphs.
  // Compound rows with distinct field styles and measured pills keep their own
  // native composition; letter, cover, Sidebar and saved input are untouched.
  for (const block of walkBlocks(cvPart.blocks)) {
    if (block.kind !== "paragraph" || block.flowSurface || block.role === "contact") continue;
    const role = capturedInteriorMetrics?.textRoles?.[block.id];
    if (
      !role ||
      !block.id.startsWith("cv.") ||
      (measuredPlainClassic && settings.fieldStyles?.[block.id])
    )
      continue;
    const nativeText = block.runs
      .map((run) => run.text)
      .join("")
      .trim();
    if (nativeText !== role.text) continue;
    if (block.runs.some((run) => JSON.stringify(run.style) !== JSON.stringify(block.runs[0].style)))
      continue;
    for (const run of block.runs) run.style = { ...role.style };
    if (
      measuredPlainClassic &&
      role.relativeLeading !== undefined &&
      role.relativeLeading >= 0.75 &&
      role.relativeLeading <= 1.5
    ) {
      delete block.minimumLineHeightPt;
      block.lineHeight = role.relativeLeading;
    } else {
      block.minimumLineHeightPt = role.lineHeightPt;
      block.lineHeight = role.lineHeightPt / role.style.sizePt;
    }
    if (role.afterMm !== undefined) block.afterMm = role.afterMm;
    if (block.id === "cv.documentTitle" && reviewedMeasuredTitleAfterMm !== undefined)
      block.afterMm = reviewedMeasuredTitleAfterMm;
    const plainRule = capturedInteriorMetrics?.plainCvRules?.[block.id];
    const flowWidthMm =
      cvPart.page.widthMm - cvPart.page.margins.left - cvPart.page.margins.right -
      (block.indentMm ?? 0);
    if (
      measuredPlainClassic &&
      cvVariant === "classic" &&
      plainRule &&
      block.ruleColor &&
      block.align === "left" &&
      Math.abs(plainRule.rowWidthMm - flowWidthMm) < 0.6
    ) {
      block.flowSurface = plainRule;
      delete block.ruleColor;
    }
  }
  const compactMeasuredLanguages =
    includeCv && readingRows && appCvProfile?.measureClassicHeaderGap &&
    applyMeasuredCvHeaderGap(cvPart.blocks, cvClassicBody?.headerAfterMm);
  if (readingRows && capturedInteriorMetrics?.cvFlowScale !== undefined)
    cvPart.blocks = scaleCvReadingFlow(cvPart, capturedInteriorMetrics.cvFlowScale);
  if (includeCv && reviewedOpeningBodyLeadMm > 0) {
    const [personal, family, school, experience] = cvPart.blocks.filter((b) => b.kind === "section");
    const familyKey = family?.id?.slice("cv.section.".length) as CvLayoutSectionKey | undefined;
    const contact = personal?.blocks.at(-1);
    // Change only the normal authored sequence, not custom positions or the
    // remainder of the multi-page flow.
    if (personal?.id === "cv.section.person" &&
        familyKey && isCustomSectionKey(familyKey) && customSectionForKey(data, familyKey)?.preset === "familie" &&
        school?.id === "cv.section.schule" && experience?.id === "cv.section.erfahrung" &&
        [personal, family, school, experience].every((block) => block?.startPage === 1) &&
        contact?.kind === "table" && contact.id === "cv.person.contact" && !contact.position &&
        experience?.heading && experience.heading.beforeMm >= reviewedOpeningBodyLeadMm) {
      contact.afterMm = (contact.afterMm ?? 0) + reviewedOpeningBodyLeadMm;
      experience.heading.beforeMm -= reviewedOpeningBodyLeadMm;
    }
  }
  if (includeCv && readingRows && appCvProfile?.measureDefaultEntryAdvance &&
      capturedInteriorMetrics?.cvEntryAdvances) {
    for (const block of walkBlocks(cvPart.blocks)) {
      if (block.kind !== "paragraph" || !block.id.startsWith("cv.entry.") || block.runs.length !== 1) continue;
      if (appCvProfile.measureDefaultEntryTitlesOnly && !/^cv\.entry\.(schule|erfahrung):.+\.title$/.test(block.id)) continue;
      const metric = capturedInteriorMetrics.cvEntryAdvances[block.id];
      const run = block.runs[0];
      const measuredFace = appCvProfile.font === "times" ? "Times New Roman" : "Arial";
      if (!metric || metric.text !== run.text.trim() || run.style.font !== measuredFace ||
          metric.bold !== run.style.bold || metric.italic !== run.style.italic ||
          Math.abs(run.style.trackingPt ?? 0) > 0.05) continue;
      const quantizedSize = Math.round(run.style.sizePt * 2) / 2;
      const requested = Math.round((metric.sizePt / quantizedSize) * 100);
      const maximum = appCvProfile.reviewedEntryAdvanceMaxPct ?? 113;
      const pct = appCvProfile.reviewBoundedTitleAdvance && block.id.endsWith(".title") &&
        requested <= 148 ? Math.min(requested, maximum) : requested;
      if (!Number.isFinite(pct) || pct < 90 || pct > maximum || pct === 100) continue;
      run.style.horizontalScalePct = pct;
    }
  }
  if (includeCv && readingRows && (appCvProfile?.reviewedDefaultRubricCasing ||
      (serioesCv && template.cv.reviewedDefaultOnlyStraightRubrics)) &&
      capturedInteriorMetrics?.cvRubricDisplay) {
    for (const heading of walkBlocks(cvPart.blocks)) {
      if (heading.kind !== "paragraph" || heading.role !== "heading" || heading.runs.length !== 1)
        continue;
      const measurement = capturedInteriorMetrics.cvRubricDisplay[heading.id];
      const run = heading.runs[0];
      if (!measurement || measurement.text !== run.text.trim() ||
          run.style.font !== "Arial" || settings.fieldStyles?.[heading.id]) continue;
      const style = { ...run.style, allCaps: true };
      if (measurement.trackingPt !== undefined && Number.isFinite(measurement.trackingPt) &&
          measurement.trackingPt >= 0 && measurement.trackingPt <= 1.6)
        style.trackingPt = measurement.trackingPt;
      run.style = style;
    }
  }
  const straightRubricLead = appCvProfile?.reviewedDefaultStraightRubricRuleLeadMm ??
    (serioesCv && template.cv.reviewedDefaultOnlyStraightRubrics ? 0 : undefined);
  if (includeCv && readingRows && straightRubricLead !== undefined &&
      (!template.cv.reviewedDefaultOnlyStraightRubrics || cd.headingRule == null)) {
    let first = true;
    for (const block of walkBlocks(cvPart.blocks)) {
      if (block.kind !== "paragraph" || block.role !== "heading" ||
          block.flowSurface || block.align !== "left" || !block.runs.length ||
          block.runs.some((run) => run.style.font !== "Arial")) continue;
      const rule = capturedInteriorMetrics?.reviewedStraightCvRules?.[block.id];
      const width = cvPart.page.widthMm - cvPart.page.margins.left -
        cvPart.page.margins.right - (block.indentMm ?? 0);
      // The native leading border reserves its own width and gap; the
      // measured Web rule row may still include that leading strip.
      const leadingWidth = block.leadingRule
        ? block.leadingRule.widthMm + block.leadingRule.gapMm
        : 0;
      const authored = appCvProfile?.measureDefaultStraightRubricInk
        ? capturedInteriorMetrics?.reviewedStraightCvRuleInk?.[block.id] : undefined;
      const run = block.runs[0];
      const measuredValue = authored && block.runs.length === 1 && !run.style.italic &&
        authored.text === run.text.trim()
          ? (run.style.allCaps ? (run.style.bold ? authored.capsBoldMm : authored.capsMm)
            : (run.style.bold ? authored.boldMm : authored.regularMm))
          : undefined;
      const inkWidth = measuredValue !== undefined && Number.isFinite(measuredValue) &&
          measuredValue > 0 && measuredValue < width
        ? measuredValue * (Math.round(run.style.sizePt * 2) / 20) *
            ((run.style.horizontalScalePct ?? 100) / 100) +
          (Math.max(0, run.style.trackingPt ?? 0) * Array.from(run.text).length * 25.4 / 72) + 0.75
        : nativeTextWidthMm(block);
      if (rule?.variant !== "rule" || !rule.rule || rule.widthMm + rule.rule.gapMm >= width ||
          Math.min(Math.abs(rule.rowWidthMm - width),
            Math.abs(rule.rowWidthMm - width - leadingWidth)) > 2 ||
          inkWidth > rule.widthMm + rule.rule.gapMm) continue;
      block.flowSurface = { ...rule, rowWidthMm: width };
      // Native straight borders consume 2pt gap and 0.5pt stroke. The
      // line-relative, non-text surface consumes neither, so keep that space.
      if (block.ruleColor) block.afterMm += (2.5 * 25.4) / 72;
      if (first) {
        block.beforeMm += straightRubricLead;
        first = false;
      }
      delete block.ruleColor;
    }
  }
  if (reviewedRubricPaintOffsetMm > 0) {
    for (const block of walkBlocks(cvPart.blocks)) {
      if (block.kind !== "paragraph" || block.role !== "heading") continue;
      const surface = block.flowSurface;
      if (!surface?.rule || surface.heightMm - surface.rule.heightMm < 2 * reviewedRubricPaintOffsetMm)
        continue;
      surface.rule = { ...surface.rule, opticalOffsetMm: reviewedRubricPaintOffsetMm };
    }
  }
  if (includeCv && readingRows && reviewedDefaultNameLeadTwips !== undefined) {
    const titleIndex = cvPart.blocks.findIndex((b) => b.kind === "paragraph" && b.id === "cv.documentTitle");
    const title = cvPart.blocks[titleIndex], name = cvPart.blocks[titleIndex + 1];
    const nudge = reviewedDefaultNameLeadTwips * 25.4 / 1440;
    // Borrow only from the adjoining existing title spacing. Keep the name and
    // contact in flow; preserve their combined height and every editable run.
    if (titleIndex >= 0 && title?.kind === "paragraph" && name?.kind === "paragraph" &&
        name.id === "cv.person.name" && name.beforeMm === 0 &&
        title.afterMm + nudge >= 18 * 25.4 / 1440) {
      title.afterMm += nudge;
      name.afterMm -= nudge;
    }
  }
  if (nativeRubricLeads.size) {
    for (const block of walkBlocks(cvPart.blocks)) {
      if (block.kind !== "paragraph" || block.role !== "heading") continue;
      const lead = nativeRubricLeads.get(block.id);
      if (lead === undefined) continue;
      const surface = block.flowSurface;
      const pad = surface && !surface.spacingOwner ? surface.paddingYMm : 0;
      block.beforeMm = Math.max(0, lead * 25.4 / 1440 - pad);
    }
  }
  if (opticalRubricMargins.size) {
    for (const block of walkBlocks(cvPart.blocks)) {
      if (block.kind !== "paragraph" || block.role !== "heading") continue;
      const optical = opticalRubricMargins.get(block.id);
      if (!optical) continue;
      block.beforeMm = Math.max(0, block.beforeMm + (optical.before ?? 0) * 25.4 / 1440);
      block.afterMm = Math.max(0, block.afterMm + (optical.after ?? 0) * 25.4 / 1440);
    }
  }
  if (includeCv && readingRows && reviewedDefaultNameLeadTwips !== undefined &&
      appCvProfile?.reviewedDefaultFamilyLeadTwips !== undefined) {
    const [personal, family, school] = cvPart.blocks.filter(b => b.kind === "section");
    const familyKey = family?.id?.slice("cv.section.".length) as CvLayoutSectionKey | undefined;
    const name = cvPart.blocks.find(b => b.kind === "paragraph" && b.id === "cv.person.name");
    const contact = personal?.blocks.at(-1);
    const lift = appCvProfile.reviewedDefaultFamilyLeadTwips * 25.4 / 1440;
    // The stock contact and family occupy adjoining rows. Move only that
    // opening interval and give the same space back before the next section.
    if (personal?.id === "cv.section.person" &&
        familyKey && isCustomSectionKey(familyKey) && customSectionForKey(data, familyKey)?.preset === "familie" &&
        school?.id === "cv.section.schule" && school.heading &&
        [personal, family, school].every(b => b?.startPage === 1) &&
        contact?.kind === "table" && contact.id === "cv.person.contact" && !contact.position &&
        name?.kind === "paragraph" && name.afterMm - lift >= 10 * 25.4 / 1440) {
      name.afterMm -= lift;
      school.heading.beforeMm += lift;
    }
  }
  if (includeCv && readingRows && reviewedLanguageAndValue) {
    const sections = cvPart.blocks.filter(b => b.kind === "section");
    const index = sections.findIndex(b => b.id === "cv.section.sprachen");
    const languages = sections[index], hobbies = sections[index + 1];
    const lead = reviewedLanguageAndValue.languageLeadTwips * 25.4 / 1440;
    // Keep the content in flow and pay back the lead before the next section.
    if (index >= 0 && languages.startPage === 1 && languages.heading &&
        hobbies?.id === "cv.section.hobbys" && hobbies.startPage === 1 && hobbies.heading &&
        languages.heading.beforeMm >= lead + 8 * 25.4 / 1440) {
      languages.heading.beforeMm -= lead;
      hobbies.heading.beforeMm += lead;
    }
    const indent = reviewedLanguageAndValue.valueIndentTwips * 25.4 / 1440;
    for (const section of sections) {
      if (!["cv.section.schule", "cv.section.erfahrung", "cv.section.sprachen"].includes(section.id) ||
          section.startPage !== 1) continue;
      for (const row of walkBlocks(section.blocks)) {
        if (row.kind !== "table" || row.position || !/\.(dateRail|languageRow)$/.test(row.id) ||
            row.rows.length !== 1 || row.rows[0].cells.length !== 2) continue;
        const width = cvPart.page.widthMm - cvPart.page.margins.left - cvPart.page.margins.right -
          (section.contentIndentMm ?? 0) - (row.columnWidthsMm?.[0] ?? 0) -
          2 * (row.decoration?.paddingXMm ?? 0);
        for (const v of row.rows[0].cells[1]) {
          if (v.kind !== "paragraph" || v.runs.some(t => /[\r\n]/.test(t.text)) ||
              nativeTextWidthMm(v) + (v.indentMm ?? 0) + indent + 12 >= width) continue;
          v.indentMm = (v.indentMm ?? 0) + indent;
        }
      }
    }
  }
  if (includeCv && readingRows && reviewedDatedWindow) {
    const blocks = cvPart.blocks.filter(b => b.kind === "section");
    const i = blocks.findIndex(b => b.id === "cv.section.schule");
    const [school, experience, languages] = blocks.slice(Math.max(0, i), i + 3);
    const lead = reviewedDatedWindow.leadTwips * 25.4 / 1440;
    const first = (reviewedDatedWindow.from === "practice" ? experience : school)?.heading;
    const end = (reviewedDatedWindow.from === "school" ? experience : languages)?.heading;
    // Shift only these adjoining textbook rows. Preserve total height and
    // leave custom ordering, a later start page or a tight gap untouched.
    if (i >= 0 && first && end && experience?.id === "cv.section.erfahrung" &&
        languages?.id === "cv.section.sprachen" &&
        [school, experience, languages].every(b => b.startPage === 1) &&
        end.beforeMm >= lead + 8 * 25.4 / 1440) {
      first.beforeMm += lead;
      end.beforeMm -= lead;
    }
  }
  if (includeCv && readingRows && reviewedDefaultNameLeadTwips !== undefined &&
      appCvProfile?.reviewedSecondPracticeLeadTwips !== undefined) {
    const sections = cvPart.blocks.filter(b => b.kind === "section");
    const at = sections.findIndex(b => b.id === "cv.section.erfahrung");
    const practice = sections[at], language = sections[at + 1];
    const lead = appCvProfile.reviewedSecondPracticeLeadTwips * 25.4 / 1440;
    if (at >= 0 && practice.startPage === 1 && language?.id === "cv.section.sprachen" &&
        language.startPage === 1 && language.heading &&
        language.heading.beforeMm >= lead + 8 * 25.4 / 1440 && practice.blocks.length === 2) {
      const rails = practice.blocks.map(b => b.kind === "entry" && b.blocks.length === 1 ? b.blocks[0] : undefined);
      const [first, second] = rails;
      const fitsWithoutReflow = (rail: Extract<DocBlock, { kind: "table" }>) => {
        if (rail.position || !rail.id.endsWith(".dateRail") ||
            rail.rows.length !== 1 || rail.rows[0].cells.length !== 2) return false;
        const dateWidth = rail.columnWidthsMm?.[0] ?? 0;
        const bodyWidth = cvPart.page.widthMm - cvPart.page.margins.left - cvPart.page.margins.right -
          (practice.contentIndentMm ?? 0) - dateWidth;
        return rail.rows[0].cells.every((cell, i) => cell.every(b =>
          b.kind === "paragraph" && b.runs.every(t => !/[\r\n]/.test(t.text)) &&
          nativeTextWidthMm(b) + (i === 0 ? 3 : 15) < (i === 0 ? dateWidth : bodyWidth)));
      };
      if (first?.kind === "table" && second?.kind === "table" &&
          [first, second].every(fitsWithoutReflow)) {
        first.afterMm = (first.afterMm ?? 0) + lead;
        language.heading.beforeMm -= lead;
      }
    }
  }
  if (includeCv && reviewedExperienceLeadMm > 0) {
    const sections = cvPart.blocks.filter((block) => block.kind === "section");
    const experienceIndex = sections.findIndex((block) => block.id === "cv.section.erfahrung");
    const hobbiesIndex = sections.findIndex((block) => block.id === "cv.section.hobbys");
    const experience = sections[experienceIndex], hobbies = sections[hobbiesIndex];
    if (experienceIndex >= 0 && hobbiesIndex > experienceIndex &&
        experience.startPage === 1 && hobbies.startPage === 1 &&
        experience.heading && hobbies.heading &&
        hobbies.heading.beforeMm >= reviewedExperienceLeadMm) {
      experience.heading.beforeMm += reviewedExperienceLeadMm;
      hobbies.heading.beforeMm -= reviewedExperienceLeadMm;
    }
  }
  if (includeCv && reviewedOpeningOptics) {
    const optics = reviewedOpeningOptics;
    const mmFromTwips = (twips: number) => twips * 25.4 / 1440;
    const personalDetails = cvPersonalInfoRows(person)[0]?.key;
    for (const block of walkBlocks(cvPart.blocks)) {
      if (block.kind !== "paragraph") continue;
      if (block.id === "cv.person.name" && block.runs.every((run) => run.style.font === "Arial")) {
        for (const run of block.runs) run.style.horizontalScalePct = optics.nameAdvancePct;
        block.afterMm = Math.max(0.04, block.afterMm + mmFromTwips(optics.nameAfterTwips));
      } else if (personalDetails && optics.personalLeadTwips !== undefined &&
        [`cv.person.${personalDetails}`, `cv.person.${personalDetails}.label`].includes(block.id)) {
        block.beforeMm = Math.max(0.04, block.beforeMm + mmFromTwips(optics.personalLeadTwips));
      }
    }
    const firstBody = cvPart.blocks.find((block) =>
      block.kind === "section" && block.id !== "cv.section.person" && block.startPage === 1);
    if (firstBody?.kind === "section" && firstBody.heading)
      firstBody.heading.beforeMm += mmFromTwips(optics.firstSectionTwips);
  }
  const reviewedCompactRows =
    readingRows && cvVariant === "classic" && appCvProfile?.reviewedCompactRowBoundaries &&
    !cd.paperColor && !Object.keys(cd.colors).length && (cd.bodyScale ?? 1) === 1 &&
    !Object.keys(settings.margins?.cv ?? {}).length &&
    !Object.keys(settings.fieldStyles ?? {}).some((id) => id.startsWith("cv.")) &&
    !Object.keys(cv.elementStyles ?? {}).length &&
    cvSectionOrder(data).every((key) => {
      const layout = cvSectionLayout(data, key);
      return layout.width === "full" && layout.positioning === "flow" && layout.packing === "rows";
    });
  if (includeCv && readingRows && cvVariant === "classic" && appCvProfile?.measureDefaultDatedEntryGaps) {
    for (const block of walkBlocks(cvPart.blocks)) {
      if (block.kind !== "table" || block.position || block.rows.length !== 1 || !block.id.endsWith(".dateRail"))
        continue;
      const match = capturedInteriorMetrics?.cvDatedEntryGaps?.[block.id.slice(0, -9)];
      if (match) applyDatedRowGaps(block, match, Boolean(reviewedCompactRows));
    }
  }
  if (useReviewedDatedOpeningCadence) {
    const schoolIndex = cvPart.blocks.findIndex((b) => b.kind === "section" && b.id === "cv.section.schule");
    const opening = cvPart.blocks.slice(Math.max(0, schoolIndex), schoolIndex + 3);
    // This redistributes spacing only inside the stock dated opening. A
    // displaced/custom flow or a potentially wrapping record is unchanged.
    if (schoolIndex >= 0 &&
        opening[1]?.id === "cv.section.erfahrung" && opening[2]?.id === "cv.section.sprachen" &&
        opening.every((b) => b.kind === "section" && b.startPage === 1)) {
      const mm = (pt: number) => pt * 25.4 / 72;
      for (let i = 0; i < 2; i++) {
        const section = opening[i], next = opening[i + 1];
        if (section?.kind !== "section" || next?.kind !== "section" || !next.heading) continue;
        const first = section.blocks[0];
        const row = first?.kind === "entry" ? first.blocks[0] : undefined;
        if (row?.kind !== "table" || row.position || !row.id.endsWith(".dateRail") ||
            row.rows.length !== 1 || row.rows[0].cells.length !== 2) continue;
        const [, body] = row.rows[0].cells;
        const usable = cvPart.page.widthMm - cvPart.page.margins.left - cvPart.page.margins.right -
          (section.contentIndentMm ?? 0) - (row.columnWidthsMm?.[0] ?? 0) - 2 * (row.decoration?.paddingXMm ?? 0);
        if (body.length < 2 || body.length > 3 || !body.every((p): p is Paragraph =>
          p.kind === "paragraph" && p.runs.every((r) => !/[\r\n]/.test(r.text)) &&
          nativeTextWidthMm(p) * 1.18 + (p.indentMm ?? 0) + 15 < usable)) continue;
        const cost = mm(body.length - 1 + 2.1);
        if (next.heading.beforeMm < cost) continue;
        for (const paragraph of body.slice(0, -1)) paragraph.afterMm += mm(1);
        row.afterMm = (row.afterMm ?? 0) + mm(2.1);
        next.heading.beforeMm -= cost;
      }
    }
  }
  if (includeCv && readingRows &&
      (options.compactCvReadingBoundaries || compactMeasuredLanguages || reviewedCompactRows)) {
    for (const block of walkBlocks(cvPart.blocks))
      if (
        block.kind === "table" &&
        block.id.startsWith("cv.entry.") &&
        (block.id.endsWith(".languageRow") ||
          ((options.compactCvReadingBoundaries || reviewedCompactRows) && block.id.endsWith(".dateRail"))) &&
        !block.position
      )
        block.compactReadingBoundaries = "one-twip";
  }
  if (includeCv && useReviewedDatedRowBoundaries) {
    for (const block of walkBlocks(cvPart.blocks)) {
      if (block.kind === "table" && !block.position && block.id.startsWith("cv.entry.") &&
          block.id.endsWith(".dateRail") && !block.compactReadingBoundaries)
        block.compactReadingBoundaries = appCvProfile?.reviewedDatedRowBoundaries;
    }
  }
  if (includeCv && options.cvSidebarTextMetrics)
    applyCvSidebarTypography(cvPart, input, options.cvSidebarTextMetrics);
  if (options.cvSidebarContinuationEntryId !== undefined)
    continueCvSidebarAtExperience(cvPart, options.cvSidebarContinuationEntryId);
  if (twoPageMembership) composeTwoPageCvSidebar(cvPart, twoPageMembership);
  if (options.letterFlowComposition && includeLetter) {
    const briefDossier = options.letterFlowComposition === "brief-dossier-source-lines";
    const brief = briefDossier || options.letterFlowComposition === "brief-source-lines";
    const serioesDossier = options.letterFlowComposition === "serioes-dossier-source-lines";
    const serioes = serioesDossier || options.letterFlowComposition === "serioes-source-lines";
    const guardRecipient = options.letterFlowComposition === "source-lines-with-recipient-guard";
    if (
      brief
        ? template.id !== "brief" ||
          (briefDossier ? !sameTemplateDossier("brief") : exportPart !== "letter")
        : serioes
          ? template.id !== "serioes" ||
            (serioesDossier ? !sameTemplateDossier("serioes") : exportPart !== "letter")
          : options.letterFlowComposition === "template-app-source-lines"
            ? !appLetterProfile
            : guardRecipient
              ? exportPart !== undefined
              : options.letterFlowComposition !== "source-lines"
    )
      throw Error("DOCX Next invalid Letter flow composition");
    composeSourceLetterFlow(
      letterPart,
      input,
      brief ? "brief" : serioes ? "serioes" : appLetterProfile ? letter.design.template : "modern",
      guardRecipient || brief || serioes || !!appLetterProfile,
      true,
      options.calibrateCompactLetterBody,
    );
    issues.push({
      code: "letter-source-flow-unaccepted",
      message: "Source Letter spacing is an internal candidate pending native Word acceptance.",
    });
  }
  return {
    version: 1,
    ...(exportPart ? { exportPart } : {}),
    metadata:
      exportPart === "cv"
        ? {
            title: cv.data.titel || "Lebenslauf",
            author: name(cv.data.person.vorname, cv.data.person.nachname),
            subject: "",
            keywords: "",
          }
        : exportPart === "letter"
          ? {
              title: "Motivationsschreiben",
              author:
                letter.data.absenderName ||
                resolveDossierChromeSnapshot(input, chromeState ?? DEFAULT_DOSSIER_CHROME_STATE)
                  .letter.contact.name,
              subject: letter.data.betreff,
              keywords: "",
            }
          : {
              ...cover.data.meta,
              title:
                cover.data.meta.title ||
                (exportPart === "cover" ? "Titelblatt" : "Bewerbungsdossier"),
              author: cover.data.meta.author || name(cover.data.vorname, cover.data.nachname),
            },
    templateId: template.id,
    theme,
    fonts: { ...fonts.result(), embedding: cabinSidebar ? "cabin" : "disabled" },
    cover: coverPart,
    letter: letterPart,
    cv: cvPart,
    issues,
  };
}

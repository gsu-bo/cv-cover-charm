import { BRIEF_CHROME_COLORS } from "@/lib/dossier-chrome-colors";
import { NEON_SHEET_FADE, NEON_SHEET_SPOTS } from "@/lib/neon-sheet-background";
import type { SourceCompactBandPolicy } from "./compact-chrome";
import type { Alignment, DecorativeShape, PageMargins } from "./model";

/** Page-width-relative nonsemantic geometry; absent height follows its chrome band. */
export type TemplateMotif = {
  /** Same stacking on first/continuation pages; paper underlay is layer zero. */
  paintLayer?: number;
  shape: "rect" | "circle" | "path";
  path?: string;
  xFraction: number;
  widthFraction: number;
  topMm: number;
  heightMm?: number;
  cornerRadiiMm?: readonly [number, number, number, number];
  /** Omit fill for border-only motifs such as rings. */
  fillSlot?: string;
  /** Fixed nonsemantic paint (e.g. a white bloom), independent of editable palette slots. */
  fillColor?: string;
  stroke?: (
    | { slot: string; widthMm: number }
    | { fixedColor: string; widthMm: number }
  );
  endSlot?: string;
  gradientStops?: readonly {
    slot: string;
    offsetPct: number;
    blend?: { slot: string; fraction: number };
  }[];
  angleDeg?: number;
  /** A translucent stationary CSS tint, baked into gradient stops, not text. */
  gradientTint?: { tint: string; opacity: number; fadeAtPct: number };
  /** A deterministic stationary veil over one opaque palette colour. */
  linearVeil?: {
    tint: string;
    stops: readonly { offsetPct: number; opacity: number; shade?: number }[];
  };
  clipFrame?: DecorativeShape["clipFrame"];
  blurMm?: number;
  radialFade?: { innerPct: number; outerPct: number; placement?: { xMm: number; yMm: number; radiusMm: number } };
  opacity?: number;
  /** Cap a CSS-derived multiplier after the saved motif strength is applied. */
  strengthCurve?: { gain: number; maximum: number };
  repeat?: "first" | "continuation";
};

/** Configuration only: templates never receive XML or a package. */
type NativeRubricRoles = Partial<Record<
  "family" | "school" | "experience" | "languages" | "listOpening" | "listFollowing" | "references", number
>>;

export type TemplateDefinition = {
  /** Compose nonsemantic page geometry into one behind-text asset per header story. */
  pagePaintComposition?: "single-asset";
  id: string;
  /** Both app interior profiles and a verified authored cover may share one native dossier. */
  regularSameTemplateDossier?: { owner: string };
  /** Optional reviewed regular standalone cover font, distinct from the default Web font. */
  appCoverFont?: {
    owner: string;
    font: "times" | "sans";
    inlineTitle?: true;
    inlineTitleMaxLines?: 2 | 3;
    inlineTitleAllowWrapping?: true;
    /** A CSS heading prefix can have its own native size, case and leading. */
    inlineTitlePrefix?: { scale: number; lineHeight: number; trackingEm: number; afterMm: number };
    stackedBackdrop?: true;
    filledBackdropIds?: readonly string[];
    authoredVisibleDecorationIds?: readonly string[];
    boundedBackdropFields?: readonly string[];
    /** A declared opaque rectangular cover motif can back wholly contained translucent text. */
    solidTextBackdropMotif?: number;
    /** For editable faded text wholly inside a measured, almost uniform two-layer region. */
    tonedTextBackdrop?: {
      fields: readonly string[];
      xMm: number;
      endXMm: number;
      endYMm: number;
      slot: string;
      behindSlot: string;
      opacity: number;
      whiteTint: number;
    };
    /** Two opaque flat inks separated by a measured straight background edge. */
    splitTextBackdrop?: {
      field: string;
      topMm: number;
      bottomMm: number;
      edgeAtTopMm: number;
      edgeAtBottomMm: number;
      leftSlot: string;
      rightSlot: string;
    };
    /** A measured, near-uniform paint zone (independent of the actual native text). */
    readingBackdrop?: {
      fields: readonly string[];
      bounds: { leftMm: number; topMm: number; rightMm: number; bottomMm: number };
      slot: string;
      opacity: number;
    };
    /** An opaque full-page gradient and explicitly reviewed translucent circles. */
    gradientTextBackdrop?: {
      decorationIds: readonly string[];
      paperCardMotif?: number;
      /** Fixed page gradient and flat, clipped stationery circles in paint order. */
      structuralCircles?: true;
      /** Bounded full-width top field and solid authored overlays only. */
      boundedMasthead?: true;
    };
    /** Reviewed editable triangle IDs may use their true fill contour for ink contrast. */
    authoredSolidTriangleIds?: readonly string[];
    /** Solid CSS surface behind the full editable text frame, not its text ink width. */
    authoredTextPlanes?: Readonly<Record<string, string>>;
    measureCssRoles?: true;
    /** Use raw preview flow heights for anchor relationships, not styled native frames. */
    previewAnchorFlow?: true;
    /** A fixed application backdrop is distinct from historical flowing preview art. */
    structuralMotifs?: readonly TemplateMotif[];
    /** Inscribed rectangles that guarantee light editable text stays on dark paint. */
    containedText?: Readonly<Record<string, { leftMm: number; topMm: number; rightMm: number; bottomMm: number }>>;
    bodyBadge?: true;
    photoTransform?: { xMm: number; yMm: number; scale: number };
    photoPlaceholderFillSlot?: string;
    /** CSS presentation offsets after the editor resolves the saved anchoring. */
    textTransforms?: Readonly<Record<string, {
      xMm: number;
      yMm: number;
      widthMm?: number;
      onlyDefaultGeometry?: true;
    }>>;
  };
  archetype: "minimal" | "organic" | "editorial" | "sidebar" | "graphic" | "dark";
  typography: { font: string; bodyPt: number; namePt: number; headingPt: number; heroPt: number };
  colors: { ink: string; accent: string; paper: string };
  margins: PageMargins;
  /** Pure app palette rules resolve readable interior ink/paper independently of cover ink. */
  interiorPaletteSource?: "dossier";
  cover: {
    /** Native cover composition can use its own page gutters. Interior margins remain independent. */
    margins?: PageMargins;
    /** Built-in semantic roles may inherit the dossier font; explicit/custom fonts keep precedence. */
    fontSource?: "dossier";
    order: readonly string[];
    align: Alignment;
    heroSpaceMm: number;
    /** Cap only the default metadata rhythm in an explicit native cover candidate. */
    metadataLineHeightCap?: number;
    photoWidthMm: number;
    photoAlign?: Alignment;
    /** Shared, opt-in native fallback for a photo not uploaded yet.
     * Source data and user-hidden photo controls retain precedence.
     * Editable text is not a claim of Word geometry/rounding acceptance.
     */
    nativePhotoPlaceholder?: "editable-initials";
    /** Native paragraph defaults; explicit saved field alignment keeps precedence. */
    fieldAlignments?: Readonly<Record<string, Alignment>>;
    /** Palette roles for native field defaults; explicit saved colors retain precedence. */
    fieldColorSlots?: Readonly<Record<string, string>>;
    /** Apply field defaults to palette-bound inline runs; literal authored colors stay explicit. */
    fieldPaletteMode?: "uniform";
    /** Semantic field leads in native flow, including fields grouped in cover cells. */
    fieldSpaceBeforeMm?: Readonly<Record<string, number>>;
    rows?: readonly {
      fields: readonly (string | readonly string[])[];
      widths: readonly number[];
      fillSlot?: string;
      /** Native flowing callout surfaces per cell, independent of absolute page paint. */
      cellFillSlots?: readonly (string | null)[];
      /** Consume solid authored rectangles as growing native surfaces rather than fixed page paint. */
      surfaceElementId?: string;
      /** Consume a solid authored line as the native top edge of this growing row. */
      surfaceBorderElementId?: string;
      cellSurfaceElementIds?: readonly (string | null)[];
      beforeMm?: number;
    }[];
    /** Semantic start of the hero when no photo is present; defaults to the name. */
    heroStartFields?: readonly string[];
    /** Permit the declared hero fields/photo inside a composed native row. */
    heroInRows?: boolean;
    /** Solid authored separator lines participate in native flow beside editable text. */
    flowingRules?: Readonly<Record<string, { beforeMm?: number; afterMm: number }>>;
    heroLeadMm?: number;
    photoAbsentLeadMm?: number;
    decorationPlacement?: "first-header";
    /** Suppress default decorative shapes; explicit saved visibility retains precedence. */
    hiddenDecorationIds?: readonly string[];
    motifs?: readonly TemplateMotif[];
  };
  letter: {
    paragraphSpaceMm: number;
    lineHeight: number;
    recipientGapMm: number;
    fontSource?: "standalone" | "dossier";
    compactMasthead?: { heightMm: number; widthMm: number; fillSlot: string };
    keepTailTogether?: boolean;
    /** Opt-in for a compact source-flow letter in the ordinary download. */
    appSourceFlow?: {
      owner?: string;
      label: string;
      font?: "times";
      defaultPaper?: string;
      paperCardColorSlot?: string;
      clampBaseBandToContentTop?: true;
      chrome?: SourceCompactBandPolicy;
      baseMotifs?: readonly TemplateMotif[];
      useResolvedMotifAccent?: true;
      senderMasthead?: { heightMm: number; widthMm: number };
      motifs: readonly TemplateMotif[];
      motifGroupColorSlots?: readonly string[];
    };
  };
  chrome: {
    /** Opt-in native paint for the source's empty compact header/footer bands. */
    sourceCompactBands?: SourceCompactBandPolicy;
    /** Readable native footer ink on descriptor-owned footer artwork. Explicit text colors win. */
    footerSurfaceSlot?: string;
    headerDistanceMm: number;
    footerDistanceMm: number;
    defaultContact?: { heightMm: number; gapMm: number };
    ignoreEmptyHeader?: boolean;
    lineMetricFactor?: number;
    band?: {
      /** Own semantic descriptor paint instead of the historical browser chrome defaults. */
      surfaceSource?: "descriptor";
      /** Motif-only chrome leaves editable contact text on the paper surface. */
      surface?: "band" | "motifs";
      fillSlot: string;
      accentSlot: string;
      compactFirstMm: number;
      compactContinuationMm: number;
      motifs?: readonly TemplateMotif[];
      /** Quiet page paint when the running header is disabled. */
      noneMotifs?: readonly TemplateMotif[];
      circles?: readonly {
        rightMm: number;
        topMm: number;
        diameterMm: number;
        opacity: number;
        strokeMm?: number;
      }[];
    };
  };
  cv: {
    /** Default Classic physical heading rhythm, not inherited by other templates. */
    reviewedNativeRubricRhythm?: { owner: string; lead: NativeRubricRoles };
    /** Vertical square-wrap clearance for a verified default native Classic portrait. */
    reviewedDefaultCvPortraitGapMm?: number;
    /** Straight rules for the legacy editable Classic route, not a routing flag. */
    reviewedDefaultOnlyStraightRubrics?: true;
    /** Default spacing in the reviewed legacy Classic reading route. */
    reviewedLegacyDatedWindow?: { owner: "brief"; leadTwips: 20 };
    /** Default legacy Classic inset for date and language value cells. */
    reviewedDefaultLegacyValueInsetMm?: 2;
    /** Reviewed default gap between the small eyebrow and native name. */
    reviewedDefaultCvTitleAfterMm?: number;
    /** Standard Classic masthead, without imposing these defaults on user styling. */
    reviewedDefaultCvMasthead?: {
      nameScale?: number;
      titleAfterMm?: number;
      titleSizePt?: number;
      nameAfterMm?: number;
      contactLeading?: number;
      contactAfterMm?: number;
      personalLeadMm?: number;
      rubricBeforeMm?: number;
      firstRubricExtraMm?: number;
      requireDefaultLeftPortrait?: true;
    };
    /** Optical spacing for an otherwise unmodified Classic opening. */
    reviewedOpeningOptics?: {
      openingLeadTwips?: number;
      nameAdvancePct: number;
      nameAfterTwips: number;
      firstSectionTwips: number;
      personalLeadTwips?: number;
    };
    /** Bounded application profile for native classic flowing rows. */
    appClassicFlow?: {
      owner?: string;
      label: string;
      font?: "times";
      chrome?: SourceCompactBandPolicy;
      useResolvedMotifAccent?: true;
      compositeMotifs?: true;
      quietPaperOverlay?: true;
      quietPaperCornersMm?: readonly [number, number, number, number];
      surroundingPaper?: string;
      measureClassicBody?: true;
      /** Keep the extra spacing under the measured Classic masthead. */
      measureClassicHeaderGap?: true;
      /** Reallocate a narrow lead to the stock Family/School opening. */
      reviewedOpeningBodyLeadMm?: number;
      /** Measure live typography and straight rules for the ordinary Classic flow. */
      measurePlainClassicFlow?: true;
      /** Match supported native entry typography without replacing review-specific mastheads or rules. */
      measureClassicEntriesOnly?: true;
      /** Compact native helper paragraphs around reviewed default reading rows. */
      reviewedCompactRowBoundaries?: true;
      /** Preserve editable dated rows while lowering native table terminators. */
      reviewedDatedRowBoundaries?: "half-point";
      /** Distribute stock opening entry spacing within its existing native flow. */
      reviewedDefaultDatedOpeningCadence?: true;
      /** Reviewed physical lead at native rubrics, after document-flow scaling. */
      /** Physical first-page lead for the uncustomised, editable Classic flow. */
      reviewedDefaultFirstPageLeadMm?: number;
      /** Optical lead before experience, returned before hobbies. */
      reviewedExperienceLeadMm?: number;
      reviewedNativeRubricBeforeTwips?: NativeRubricRoles;
      /** Narrow positive/negative native paragraph margins for verified default rubrics. */
      reviewedRubricOpticalMargins?: Partial<Record<keyof NativeRubricRoles, { before?: number; after?: number }>>;
      /** Reviewed default native lead by semantic rubric kind (twips). */
      reviewedDefaultRubricLeadTwips?: Partial<Record<
        "family" | "school" | "experience" | "languages" | "listOpening" | "listFollowing" | "references", number
      >>;
      /** Use the measured horizontal rule, preserving its native spacing. */
      reviewedDefaultStraightRubricRuleLeadMm?: number;
      /** Use verified single-run Arial advances instead of the generic glyph budget. */
      measureDefaultStraightRubricInk?: true;
      /** Match the default Web column paint edge; it never changes the text frame. */
      reviewedDefaultColumnPaint?: true;
      /** Native rule paint offset inside its existing line; never moves editable text. */
      reviewedDefaultRubricPaintOffsetPt?: 1;
      /** Move the default native name up inside the adjoining title gaps. */
      reviewedDefaultNameLeadTwips?: -45 | -56 | -67;
      /** Correct the advance of the default editable name. */
      reviewedDefaultNameAdvancePct?: 97 | 112;
      /** Move the second short practice record within its existing heading reserve. */
      reviewedSecondPracticeLeadTwips?: 20 | 30;
      /** Transfer a small existing contact gap to the following school heading. */
      reviewedDefaultFamilyLeadTwips?: 30;
      /** Shift the stock school/practice window within its existing heading gaps. */
      reviewedDefaultDatedWindow?: { from: "school" | "practice" | "dated"; leadTwips: 12 | 20 | 25 | 56 };
      /** Match bounded default language spacing and the native value-column inset. */
      reviewedDefaultLanguageAndValue?: { languageLeadTwips: 52; valueIndentTwips: 38 };
      /** Optical adjustment to the editable automatic portrait anchor. */
      reviewedDefaultPhotoOffsetMm?: -1.5 | 0.8;
      /** Tighter default contact and narrower two-track entry placement. */
      reviewedDefaultContactLeading?: number;
      reviewedDefaultDateContentGapMm?: number;
      /** Default family-to-next-rubric and two-track language flow. */
      reviewedFamilyAndLanguageFlow?: { familyAfterMm: number; languageLevelInsetMm: number };
      /** Native display case from measured Web headings, not a semantic text rewrite. */
      reviewedDefaultRubricCasing?: "caps" | "caps-and-tracking";
      /** Read the current authored flex row gaps for verified native Classic profiles. */
      measureDefaultDatedEntryGaps?: true;
      /** Measure unwrapped native single-run widths without modifying line cadence. */
      measureDefaultEntryAdvance?: true;
      /** Leave other entry text unchanged when only stock bold titles need width review. */
      measureDefaultEntryTitlesOnly?: true;
      /** Optional reviewed ceiling for a document's editable size correction. */
      reviewedEntryAdvanceMaxPct?: 129;
      /** Include ordinary italic date rails with tested native horizontal advance. */
      measureDefaultEntryDateAdvance?: true;
      /** Allow bounded optical width without resizing a short title's editable font. */
      reviewBoundedTitleAdvance?: true;
      /** This reviewed native entry treatment is enabled only for the default palette. */
      measureClassicEntriesDefaultPaletteOnly?: true;
      /** Use measured compact contact columns when the automatic portrait has room. */
      measureClassicContactWithPortrait?: true;
      reviewedDefaultPortraitContact?: true;
      /** Native gaps matching the tighter measured default classic entries. */
      reviewedClassicEntryGapsMm?: {
        title: number; trailing: number; language: number; list?: number; defaultPaletteOnly?: true;
      };
      /** Upper bound for native vertical exclusion beneath the automatic portrait. */
      maxVerticalPortraitGapMm?: number;
      /** Additional authored sans role weights on this reviewed profile. */
      extraClassicTextWeights?: readonly number[];
      measureRubricPaint?: true;
      /** Reuse the authored section-to-section spacing in native Classic flow. */
      measureRubricLead?: true;
      /** Native line boxes need a small lead correction for reviewed Classic rubrics. */
      reviewedRubricLeadMm?: Readonly<{ first?: number; following?: number; betweenLanguagesAndLists?: number; portraitGapCap?: number; defaultPaletteOnly?: true; includePlainHeadings?: true }>;
      /** Native title typography stays inside the authored light paper. */
      measuredTitleOnPaper?: true;
      softGradientRubric?: true;
      softSolidRubric?: true;
      motifGroupColorSlots?: readonly string[];
      /** First-page header card measured in the classic application canvas. */
      measuredHeaderCard?: {
        ruleSlot: string;
        ruleWidthMm: number;
        startSlot: string;
        startOpacity: number;
        middleSlot: string;
        middleOpacity: number;
        angleDeg: number;
      };
      quietRubricRuleOpacity?: number;
      leadingRubricRule?: {
        widthMm: number;
        gapMm: number;
        fillSlot: string;
        inkSlot: string;
        trackingEm: number;
        defaultSizePt?: number;
        fixedFill?: string;
        fixedInk?: string;
      };
      documentEyebrow?: true;
      documentNameScale?: number;
      /** Reviewed native row rhythm only for a standard, editable template. */
      reviewedDefaultEntryLeading?: number;
      /** Native paragraph line-box compensation for the authored browser text rhythm. */
      classicTextLineHeight?: number;
      dateContentGapMm?: number;
      singleReferenceFlow?: true;
      baseMotifs?: readonly TemplateMotif[];
      motifs: readonly TemplateMotif[];
    };
    /** Proportional native leading for reviewed Classic body rows. */
    classicEntryLeading?: number;
    sectionSpaceMm: number;
    headingRule: boolean;
    sidebarFraction: number;
    /** Default editable heading shading; explicit current/legacy saved choices override it. */
    headingBadge?: boolean;
  };
  /** Quiet page paint independent of running contact chrome; repeats in native header stories. */
  pageMotifs?: Partial<Record<"cover" | "letter" | "cv", readonly TemplateMotif[]>>;
  /** Serialize page paint by declared layers for consistent native importer stacking. */
  pagePaintOrder?: "layer";
  artwork: readonly { asset: string; semanticText: false }[];
};
export const BRIEF: TemplateDefinition = {
  id: "brief",
  archetype: "minimal",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 32 },
  colors: { ink: "111111", accent: "244A61", paper: "FFFFFF" },
  margins: { top: 20, right: 20, bottom: 18, left: 20 },
  cover: {
    order: [
      "eyebrow",
      "datum",
      "foto",
      "kicker",
      "beruf",
      "name",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "empfaengerTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    heroSpaceMm: 12,
    photoWidthMm: 40,
  },
  letter: { paragraphSpaceMm: 3, lineHeight: 1.2, recipientGapMm: 12, fontSource: "standalone" },
  chrome: {
    headerDistanceMm: 16,
    footerDistanceMm: 12,
    sourceCompactBands: {
      footerOpacity: 1,
      defaultColors: BRIEF_CHROME_COLORS,
      preserveUnsupportedChrome: true,
    },
  },
  cv: {
    reviewedLegacyDatedWindow: { owner: "brief", leadTwips: 20 },
    sectionSpaceMm: 4, headingRule: true, sidebarFraction: 0.3,
    reviewedNativeRubricRhythm: {
      owner: "brief",
      lead: { family: 49, school: 108, experience: 38, languages: 42, listOpening: 0, listFollowing: 80, references: 98 },
    },
  },
  artwork: [],
};
/** Isolated stress candidate; registration does not imply Word acceptance. */
export const WARM: TemplateDefinition = {
  id: "freundlich",
  regularSameTemplateDossier: { owner: "freundlich" },
  appCoverFont: {
    owner: "freundlich",
    font: "sans",
    inlineTitle: true,
    stackedBackdrop: true,
    bodyBadge: true,
  },
  archetype: "organic",
  typography: { font: "Georgia", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 24 },
  colors: { ink: "0B1F24", accent: "0F766E", paper: "FFF9EF" },
  margins: { top: 20, right: 22, bottom: 22, left: 24 },
  cover: {
    nativePhotoPlaceholder: "editable-initials",
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "name",
      "beruf",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
    ],
    align: "center",
    heroSpaceMm: 0,
    photoWidthMm: 60,
    photoAlign: "center",
    heroLeadMm: 55,
    photoAbsentLeadMm: 115,
    decorationPlacement: "first-header",
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [1, 1], fillSlot: "primary" },
      { fields: ["kontaktTitel", "anTitel"], widths: [1, 1] },
      { fields: ["kontakt", "empfaenger"], widths: [1, 1] },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    compactMasthead: { heightMm: 52, widthMm: 82, fillSlot: "primary" },
    appSourceFlow: {
      owner: "freundlich",
      label: "Warm",
      senderMasthead: { heightMm: 52, widthMm: 82 },
      chrome: {
        footerOpacity: 1,
        useResolvedPaletteDefaults: true,
        motifsBelowBands: true,
        headerContinuationOnly: true,
      },
      baseMotifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 1,
          topMm: 0,
          heightMm: 52,
          fillSlot: "primary",
          repeat: "first",
        },
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 1,
          topMm: 0,
          heightMm: 14,
          fillSlot: "primary",
          repeat: "continuation",
        },
      ],
      motifs: [
        {
          shape: "circle",
          xFraction: 142 / 210,
          widthFraction: 92 / 210,
          topMm: -41,
          heightMm: 92,
          stroke: { slot: "secondary", widthMm: 0.8 },
          opacity: 0.78,
          repeat: "first",
        },
        {
          shape: "circle",
          xFraction: 151 / 210,
          widthFraction: 72 / 210,
          topMm: -31,
          heightMm: 72,
          fillSlot: "secondary",
          opacity: 0.72,
          repeat: "first",
        },
      ],
    },
  },
  chrome: {
    sourceCompactBands: { footerOpacity: 1, useResolvedPaletteDefaults: true },
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 44, gapMm: 4 },
    band: {
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 52,
      compactContinuationMm: 14,
      circles: [
        { rightMm: -24, topMm: -41, diameterMm: 92, opacity: 0.78, strokeMm: 0.8 },
        { rightMm: -13, topMm: -31, diameterMm: 72, opacity: 0.72 },
      ],
    },
  },
  cv: {
    classicEntryLeading: 1,
    sectionSpaceMm: 4,
    headingRule: true,
    sidebarFraction: 0.3,
    // The compact CV's opaque writing surface hides the legacy 52 mm band.
    // Only its own compact header and footer are visible in the normal PDF.
    appClassicFlow: { owner: "freundlich", label: "Warm", reviewedDefaultFirstPageLeadMm: 2 * 25.4 / 72, measureClassicHeaderGap: true, reviewedRubricLeadMm: { following: 0.57, includePlainHeadings: true, defaultPaletteOnly: true }, measureClassicBody: true, measurePlainClassicFlow: true, extraClassicTextWeights: [750, 760, 780], maxVerticalPortraitGapMm: 2, motifs: [] },
  },
  artwork: [],
};
/** Geometric stress candidate: native cover columns and declarative diagonal paint. */
export const PRISM: TemplateDefinition = {
  id: "prism",
  regularSameTemplateDossier: { owner: "prism" },
  appCoverFont: {
    owner: "prism", font: "sans", inlineTitle: true, inlineTitleMaxLines: 2,
    measureCssRoles: true, previewAnchorFlow: true, bodyBadge: true, photoPlaceholderFillSlot: "bg",
    photoTransform: { xMm: 49, yMm: -34, scale: 0.82 },
    textTransforms: {
      eyebrow: { xMm: 0, yMm: 0, widthMm: 86, onlyDefaultGeometry: true },
      name: { xMm: -3, yMm: -11, widthMm: 150 },
      beruf: { xMm: -3, yMm: -11, widthMm: 150 },
      lehrbeginn: { xMm: -3, yMm: -11, widthMm: 150 },
    },
    splitTextBackdrop: {
      field: "ortDatum", topMm: 0, bottomMm: 30,
      edgeAtTopMm: 152.28, edgeAtBottomMm: 143.98212766,
      leftSlot: "primary", rightSlot: "secondary",
    },
    structuralMotifs: [
      { shape: "path", path: "M 0 0 L 100 0 L 100 72 L 0 100 L 0 0",
        xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 94, fillSlot: "primary", paintLayer: 1 },
      // CSS nests the blue quadrilateral inside the navy clip. Keep the
      // measured intersection, rather than painting the unclipped child.
      { shape: "path", path: "M 26 0 L 100 0 L 100 72 L 13.580247 80.987654 L 0 78 L 26 0",
        xFraction: 132 / 210, widthFraction: 78 / 210, topMm: 0, heightMm: 94,
        fillSlot: "secondary", paintLayer: 2 },
    ],
  },
  archetype: "graphic",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 24 },
  colors: { ink: "18223A", accent: "6F95F2", paper: "F5F7FC" },
  margins: { top: 20, right: 20, bottom: 18, left: 20 },
  cover: {
    order: [
      "eyebrow",
      "ortDatum",
      "name",
      "beruf",
      "lehrbeginn",
      "foto",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    heroSpaceMm: 0,
    photoWidthMm: 60,
    photoAlign: "right",
    decorationPlacement: "first-header",
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [1, 1], fillSlot: "primary" },
      { fields: [["name", "beruf", "lehrbeginn"], "foto"], widths: [0.62, 0.38], beforeMm: 90 },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 12,
      },
    ],
    motifs: [
      {
        shape: "path",
        path: "M 0 0 L 100 0 L 100 72 L 0 100",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 111,
        fillSlot: "primary",
      },
      {
        shape: "path",
        path: "M 28 0 L 100 0 L 100 100 L 0 78",
        xFraction: 0.51,
        widthFraction: 0.49,
        topMm: 0,
        heightMm: 111,
        fillSlot: "secondary",
        opacity: 0.94,
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "prism", label: "Prism",
      chrome: {
        footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true,
        prismMasthead: true,
      },
      useResolvedMotifAccent: true,
      motifs: [
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 7,
          fillSlot: "primary" },
        // The PDF's fixed letter signature is separate from compact chrome.
        { shape: "path", path: "M 16 0 L 100 0 L 100 100 L 0 100 L 16 0",
          xFraction: 156 / 210, widthFraction: 54 / 210, topMm: 15, heightMm: 7,
          fillSlot: "secondary" },
      ],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 44, gapMm: 4 },
    band: {
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
      surfaceSource: "descriptor",
      motifs: [
        {
          shape: "path",
          path: "M 28 0 L 100 0 L 100 100 L 0 78",
          xFraction: 0.61,
          widthFraction: 0.39,
          topMm: 0,
          fillSlot: "secondary",
        },
      ],
    },
  },
  cv: {
    sectionSpaceMm: 4, headingRule: true, sidebarFraction: 0.3,
    appClassicFlow: {
      reviewedDefaultFamilyLeadTwips: 30,
      reviewedDefaultNameLeadTwips: -56,
      reviewedSecondPracticeLeadTwips: 30,
      reviewedRubricOpticalMargins: { references: { before: 36 } },
      reviewedDefaultRubricPaintOffsetPt: 1,
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      reviewBoundedTitleAdvance: true,
      owner: "prism", label: "Prism", measureClassicEntriesOnly: true,
      reviewedRubricLeadMm: { first: -1.1, following: 0.43, portraitGapCap: 2 },
      chrome: {
        footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true,
        prismMasthead: true,
      },
      measureClassicBody: true, measuredTitleOnPaper: true, measureRubricPaint: true,
      singleReferenceFlow: true, compositeMotifs: true,
      motifs: [],
    },
  },
  artwork: [],
};
/** Organic stress candidate: photo-left cover hero and quiet page paint, native text throughout. */
const ELLIPSE_PATH =
  "M 50 0 C 77.61424 0 100 22.38576 100 50 C 100 77.61424 77.61424 100 50 100 C 22.38576 100 0 77.61424 0 50 C 0 22.38576 22.38576 0 50 0";

export const HUMAN: TemplateDefinition = {
  id: "human",
  regularSameTemplateDossier: { owner: "human" },
  archetype: "organic",
  typography: { font: "Trebuchet MS", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 26 },
  colors: { ink: "3B2A22", accent: "9C5B3C", paper: "FDF6F0" },
  margins: { top: 24, right: 23, bottom: 22, left: 25 },
  cover: {
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "kicker",
      "beruf",
      "name",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
    ],
    align: "left",
    heroSpaceMm: 0,
    photoWidthMm: 46,
    photoAlign: "left",
    decorationPlacement: "first-header",
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [0.62, 0.38] },
      { fields: ["foto", ["kicker", "beruf"]], widths: [0.35, 0.65], beforeMm: 14 },
      { fields: [["name", "lehrbeginn"]], widths: [1], beforeMm: 18 },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger"],
        ],
        widths: [1, 1],
        beforeMm: 28,
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      label: "Human",
      // Actual letter browser/PDF: two stacked clipped ellipses in the lower-left.
      // The older diagnostic keeps its separate legacy motif policy.
      motifs: [
        {
          shape: "path",
          path: ELLIPSE_PATH,
          xFraction: -27 / 210,
          widthFraction: 98 / 210,
          topMm: 220,
          heightMm: 78,
          fillSlot: "secondary",
          opacity: 0.35,
        },
        {
          shape: "path",
          path: ELLIPSE_PATH,
          xFraction: -36 / 210,
          widthFraction: 55 / 210,
          topMm: 232,
          heightMm: 34,
          fillSlot: "primary",
          opacity: 0.08,
        },
      ],
    },
  },
  chrome: {
    sourceCompactBands: {
      footerOpacity: 1,
      useResolvedPaletteDefaults: true,
      motifsBelowBands: true,
      defaultMasthead: {
        angleDeg: 108,
        startPct: 70,
        endMix: 0.18,
        washes: [
          {
            rightMm: -8,
            topMm: -15,
            widthMm: 55,
            heightMm: 39,
            radii: [62, 20, 54, 42],
            angleDeg: -7,
            slot: "secondary",
            opacity: 0.44,
          },
          {
            rightMm: 28,
            bottomMm: -8,
            widthMm: 27,
            heightMm: 16,
            radii: [46, 58, 48, 62],
            angleDeg: 6,
            slot: "paper",
            opacity: 0.18,
          },
        ],
      },
    },
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    classicEntryLeading: 0.95,
    reviewedDefaultOnlyStraightRubrics: true,
    sectionSpaceMm: 3.6,
    headingRule: true,
    sidebarFraction: 0.3,
    appClassicFlow: {
      reviewedDefaultRubricCasing: "caps",
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      label: "Human",
      reviewedDefaultDatedOpeningCadence: true,
      reviewedDefaultStraightRubricRuleLeadMm: 0,
      reviewedDefaultContactLeading: 1.05,
      reviewedDefaultRubricLeadTwips: { family: 42, school: 95, experience: 161, languages: 205, listOpening: 18, listFollowing: 130, references: 130 },
      reviewedDefaultDateContentGapMm: 1.75,
      quietPaperOverlay: true,
      motifs: [
        {
          shape: "path",
          path: ELLIPSE_PATH,
          xFraction: 143 / 210,
          widthFraction: 98 / 210,
          topMm: -22,
          heightMm: 78,
          fillSlot: "secondary",
          opacity: 0.35,
        },
        {
          shape: "path",
          path: ELLIPSE_PATH,
          xFraction: -18 / 210,
          widthFraction: 55 / 210,
          topMm: 247,
          heightMm: 34,
          fillSlot: "primary",
          opacity: 0.08,
        },
      ],
    },
  },
  pageMotifs: {
    letter: [
      {
        shape: "circle",
        xFraction: 150 / 210,
        widthFraction: 82 / 210,
        topMm: -16,
        heightMm: 62,
        fillSlot: "secondary",
        opacity: 0.3,
      },
      {
        shape: "circle",
        xFraction: -18 / 210,
        widthFraction: 58 / 210,
        topMm: 242,
        heightMm: 40,
        fillSlot: "primary",
        opacity: 0.14,
      },
    ],
    cv: [
      {
        shape: "circle",
        xFraction: 150 / 210,
        widthFraction: 82 / 210,
        topMm: -16,
        heightMm: 62,
        fillSlot: "secondary",
        opacity: 0.3,
      },
    ],
  },
  artwork: [],
};
/** Offset circular cover field and restrained interior stationery, all semantic content native. */
export const ORBIT: TemplateDefinition = {
  id: "orbit",
  regularSameTemplateDossier: { owner: "orbit" },
  appCoverFont: {
    owner: "orbit", font: "sans", inlineTitle: true, inlineTitleMaxLines: 2,
    measureCssRoles: true, previewAnchorFlow: true, bodyBadge: true, photoPlaceholderFillSlot: "bg",
    photoTransform: { xMm: 57, yMm: -42, scale: 0.82 },
    textTransforms: {
      eyebrow: { xMm: 102, yMm: -2, widthMm: 68 },
      ortDatum: { xMm: -2, yMm: 9, widthMm: 68 },
      name: { xMm: 0, yMm: -25, widthMm: 150 },
      beruf: { xMm: 0, yMm: -22, widthMm: 150 },
      lehrbeginn: { xMm: 0, yMm: -22, widthMm: 150 },
    },
    tonedTextBackdrop: {
      fields: ["ortDatum"], xMm: 114, endXMm: 205, endYMm: 31,
      slot: "primary", behindSlot: "primary", opacity: 1, whiteTint: 0,
    },
    structuralMotifs: [
      { shape: "circle", xFraction: 106 / 210, widthFraction: 138 / 210,
        topMm: -34, heightMm: 138, fillSlot: "primary", paintLayer: 1 },
      { shape: "circle", xFraction: 72 / 210, widthFraction: 82 / 210,
        topMm: 58, heightMm: 82, fillSlot: "secondary", opacity: 0.9, paintLayer: 2 },
    ],
  },
  archetype: "graphic",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 26 },
  colors: { ink: "19182D", accent: "625FE8", paper: "F7F8FC" },
  margins: { top: 24, right: 25, bottom: 22, left: 26 },
  cover: {
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "name",
      "beruf",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    heroSpaceMm: 0,
    photoWidthMm: 60,
    photoAlign: "right",
    heroLeadMm: 36,
    photoAbsentLeadMm: 102,
    fieldAlignments: {
      eyebrow: "right",
      ortDatum: "right",
      name: "left",
      beruf: "left",
      lehrbeginn: "left",
    },
    decorationPlacement: "first-header",
    rows: [
      { fields: [[], ["eyebrow", "ortDatum"]], widths: [0.5, 0.5] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 24,
      },
    ],
    motifs: [
      {
        shape: "circle",
        xFraction: 106 / 210,
        widthFraction: 138 / 210,
        topMm: -34,
        heightMm: 138,
        fillSlot: "primary",
      },
      {
        shape: "circle",
        xFraction: 72 / 210,
        widthFraction: 82 / 210,
        topMm: 58,
        heightMm: 82,
        fillSlot: "secondary",
        opacity: 0.9,
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "orbit", label: "Orbit",
      chrome: {
        footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true,
        orbitMasthead: true,
      },
      motifs: [
        // The print background's actual two border boxes use slate-200.
        { shape: "rect", xFraction: 190 / 210, widthFraction: 20 / 210, topMm: 0, heightMm: 20,
          stroke: { fixedColor: "E2E8F0", widthMm: 8 * 25.4 / 96 } },
        { shape: "rect", xFraction: 189 / 210, widthFraction: 14 / 210, topMm: 24, heightMm: 14,
          stroke: { fixedColor: "E2E8F0", widthMm: 4 * 25.4 / 96 } },
      ],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    sectionSpaceMm: 3.6, headingRule: true, sidebarFraction: 0.3,
    appClassicFlow: {
      reviewedDefaultNameLeadTwips: -56,
      reviewedSecondPracticeLeadTwips: 30,
      reviewedRubricOpticalMargins: { references: { before: 36 } },
      reviewedDefaultRubricPaintOffsetPt: 1,
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      reviewBoundedTitleAdvance: true,
      owner: "orbit", label: "Orbit", measureClassicEntriesOnly: true,
      reviewedRubricLeadMm: { first: -1.1, following: 0.43, portraitGapCap: 2 },
      chrome: {
        footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true,
        orbitMasthead: true,
      },
      measureClassicBody: true, measuredTitleOnPaper: true, measureRubricPaint: true,
      singleReferenceFlow: true, compositeMotifs: true,
      motifs: [],
    },
  },
  pageMotifs: {
    letter: [
      { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 7, fillSlot: "primary" },
      {
        shape: "circle",
        xFraction: 184 / 210,
        widthFraction: 18 / 210,
        topMm: -4,
        heightMm: 18,
        fillSlot: "secondary",
        opacity: 0.34,
      },
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 10,
        fillSlot: "primary",
      },
      {
        shape: "circle",
        xFraction: 180 / 210,
        widthFraction: 22 / 210,
        topMm: -6,
        heightMm: 22,
        stroke: { slot: "secondary", widthMm: 2 },
        opacity: 0.52,
      },
    ],
  },
  artwork: [],
};
/** Asymmetric rounded masthead and coral bay; semantic content stays in native flow. */
export const COVE: TemplateDefinition = {
  id: "cove",
  regularSameTemplateDossier: { owner: "cove" },
  appCoverFont: {
    owner: "cove", font: "sans", inlineTitle: true, inlineTitleMaxLines: 2,
    measureCssRoles: true, previewAnchorFlow: true, bodyBadge: true, photoPlaceholderFillSlot: "bg",
    photoTransform: { xMm: 57, yMm: -59, scale: 0.82 },
    textTransforms: {
      eyebrow: { xMm: 0, yMm: 0, widthMm: 86, onlyDefaultGeometry: true },
      name: { xMm: 0, yMm: -38, widthMm: 148 },
      beruf: { xMm: 0, yMm: -35, widthMm: 148 },
      lehrbeginn: { xMm: 0, yMm: -35, widthMm: 148 },
    },
    tonedTextBackdrop: {
      fields: ["ortDatum"], xMm: 134, endXMm: 210, endYMm: 31,
      slot: "secondary", behindSlot: "primary", opacity: 0.94, whiteTint: 0,
    },
    structuralMotifs: [
      { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 76,
        cornerRadiiMm: [0, 0, 46, 0], fillSlot: "primary", paintLayer: 1 },
      { shape: "rect", xFraction: 134 / 210, widthFraction: 76 / 210, topMm: 0, heightMm: 108,
        cornerRadiiMm: [0, 0, 0, 48], fillSlot: "secondary", opacity: 0.94, paintLayer: 2 },
    ],
  },
  archetype: "graphic",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 26 },
  colors: { ink: "2B1F2A", accent: "B84959", paper: "FFF8F5" },
  margins: { top: 26, right: 24, bottom: 24, left: 26 },
  cover: {
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "name",
      "beruf",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    heroSpaceMm: 0,
    photoWidthMm: 60,
    photoAlign: "right",
    heroLeadMm: 32,
    photoAbsentLeadMm: 58,
    fieldAlignments: {
      eyebrow: "left",
      ortDatum: "left",
      name: "left",
      beruf: "left",
      lehrbeginn: "left",
    },
    decorationPlacement: "first-header",
    rows: [
      { fields: [["eyebrow", "ortDatum"], []], widths: [0.65, 0.35] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 10,
      },
    ],
    motifs: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 76,
        fillSlot: "primary",
        cornerRadiiMm: [0, 0, 46, 0],
      },
      {
        shape: "rect",
        xFraction: 134 / 210,
        widthFraction: 76 / 210,
        topMm: 0,
        heightMm: 108,
        fillSlot: "secondary",
        opacity: 0.94,
        cornerRadiiMm: [0, 0, 0, 48],
      },
    ],
  },
  interiorPaletteSource: "dossier",
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "cove", label: "Cove",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true, coveCompactChrome: "letter" },
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 8, fillSlot: "primary" },
      ],
      motifs: [
        { shape: "rect", xFraction: 164 / 210, widthFraction: 46 / 210,
          topMm: 6, heightMm: 18, cornerRadiiMm: [0, 0, 0, 9], fillSlot: "secondary", opacity: 0.92 },
      ],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
      motifs: [
        {
          shape: "rect",
          xFraction: 156 / 210,
          widthFraction: 54 / 210,
          topMm: 0,
          fillSlot: "secondary",
          opacity: 0.94,
          cornerRadiiMm: [0, 0, 0, 17],
        },
      ],
      noneMotifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 1,
          topMm: 0,
          heightMm: 8,
          fillSlot: "primary",
        },
        {
          shape: "rect",
          xFraction: 164 / 210,
          widthFraction: 46 / 210,
          topMm: 0,
          heightMm: 18,
          fillSlot: "secondary",
          opacity: 0.92,
          cornerRadiiMm: [0, 0, 0, 9],
        },
      ],
    },
  },
  cv: {
    sectionSpaceMm: 3.6, headingRule: true, sidebarFraction: 0.3,
    appClassicFlow: {
      reviewedDefaultNameLeadTwips: -56,
      reviewedEntryAdvanceMaxPct: 129,
      measureDefaultEntryDateAdvance: true,
      reviewBoundedTitleAdvance: true,
      owner: "cove", label: "Cove",
      measureDefaultEntryAdvance: true,
      reviewedRubricOpticalMargins: { listOpening: { before: 40 } },
      reviewedRubricLeadMm: { first: -2.4, following: 0.64, portraitGapCap: 2, defaultPaletteOnly: true },
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true, coveCompactChrome: "cv" },
      measureClassicBody: true, measuredTitleOnPaper: true, measureRubricPaint: true,
      singleReferenceFlow: true, compositeMotifs: true, motifs: [],
    },
  },
  artwork: [],
};
/** Rounded luminous stationery: all paint is generic and all fields are native. */
export const GLOW: TemplateDefinition = {
  id: "glow",
  regularSameTemplateDossier: { owner: "glow" },
  appCoverFont: {
    owner: "glow",
    font: "sans",
    inlineTitle: true,
    inlineTitleMaxLines: 2,
    measureCssRoles: true, previewAnchorFlow: true,
    bodyBadge: true,
    gradientTextBackdrop: { decorationIds: [], boundedMasthead: true },
    // The browser's wide invisible label box overlaps the date frame by 2 mm.
    // Shrink only its default native envelope; its single visible label stays put.
    textTransforms: { eyebrow: { xMm: 0, yMm: 0, widthMm: 86, onlyDefaultGeometry: true } },
    photoTransform: { xMm: 48, yMm: -10, scale: 0.78 },
    structuralMotifs: [
      { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 30,
        fillSlot: "primary", endSlot: "secondary", angleDeg: 100, cornerRadiiMm: [0, 0, 16, 0], paintLayer: 1 },
      { shape: "rect", xFraction: 150 / 210, widthFraction: 48 / 210, topMm: 4, heightMm: 18,
        fillSlot: "secondary", opacity: 0.28, cornerRadiiMm: [9, 9, 9, 9], paintLayer: 2 },
    ],
  },
  archetype: "organic",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 26 },
  colors: { ink: "172033", accent: "4F46E5", paper: "F7F9FF" },
  margins: { top: 27, right: 24, bottom: 23, left: 25 },
  cover: {
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "name",
      "beruf",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    heroSpaceMm: 0,
    photoWidthMm: 60,
    photoAlign: "right",
    heroLeadMm: 10,
    photoAbsentLeadMm: 36,
    fieldAlignments: {
      eyebrow: "left",
      ortDatum: "right",
      name: "left",
      beruf: "left",
      lehrbeginn: "left",
    },
    decorationPlacement: "first-header",
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [0.5, 0.5] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 14,
      },
    ],
    motifs: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 30,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 100,
        cornerRadiiMm: [0, 0, 16, 0],
      },
      {
        shape: "rect",
        xFraction: 150 / 210,
        widthFraction: 48 / 210,
        topMm: 4,
        heightMm: 18,
        fillSlot: "secondary",
        opacity: 0.28,
        cornerRadiiMm: [9, 9, 9, 9],
      },
      {
        shape: "rect",
        xFraction: 20 / 210,
        widthFraction: 46 / 210,
        topMm: 31.5,
        heightMm: 1.4,
        fillSlot: "accent",
        opacity: 0.96,
        cornerRadiiMm: [0.7, 0.7, 0.7, 0.7],
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "glow", label: "Glow",
      chrome: { footerOpacity: 0, useResolvedPaletteDefaults: true, glowMasthead: true },
      // The legacy card-shaped background is outside/clipped from the actual letter canvas.
      motifs: [],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
      motifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 1,
          topMm: 0,
          fillSlot: "primary",
          endSlot: "secondary",
          angleDeg: 104,
          opacity: 0.24,
        },
        {
          shape: "circle",
          xFraction: 174 / 210,
          widthFraction: 42 / 210,
          topMm: 0,
          heightMm: 42,
          fillSlot: "secondary",
          opacity: 0.52,
          radialFade: { innerPct: 0, outerPct: 90 },
        },
        {
          shape: "rect",
          xFraction: 161 / 210,
          widthFraction: 34 / 210,
          topMm: 10.5,
          heightMm: 0.7,
          fillSlot: "bg",
          endSlot: "secondary",
          angleDeg: 90,
          opacity: 0.7,
          cornerRadiiMm: [0.35, 0.35, 0.35, 0.35],
        },
      ],
      noneMotifs: [
        {
          shape: "circle",
          xFraction: 170 / 210,
          widthFraction: 54 / 210,
          topMm: -10,
          heightMm: 54,
          fillSlot: "primary",
          opacity: 0.12,
          radialFade: { innerPct: 0, outerPct: 100 },
        },
      ],
    },
  },
  cv: {
    sectionSpaceMm: 2.8, headingRule: true, sidebarFraction: 0.3,
    appClassicFlow: {
      reviewedDefaultNameLeadTwips: -67,
      reviewedEntryAdvanceMaxPct: 129,
      measureDefaultEntryDateAdvance: true,
      reviewBoundedTitleAdvance: true,
      reviewedRubricOpticalMargins: { school: { before: 30 }, experience: { before: -60 },
        languages: { before: -38 }, listFollowing: { before: 38 }, references: { before: 30 } },
      owner: "glow", label: "Glow",
      measureDefaultEntryAdvance: true,
      chrome: {
        footerOpacity: 0, useResolvedPaletteDefaults: true, glowMasthead: true,
        motifsBelowBands: true, emptyNativeFooterAtPageEdge: true,
      },
      measureClassicBody: true,
      measureRubricPaint: true, measureRubricLead: true,
      measuredTitleOnPaper: true,
      singleReferenceFlow: true,
      useResolvedMotifAccent: true,
      // The CV still carries the two clipped quiet blooms and the fine frame;
      // the browser hides its old horizontal motif when compact chrome is active.
      motifs: [
        { shape: "circle", xFraction: 156.25 / 210, widthFraction: 72 / 210,
          topMm: -18.25, heightMm: 72, fillSlot: "primary", opacity: 0.1536 },
        { shape: "circle", xFraction: -20.25 / 210, widthFraction: 66 / 210,
          topMm: 255.25, heightMm: 66, fillSlot: "secondary", opacity: 0.1632 },
        { shape: "rect", xFraction: 9.74 / 210, widthFraction: 190.52 / 210,
          topMm: 9.74, heightMm: 277.52, stroke: { slot: "accent", widthMm: 0.265 }, opacity: 0.4416 },
      ],
    },
  },
  artwork: [],
};
/** Horizontal navy-to-blue stationery reuses the same corner/gradient/photo primitives. */
const HORIZON_COVER_CAP = {
  xMm: 0, yMm: 0, widthMm: 210, heightMm: 108,
  cornerRadiiMm: [0, 0, 72, 0] as const,
};
export const HORIZON: TemplateDefinition = {
  id: "horizon",
  regularSameTemplateDossier: { owner: "horizon" },
  appCoverFont: {
    owner: "horizon", font: "sans", inlineTitle: true, inlineTitleMaxLines: 2,
    measureCssRoles: true, previewAnchorFlow: true, bodyBadge: true,
    gradientTextBackdrop: { decorationIds: [], boundedMasthead: true },
    photoTransform: { xMm: 48, yMm: -18, scale: 0.82 },
    photoPlaceholderFillSlot: "bg",
    textTransforms: {
      eyebrow: { xMm: 0, yMm: 0, widthMm: 86, onlyDefaultGeometry: true },
      name: { xMm: 0, yMm: -10 },
      beruf: { xMm: 0, yMm: -8 },
      lehrbeginn: { xMm: 0, yMm: -8 },
    },
    structuralMotifs: [
      { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 108,
        fillSlot: "primary", angleDeg: 120, cornerRadiiMm: [0, 0, 72, 0], paintLayer: 1,
        linearVeil: { tint: "FFFFFF", stops: [
          { offsetPct: 0, opacity: 0.02 }, { offsetPct: 50, opacity: 0.16 }, { offsetPct: 100, opacity: 0 },
        ] } },
      { shape: "circle", xFraction: 100 / 210, widthFraction: 132 / 210, topMm: -24, heightMm: 132,
        fillSlot: "secondary", opacity: 0.82, blurMm: 9, paintLayer: 2, clipFrame: HORIZON_COVER_CAP },
      { shape: "circle", xFraction: 74 / 210, widthFraction: 86 / 210, topMm: 56, heightMm: 86,
        fillSlot: "accent", opacity: 0.38, blurMm: 8, paintLayer: 3, clipFrame: HORIZON_COVER_CAP },
    ],
  },
  archetype: "editorial",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 26 },
  colors: { ink: "152033", accent: "6FC3FF", paper: "F6F9FF" },
  margins: { top: 32, right: 23, bottom: 23, left: 25 },
  cover: {
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "name",
      "beruf",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    heroSpaceMm: 0,
    photoWidthMm: 60,
    photoAlign: "right",
    heroLeadMm: 24,
    photoAbsentLeadMm: 86,
    fieldAlignments: {
      eyebrow: "left",
      ortDatum: "right",
      name: "center",
      beruf: "center",
      lehrbeginn: "center",
    },
    decorationPlacement: "first-header",
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [0.5, 0.5] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 12,
      },
    ],
    motifs: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 108,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 90,
        cornerRadiiMm: [0, 0, 72, 0],
      },
      {
        shape: "circle",
        xFraction: 100 / 210,
        widthFraction: 132 / 210,
        topMm: -24,
        heightMm: 132,
        fillSlot: "secondary",
        opacity: 0.52,
        radialFade: { innerPct: 0, outerPct: 100 },
      },
      {
        shape: "circle",
        xFraction: 74 / 210,
        widthFraction: 86 / 210,
        topMm: 74,
        heightMm: 86,
        fillSlot: "secondary",
        opacity: 0.18,
        radialFade: { innerPct: 0, outerPct: 100 },
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "horizon", label: "Horizon",
      chrome: { footerOpacity: 0, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      // The ten-mm stationery gradient stays behind the independent compact head.
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 10,
          fillSlot: "primary", endSlot: "secondary", angleDeg: 90 },
      ],
      motifs: [],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
      motifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 1,
          topMm: 0,
          fillSlot: "primary",
          endSlot: "secondary",
          angleDeg: 90,
        },
      ],
      noneMotifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 1,
          topMm: 0,
          heightMm: 10,
          fillSlot: "primary",
          endSlot: "secondary",
          angleDeg: 90,
        },
      ],
    },
  },
  cv: {
    sectionSpaceMm: 3.6, headingRule: true, sidebarFraction: 0.3,
    appClassicFlow: {
      reviewedDefaultDatedWindow: { from: "dated", leadTwips: 20 },
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      measureDefaultEntryDateAdvance: true,
      reviewBoundedTitleAdvance: true,
      owner: "horizon", label: "Horizon", measureClassicHeaderGap: true, reviewedRubricLeadMm: { following: 0.25 }, measurePlainClassicFlow: true, extraClassicTextWeights: [750, 760, 780], maxVerticalPortraitGapMm: 2,
      reviewedNativeRubricBeforeTwips: { family: 47, school: 93, experience: 98, languages: 102, listOpening: 81, listFollowing: 82, references: 83 },
      chrome: { footerOpacity: 0, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      measureClassicBody: true, measureRubricPaint: true, measuredTitleOnPaper: true,
      useResolvedMotifAccent: true, singleReferenceFlow: true,
      compositeMotifs: true, quietPaperOverlay: true, quietPaperCornersMm: [0, 0, 7, 7],
      motifs: [
        { shape: "circle", xFraction: 100.3 / 210, widthFraction: 132 / 210,
          topMm: -24.25, heightMm: 132, fillSlot: "primary", endSlot: "secondary", angleDeg: 90, opacity: 0.82 },
        { shape: "circle", xFraction: 73.7 / 210, widthFraction: 86 / 210,
          topMm: 245.3, heightMm: 86, fillSlot: "accent", opacity: 0.38 },
        { shape: "rect", xFraction: 9.74 / 210, widthFraction: 190.52 / 210,
          topMm: 9.74, heightMm: 277.52, stroke: { slot: "accent", widthMm: 0.265 }, opacity: 0.46 },
      ],
    },
  },
  artwork: [],
};
/** Editorial stationery with native contact text on paper, a cap and one brass rule. */
export const MONO_LUXE: TemplateDefinition = {
  id: "monoLuxe",
  regularSameTemplateDossier: { owner: "monoLuxe" },
  appCoverFont: {
    owner: "monoLuxe",
    font: "times",
    inlineTitle: true,
    inlineTitleMaxLines: 2,
    stackedBackdrop: true,
    bodyBadge: true,
    // The Fresh photo still uses a top-left anchored CSS transform.
    photoTransform: { xMm: 50, yMm: -8, scale: 0.74 },
  },
  archetype: "editorial",
  typography: { font: "Georgia", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 26 },
  colors: { ink: "171717", accent: "8E6F42", paper: "F8F6F1" },
  margins: { top: 27, right: 27, bottom: 24, left: 27 },
  cover: {
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "name",
      "beruf",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    heroSpaceMm: 0,
    photoWidthMm: 60,
    photoAlign: "right",
    heroLeadMm: 14,
    photoAbsentLeadMm: 50,
    fieldAlignments: {
      eyebrow: "left",
      ortDatum: "right",
      name: "left",
      beruf: "left",
      lehrbeginn: "left",
    },
    decorationPlacement: "first-header",
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [1, 1] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 14,
      },
    ],
    motifs: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 32,
        fillSlot: "primary",
      },
      {
        shape: "rect",
        xFraction: 28 / 210,
        widthFraction: 154 / 210,
        topMm: 31.2,
        heightMm: 0.55,
        fillSlot: "secondary",
        opacity: 0.82,
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "monoLuxe",
      label: "Mono Luxe",
      font: "times",
      chrome: { footerOpacity: 0, useResolvedPaletteDefaults: true, geometryOnly: true },
      baseMotifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 1,
          topMm: 0,
          heightMm: 8,
          fillSlot: "primary",
        },
      ],
      motifs: [
        {
          shape: "rect",
          xFraction: 27 / 210,
          widthFraction: 156 / 210,
          topMm: 13,
          heightMm: 0.55,
          fillSlot: "secondary",
        },
        {
          shape: "rect",
          xFraction: 54 / 210,
          widthFraction: 156 / 210,
          topMm: 24.73,
          heightMm: 0.55,
          fillSlot: "secondary",
          opacity: 0.86,
        },
      ],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      surface: "motifs",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
      motifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 1,
          topMm: 0,
          heightMm: 3,
          fillSlot: "primary",
        },
        {
          shape: "rect",
          xFraction: 27 / 210,
          widthFraction: 156 / 210,
          topMm: 3,
          heightMm: 0.45,
          fillSlot: "secondary",
          opacity: 0.78,
        },
      ],
      noneMotifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 1,
          topMm: 0,
          heightMm: 3,
          fillSlot: "primary",
        },
        {
          shape: "rect",
          xFraction: 27 / 210,
          widthFraction: 156 / 210,
          topMm: 3,
          heightMm: 0.45,
          fillSlot: "secondary",
          opacity: 0.78,
        },
      ],
    },
  },
  cv: {
    sectionSpaceMm: 3.2,
    headingRule: true,
    sidebarFraction: 0.3,
    appClassicFlow: {
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      measureDefaultEntryDateAdvance: true,
      reviewBoundedTitleAdvance: true,
      owner: "monoLuxe",
      label: "Mono Luxe",
      reviewedNativeRubricBeforeTwips: { family: 41, school: 58, experience: 34, languages: 49, listOpening: 131, listFollowing: 64, references: 65 },
      font: "times",
      quietRubricRuleOpacity: 0.5,
      documentEyebrow: true,
      chrome: { footerOpacity: 0, useResolvedPaletteDefaults: true, geometryOnly: true },
      motifs: [],
    },
  },
  artwork: [],
};
/** Editorial index stationery: cover columns and quiet nonsemantic page rails. */
export const LEDGER: TemplateDefinition = {
  id: "ledger",
  regularSameTemplateDossier: { owner: "ledger" },
  appCoverFont: {
    owner: "ledger", font: "sans", inlineTitle: true, inlineTitleMaxLines: 2,
    measureCssRoles: true, previewAnchorFlow: true, bodyBadge: true, photoPlaceholderFillSlot: "bg",
    photoTransform: { xMm: -57, yMm: -31, scale: 0.78 },
    textTransforms: {
      eyebrow: { xMm: 0, yMm: 0, widthMm: 86, onlyDefaultGeometry: true },
      name: { xMm: 57, yMm: -45, widthMm: 112 },
      beruf: { xMm: 57, yMm: -45, widthMm: 112 },
      lehrbeginn: { xMm: 57, yMm: -45, widthMm: 112 },
      kontaktTitel: { xMm: -3, yMm: 0, widthMm: 42 },
      kontakt: { xMm: -3, yMm: 0, widthMm: 42 },
    },
    tonedTextBackdrop: {
      fields: ["ortDatum"], xMm: 0, endXMm: 210, endYMm: 26,
      slot: "primary", behindSlot: "primary", opacity: 1, whiteTint: 0,
    },
    structuralMotifs: [
      { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 26,
        fillSlot: "primary", paintLayer: 1 },
      { shape: "rect", xFraction: 0, widthFraction: 54 / 210, topMm: 26, heightMm: 271,
        fillSlot: "secondary", opacity: 0.78, paintLayer: 2 },
    ],
  },
  archetype: "editorial",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 26 },
  colors: { ink: "20262C", accent: "B56A43", paper: "F7F4EE" },
  margins: { top: 26, right: 24, bottom: 24, left: 33 },
  cover: {
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "name",
      "beruf",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    heroSpaceMm: 0,
    photoWidthMm: 60,
    photoAlign: "left",
    fieldAlignments: {
      eyebrow: "left",
      ortDatum: "right",
      name: "left",
      beruf: "left",
      lehrbeginn: "left",
      kontaktTitel: "left",
      kontakt: "left",
    },
    decorationPlacement: "first-header",
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [1, 1] },
      {
        fields: ["foto", [], ["name", "beruf", "lehrbeginn"]],
        widths: [0.34, 0.05, 0.61],
        beforeMm: 20,
      },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [0.36, 0.64],
        beforeMm: 20,
      },
    ],
    motifs: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 36,
        fillSlot: "primary",
      },
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 64 / 210,
        topMm: 36,
        heightMm: 261,
        fillSlot: "secondary",
        opacity: 0.72,
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "ledger", label: "Ledger",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      // The browser letter uses the flat two-part 8 mm cap. Its old long
      // index rails are hidden; the separate compact header and footer win.
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 54 / 210, topMm: 0, heightMm: 8,
          fillSlot: "secondary", opacity: 0.88 },
        { shape: "rect", xFraction: 54 / 210, widthFraction: 156 / 210, topMm: 0, heightMm: 8,
          fillSlot: "primary" },
      ],
      motifs: [],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    reviewedDefaultCvTitleAfterMm: 1.06,
    sectionSpaceMm: 3.6, headingRule: true, sidebarFraction: 0.3,
    appClassicFlow: {
      reviewedDefaultRubricCasing: "caps",
      measureDefaultEntryDateAdvance: true,
      reviewBoundedTitleAdvance: true,
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      owner: "ledger", label: "Ledger",
      reviewedDefaultStraightRubricRuleLeadMm: 0,
      reviewedDefaultFirstPageLeadMm: 2 * 25.4 / 72,
      reviewedRubricLeadMm: { first: -1.05, following: 0.38, defaultPaletteOnly: true, includePlainHeadings: true },
      chrome: {
        footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true,
        ruledCompactHeader: {
          leftTint: { widthMm: 9, opacity: 0.4 },
          rule: { xMm: 10, widthMm: 0.4, opacity: 0.72 },
          writingRules: [
            { xMm: 20, rightMm: 24, topMm: 2, heightMm: 0.3, opacity: 0.5 },
            { xMm: 20, rightMm: 24, topMm: 4.2, heightMm: 0.3, opacity: 0.29 },
          ],
          bottomRule: { heightMm: 0.35, opacity: 0.62 },
        },
      },
      measureClassicBody: true, measureRubricPaint: true, measuredTitleOnPaper: true,
      leadingRubricRule: {
        widthMm: 1.1, gapMm: 2.4, fillSlot: "cvHeading", inkSlot: "cvHeading", trackingEm: 0.075,
      },
      singleReferenceFlow: true, compositeMotifs: true,
      motifs: [
        { shape: "rect", xFraction: 0, widthFraction: 54 / 210, topMm: 0, heightMm: 10,
          fillSlot: "secondary", opacity: 0.78 },
        { shape: "rect", xFraction: 0, widthFraction: 9 / 210, topMm: 10, heightMm: 287,
          fillSlot: "secondary", strengthCurve: { gain: 1.8, maximum: 0.52 } },
        { shape: "rect", xFraction: 10 / 210, widthFraction: 0.35 / 210, topMm: 10, heightMm: 287,
          fillSlot: "primary", strengthCurve: { gain: 2.4, maximum: 0.68 } },
      ],
    },
  },
  pageMotifs: {
    letter: [
      {
        shape: "rect",
        xFraction: 12 / 210,
        widthFraction: 9 / 210,
        topMm: 0,
        heightMm: 297,
        fillSlot: "secondary",
        opacity: 0.42,
      },
      {
        shape: "rect",
        xFraction: 22 / 210,
        widthFraction: 0.45 / 210,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
        opacity: 0.6,
      },
      {
        shape: "rect",
        xFraction: 33 / 210,
        widthFraction: 153 / 210,
        topMm: 3,
        heightMm: 0.45,
        fillSlot: "accent",
        opacity: 0.78,
      },
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 12 / 210,
        widthFraction: 9 / 210,
        topMm: 0,
        heightMm: 297,
        fillSlot: "secondary",
        opacity: 0.42,
      },
      {
        shape: "rect",
        xFraction: 22 / 210,
        widthFraction: 0.45 / 210,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
        opacity: 0.6,
      },
      {
        shape: "rect",
        xFraction: 33 / 210,
        widthFraction: 153 / 210,
        topMm: 3,
        heightMm: 0.45,
        fillSlot: "accent",
        opacity: 0.78,
      },
    ],
  },
  artwork: [],
};
/** Forest rail and growing native gold hero; quiet interior chrome reuses shared motifs. */
export const RIBBON: TemplateDefinition = {
  id: "ribbon",
  regularSameTemplateDossier: { owner: "ribbon" },
  appCoverFont: {
    owner: "ribbon", font: "sans", inlineTitle: true, inlineTitleMaxLines: 3,
    inlineTitleAllowWrapping: true,
    stackedBackdrop: true,
    measureCssRoles: true, bodyBadge: true, photoPlaceholderFillSlot: "bg",
    authoredTextPlanes: { eyebrow: "ink" },
    textTransforms: { eyebrow: { xMm: 0, yMm: 0, widthMm: 44 } },
    readingBackdrop: {
      fields: ["kontakt", "ortDatum"], slot: "primary", opacity: 1,
      bounds: { leftMm: 0, topMm: 90, rightMm: 48, bottomMm: 297 },
    },
    structuralMotifs: [
      { shape: "rect", xFraction: 0, widthFraction: 48 / 210,
        topMm: 0, heightMm: 297, fillSlot: "primary", paintLayer: 1 },
      { shape: "rect", xFraction: 48 / 210, widthFraction: 146 / 210,
        topMm: 28, heightMm: 58, cornerRadiiMm: [0, 29, 29, 0], fillSlot: "secondary", paintLayer: 2 },
    ],
  },
  archetype: "editorial",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 26 },
  colors: { ink: "1A302A", accent: "A57A2D", paper: "FAFBF7" },
  margins: { top: 33, right: 24, bottom: 25, left: 26 },
  cover: {
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "name",
      "beruf",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    heroSpaceMm: 0,
    photoWidthMm: 60,
    photoAlign: "left",
    fieldAlignments: {
      eyebrow: "left",
      ortDatum: "right",
      name: "left",
      beruf: "left",
      lehrbeginn: "left",
      kontaktTitel: "left",
      kontakt: "left",
    },
    fieldColorSlots: { kontaktTitel: "ink", kontakt: "ink" },
    decorationPlacement: "first-header",
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [0.28, 0.72], fillSlot: "primary" },
      {
        fields: ["foto", [], ["name", "beruf", "lehrbeginn"]],
        widths: [0.34, 0.05, 0.61],
        fillSlot: "secondary",
        beforeMm: 16,
      },
      {
        fields: [
          [],
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [0.2, 0.4, 0.4],
        beforeMm: 20,
      },
    ],
    motifs: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 56 / 210,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
        cornerRadiiMm: [0, 0, 28, 0],
      },
      {
        shape: "rect",
        xFraction: 44 / 210,
        widthFraction: 166 / 210,
        topMm: 28,
        heightMm: 58,
        fillSlot: "secondary",
        opacity: 0.96,
        cornerRadiiMm: [0, 29, 29, 0],
      },
      {
        shape: "circle",
        xFraction: -18 / 210,
        widthFraction: 92 / 210,
        topMm: 205,
        heightMm: 92,
        fillSlot: "secondary",
        opacity: 0.2,
      },
    ],
  },
  interiorPaletteSource: "dossier",
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "ribbon", label: "Ribbon",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 8, fillSlot: "primary" },
      ],
      // The structural 10.5-mm wrapper precedes the decorative layer;
      // the signal's CSS top of 8 mm is relative to that layer.
      motifs: [
        { shape: "rect", xFraction: 0, widthFraction: 78 / 210, topMm: 18.5, heightMm: 3,
          cornerRadiiMm: [0, 1.5, 1.5, 0], fillSlot: "secondary" },
      ],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
      motifs: [
        {
          shape: "rect",
          xFraction: 180 / 210,
          widthFraction: 30 / 210,
          topMm: 0,
          fillSlot: "secondary",
          opacity: 0.28,
          cornerRadiiMm: [0, 0, 0, 11],
        },
      ],
      noneMotifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 190 / 210,
          topMm: 0,
          heightMm: 11,
          fillSlot: "primary",
          cornerRadiiMm: [0, 0, 9, 0],
        },
        {
          shape: "rect",
          xFraction: 18 / 210,
          widthFraction: 144 / 210,
          topMm: 11,
          heightMm: 5,
          fillSlot: "secondary",
          cornerRadiiMm: [0, 0, 5, 5],
        },
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 1,
          topMm: 294,
          heightMm: 3,
          fillSlot: "accent",
        },
      ],
    },
  },
  cv: {
    sectionSpaceMm: 3.6, headingRule: true, sidebarFraction: 0.3,
    appClassicFlow: {
      reviewedDefaultFamilyLeadTwips: 30,
      reviewedDefaultNameLeadTwips: -56,
      reviewedSecondPracticeLeadTwips: 30,
      reviewedRubricOpticalMargins: { references: { before: 36 } },
      reviewedDefaultRubricPaintOffsetPt: 1,
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      reviewBoundedTitleAdvance: true,
      owner: "ribbon", label: "Ribbon", measureClassicEntriesOnly: true,
      reviewedRubricLeadMm: { first: -1.1, following: 0.43, portraitGapCap: 2 },
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      measureClassicBody: true, measuredTitleOnPaper: true, measureRubricPaint: true,
      singleReferenceFlow: true, compositeMotifs: true, motifs: [],
    },
  },
  artwork: [],
};
export const SUNRISE: TemplateDefinition = {
  id: "sunrise",
  regularSameTemplateDossier: { owner: "sunrise" },
  appCoverFont: {
    owner: "sunrise", font: "sans", inlineTitle: true, inlineTitleMaxLines: 2,
    measureCssRoles: true, previewAnchorFlow: true, bodyBadge: true,
    photoTransform: { xMm: 52, yMm: -20, scale: 0.8 },
    photoPlaceholderFillSlot: "bg",
    textTransforms: {
      eyebrow: { xMm: 0, yMm: 0, widthMm: 86, onlyDefaultGeometry: true },
      name: { xMm: 0, yMm: -13 },
      beruf: { xMm: 0, yMm: -10 },
      lehrbeginn: { xMm: 0, yMm: -10 },
    },
    tonedTextBackdrop: {
      fields: ["ortDatum"], xMm: 111, endXMm: 205, endYMm: 27,
      slot: "secondary", behindSlot: "primary", opacity: 0.7, whiteTint: 0.07,
    },
    readingBackdrop: {
      fields: ["kontakt", "empfaenger", "beilagen"], slot: "accent", opacity: 0.92,
      bounds: { leftMm: 12, topMm: 246, rightMm: 198, bottomMm: 294 },
    },
    structuralMotifs: [
      { shape: "path", path: "M 0 0 L 100 0 L 100 46 C 100 75.82338 75.82338 100 46 100 L 38 100 C 17.01318 100 0 82.98682 0 62 L 0 0",
        xFraction: -12 / 210, widthFraction: 234 / 210, topMm: -14, heightMm: 101,
        fillSlot: "primary", angleDeg: 115, paintLayer: 1,
        linearVeil: { tint: "FFFFFF", stops: [
          { offsetPct: 0, opacity: 0.03 }, { offsetPct: 100, opacity: 0.24 },
        ] } },
      { shape: "circle", xFraction: 97.04 / 210, widthFraction: 144.95 / 210,
        topMm: -31.98, heightMm: 111.95, fillSlot: "secondary", opacity: 0.7, paintLayer: 2 },
      { shape: "path", path: "M 0.16411 26.54934 C 0.07948 15.15147 22.20977 4.59986 49.59350 2.98165 C 76.97722 1.36344 99.26759 12.37137 99.38043 27.56854 L 99.87420 94.06771 L 0.70896 99.92774 L 0.16411 26.54934",
        xFraction: -29 / 210, widthFraction: 246 / 210, topMm: 219.4, heightMm: 87.2,
        fillSlot: "accent", angleDeg: 106.8, opacity: 0.92, paintLayer: 3,
        linearVeil: { tint: "FFFFFF", stops: [
          // Reflect the measured warm field while leaving the accent user-editable.
          { offsetPct: 0, opacity: 0.060, shade: 0.016 },
          { offsetPct: 20, opacity: 0.029, shade: 0.021 },
          { offsetPct: 45, opacity: 0, shade: 0.006 },
          { offsetPct: 70, opacity: 0.029, shade: 0.05 },
          { offsetPct: 82, opacity: 0.075, shade: 0.046 },
          { offsetPct: 100, opacity: 0.177, shade: 0.014 },
        ] } },
    ],
  },
  archetype: "editorial",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 26 },
  colors: { ink: "3A2A24", accent: "F4C76A", paper: "FFF8F2" },
  margins: { top: 32, right: 23, bottom: 23, left: 25 },
  cover: {
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "name",
      "beruf",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    heroSpaceMm: 0,
    photoWidthMm: 60,
    photoAlign: "right",
    heroLeadMm: 24,
    photoAbsentLeadMm: 86,
    fieldAlignments: {
      eyebrow: "left",
      ortDatum: "right",
      name: "center",
      beruf: "center",
      lehrbeginn: "center",
    },
    decorationPlacement: "first-header",
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [0.5, 0.5] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 12,
      },
    ],
    motifs: [
      {
        shape: "path",
        path: "M 0 0 L 100 0 L 100 67 C 100 100 28 100 0 74 L 0 0",
        xFraction: -12 / 210,
        widthFraction: 234 / 210,
        topMm: -14,
        heightMm: 101,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 115,
      },
      {
        shape: "circle",
        xFraction: 92 / 210,
        widthFraction: 145 / 210,
        topMm: -32,
        heightMm: 112,
        fillSlot: "secondary",
        opacity: 0.4,
        radialFade: { innerPct: 0, outerPct: 100 },
      },
      {
        shape: "path",
        path: "M 0 25 C 22 0 76 0 100 28 L 100 100 L 0 100 L 0 25",
        xFraction: -17 / 210,
        widthFraction: 244 / 210,
        topMm: 236,
        heightMm: 82,
        fillSlot: "accent",
        endSlot: "secondary",
        angleDeg: 108,
        opacity: 0.92,
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "sunrise", label: "Sunrise",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 10,
          fillSlot: "primary", endSlot: "secondary", angleDeg: 90 },
      ],
      useResolvedMotifAccent: true,
      motifs: [
        { shape: "circle", xFraction: 188 / 210, widthFraction: 12 / 210,
          topMm: 6, heightMm: 12, fillSlot: "accent", opacity: 0.28 },
      ],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
      motifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 1,
          topMm: 0,
          fillSlot: "primary",
          endSlot: "secondary",
          angleDeg: 90,
        },
      ],
      noneMotifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 1,
          topMm: 0,
          heightMm: 10,
          fillSlot: "primary",
          endSlot: "secondary",
          angleDeg: 90,
        },
        {
          shape: "circle",
          xFraction: 188 / 210,
          widthFraction: 12 / 210,
          topMm: 3,
          heightMm: 12,
          fillSlot: "accent",
          opacity: 0.28,
        },
        {
          shape: "rect",
          xFraction: 25 / 210,
          widthFraction: 22 / 210,
          topMm: 16.2,
          heightMm: 1.1,
          fillSlot: "accent",
          cornerRadiiMm: [0.55, 0.55, 0.55, 0.55],
        },
      ],
    },
  },
  cv: {
    sectionSpaceMm: 3.6, headingRule: true, sidebarFraction: 0.3,
    appClassicFlow: {
      reviewedDefaultPhotoOffsetMm: 0.8,
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      measureDefaultEntryDateAdvance: true,
      reviewBoundedTitleAdvance: true,
      reviewedDefaultFirstPageLeadMm: -2 * 25.4 / 72,
      reviewedExperienceLeadMm: 1.75 * 25.4 / 72,
      owner: "sunrise", label: "Sunrise",
      measureClassicEntriesOnly: true,
      measureClassicEntriesDefaultPaletteOnly: true,
      reviewedRubricLeadMm: { first: -2.8, following: 0.63, portraitGapCap: 2, defaultPaletteOnly: true },
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      measureClassicBody: true, measureRubricPaint: true, measuredTitleOnPaper: true,
      useResolvedMotifAccent: true, singleReferenceFlow: true,
      compositeMotifs: true, quietPaperOverlay: true, quietPaperCornersMm: [8, 8, 8, 8],
      motifs: [
        { shape: "circle", xFraction: 85.31 / 210, widthFraction: 144.95 / 210,
          topMm: -18.26, heightMm: 111.95, fillSlot: "primary", endSlot: "secondary", angleDeg: 90, opacity: 0.7 },
        { shape: "circle", xFraction: -16.26 / 210, widthFraction: 97.96 / 210,
          topMm: 239.29, heightMm: 97.96, fillSlot: "accent", opacity: 0.42 },
        { shape: "rect", xFraction: 9.74 / 210, widthFraction: 190.52 / 210,
          topMm: 9.74, heightMm: 277.52, stroke: { slot: "accent", widthMm: 0.265 }, opacity: 0.46 },
      ],
    },
  },
  artwork: [],
};
/** Native cover rail columns and quiet paper chrome, configured without sidebar reconstruction. */
export const FOREST_FLOW: TemplateDefinition = {
  id: "forestFlow",
  regularSameTemplateDossier: { owner: "forestFlow" },
  appCoverFont: {
    owner: "forestFlow",
    font: "sans",
    measureCssRoles: true,
    solidTextBackdropMotif: 0,
    inlineTitle: true,
    inlineTitleMaxLines: 2,
  },
  archetype: "organic",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 26 },
  colors: { ink: "1D2B27", accent: "9ABF9C", paper: "F5F8F4" },
  margins: { top: 32, right: 23, bottom: 23, left: 34 },
  cover: {
    fontSource: "dossier",
    margins: { top: 18, right: 14, bottom: 20, left: 7 },
    order: [
      "eyebrow",
      "foto",
      "name",
      "beruf",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
      "ortDatum",
    ],
    align: "left",
    heroSpaceMm: 0,
    photoWidthMm: 46,
    photoAlign: "right",
    fieldAlignments: {
      eyebrow: "center",
      ortDatum: "center",
      kontaktTitel: "center",
      kontakt: "center",
      name: "left",
      beruf: "left",
      lehrbeginn: "left",
      anTitel: "right",
      empfaenger: "right",
      beilagenTitel: "right",
      beilagen: "right",
    },
    fieldColorSlots: { eyebrow: "bg", ortDatum: "bg", kontaktTitel: "bg", kontakt: "bg" },
    fieldSpaceBeforeMm: {
      name: 40,
      kontaktTitel: 120,
      ortDatum: 12,
      anTitel: 18,
      beilagenTitel: 8,
    },
    decorationPlacement: "first-header",
    rows: [
      {
        fields: [
          ["eyebrow", "kontaktTitel", "kontakt", "ortDatum"],
          [],
          [
            "foto",
            "name",
            "beruf",
            "lehrbeginn",
            "anTitel",
            "empfaenger",
            "beilagenTitel",
            "beilagen",
          ],
        ],
        widths: [0.2, 0.15, 0.65],
      },
    ],
    motifs: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 52 / 210,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
      },
      {
        shape: "rect",
        xFraction: 52.6 / 210,
        widthFraction: 157.4 / 210,
        topMm: 0,
        heightMm: 82,
        fillSlot: "secondary",
        opacity: 0.3,
        cornerRadiiMm: [0, 0, 0, 38],
      },
      {
        shape: "rect",
        xFraction: 52 / 210,
        widthFraction: 0.8 / 210,
        topMm: 0,
        heightMm: 82,
        fillSlot: "accent",
        opacity: 0.9,
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "forestFlow",
      label: "Forest Flow",
      chrome: { footerOpacity: 0, useResolvedPaletteDefaults: true, geometryOnly: true },
      baseMotifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 10 / 210,
          topMm: 0,
          heightMm: 297,
          fillSlot: "primary",
        },
      ],
      motifs: [
        {
          shape: "circle",
          xFraction: 5 / 210,
          widthFraction: 24 / 210,
          topMm: 14,
          heightMm: 24,
          fillSlot: "secondary",
          opacity: 0.2,
        },
        {
          shape: "rect",
          xFraction: 22 / 210,
          widthFraction: 25 / 210,
          topMm: 32,
          heightMm: 1.2,
          fillSlot: "accent",
          cornerRadiiMm: [0, 0.6, 0.6, 0],
        },
      ],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      surface: "motifs",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    reviewedOpeningOptics: { nameAdvancePct: 112, nameAfterTwips: -38, firstSectionTwips: 40 },
    reviewedDefaultCvMasthead: { contactLeading: 270 / 240, contactAfterMm: (24 * 25.4) / 1440 },
    sectionSpaceMm: 3.6,
    headingRule: false,
    sidebarFraction: 0.3,
    appClassicFlow: {
      owner: "forestFlow",
      reviewBoundedTitleAdvance: true,
      measureDefaultEntryAdvance: true, reviewedEntryAdvanceMaxPct: 129,
      label: "Forest Flow",
      reviewedRubricLeadMm: { first: -1.05, following: 0.52, portraitGapCap: 2, defaultPaletteOnly: true, includePlainHeadings: true },
      chrome: {
        footerOpacity: 0,
        useResolvedPaletteDefaults: true,
        paleCanopy: true,
        motifsBelowBands: true,
      },
      documentEyebrow: true,
      documentNameScale: 1.06,
      leadingRubricRule: {
        widthMm: 0.8,
        gapMm: 2.5,
        fillSlot: "secondary",
        inkSlot: "primary",
        trackingEm: 0.025,
      },
      motifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 10 / 210,
          topMm: 0,
          heightMm: 297,
          fillSlot: "primary",
        },
        {
          shape: "circle",
          xFraction: 5 / 210,
          widthFraction: 24 / 210,
          topMm: 14,
          heightMm: 24,
          fillSlot: "secondary",
          opacity: 0.2,
        },
        {
          shape: "rect",
          xFraction: 22 / 210,
          widthFraction: 25 / 210,
          topMm: 32,
          heightMm: 1.2,
          fillSlot: "accent",
          cornerRadiiMm: [0, 0.6, 0.6, 0],
        },
        {
          shape: "rect",
          xFraction: 10 / 210,
          widthFraction: 190 / 210,
          topMm: 10,
          heightMm: 277,
          opacity: 0.46,
          stroke: { slot: "accent", widthMm: 0.265 },
        },
      ],
    },
  },
  pageMotifs: {
    letter: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 10 / 210,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
      },
      {
        shape: "circle",
        xFraction: 5 / 210,
        widthFraction: 24 / 210,
        topMm: 14,
        heightMm: 24,
        fillSlot: "secondary",
        opacity: 0.2,
      },
      {
        shape: "rect",
        xFraction: 15 / 210,
        widthFraction: 15 / 210,
        topMm: 32,
        heightMm: 1.2,
        fillSlot: "accent",
        cornerRadiiMm: [0, 0.6, 0.6, 0],
      },
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 10 / 210,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
      },
      {
        shape: "circle",
        xFraction: 5 / 210,
        widthFraction: 24 / 210,
        topMm: 14,
        heightMm: 24,
        fillSlot: "secondary",
        opacity: 0.2,
      },
      {
        shape: "rect",
        xFraction: 15 / 210,
        widthFraction: 15 / 210,
        topMm: 32,
        heightMm: 1.2,
        fillSlot: "accent",
        cornerRadiiMm: [0, 0.6, 0.6, 0],
      },
    ],
  },
  artwork: [],
};
const VIOLET_PAGE_MOTIFS: readonly TemplateMotif[] = [
  {
    shape: "rect",
    xFraction: 155 / 210,
    widthFraction: 55 / 210,
    topMm: 0,
    heightMm: 17.5,
    fillSlot: "primary",
    endSlot: "secondary",
    angleDeg: 135,
    opacity: 0.18,
    cornerRadiiMm: [0, 0, 0, 5],
  },
  {
    shape: "rect",
    xFraction: 25 / 210,
    widthFraction: 28 / 210,
    topMm: 3,
    heightMm: 1.2,
    fillSlot: "accent",
    cornerRadiiMm: [0.6, 0.6, 0.6, 0.6],
  },
];
/** The same bounded cubic contour and radial primitives configure an independent violet field. */
const VIOLET_PULSE_COVER_CAP = {
  xMm: -20, yMm: -15, widthMm: 257, heightMm: 132,
  path: "M 0.06666 10.25909 L 97.20961 0.34697 L 98.07468 32.48469 C 98.92404 64.03877 71.77746 92.45860 37.44109 95.96215 L 18.01250 97.94458 C 9.42841 98.82047 2.29750 93.13561 2.08515 85.24709 L 0.06666 10.25909",
};
export const VIOLET_PULSE: TemplateDefinition = {
  id: "violetPulse",
  regularSameTemplateDossier: { owner: "violetPulse" },
  appCoverFont: {
    owner: "violetPulse", font: "sans", inlineTitle: true, inlineTitleMaxLines: 2,
    measureCssRoles: true, previewAnchorFlow: true, bodyBadge: true,
    photoTransform: { xMm: 50, yMm: -20, scale: 0.8 },
    photoPlaceholderFillSlot: "bg",
    textTransforms: {
      eyebrow: { xMm: 0, yMm: 0, widthMm: 86, onlyDefaultGeometry: true },
      name: { xMm: 0, yMm: -12 },
      beruf: { xMm: 0, yMm: -9 },
      lehrbeginn: { xMm: 0, yMm: -9 },
    },
    tonedTextBackdrop: {
      fields: ["ortDatum"], xMm: 125, endXMm: 205, endYMm: 28,
      slot: "secondary", behindSlot: "primary", opacity: 0.8, whiteTint: 0.03,
    },
    structuralMotifs: [
      { shape: "path", path: VIOLET_PULSE_COVER_CAP.path,
        xFraction: -20 / 210, widthFraction: 257 / 210, topMm: -15, heightMm: 132,
        fillSlot: "primary", angleDeg: 132, paintLayer: 1,
        linearVeil: { tint: "FFFFFF", stops: [
          { offsetPct: 0, opacity: 0.02 }, { offsetPct: 50, opacity: 0.18 }, { offsetPct: 100, opacity: 0 },
        ] } },
      { shape: "circle", xFraction: 106.28 / 210, widthFraction: 138 / 210,
        topMm: -35.63, heightMm: 138, fillSlot: "secondary", opacity: 0.8, paintLayer: 2,
        clipFrame: VIOLET_PULSE_COVER_CAP },
      { shape: "circle", xFraction: 35.67 / 210, widthFraction: 92 / 210,
        topMm: 55.33, heightMm: 92, fillSlot: "accent", opacity: 0.38, paintLayer: 3,
        clipFrame: VIOLET_PULSE_COVER_CAP },
    ],
  },
  archetype: "editorial",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 26 },
  colors: { ink: "1F1733", accent: "D946EF", paper: "FAF7FF" },
  margins: { top: 32, right: 24, bottom: 23, left: 25 },
  cover: {
    fontSource: "dossier",
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "name",
      "beruf",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    heroSpaceMm: 0,
    photoWidthMm: 60,
    photoAlign: "right",
    heroLeadMm: 24,
    photoAbsentLeadMm: 86,
    fieldAlignments: {
      eyebrow: "left",
      ortDatum: "right",
      name: "center",
      beruf: "center",
      lehrbeginn: "center",
    },
    decorationPlacement: "first-header",
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [0.5, 0.5] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 12,
      },
    ],
    motifs: [
      {
        shape: "path",
        path: "M 0 0 L 100 0 L 100 38 C 96 81 46 100 0 79 L 0 0",
        xFraction: -20 / 210,
        widthFraction: 250 / 210,
        topMm: -8,
        heightMm: 118,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 135,
      },
      {
        shape: "circle",
        xFraction: 104 / 210,
        widthFraction: 138 / 210,
        topMm: -32,
        heightMm: 138,
        fillSlot: "secondary",
        opacity: 0.45,
        radialFade: { innerPct: 0, outerPct: 100 },
      },
      {
        shape: "circle",
        xFraction: 30 / 210,
        widthFraction: 92 / 210,
        topMm: 72,
        heightMm: 92,
        fillSlot: "accent",
        opacity: 0.16,
        radialFade: { innerPct: 0, outerPct: 100 },
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "violetPulse", label: "Violet Pulse",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      // The right-shifted gradient is cropped at the physical edge, not rescaled.
      motifs: [
        { shape: "rect", xFraction: 155 / 210, widthFraction: 1, topMm: 0, heightMm: 6,
          fillSlot: "primary", endSlot: "secondary", angleDeg: 90, opacity: 0.92 },
      ],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      surface: "motifs",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    sectionSpaceMm: 3.6, headingRule: true, sidebarFraction: 0.3,
    appClassicFlow: {
      reviewedDefaultDatedWindow: { from: "dated", leadTwips: 20 },
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      measureDefaultEntryDateAdvance: true,
      reviewBoundedTitleAdvance: true,
      owner: "violetPulse", label: "Violet Pulse", measureClassicHeaderGap: true, reviewedRubricLeadMm: { following: 0.25 }, measurePlainClassicFlow: true, extraClassicTextWeights: [750, 760, 780], maxVerticalPortraitGapMm: 2,
      reviewedNativeRubricBeforeTwips: { family: 47, school: 93, experience: 98, languages: 102, listOpening: 81, listFollowing: 82, references: 83 },
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      measureClassicBody: true, measureRubricPaint: true, measuredTitleOnPaper: true,
      useResolvedMotifAccent: true, singleReferenceFlow: true, compositeMotifs: true,
      // Classic CV hides the old corner blobs and leaves the writing plane transparent.
      motifs: [
        { shape: "rect", xFraction: 9.74 / 210, widthFraction: 190.52 / 210,
          topMm: 9.74, heightMm: 277.52, stroke: { slot: "accent", widthMm: 0.265 }, opacity: 0.46 },
      ],
    },
  },
  pageMotifs: {
    letter: VIOLET_PAGE_MOTIFS,
    cv: VIOLET_PAGE_MOTIFS,
  },
  artwork: [],
};
/** Asymmetric editorial candidate: native split hero and shared two-tone stationery. */
export const STUDIO_3: TemplateDefinition = {
  id: "studio3",
  regularSameTemplateDossier: { owner: "studio3" },
  appCoverFont: {
    owner: "studio3",
    font: "sans",
    measureCssRoles: true, previewAnchorFlow: true,
    inlineTitle: true,
    inlineTitleMaxLines: 2,
    photoTransform: { xMm: 55, yMm: -22, scale: 0.8 },
    textTransforms: {
      name: { xMm: -2, yMm: -8, widthMm: 154 },
      beruf: { xMm: -2, yMm: -5, widthMm: 154 },
      lehrbeginn: { xMm: -2, yMm: -5, widthMm: 154 },
    },
    tonedTextBackdrop: {
      fields: ["ortDatum"],
      xMm: 126,
      endXMm: 210,
      endYMm: 48,
      slot: "secondary",
      behindSlot: "primary",
      opacity: 0.94,
      whiteTint: 0.06,
    },
  },
  archetype: "editorial",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 26 },
  colors: { ink: "18302D", accent: "E2A94B", paper: "F7FBFA" },
  margins: { top: 32, right: 23, bottom: 23, left: 25 },
  cover: {
    fontSource: "dossier",
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "name",
      "beruf",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    heroSpaceMm: 0,
    photoWidthMm: 48,
    photoAlign: "right",
    heroLeadMm: 18,
    photoAbsentLeadMm: 92,
    fieldAlignments: { name: "left", beruf: "left", lehrbeginn: "left", ortDatum: "right" },
    fieldColorSlots: { eyebrow: "bg", ortDatum: "bg" },
    decorationPlacement: "first-header",
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [1, 1] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 28,
      },
    ],
    motifs: [
      {
        shape: "path",
        path: "M 0 0 L 100 0 L 100 74 L 64 100 L 0 84",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 124,
        fillSlot: "primary",
        angleDeg: 125,
        gradientTint: { tint: "FFFFFF", opacity: 0.043, fadeAtPct: 62 },
      },
      {
        shape: "rect",
        xFraction: 126 / 210,
        widthFraction: 84 / 210,
        topMm: 0,
        heightMm: 90,
        cornerRadiiMm: [0, 0, 0, 36],
        fillSlot: "secondary",
        opacity: 0.94,
        angleDeg: 145,
        gradientTint: { tint: "FFFFFF", opacity: 0.16, fadeAtPct: 66 },
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "studio3",
      label: "Studio 3",
      chrome: { footerOpacity: 0, useResolvedPaletteDefaults: true, geometryOnly: true },
      baseMotifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 1,
          topMm: 0,
          heightMm: 22,
          fillSlot: "primary",
        },
      ],
      motifs: [
        {
          shape: "rect",
          xFraction: 146 / 210,
          widthFraction: 64 / 210,
          topMm: 0,
          heightMm: 22,
          fillSlot: "secondary",
        },
      ],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 22,
      compactContinuationMm: 22,
      motifs: [
        {
          shape: "rect",
          xFraction: 146 / 210,
          widthFraction: 64 / 210,
          topMm: 0,
          fillSlot: "secondary",
        },
      ],
      noneMotifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 1,
          topMm: 0,
          heightMm: 22,
          fillSlot: "primary",
        },
        {
          shape: "rect",
          xFraction: 146 / 210,
          widthFraction: 64 / 210,
          topMm: 0,
          heightMm: 22,
          fillSlot: "secondary",
        },
      ],
    },
  },
  cv: {
    reviewedDefaultCvMasthead: {
      nameScale: 24.5 / 27, titleAfterMm: 0.88, titleSizePt: 10.5,
      firstRubricExtraMm: (16 * 25.4) / 72, requireDefaultLeftPortrait: true,
    },
    sectionSpaceMm: 3.6,
    headingRule: true,
    sidebarFraction: 0.3,
    appClassicFlow: {
      owner: "studio3",
      reviewedDefaultRubricCasing: "caps-and-tracking",
      measureDefaultStraightRubricInk: true,
      reviewedDefaultRubricPaintOffsetPt: 1,
      reviewedDefaultStraightRubricRuleLeadMm: 0,
      label: "Studio 3", measureClassicEntriesOnly: true,
      reviewedClassicEntryGapsMm: { title: 0, trailing: 0.15, language: 0.18 },
      measureClassicBody: true,
      chrome: { footerOpacity: 0, useResolvedPaletteDefaults: true, geometryOnly: true },
      documentEyebrow: true,
      documentNameScale: 1.06,
      leadingRubricRule: {
        widthMm: 1.1,
        gapMm: 2.4,
        fillSlot: "secondary",
        inkSlot: "primary",
        trackingEm: 0.11,
        defaultSizePt: 10.8,
        fixedFill: "5EC6B6",
        fixedInk: "173D3A",
      },
      motifs: [
        {
          shape: "rect",
          xFraction: 128 / 210,
          widthFraction: 82 / 210,
          topMm: 0,
          heightMm: 60,
          fillSlot: "primary",
          opacity: 0.98,
          cornerRadiiMm: [0, 0, 0, 34],
          angleDeg: 130,
          gradientTint: { tint: "FFFFFF", opacity: 0.2, fadeAtPct: 70 },
        },
      ],
    },
  },
  artwork: [],
};
/** Studio split candidate: shared editable hero and two-tone native stationery. */
export const STUDIO_2: TemplateDefinition = {
  ...STUDIO_3,
  id: "studio2",
  regularSameTemplateDossier: { owner: "studio2" },
  appCoverFont: {
    owner: "studio2", font: "sans", inlineTitle: true, inlineTitleMaxLines: 2,
    measureCssRoles: true, previewAnchorFlow: true, bodyBadge: true,
    photoTransform: { xMm: 54, yMm: -28, scale: 0.82 },
    photoPlaceholderFillSlot: "bg",
    textTransforms: {
      eyebrow: { xMm: 0, yMm: 0, widthMm: 86, onlyDefaultGeometry: true },
      name: { xMm: 0, yMm: -18, widthMm: 150 },
      beruf: { xMm: 0, yMm: -14, widthMm: 150 },
      lehrbeginn: { xMm: 0, yMm: -14, widthMm: 150 },
    },
    tonedTextBackdrop: {
      fields: ["ortDatum"], xMm: 127, endXMm: 205, endYMm: 30,
      slot: "secondary", behindSlot: "secondary", opacity: 1, whiteTint: 0.025,
    },
    structuralMotifs: [
      { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 96,
        fillSlot: "primary", angleDeg: 135, paintLayer: 1,
        linearVeil: { tint: "FFFFFF", stops: [
          { offsetPct: 0, opacity: 0.055 }, { offsetPct: 58, opacity: 0 }, { offsetPct: 100, opacity: 0 },
        ] } },
      { shape: "rect", xFraction: 124 / 210, widthFraction: 86 / 210, topMm: 0, heightMm: 96,
        fillSlot: "secondary", angleDeg: 145, cornerRadiiMm: [0, 0, 0, 30], paintLayer: 2,
        linearVeil: { tint: "FFFFFF", stops: [
          { offsetPct: 0, opacity: 0.16, shade: 0.02 }, { offsetPct: 20, opacity: 0.079, shade: 0.038 },
          { offsetPct: 42, opacity: 0.01, shade: 0.05 }, { offsetPct: 60, opacity: 0.002, shade: 0.025 },
          { offsetPct: 70, opacity: 0 }, { offsetPct: 100, opacity: 0 },
        ] } },
    ],
  },
  colors: { ink: "1B2430", accent: "E78A2F", paper: "FBFBF8" },
  cover: {
    ...STUDIO_3.cover,
    heroLeadMm: 14,
    photoAbsentLeadMm: 74,
    motifs: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 96,
        fillSlot: "primary",
      },
      {
        shape: "rect",
        xFraction: 124 / 210,
        widthFraction: 86 / 210,
        topMm: 0,
        heightMm: 96,
        cornerRadiiMm: [0, 0, 0, 30],
        fillSlot: "secondary",
      },
    ],
  },
  letter: {
    ...STUDIO_3.letter,
    appSourceFlow: {
      owner: "studio2", label: "Studio 2",
      chrome: { footerOpacity: 0, useResolvedPaletteDefaults: true, geometryOnly: true },
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 22, fillSlot: "primary" },
      ],
      motifs: [
        { shape: "rect", xFraction: 152 / 210, widthFraction: 58 / 210,
          topMm: 18, heightMm: 22, fillSlot: "secondary" },
      ],
    },
  },
  cv: {
    sectionSpaceMm: 3.6, headingRule: true, sidebarFraction: 0.3,
    appClassicFlow: {
      owner: "studio2", label: "Studio 2",
      reviewedDefaultStraightRubricRuleLeadMm: 0,
      reviewedDefaultRubricPaintOffsetPt: 1,
      reviewedDatedRowBoundaries: "half-point",
      // Keep the normal lower list and references baseline aligned with the
      // preview, without changing the lead into the first list.
      reviewedDefaultRubricLeadTwips: { family: 250, school: 58, experience: 0, languages: 0,
        listOpening: 0, listFollowing: 70, references: 69 },
      reviewedRubricLeadMm: { first: 2.05, following: -0.7, defaultPaletteOnly: true, includePlainHeadings: true },
      chrome: { footerOpacity: 0, useResolvedPaletteDefaults: true, geometryOnly: true },
      measureClassicBody: true,
      measureClassicHeaderGap: true,
      measurePlainClassicFlow: true,
      maxVerticalPortraitGapMm: 2,
      extraClassicTextWeights: [750, 760, 780],
      documentEyebrow: true, documentNameScale: 1.06,
      useResolvedMotifAccent: true, compositeMotifs: true,
      leadingRubricRule: {
        widthMm: 1.1, gapMm: 2.4, fillSlot: "secondary", inkSlot: "primary",
        trackingEm: 0.075, defaultSizePt: 10.8, fixedFill: "F2C84B", fixedInk: "202A3B",
      },
      motifs: [
        { shape: "rect", xFraction: 57.73 / 210, widthFraction: 152.27 / 210,
          topMm: 0, heightMm: 33.73, fillSlot: "primary", angleDeg: 108,
          linearVeil: { tint: "FFFFFF", stops: [
            { offsetPct: 0, opacity: 0.18 }, { offsetPct: 52, opacity: 0.037 }, { offsetPct: 100, opacity: 0.037 },
          ] } },
        { shape: "rect", xFraction: 18.74 / 210, widthFraction: 16 / 210,
          topMm: 33.73, heightMm: 1.2, fillSlot: "accent" },
        { shape: "rect", xFraction: 9.74 / 210, widthFraction: 190.52 / 210,
          topMm: 9.74, heightMm: 277.52, stroke: { slot: "accent", widthMm: 0.265 }, opacity: 0.46 },
      ],
    },
  },
  chrome: {
    ...STUDIO_3.chrome,
    band: {
      ...STUDIO_3.chrome.band!,
      motifs: [
        {
          shape: "rect",
          xFraction: 152 / 210,
          widthFraction: 58 / 210,
          topMm: 0,
          fillSlot: "secondary",
        },
      ],
      noneMotifs: [
        {
          shape: "rect",
          xFraction: 0,
          widthFraction: 1,
          topMm: 0,
          heightMm: 22,
          fillSlot: "primary",
        },
        {
          shape: "rect",
          xFraction: 152 / 210,
          widthFraction: 58 / 210,
          topMm: 0,
          heightMm: 22,
          fillSlot: "secondary",
        },
      ],
    },
  },
};
const WARM_2_PAGE_MOTIFS: readonly TemplateMotif[] = [
  {
    shape: "rect",
    xFraction: 0,
    widthFraction: 1,
    topMm: 0,
    heightMm: 16,
    cornerRadiiMm: [0, 0, 13, 0],
    fillSlot: "primary",
  },
  {
    shape: "circle",
    xFraction: 189 / 210,
    widthFraction: 28 / 210,
    topMm: 3,
    heightMm: 28,
    fillSlot: "secondary",
    opacity: 0.82,
  },
];
/** Organic candidate: shared centered native hero and quiet curved stationery. */
export const WARM_2: TemplateDefinition = {
  id: "warm2",
  regularSameTemplateDossier: { owner: "warm2" },
  appCoverFont: {
    owner: "warm2", font: "sans", inlineTitle: true, inlineTitleMaxLines: 2,
    measureCssRoles: true, previewAnchorFlow: true, bodyBadge: true, photoPlaceholderFillSlot: "bg",
    textTransforms: {
      eyebrow: { xMm: 0, yMm: 0, widthMm: 86, onlyDefaultGeometry: true },
    },
    tonedTextBackdrop: {
      fields: ["ortDatum"], xMm: 135, endXMm: 205, endYMm: 30,
      slot: "secondary", behindSlot: "primary", opacity: 0.92, whiteTint: 0.02,
    },
    structuralMotifs: [
      { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 94,
        fillSlot: "primary", angleDeg: 128, cornerRadiiMm: [0, 0, 72, 0], paintLayer: 1,
        linearVeil: { tint: "FFFFFF", stops: [
          { offsetPct: 0, opacity: 0.07 }, { offsetPct: 58, opacity: 0 }, { offsetPct: 100, opacity: 0 },
        ] } },
      { shape: "rect", xFraction: 134 / 210, widthFraction: 76 / 210, topMm: 0, heightMm: 74,
        fillSlot: "secondary", angleDeg: 145, cornerRadiiMm: [0, 0, 0, 38], opacity: 0.92, paintLayer: 2,
        clipFrame: { xMm: 0, yMm: 0, widthMm: 210, heightMm: 94, cornerRadiiMm: [0, 0, 72, 0] },
        linearVeil: { tint: "FFFFFF", stops: [
          { offsetPct: 0, opacity: 0.07, shade: 0.026 }, { offsetPct: 30, opacity: 0.019, shade: 0.034 },
          { offsetPct: 55, opacity: 0, shade: 0.02 }, { offsetPct: 72, opacity: 0 }, { offsetPct: 100, opacity: 0 },
        ] } },
    ],
  },
  archetype: "organic",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 26 },
  colors: { ink: "16312D", accent: "D96C50", paper: "FFFAF2" },
  margins: { top: 32, right: 24, bottom: 23, left: 25 },
  cover: {
    ...HORIZON.cover,
    // The cover eyebrow/date starts at 14 mm in the Web template; leave the
    // contact and attachments room to flow without changing Letter or CV.
    margins: { top: 14, right: 16, bottom: 12, left: 16 },
    fontSource: "dossier",
    photoAlign: "center",
    heroLeadMm: 49,
    photoAbsentLeadMm: 105,
    fieldColorSlots: { eyebrow: "bg", ortDatum: "bg" },
    motifs: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 94,
        cornerRadiiMm: [0, 0, 72, 0],
        fillSlot: "primary",
      },
      {
        shape: "path",
        path: "M 0 0 L 100 0 L 100 30 C 100 70 83 92 67 100 L 50 100 C 25 100 0 77 0 49 L 0 0",
        xFraction: 134 / 210,
        widthFraction: 76 / 210,
        topMm: 0,
        heightMm: 74,
        fillSlot: "secondary",
        opacity: 0.92,
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "warm2", label: "Warm 2",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      motifs: [
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 7, fillSlot: "primary" },
        { shape: "rect", xFraction: 153 / 210, widthFraction: 64 / 210,
          topMm: 3, heightMm: 7, fillSlot: "secondary" },
      ],
    },
  },
  chrome: {
    headerDistanceMm: 22,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      surface: "motifs",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    sectionSpaceMm: 3.6, headingRule: true, sidebarFraction: 0.3,
    appClassicFlow: {
      reviewedDefaultNameLeadTwips: -56,
      reviewedSecondPracticeLeadTwips: 30,
      reviewedRubricOpticalMargins: { references: { before: 36 } },
      reviewedDefaultRubricPaintOffsetPt: 1,
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      measureDefaultEntryDateAdvance: true,
      reviewBoundedTitleAdvance: true,
      owner: "warm2", label: "Warm 2", measureClassicEntriesOnly: true,
      reviewedRubricLeadMm: { first: -1.1, following: 0.43, portraitGapCap: 2 },
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      measureClassicBody: true, measureRubricPaint: true, measuredTitleOnPaper: true,
      useResolvedMotifAccent: true, singleReferenceFlow: true, compositeMotifs: true,
      motifs: [
        { shape: "rect", xFraction: 146.28 / 210, widthFraction: 63.72 / 210,
          topMm: 0, heightMm: 8.74, fillSlot: "secondary", opacity: 0.88 },
        { shape: "rect", xFraction: 24.74 / 210, widthFraction: 22 / 210,
          topMm: 17.74, heightMm: 1.2, fillSlot: "accent", opacity: 0.95 },
        { shape: "rect", xFraction: 9.74 / 210, widthFraction: 190.52 / 210,
          topMm: 9.74, heightMm: 277.52, stroke: { slot: "accent", widthMm: 0.265 }, opacity: 0.46 },
      ],
    },
  },
  pageMotifs: { letter: WARM_2_PAGE_MOTIFS, cv: WARM_2_PAGE_MOTIFS },
  artwork: [],
};
/** Mature organic candidate: independently rounded counter-field and two-tone stationery. */
export const WARM_3: TemplateDefinition = {
  id: "warm3",
  regularSameTemplateDossier: { owner: "warm3" },
  appCoverFont: {
    owner: "warm3", font: "sans", inlineTitle: true, inlineTitleMaxLines: 2,
    measureCssRoles: true, previewAnchorFlow: true, bodyBadge: true, photoPlaceholderFillSlot: "bg",
    photoTransform: { xMm: 50, yMm: -17, scale: 0.8 },
    textTransforms: {
      eyebrow: { xMm: 0, yMm: 0, widthMm: 86, onlyDefaultGeometry: true },
      name: { xMm: 0, yMm: -11 },
      beruf: { xMm: 0, yMm: -8 },
      lehrbeginn: { xMm: 0, yMm: -8 },
    },
    tonedTextBackdrop: {
      fields: ["ortDatum"], xMm: 132, endXMm: 205, endYMm: 27,
      slot: "secondary", behindSlot: "primary", opacity: 0.94, whiteTint: 0.012,
    },
    structuralMotifs: [
      { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 72,
        fillSlot: "primary", angleDeg: 118, cornerRadiiMm: [0, 0, 34, 0], paintLayer: 1,
        linearVeil: { tint: "FFFFFF", stops: [
          { offsetPct: 0, opacity: 0.03 }, { offsetPct: 50, opacity: 0.12 }, { offsetPct: 100, opacity: 0 },
        ] } },
      { shape: "rect", xFraction: 126 / 210, widthFraction: 84 / 210, topMm: 0, heightMm: 72,
        fillSlot: "secondary", angleDeg: 138, cornerRadiiMm: [0, 0, 34, 34], opacity: 0.94, paintLayer: 2,
        linearVeil: { tint: "FFFFFF", stops: [
          { offsetPct: 0, opacity: 0.145 }, { offsetPct: 22, opacity: 0.059, shade: 0.021 },
          { offsetPct: 50, opacity: 0, shade: 0.043 }, { offsetPct: 77, opacity: 0 }, { offsetPct: 100, opacity: 0 },
        ] } },
    ],
  },
  archetype: "organic",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 26 },
  colors: { ink: "24312E", accent: "C86648", paper: "FBF7EF" },
  margins: { top: 32, right: 24, bottom: 23, left: 27 },
  cover: {
    ...HORIZON.cover,
    // The cover eyebrow/date starts at 14 mm in the Web template; leave the
    // contact and attachments room to flow without changing Letter or CV.
    margins: { top: 14, right: 24, bottom: 12, left: 16 },
    fontSource: "dossier",
    photoWidthMm: 48,
    photoAlign: "right",
    heroLeadMm: 32,
    photoAbsentLeadMm: 103,
    fieldColorSlots: { eyebrow: "bg", ortDatum: "bg" },
    motifs: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 72,
        cornerRadiiMm: [0, 0, 34, 0],
        fillSlot: "primary",
      },
      {
        shape: "rect",
        xFraction: 126 / 210,
        widthFraction: 84 / 210,
        topMm: 0,
        heightMm: 72,
        cornerRadiiMm: [0, 0, 34, 34],
        fillSlot: "secondary",
        opacity: 0.94,
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "warm3", label: "Warm 3",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 7,
          fillSlot: "primary" },
      ],
      motifs: [
        { shape: "rect", xFraction: 144 / 210, widthFraction: 66 / 210,
          topMm: 8, heightMm: 7, fillSlot: "secondary" },
      ],
    },
  },
  chrome: {
    headerDistanceMm: 18,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      surface: "motifs",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    sectionSpaceMm: 3.6, headingRule: true, sidebarFraction: 0.3,
    appClassicFlow: {
      reviewedDefaultFamilyLeadTwips: 30,
      reviewedDefaultNameLeadTwips: -56,
      reviewedSecondPracticeLeadTwips: 30,
      reviewedRubricOpticalMargins: { references: { before: 36 } },
      reviewedDefaultRubricPaintOffsetPt: 1,
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      measureDefaultEntryDateAdvance: true,
      reviewBoundedTitleAdvance: true,
      owner: "warm3", label: "Warm 3", measureClassicEntriesOnly: true,
      reviewedRubricLeadMm: { first: -1.1, following: 0.43, portraitGapCap: 2 },
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      measureClassicBody: true, measureRubricPaint: true, measuredTitleOnPaper: true,
      useResolvedMotifAccent: true, singleReferenceFlow: true, compositeMotifs: true,
      // The opaque CV surface covers the side and foot of the inset frame.
      motifs: [
        { shape: "rect", xFraction: 144.29 / 210, widthFraction: 65.71 / 210,
          topMm: 0, heightMm: 9.73, fillSlot: "primary", opacity: 0.91 },
        { shape: "rect", xFraction: 9.74 / 210, widthFraction: 190.52 / 210,
          topMm: 9.60, heightMm: 0.265, fillSlot: "accent", opacity: 0.46 },
      ],
    },
  },
  pageMotifs: {
    letter: [
      { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 7, fillSlot: "primary" },
      {
        shape: "rect",
        xFraction: 144 / 210,
        widthFraction: 66 / 210,
        topMm: 0,
        heightMm: 7,
        fillSlot: "secondary",
      },
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 10,
        fillSlot: "primary",
      },
      {
        shape: "rect",
        xFraction: 144 / 210,
        widthFraction: 66 / 210,
        topMm: 0,
        heightMm: 10,
        fillSlot: "secondary",
        opacity: 0.94,
      },
    ],
  },
  artwork: [],
};
/** White cover ink and readable interior palettes are independent declarative choices. */
function verlaufLetterProfile(
  owner: "verlauf2" | "verlauf3", label: string, capsuleX: number,
  capsuleHeight: number, capsuleOpacity: number,
): NonNullable<TemplateDefinition["letter"]["appSourceFlow"]> {
  const radius = capsuleHeight / 2;
  return {
    owner, label, useResolvedMotifAccent: true,
    chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
    baseMotifs: [{ shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 9,
      fillSlot: "primary", endSlot: "secondary", angleDeg: 90 }],
    motifs: [{ shape: "rect", xFraction: capsuleX / 210, widthFraction: (210 - capsuleX) / 210,
      topMm: 0, heightMm: capsuleHeight, cornerRadiiMm: [radius, radius, radius, radius],
      fillSlot: "accent", opacity: capsuleOpacity }],
  };
}
function verlaufCvProfile(
  owner: "verlauf2" | "verlauf3", label: string,
): NonNullable<TemplateDefinition["cv"]["appClassicFlow"]> {
  return {
    owner, label, useResolvedMotifAccent: true,
    measureDefaultEntryAdvance: true,
    measureDefaultEntryTitlesOnly: true,
    reviewedEntryAdvanceMaxPct: 129,
    reviewBoundedTitleAdvance: true,
    reviewedDefaultFirstPageLeadMm: -2 * 25.4 / 72,
    reviewedExperienceLeadMm: 2 * 25.4 / 72,
    chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
    measureClassicBody: true, measureRubricPaint: true, measuredTitleOnPaper: true,
    measureClassicEntriesOnly: true,
    measureClassicEntriesDefaultPaletteOnly: true,
    reviewedRubricLeadMm: { first: -2.8, following: 0.63, portraitGapCap: 2, defaultPaletteOnly: true },
    softSolidRubric: true, singleReferenceFlow: true, compositeMotifs: true,
    // The classic CV omits letter gradients, but keeps its browser-measured
    // inset accent frame, compact chrome and independent editable rubric pills.
    motifs: [{ shape: "rect", xFraction: 9.74 / 210, widthFraction: 190.52 / 210,
      topMm: 9.74, heightMm: 277.52, stroke: { slot: "accent", widthMm: 0.265 }, opacity: 0.46 }],
  };
}
export const VERLAUF_2: TemplateDefinition = {
  id: "verlauf2",
  regularSameTemplateDossier: { owner: "verlauf2" },
  appCoverFont: {
    owner: "verlauf2", font: "sans", inlineTitle: true, inlineTitleMaxLines: 2,
    measureCssRoles: true, previewAnchorFlow: true, bodyBadge: true, photoPlaceholderFillSlot: "bg",
    photoTransform: { xMm: 49, yMm: -22, scale: 0.8 },
    textTransforms: {
      eyebrow: { xMm: 0, yMm: 0, widthMm: 86, onlyDefaultGeometry: true },
      name: { xMm: 0, yMm: -11 }, beruf: { xMm: 0, yMm: -8 },
      lehrbeginn: { xMm: 0, yMm: -8 },
    },
    gradientTextBackdrop: { decorationIds: [], structuralCircles: true },
    structuralMotifs: [
      { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 297,
        fillSlot: "primary", angleDeg: 148, paintLayer: 1,
        // Keep the visible CSS edge colour without extending the print stop.
        gradientStops: [{ slot: "primary", offsetPct: 2 }, { slot: "secondary", offsetPct: 68 },
          { slot: "accent", offsetPct: 100, blend: { slot: "secondary", fraction: 0.36 } }] },
      // Paint the same soft light as the browser and PDF, behind editable text.
      { shape: "circle", xFraction: 116 / 210, widthFraction: 126 / 210,
        topMm: -22, heightMm: 126, blurMm: 12, fillColor: "FFFFFF", opacity: 0.22, paintLayer: 2 },
      { shape: "circle", xFraction: -42 / 210, widthFraction: 142 / 210,
        topMm: 192, heightMm: 142, blurMm: 10, fillColor: "FFFFFF", opacity: 0.14, paintLayer: 3 },
    ],
  },
  archetype: "graphic",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 26 },
  colors: { ink: "FFFFFF", accent: "9BE7E5", paper: "F5F9FF" },
  interiorPaletteSource: "dossier",
  margins: { top: 24, right: 24, bottom: 22, left: 26 },
  cover: {
    ...HORIZON.cover,
    motifs: [],
    fontSource: "dossier",
    fieldPaletteMode: "uniform",
    margins: { top: 20, right: 22, bottom: 20, left: 22 },
    fieldColorSlots: Object.fromEntries(
      [
        "eyebrow",
        "ortDatum",
        "kicker",
        "name",
        "beruf",
        "lehrbeginn",
        "kontaktTitel",
        "kontakt",
        "anTitel",
        "empfaenger",
        "beilagenTitel",
        "beilagen",
      ].map((id) => [id, "ink"]),
    ),
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: verlaufLetterProfile("verlauf2", "Verlauf 2", 178, 16, 0.28),
  },
  chrome: {
    headerDistanceMm: 18,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      surface: "motifs",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    sectionSpaceMm: 4, headingRule: true, sidebarFraction: 0.3,
    appClassicFlow: verlaufCvProfile("verlauf2", "Verlauf 2"),
  },
  pageMotifs: {
    cover: [
      {
        shape: "rect",
        paintLayer: 1,
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
        angleDeg: 148,
        gradientStops: [
          { slot: "primary", offsetPct: 2 },
          { slot: "secondary", offsetPct: 68 },
          { slot: "accent", offsetPct: 118 },
        ],
      },
      {
        shape: "circle",
        paintLayer: 2,
        xFraction: 116 / 210,
        widthFraction: 126 / 210,
        topMm: -22,
        heightMm: 126,
        fillColor: "FFFFFF",
        opacity: 0.22,
        radialFade: { innerPct: 0, outerPct: 100 },
      },
      {
        shape: "circle",
        paintLayer: 3,
        xFraction: -42 / 210,
        widthFraction: 142 / 210,
        topMm: 192,
        heightMm: 142,
        fillColor: "FFFFFF",
        opacity: 0.14,
        radialFade: { innerPct: 0, outerPct: 100 },
      },
    ],
    letter: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 9,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 90,
      },
      {
        shape: "rect",
        xFraction: 178 / 210,
        widthFraction: 32 / 210,
        topMm: 0,
        heightMm: 16,
        cornerRadiiMm: [8, 8, 8, 8],
        fillSlot: "accent",
        opacity: 0.28,
      },
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 9,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 90,
      },
      {
        shape: "rect",
        xFraction: 178 / 210,
        widthFraction: 32 / 210,
        topMm: 0,
        heightMm: 16,
        cornerRadiiMm: [8, 8, 8, 8],
        fillSlot: "accent",
        opacity: 0.28,
      },
    ],
  },
  artwork: [],
};
/** A second, independently configured consumer of the shared palette/gradient primitives. */
export const VERLAUF_3: TemplateDefinition = {
  ...VERLAUF_2,
  id: "verlauf3",
  regularSameTemplateDossier: { owner: "verlauf3" },
  appCoverFont: {
    owner: "verlauf3", font: "sans", inlineTitle: true, inlineTitleMaxLines: 2,
    measureCssRoles: true, previewAnchorFlow: true, bodyBadge: true, photoPlaceholderFillSlot: "bg",
    photoTransform: { xMm: 47, yMm: -20, scale: 0.81 },
    textTransforms: {
      eyebrow: { xMm: 0, yMm: 0, widthMm: 86, onlyDefaultGeometry: true },
      name: { xMm: 0, yMm: -10 }, beruf: { xMm: 0, yMm: -7 },
      lehrbeginn: { xMm: 0, yMm: -7 },
    },
    gradientTextBackdrop: { decorationIds: [], structuralCircles: true },
    structuralMotifs: [
      { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 297,
        fillSlot: "primary", angleDeg: 162, paintLayer: 1,
        // Keep the visible CSS edge colour without extending the print stop.
        gradientStops: [{ slot: "primary", offsetPct: 0 }, { slot: "secondary", offsetPct: 72 },
          { slot: "accent", offsetPct: 100, blend: { slot: "secondary", fraction: 0.4717 } }] },
      // Paint the same soft light as the browser and PDF, behind editable text.
      { shape: "circle", xFraction: -28 / 210, widthFraction: 118 / 210,
        topMm: -30, heightMm: 118, blurMm: 11, fillColor: "FFFFFF", opacity: 0.13, paintLayer: 2 },
      { shape: "circle", xFraction: 126 / 210, widthFraction: 128 / 210,
        topMm: 184, heightMm: 128, blurMm: 12, fillColor: "FFFFFF", opacity: 0.16, paintLayer: 3 },
    ],
  },
  colors: { ink: "FFFFFF", accent: "F4BB8A", paper: "FFF8F5" },
  margins: { top: 24, right: 24, bottom: 22, left: 27 },
  cover: {
    ...VERLAUF_2.cover,
  },
  letter: {
    ...VERLAUF_2.letter,
    appSourceFlow: verlaufLetterProfile("verlauf3", "Verlauf 3", 184, 17, 0.3),
  },
  cv: {
    ...VERLAUF_2.cv,
    appClassicFlow: verlaufCvProfile("verlauf3", "Verlauf 3"),
  },
  pageMotifs: {
    cover: [
      {
        shape: "rect",
        paintLayer: 1,
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
        angleDeg: 162,
        gradientStops: [
          { slot: "primary", offsetPct: 0 },
          { slot: "secondary", offsetPct: 72 },
          { slot: "accent", offsetPct: 125 },
        ],
      },
      {
        shape: "circle",
        paintLayer: 2,
        xFraction: -28 / 210,
        widthFraction: 118 / 210,
        topMm: -30,
        heightMm: 118,
        fillColor: "FFFFFF",
        opacity: 0.13,
        radialFade: { innerPct: 0, outerPct: 100 },
      },
      {
        shape: "circle",
        paintLayer: 3,
        xFraction: 126 / 210,
        widthFraction: 128 / 210,
        topMm: 184,
        heightMm: 128,
        fillColor: "FFFFFF",
        opacity: 0.16,
        radialFade: { innerPct: 0, outerPct: 100 },
      },
    ],
    letter: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 9,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 90,
      },
      {
        shape: "rect",
        xFraction: 176 / 210,
        widthFraction: 34 / 210,
        topMm: 0,
        heightMm: 16,
        cornerRadiiMm: [8, 8, 8, 8],
        fillSlot: "accent",
        opacity: 0.28,
      },
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 9,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 90,
      },
      {
        shape: "rect",
        xFraction: 176 / 210,
        widthFraction: 34 / 210,
        topMm: 0,
        heightMm: 16,
        cornerRadiiMm: [8, 8, 8, 8],
        fillSlot: "accent",
        opacity: 0.28,
      },
    ],
  },
};
function diagonalCornerMotifs(width: number, height: number, opacity: number): readonly TemplateMotif[] {
  return [
    { shape: "path", path: "M 0 0 L 100 0 L 0 100", xFraction: 0,
      widthFraction: width / 210, topMm: 0, heightMm: height, fillSlot: "primary", opacity },
    { shape: "path", path: "M 100 0 L 100 100 L 0 100", xFraction: (210 - width) / 210,
      widthFraction: width / 210, topMm: 297 - height, heightMm: height, fillSlot: "primary", opacity },
  ];
}

/** Authored corner blocks plus native asymmetric hero/callout composition. */
export const DIAGONAL: TemplateDefinition = {
  id: "diagonal",
  regularSameTemplateDossier: { owner: "diagonal" },
  appCoverFont: {
    owner: "diagonal", font: "sans", inlineTitle: true, inlineTitleMaxLines: 2,
    inlineTitlePrefix: { scale: 0.38, lineHeight: 1.15, trackingEm: 0.14, afterMm: 2 },
    measureCssRoles: true, bodyBadge: true, photoPlaceholderFillSlot: "bg",
    authoredSolidTriangleIds: ["decor-diagonal-top", "decor-diagonal-bottom"],
    stackedBackdrop: true,
    filledBackdropIds: ["decor-diagonal-top", "decor-diagonal-bottom"],
  },
  archetype: "graphic",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 27 },
  colors: { ink: "172033", accent: "2B7A9B", paper: "F8FAFC" },
  margins: { top: 24, right: 24, bottom: 22, left: 34 },
  cover: {
    margins: { top: 20, right: 20, bottom: 20, left: 20 },
    fontSource: "dossier",
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "kicker",
      "beruf",
      "name",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    heroSpaceMm: 0,
    photoWidthMm: 34,
    photoAlign: "right",
    decorationPlacement: "first-header",
    fieldAlignments: {
      name: "left",
      beruf: "left",
      lehrbeginn: "left",
      anTitel: "right",
      empfaenger: "right",
      beilagenTitel: "right",
      beilagen: "right",
    },
    fieldColorSlots: {
      eyebrow: "bg",
      ortDatum: "bg",
      anTitel: "bg",
      empfaenger: "bg",
      beilagenTitel: "bg",
      beilagen: "bg",
    },
    rows: [
      { fields: [["eyebrow", "ortDatum"], "foto"], widths: [0.74, 0.26], fillSlot: "primary" },
      { fields: [[], ["kicker", "beruf", "name", "lehrbeginn"]], widths: [0.4, 0.6], beforeMm: 80 },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        cellFillSlots: [null, "primary"],
        beforeMm: 12,
      },
    ],
  },
  interiorPaletteSource: "dossier",
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "diagonal", label: "Diagonal",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true, cornerCompactChrome: true },
      baseMotifs: diagonalCornerMotifs(22, 15, 0.92),
      motifs: [],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 36, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      surface: "motifs",
      fillSlot: "primary",
      accentSlot: "primary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    sectionSpaceMm: 4, headingRule: false, sidebarFraction: 0.3,
    appClassicFlow: {
      owner: "diagonal", label: "Diagonal",
      reviewedRubricLeadMm: { first: -0.34, following: -0.12, betweenLanguagesAndLists: -0.69,
        defaultPaletteOnly: true, includePlainHeadings: true },
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true, cornerCompactChrome: true },
      measureClassicBody: true, measurePlainClassicFlow: true, measuredTitleOnPaper: true, measureRubricPaint: true,
      singleReferenceFlow: true, compositeMotifs: true,
      baseMotifs: diagonalCornerMotifs(30, 22, 0.96), motifs: [],
    },
  },
  pageMotifs: {
    letter: [
      {
        shape: "path",
        path: "M 0 0 L 100 0 L 0 100",
        xFraction: 0,
        widthFraction: 22 / 210,
        topMm: 0,
        heightMm: 15,
        fillSlot: "primary",
        opacity: 0.92,
      },
      {
        shape: "path",
        path: "M 100 0 L 100 100 L 0 100",
        xFraction: 188 / 210,
        widthFraction: 22 / 210,
        topMm: 282,
        heightMm: 15,
        fillSlot: "primary",
        opacity: 0.92,
      },
    ],
    cv: [
      {
        shape: "path",
        path: "M 0 0 L 100 0 L 0 100",
        xFraction: 0,
        widthFraction: 30 / 210,
        topMm: 0,
        heightMm: 22,
        fillSlot: "primary",
      },
      {
        shape: "path",
        path: "M 100 0 L 100 100 L 0 100",
        xFraction: 180 / 210,
        widthFraction: 30 / 210,
        topMm: 275,
        heightMm: 22,
        fillSlot: "primary",
      },
    ],
  },
  artwork: [],
};
/** Quiet serif stationery; the same outline primitive frames all native stories. */
export const KLASSISCH: TemplateDefinition = {
  ...BRIEF,
  id: "klassisch",
  regularSameTemplateDossier: { owner: "klassisch" },
  appCoverFont: { owner: "klassisch", font: "times" },
  pagePaintOrder: "layer",
  archetype: "editorial",
  typography: { font: "Georgia", bodyPt: 10.5, namePt: 18, headingPt: 12, heroPt: 24 },
  colors: { ink: "111111", accent: "8A6A3B", paper: "F5EFE4" },
  interiorPaletteSource: "dossier",
  margins: { top: 24, right: 25, bottom: 22, left: 25 },
  cover: {
    margins: { top: 20, right: 20, bottom: 20, left: 20 },
    fontSource: "dossier",
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "kicker",
      "beruf",
      "name",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "center",
    photoAlign: "center",
    heroSpaceMm: 12,
    photoWidthMm: 48,
    heroStartFields: ["kicker", "beruf", "name"],
    heroLeadMm: 28,
    photoAbsentLeadMm: 92,
    fieldSpaceBeforeMm: { name: 18 },
    decorationPlacement: "first-header",
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [1, 1] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["beilagenTitel", "beilagen", "anTitel", "empfaenger"],
        ],
        widths: [1, 1],
        beforeMm: 25,
      },
    ],
  },
  letter: {
    ...BRIEF.letter,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "klassisch",
      label: "Editorial",
      font: "times",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      motifs: [
        {
          shape: "rect",
          xFraction: 10 / 210,
          widthFraction: 190 / 210,
          topMm: 10,
          heightMm: 277,
          stroke: { slot: "accent", widthMm: 0.265 },
          opacity: 0.3,
          paintLayer: 1,
        },
      ],
    },
  },
  chrome: {
    ...BRIEF.chrome,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 44, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      surface: "motifs",
      fillSlot: "bg",
      accentSlot: "accent",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    ...BRIEF.cv,
    classicEntryLeading: 0.95,
    appClassicFlow: {
      owner: "klassisch",
      label: "Editorial", measureClassicBody: true, measurePlainClassicFlow: true, extraClassicTextWeights: [750, 760, 780], maxVerticalPortraitGapMm: 2,
      reviewedClassicEntryGapsMm: { title: 0.2, trailing: 0.25, language: 0.35, defaultPaletteOnly: true },
      font: "times",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      motifs: [
        {
          shape: "rect",
          xFraction: 9.75 / 210,
          widthFraction: 190.5 / 210,
          topMm: 9.75,
          heightMm: 277.5,
          stroke: { slot: "accent", widthMm: 0.265 },
          opacity: 0.3,
          paintLayer: 1,
        },
      ],
    },
  },
  pageMotifs: {
    cover: [
      {
        shape: "rect",
        xFraction: 10 / 210,
        widthFraction: 190 / 210,
        topMm: 10,
        heightMm: 277,
        stroke: { slot: "ink", widthMm: 0.265 },
        opacity: 0.15,
        paintLayer: 1,
      },
    ],
    letter: [
      {
        shape: "rect",
        xFraction: 10 / 210,
        widthFraction: 190 / 210,
        topMm: 10,
        heightMm: 277,
        stroke: { slot: "accent", widthMm: 0.146 },
        opacity: 0.3,
        paintLayer: 1,
      },
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 10 / 210,
        widthFraction: 190 / 210,
        topMm: 10,
        heightMm: 277,
        stroke: { slot: "accent", widthMm: 0.146 },
        opacity: 0.3,
        paintLayer: 1,
      },
    ],
  },
};
/** Light executive stationery, distinct from the separately inventoried Edel Dark. */
export const EDEL: TemplateDefinition = {
  ...KLASSISCH,
  id: "edel",
  regularSameTemplateDossier: { owner: "edel" },
  appCoverFont: { owner: "edel", font: "times" },
  colors: { ink: "181817", accent: "8D6B2D", paper: "FCFBF8" },
  typography: { font: "Georgia", bodyPt: 10.5, namePt: 12, headingPt: 12, heroPt: 30 },
  margins: { top: 25, right: 27, bottom: 24, left: 27 },
  cover: {
    ...KLASSISCH.cover,
    margins: { top: 22, right: 25, bottom: 22, left: 25 },
    photoWidthMm: 42,
    heroLeadMm: 25,
    photoAbsentLeadMm: 69,
    heroSpaceMm: 22,
    fieldSpaceBeforeMm: { name: 12 },
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [1, 1] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["beilagenTitel", "beilagen", "anTitel", "empfaenger"],
        ],
        widths: [1, 1],
        beforeMm: 40,
      },
    ],
  },
  letter: {
    ...KLASSISCH.letter,
    appSourceFlow: {
      owner: "edel",
      label: "Edel",
      font: "times",
      defaultPaper: "#fffdfa",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, stationerySeal: true },
      motifs: [
        {
          shape: "rect",
          xFraction: 21 / 210,
          widthFraction: 168 / 210,
          topMm: 21,
          heightMm: 255,
          stroke: { slot: "accent", widthMm: 0.265 },
          opacity: 0.5,
        },
        {
          shape: "rect",
          xFraction: 24 / 210,
          widthFraction: 162 / 210,
          topMm: 24,
          heightMm: 249,
          stroke: { slot: "accent", widthMm: 0.265 },
          opacity: 0.3,
        },
      ],
    },
  },

  cv: {
    ...KLASSISCH.cv,
    classicEntryLeading: 1,
    appClassicFlow: {
      owner: "edel",
      label: "Edel", measureClassicBody: true, measurePlainClassicFlow: true, extraClassicTextWeights: [750, 760, 780], maxVerticalPortraitGapMm: 2,
      reviewedClassicEntryGapsMm: { title: 0.2, trailing: 0.25, language: 0.35, defaultPaletteOnly: true },
      font: "times",
      chrome: {
        footerOpacity: 1,
        useResolvedPaletteDefaults: true,
        stationerySeal: true,
        motifsBelowBands: true,
      },
      surroundingPaper: "#fffdfa",
      quietPaperOverlay: true,
      quietRubricRuleOpacity: 0.72,
      documentEyebrow: true,
      // Use the measured native Times advance for the browser name role.
      documentNameScale: 1.06,
      motifs: [
        {
          shape: "rect",
          xFraction: 12 / 210,
          widthFraction: 186 / 210,
          topMm: 12,
          heightMm: 273,
          stroke: { slot: "accent", widthMm: 0.265 },
          opacity: 0.5,
        },
        {
          shape: "rect",
          xFraction: 15 / 210,
          widthFraction: 180 / 210,
          topMm: 15,
          heightMm: 267,
          stroke: { slot: "accent", widthMm: 0.265 },
          opacity: 0.3,
        },
      ],
    },
  },
  pageMotifs: {
    cover: [
      {
        shape: "rect",
        xFraction: 12 / 210,
        widthFraction: 186 / 210,
        topMm: 12,
        heightMm: 273,
        stroke: { slot: "accent", widthMm: 0.159 },
        opacity: 0.5,
        paintLayer: 1,
      },
      {
        shape: "rect",
        xFraction: 15 / 210,
        widthFraction: 180 / 210,
        topMm: 15,
        heightMm: 267,
        stroke: { slot: "accent", widthMm: 0.106 },
        opacity: 0.25,
        paintLayer: 2,
      },
    ],
    letter: [
      {
        shape: "rect",
        xFraction: 9 / 210,
        widthFraction: 192 / 210,
        topMm: 9,
        heightMm: 279,
        stroke: { slot: "accent", widthMm: 0.146 },
        opacity: 0.46,
        paintLayer: 1,
      },
      {
        shape: "rect",
        xFraction: 12 / 210,
        widthFraction: 186 / 210,
        topMm: 12,
        heightMm: 273,
        stroke: { slot: "accent", widthMm: 0.093 },
        opacity: 0.24,
        paintLayer: 2,
      },
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 9 / 210,
        widthFraction: 192 / 210,
        topMm: 9,
        heightMm: 279,
        stroke: { slot: "accent", widthMm: 0.146 },
        opacity: 0.46,
        paintLayer: 1,
      },
      {
        shape: "rect",
        xFraction: 12 / 210,
        widthFraction: 186 / 210,
        topMm: 12,
        heightMm: 273,
        stroke: { slot: "accent", widthMm: 0.093 },
        opacity: 0.24,
        paintLayer: 2,
      },
    ],
  },
};
/** Restrained navy stationery with native flowing footer separation. */
export const SERIOES: TemplateDefinition = {
  ...KLASSISCH,
  cv: {
    ...KLASSISCH.cv,
    classicEntryLeading: 254 / 240,
    reviewedDefaultCvPortraitGapMm: 2,
    reviewedDefaultOnlyStraightRubrics: true,
    reviewedDefaultLegacyValueInsetMm: 2,
    reviewedDefaultCvMasthead: {
      nameScale: 1.0556, titleAfterMm: 0.53, nameAfterMm: 0,
      contactLeading: 1.12, contactAfterMm: 0.16, personalLeadMm: 0.565, rubricBeforeMm: 0.76,
    },
  },
  id: "serioes",
  archetype: "minimal",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 13, headingPt: 12, heroPt: 25 },
  colors: { ink: "1F2937", accent: "94A3B8", paper: "FFFFFF" },
  margins: { top: 25, right: 22, bottom: 22, left: 24 },
  cover: {
    ...KLASSISCH.cover,
    margins: { top: 24, right: 20, bottom: 20, left: 20 },
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "kicker",
      "beruf",
      "name",
      "lehrbeginn",
      "trenner",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    photoWidthMm: 46,
    heroLeadMm: 27,
    photoAbsentLeadMm: 86,
    heroSpaceMm: 0,
    fieldSpaceBeforeMm: { beruf: 9, name: 15 },
    flowingRules: { trenner: { beforeMm: 25, afterMm: 5 } },
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [1, 1] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["beilagenTitel", "beilagen", "anTitel", "empfaenger"],
        ],
        widths: [1, 1],
      },
    ],
  },
  chrome: {
    ...KLASSISCH.chrome,
    sourceCompactBands: {
      footerOpacity: 1,
      useResolvedPaletteDefaults: true,
      motifsBelowBands: true,
    },
  },
  pageMotifs: {
    letter: [
      { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 6, fillSlot: "primary" },
      {
        shape: "rect",
        xFraction: 24 / 210,
        widthFraction: 164 / 210,
        topMm: 22,
        heightMm: 0.265,
        fillSlot: "accent",
        opacity: 0.75,
      },
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 294,
        heightMm: 3,
        fillSlot: "accent",
      },
    ],
    cv: [
      { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 6, fillSlot: "primary" },
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 294,
        heightMm: 3,
        fillSlot: "accent",
      },
    ],
  },
};
/** Saturated geometric candidate; editable cover cells grow independently of page paint. */
export const COLORFUL: TemplateDefinition = {
  ...BRIEF,
  id: "colorful",
  regularSameTemplateDossier: { owner: "colorful" },
  appCoverFont: { owner: "colorful", font: "sans" },
  archetype: "graphic",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 34 },
  colors: { ink: "161616", accent: "EF4444", paper: "FFFDF7" },
  interiorPaletteSource: "dossier",
  margins: { top: 30, right: 22, bottom: 22, left: 24 },
  cover: {
    margins: { top: 14, right: 18, bottom: 20, left: 18 },
    fontSource: "dossier",
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "kicker",
      "beruf",
      "name",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    photoAlign: "right",
    photoWidthMm: 52,
    heroStartFields: ["kicker", "beruf", "name"],
    heroLeadMm: 32,
    photoAbsentLeadMm: 96,
    heroSpaceMm: 0,
    fieldSpaceBeforeMm: { name: 10 },
    decorationPlacement: "first-header",
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [1, 1], fillSlot: "primary" },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 18,
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "colorful",
      label: "Colorful",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 13, fillSlot: "primary" },
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 293, heightMm: 4, fillSlot: "secondary" },
      ],
      motifs: [],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 32, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 13,
      compactContinuationMm: 14,
    },
  },
  cv: {
    reviewedOpeningOptics: { openingLeadTwips: 76, nameAdvancePct: 108, nameAfterTwips: -110, firstSectionTwips: 34, personalLeadTwips: -20 },
    ...BRIEF.cv,
    appClassicFlow: {
      reviewedDefaultDatedWindow: { from: "dated", leadTwips: 25 },
      reviewedDefaultPhotoOffsetMm: -1.5,
      reviewedDefaultRubricCasing: "caps-and-tracking",
      reviewBoundedTitleAdvance: true,
      owner: "colorful",
      measureDefaultEntryAdvance: true, reviewedEntryAdvanceMaxPct: 129,
      label: "Colorful", measureClassicContactWithPortrait: true, measureClassicEntriesOnly: true,
      reviewedNativeRubricBeforeTwips: { family: 184, school: 50, experience: 59, languages: 72, listOpening: 21, listFollowing: 60, references: 59 },
      reviewedDefaultStraightRubricRuleLeadMm: 0.74,
      reviewedCompactRowBoundaries: true,
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      measureClassicBody: true,
      measuredHeaderCard: {
        ruleSlot: "secondary",
        ruleWidthMm: 2.2,
        startSlot: "primary",
        startOpacity: 0.10,
        middleSlot: "tertiary",
        middleOpacity: 0.07,
        angleDeg: 100,
      },
      documentEyebrow: true,
      documentNameScale: 1.06,
      motifs: [],
    },
  },
  pageMotifs: {
    letter: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 293,
        heightMm: 4,
        fillSlot: "secondary",
      },
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 289,
        heightMm: 8,
        fillSlot: "secondary",
      },
    ],
  },
};
/** A decorative edge rail, not a simulated content sidebar. */
export const BLOCKIG: TemplateDefinition = {
  ...COLORFUL,
  id: "blockig",
  regularSameTemplateDossier: { owner: "blockig" },
  appCoverFont: {
    owner: "blockig",
    font: "sans",
    stackedBackdrop: true,
    filledBackdropIds: ["decor-bottom-block"],
  },
  colors: { ink: "111111", accent: "F97316", paper: "F4F4F2" },
  typography: { font: "Arial", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 29 },
  margins: { top: 24, right: 22, bottom: 22, left: 35 },
  cover: {
    ...COLORFUL.cover,
    margins: { top: 14, right: 18, bottom: 20, left: 15 },
    photoWidthMm: 48,
    heroLeadMm: 20,
    photoAbsentLeadMm: 68,
    heroInRows: true,
    fieldSpaceBeforeMm: { ortDatum: 4, kicker: 5, beruf: 3, name: 12 },
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [48, 129], cellFillSlots: ["primary", null] },
      { fields: [[], ["foto", "kicker", "beruf", "name", "lehrbeginn"]], widths: [71, 106] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [48, 129],
        cellSurfaceElementIds: ["decor-bottom-block", null],
        beforeMm: 26,
      },
    ],
  },
  letter: {
    ...COLORFUL.letter,
    appSourceFlow: {
      owner: "blockig",
      label: "Blockig",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 19 / 210, topMm: 0, heightMm: 297, fillSlot: "primary" },
      ],
      motifs: [],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 32, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      surface: "motifs",
      fillSlot: "primary",
      accentSlot: "accent",
      compactFirstMm: 19,
      compactContinuationMm: 19,
    },
  },
  cv: {
    ...BRIEF.cv,
    appClassicFlow: {
      reviewedDefaultDatedWindow: { from: "school", leadTwips: 12 },
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      measureDefaultEntryDateAdvance: true,
      reviewBoundedTitleAdvance: true,
      owner: "blockig",
      label: "Blockig",
      reviewedNativeRubricBeforeTwips: { family: 64, school: 108, experience: 37, languages: 41, listOpening: 0, listFollowing: 79, references: 98 },
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      measureClassicBody: true,
      measurePlainClassicFlow: true,
      documentEyebrow: true,
      documentNameScale: 1.06,
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 19 / 210, topMm: 0, heightMm: 297, fillSlot: "primary" },
      ],
      motifs: [],
    },
  },
  pageMotifs: {
    letter: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 19 / 210,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
      },
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 19 / 210,
        topMm: 46,
        heightMm: 72,
        fillSlot: "accent",
        opacity: 0.9,
      },
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 19 / 210,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
      },
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 19 / 210,
        topMm: 46,
        heightMm: 72,
        fillSlot: "accent",
        opacity: 0.9,
      },
    ],
  },
};
/** Horizont: native split hero and growing lower contact surface, separate from Fresh Horizon. */
export const WELLE: TemplateDefinition = {
  ...BRIEF,
  id: "welle",
  regularSameTemplateDossier: { owner: "welle" },
  appCoverFont: {
    owner: "welle",
    font: "times",
    stackedBackdrop: true,
    measureCssRoles: true, previewAnchorFlow: true,
    filledBackdropIds: ["decor-bottom-field"],
  },
  archetype: "graphic",
  typography: { font: "Georgia", bodyPt: 10.5, namePt: 24, headingPt: 12, heroPt: 30 },
  colors: { ink: "1B232C", accent: "C08457", paper: "FBF8F4" },
  interiorPaletteSource: "dossier",
  margins: { top: 24, right: 23, bottom: 31, left: 25 },
  cover: {
    margins: { top: 26, right: 24, bottom: 20, left: 22 },
    fontSource: "dossier",
    order: [
      "eyebrow",
      "ortDatum",
      "kicker",
      "beruf",
      "foto",
      "name",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    photoAlign: "right",
    photoWidthMm: 48,
    heroSpaceMm: 0,
    heroStartFields: ["kicker", "beruf", "name"],
    heroInRows: true,
    heroLeadMm: 23,
    photoAbsentLeadMm: 48,
    fieldSpaceBeforeMm: { name: 12 },
    decorationPlacement: "first-header",
    fieldColorSlots: { beilagenTitel: "secondary", beilagen: "bg" },
    fieldPaletteMode: "uniform",
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [1, 1] },
      { fields: [["kicker", "beruf"], "foto"], widths: [106, 58] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 32,
        surfaceElementId: "decor-bottom-field",
        surfaceBorderElementId: "decor-horizon-rule",
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "welle",
      label: "Horizont",
      font: "times",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, horizonBand: true },
      motifs: [],
    },
  },
  chrome: {
    footerSurfaceSlot: "primary",
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 32, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 16,
      compactContinuationMm: 14,
    },
  },

  cv: {
    ...BRIEF.cv,
    classicEntryLeading: 1,
    appClassicFlow: {
      owner: "welle",
      reviewedDefaultFirstPageLeadMm: 2 * 25.4 / 72,
      label: "Horizont", measureClassicBody: true, measurePlainClassicFlow: true, extraClassicTextWeights: [750, 760, 780], maxVerticalPortraitGapMm: 2,
      reviewedClassicEntryGapsMm: { title: 0.2, trailing: 0.25, language: 0.35, defaultPaletteOnly: true },
      font: "times",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, horizonBand: true },
      quietRubricRuleOpacity: 0.72,
      documentEyebrow: true,
      documentNameScale: 1.06,
      motifs: [],
    },
  },
  pageMotifs: {
    letter: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 282,
        heightMm: 15,
        fillSlot: "primary",
      },
      {
        shape: "path",
        path: "M 0 0 L 50 0 C 78 0 100 30 100 100 L 0 100",
        xFraction: 0,
        widthFraction: 0.62,
        topMm: 279,
        heightMm: 5,
        fillSlot: "secondary",
        opacity: 0.8,
      },
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 273,
        heightMm: 24,
        fillSlot: "primary",
      },
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 273,
        heightMm: 0.6,
        fillSlot: "secondary",
      },
    ],
  },
};
/** Quiet halo, editable large hero and source-owned compact chrome. */
export const MODERN: TemplateDefinition = {
  ...BRIEF,
  id: "modern",
  archetype: "graphic",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 15, headingPt: 12, heroPt: 36 },
  colors: { ink: "111827", accent: "F43F5E", paper: "FAFAFA" },
  interiorPaletteSource: "dossier",
  margins: { top: 24, right: 22, bottom: 22, left: 24 },
  cover: {
    ...BRIEF.cover,
    margins: { top: 20, right: 20, bottom: 20, left: 20 },
    fontSource: "dossier",
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "kicker",
      "beruf",
      "name",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    photoAlign: "center",
    photoWidthMm: 52,
    heroSpaceMm: 12,
    heroStartFields: ["kicker", "beruf", "name"],
    heroLeadMm: 18,
    photoAbsentLeadMm: 86,
    fieldSpaceBeforeMm: { name: 8 },
    heroInRows: true,
    hiddenDecorationIds: ["trenner"],
    decorationPlacement: "first-header",
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [1, 1] },
      { fields: [[], "foto"], widths: [100, 70] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["beilagenTitel", "beilagen", "anTitel", "empfaenger"],
        ],
        widths: [1, 1],
        beforeMm: 26,
      },
    ],
  },
  letter: { ...BRIEF.letter, fontSource: "dossier", keepTailTogether: true },
  chrome: {
    sourceCompactBands: { footerOpacity: 1 },
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    footerSurfaceSlot: "bg",
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 32, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      surface: "motifs",
      fillSlot: "primary",
      accentSlot: "accent",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    ...BRIEF.cv,
    reviewedNativeRubricRhythm: {
      owner: "modern",
      lead: { family: 39, school: 75, experience: 42, languages: 51, listOpening: 50, listFollowing: 81, references: 80 },
    },
  },
  pageMotifs: {
    cv: [
      {
        shape: "circle",
        xFraction: 164 / 210,
        widthFraction: 62 / 210,
        topMm: -16,
        heightMm: 62,
        fillSlot: "accent",
        opacity: 0.08,
      },
    ],
  },
};
/** Inset paper frame with a native serif hero and growing information columns. */
export const PASTELL: TemplateDefinition = {
  ...KLASSISCH,
  id: "pastell",
  regularSameTemplateDossier: { owner: "pastell" },
  appCoverFont: { owner: "pastell", font: "times", measureCssRoles: true },
  colors: { ink: "22212B", accent: "4A4E69", paper: "FBFAF8" },
  typography: { font: "Georgia", bodyPt: 10.5, namePt: 14, headingPt: 12, heroPt: 26 },
  margins: { top: 24, right: 24, bottom: 24, left: 24 },
  cover: {
    ...KLASSISCH.cover,
    margins: { top: 22, right: 24, bottom: 22, left: 24 },
    order: [...KLASSISCH.cover.order.slice(0, 7), "trenner", ...KLASSISCH.cover.order.slice(7)],
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [1, 1] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["beilagenTitel", "beilagen", "anTitel", "empfaenger"],
        ],
        widths: [1, 1],
        beforeMm: 12,
      },
    ],
    photoWidthMm: 46,
    heroLeadMm: 13,
    photoAbsentLeadMm: 70,
    fieldSpaceBeforeMm: { beruf: 12, name: 18 },
    flowingRules: { trenner: { beforeMm: 12, afterMm: 6 } },
  },
  letter: {
    ...KLASSISCH.letter,
    appSourceFlow: {
      owner: "pastell",
      label: "Rahmen",
      font: "times",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true },
      useResolvedMotifAccent: true,
      motifs: [
        {
          shape: "rect",
          xFraction: 24 / 210,
          widthFraction: 162 / 210,
          topMm: 24,
          heightMm: 249,
          stroke: { slot: "accent", widthMm: 0.265 },
          opacity: 0.46,
        },
        {
          shape: "rect",
          xFraction: 23 / 210,
          widthFraction: 164 / 210,
          topMm: 23,
          heightMm: 6,
          cornerRadiiMm: [0.5, 0.5, 0.5, 0.5],
          fillSlot: "secondary",
          opacity: 0.58,
        },
      ],
    },
  },
  cv: {
    ...KLASSISCH.cv,
    classicEntryLeading: 1,
    appClassicFlow: {
      owner: "pastell",
      label: "Rahmen", measureClassicBody: true, measurePlainClassicFlow: true, extraClassicTextWeights: [750, 760, 780], maxVerticalPortraitGapMm: 2,
      reviewedClassicEntryGapsMm: { title: 0.2, trailing: 0.25, language: 0.35, defaultPaletteOnly: true },
      font: "times",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true },
      useResolvedMotifAccent: true,
      quietPaperOverlay: true,
      quietRubricRuleOpacity: 0.72,
      documentEyebrow: true,
      documentNameScale: 1.06,
      motifs: [
        {
          shape: "rect",
          xFraction: 12 / 210,
          widthFraction: 186 / 210,
          topMm: 12,
          heightMm: 273,
          stroke: { slot: "accent", widthMm: 0.265 },
          opacity: 0.46,
        },
        {
          shape: "rect",
          xFraction: 11 / 210,
          widthFraction: 188 / 210,
          topMm: 11,
          heightMm: 6,
          cornerRadiiMm: [0.5, 0.5, 0.5, 0.5],
          fillSlot: "secondary",
          opacity: 0.58,
        },
      ],
    },
  },
  pageMotifs: {
    cover: [
      {
        shape: "rect",
        xFraction: 12 / 210,
        widthFraction: 186 / 210,
        topMm: 12,
        heightMm: 273,
        stroke: { slot: "secondary", widthMm: 0.4 },
        opacity: 0.35,
        paintLayer: 1,
      },
    ],
    letter: [
      {
        shape: "rect",
        xFraction: 12 / 210,
        widthFraction: 186 / 210,
        topMm: 12,
        heightMm: 273,
        stroke: { slot: "secondary", widthMm: 0.4 },
        opacity: 0.35,
        paintLayer: 1,
      },
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 12 / 210,
        widthFraction: 186 / 210,
        topMm: 12,
        heightMm: 273,
        stroke: { slot: "secondary", widthMm: 0.4 },
        opacity: 0.35,
        paintLayer: 1,
      },
      {
        shape: "rect",
        xFraction: 12 / 210,
        widthFraction: 186 / 210,
        topMm: 12,
        heightMm: 3,
        fillSlot: "secondary",
        opacity: 0.72,
        paintLayer: 2,
      },
    ],
  },
};
/** A growing authored yellow hero with a native dark image zone and quiet interiors. */
export const SONNE: TemplateDefinition = {
  ...BRIEF,
  id: "sonne",
  regularSameTemplateDossier: { owner: "sonne" },
  appCoverFont: {
    owner: "sonne",
    font: "sans",
    measureCssRoles: true, previewAnchorFlow: true,
    stackedBackdrop: true,
    filledBackdropIds: ["decor-top-field"],
    authoredVisibleDecorationIds: ["decor-photo-circle"],
    boundedBackdropFields: ["kicker"],
    textTransforms: { kicker: { xMm: 0, yMm: 0, widthMm: 83, onlyDefaultGeometry: true } },
    bodyBadge: true,
  },
  archetype: "graphic",
  typography: { font: "Arial", bodyPt: 10.5, namePt: 30, headingPt: 12, heroPt: 17 },
  colors: { ink: "141414", accent: "FBBF24", paper: "333333" },
  interiorPaletteSource: "dossier",
  margins: { top: 24, right: 22, bottom: 24, left: 24 },
  cover: {
    margins: { top: 16, right: 18, bottom: 20, left: 20 },
    fontSource: "dossier",
    order: [
      "eyebrow",
      "ortDatum",
      "name",
      "kicker",
      "beruf",
      "foto",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    photoAlign: "center",
    photoWidthMm: 78,
    heroSpaceMm: 4,
    heroStartFields: ["name", "kicker", "beruf"],
    heroInRows: true,
    heroLeadMm: 0,
    photoAbsentLeadMm: 0,
    fieldSpaceBeforeMm: { ortDatum: 3, name: 8, lehrbeginn: 12 },
    fieldPaletteMode: "uniform",
    fieldColorSlots: {
      kontakt: "light",
      empfaenger: "light",
      beilagen: "light",
      beilagenTitel: "primary",
    },
    hiddenDecorationIds: ["decor-photo-circle"],
    decorationPlacement: "first-header",
    rows: [
      {
        fields: [["eyebrow", "ortDatum", "name", "kicker", "beruf"], "foto"],
        widths: [84, 88],
        surfaceElementId: "decor-top-field",
        cellFillSlots: [null, "bg"],
      },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["beilagenTitel", "beilagen", "anTitel", "empfaenger"],
        ],
        widths: [1, 1],
        beforeMm: 24,
      },
    ],
  },
  letter: {
    ...BRIEF.letter,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "sonne",
      label: "Sonne",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      clampBaseBandToContentTop: true,
      useResolvedMotifAccent: true,
      baseMotifs: [
        // Same maximum and per-page content-top cap as edel-stationery.css.
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 38, fillSlot: "primary" },
      ],
      motifs: [
        { shape: "circle", xFraction: 174 / 210, widthFraction: 24 / 210, topMm: 5, heightMm: 24, fillSlot: "accent", opacity: 0.26 },
      ],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 32, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      fillSlot: "primary",
      accentSlot: "ink",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    ...BRIEF.cv,
    reviewedNativeRubricRhythm: {
      owner: "sonne",
      lead: { family: 78, school: 106, experience: 15, languages: 28, listOpening: 0, listFollowing: 77, references: 113 },
    },
    appClassicFlow: {
      owner: "sonne",
      label: "Sonne",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, solarSeal: true },
      measureClassicBody: true,
      measurePlainClassicFlow: true,
      documentEyebrow: true,
      documentNameScale: 1.06,
      motifs: [],
    },
  },
  pageMotifs: {
    letter: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 289,
        heightMm: 8,
        fillSlot: "primary",
      },
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 289,
        heightMm: 8,
        fillSlot: "primary",
      },
    ],
  },
};
const STUDIO_LETTER_MOTIFS: readonly TemplateMotif[] = [
  {
    shape: "rect",
    xFraction: 0,
    widthFraction: 20 / 210,
    topMm: 0,
    heightMm: 297,
    fillSlot: "primary",
  },
  {
    shape: "rect",
    xFraction: 0,
    widthFraction: 20 / 210,
    topMm: 20,
    heightMm: 24,
    fillSlot: "accent",
  },
];
const STUDIO_CV_MOTIFS: readonly TemplateMotif[] = [
  {
    shape: "rect",
    xFraction: 0,
    widthFraction: 20 / 210,
    topMm: 0,
    heightMm: 297,
    fillSlot: "primary",
  },
  {
    shape: "rect",
    xFraction: 20 / 210,
    widthFraction: 190 / 210,
    topMm: 24,
    heightMm: 10,
    fillSlot: "accent",
    repeat: "first",
  },
  {
    shape: "rect",
    xFraction: 20 / 210,
    widthFraction: 190 / 210,
    topMm: 0,
    heightMm: 10,
    fillSlot: "accent",
    repeat: "continuation",
  },
];
/** Legacy Studio's two editable cover lanes and quieter repeating interior column. */
export const STUDIO: TemplateDefinition = {
  ...BRIEF,
  id: "studio",
  regularSameTemplateDossier: { owner: "studio" },
  appCoverFont: {
    owner: "studio",
    font: "sans",
    measureCssRoles: true,
    stackedBackdrop: true,
    filledBackdropIds: ["decor-side-column", "decor-name-band"],
    bodyBadge: true,
    textTransforms: {
      beilagen: { xMm: 24, yMm: 0, widthMm: 56, onlyDefaultGeometry: true },
      beilagenTitel: { xMm: 24, yMm: 0, widthMm: 56, onlyDefaultGeometry: true },
      ortDatum: { xMm: 0, yMm: 0, widthMm: 49, onlyDefaultGeometry: true },
    },
  },
  archetype: "editorial",
  colors: { ink: "1F2937", accent: "F5D547", paper: "FFFFFF" },
  interiorPaletteSource: "dossier",
  margins: { top: 36, right: 22, bottom: 23, left: 36 },
  cover: {
    margins: { top: 16, right: 20, bottom: 20, left: 12 },
    fontSource: "dossier",
    order: [
      "foto",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "eyebrow",
      "kicker",
      "beruf",
      "name",
      "lehrbeginn",
      "ortDatum",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    photoAlign: "left",
    photoWidthMm: 48,
    heroSpaceMm: 0,
    heroInRows: true,
    fieldColorSlots: { kontaktTitel: "accent", kontakt: "bg", anTitel: "accent", empfaenger: "bg" },
    fieldPaletteMode: "uniform",
    fieldSpaceBeforeMm: {
      kontaktTitel: 10,
      anTitel: 14,
      kicker: 7,
      beruf: 16,
      name: 23,
      lehrbeginn: 4,
      ortDatum: 6,
      beilagenTitel: 18,
    },
    decorationPlacement: "first-header",
    rows: [
      {
        fields: [
          ["foto", "kontaktTitel", "kontakt", "anTitel", "empfaenger"],
          [],
          [
            "eyebrow",
            "kicker",
            "beruf",
            "name",
            "lehrbeginn",
            "ortDatum",
            "beilagenTitel",
            "beilagen",
          ],
        ],
        widths: [60, 12, 106],
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "studio",
      label: "Studio",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true },
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 20 / 210, topMm: 0, heightMm: 297, fillSlot: "primary" },
      ],
      motifs: [
        { shape: "rect", xFraction: 0, widthFraction: 20 / 210, topMm: 20, heightMm: 24, fillSlot: "accent" },
      ],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: { heightMm: 32, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      surface: "motifs",
      fillSlot: "primary",
      accentSlot: "accent",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    ...BRIEF.cv,
    appClassicFlow: {
      reviewedDefaultDatedWindow: { from: "practice", leadTwips: 12 },
      reviewedDefaultColumnPaint: true,
      reviewedDefaultRubricPaintOffsetPt: 1,
      reviewedDefaultRubricCasing: "caps",
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      measureDefaultEntryDateAdvance: true,
      owner: "studio",
      reviewedDefaultNameAdvancePct: 97,
      reviewedDefaultStraightRubricRuleLeadMm: 0,
      label: "Studio",
      reviewedNativeRubricBeforeTwips: { family: 0, school: 52, experience: 67, languages: 87, listOpening: 23, listFollowing: 69, references: 70 },
      reviewedRubricLeadMm: { first: -0.9, following: 0, portraitGapCap: 2, defaultPaletteOnly: true, includePlainHeadings: true },
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true, emptyNativeFooterAtPageEdge: true },
      measureClassicBody: true,
      documentEyebrow: true,
      documentNameScale: 1.06,
      classicTextLineHeight: 1.02,
      dateContentGapMm: 1.8,
      singleReferenceFlow: true,
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 72 / 210, topMm: 0, heightMm: 297, fillSlot: "primary" },
      ],
      motifs: [],
    },
  },
  pageMotifs: {
    cover: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 72 / 210,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
        repeat: "continuation",
      },
    ],
    letter: STUDIO_LETTER_MOTIFS,
    cv: STUDIO_CV_MOTIFS,
  },
};
const EDEL_DARK_INTERIOR_FRAME: readonly TemplateMotif[] = [
  {
    shape: "rect",
    xFraction: 9 / 210,
    widthFraction: 192 / 210,
    topMm: 9,
    heightMm: 279,
    stroke: { fixedColor: "C7A35A", widthMm: 0.182 },
    opacity: 0.24,
  },
  {
    shape: "rect",
    xFraction: 12 / 210,
    widthFraction: 186 / 210,
    topMm: 12,
    heightMm: 273,
    stroke: { slot: "accent", widthMm: 0.265 },
    opacity: 0.46,
  },
];
/** Edel's established geometry with an independently authored dark sheet palette. */
export const EDEL_DARK: TemplateDefinition = {
  ...EDEL,
  id: "edelDark",
  regularSameTemplateDossier: { owner: "edelDark" },
  appCoverFont: { owner: "edelDark", font: "times" },
  letter: {
    ...EDEL.letter,
    appSourceFlow: {
      owner: "edelDark",
      label: "Edel Dark",
      font: "times",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true },
      // The outside line is fixed gold in the Web sheet; only the inner one
      // follows the editable accent and motif visibility.
      baseMotifs: EDEL_DARK_INTERIOR_FRAME.slice(0, 1),
      motifs: EDEL_DARK_INTERIOR_FRAME.slice(1),
    },
  },
  cv: {
    ...EDEL.cv,
    classicEntryLeading: undefined,
    appClassicFlow: {
      reviewedDefaultDatedWindow: { from: "dated", leadTwips: 56 },
      measureDefaultEntryDateAdvance: true,
      reviewBoundedTitleAdvance: true,
      owner: "edelDark",
      reviewedDefaultNameAdvancePct: 112,
      label: "Edel Dark",
      measureDefaultEntryAdvance: true, reviewedEntryAdvanceMaxPct: 129,
      reviewedNativeRubricBeforeTwips: { family: 0, school: 64, experience: 98, languages: 138, listOpening: 35, listFollowing: 153, references: 154 },
      reviewedDefaultEntryLeading: 1.1,
      font: "times",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true },
      quietPaperOverlay: true,
      quietRubricRuleOpacity: 0.72,
      documentEyebrow: true,
      documentNameScale: 1.06,
      baseMotifs: EDEL_DARK_INTERIOR_FRAME.slice(0, 1),
      motifs: EDEL_DARK_INTERIOR_FRAME.slice(1),
    },
  },
  archetype: "dark",
  colors: { ink: "F3EEE5", accent: "C7A35A", paper: "171716" },
};
const EDGE_PAGE_MOTIFS: readonly TemplateMotif[] = [
  {
    shape: "rect",
    xFraction: 0,
    widthFraction: 7 / 210,
    topMm: 0,
    heightMm: 297,
    fillSlot: "primary",
  },
  {
    shape: "rect",
    xFraction: 7 / 210,
    widthFraction: 1.2 / 210,
    topMm: 0,
    heightMm: 29,
    fillSlot: "accent",
    opacity: 0.9,
  },
  {
    shape: "rect",
    xFraction: 7 / 210,
    // Native contact/body text starts at 32 mm; leave a clear gutter before it.
    widthFraction: 24 / 210,
    topMm: 27.8,
    heightMm: 1.2,
    fillSlot: "secondary",
    cornerRadiiMm: [0, 0.6, 0.6, 0],
  },
];
/** Swiss editorial cover, editable hero and a connected rail/corner stationery signature. */
export const EDGE: TemplateDefinition = {
  ...MONO_LUXE,
  id: "edge",
  regularSameTemplateDossier: { owner: "edge" },
  appCoverFont: {
    owner: "edge",
    font: "sans",
    inlineTitle: true,
    inlineTitleMaxLines: 2,
    measureCssRoles: true, previewAnchorFlow: true,
    bodyBadge: true,
    solidTextBackdropMotif: 0,
    containedText: {
      eyebrow: { leftMm: 5, topMm: 0, rightMm: 210, bottomMm: 24 },
      ortDatum: { leftMm: 5, topMm: 0, rightMm: 210, bottomMm: 24 },
    },
  },
  typography: { font: "Arial", bodyPt: 10.5, namePt: 26, headingPt: 12, heroPt: 26 },
  colors: { ink: "18202A", accent: "2F7DE1", paper: "F7F7F4" },
  interiorPaletteSource: "dossier",
  margins: { top: 24, right: 23, bottom: 22, left: 32 },
  cover: {
    ...MONO_LUXE.cover,
    fontSource: "dossier",
    margins: { top: 10, right: 16, bottom: 20, left: 16 },
    photoWidthMm: 38,
    heroLeadMm: 25,
    photoAbsentLeadMm: 72,
    fieldColorSlots: { eyebrow: "bg", ortDatum: "bg" },
    fieldSpaceBeforeMm: { name: 35 },
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [1, 1] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 58,
      },
    ],
    motifs: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 24,
        fillSlot: "primary",
      },
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 5 / 210,
        topMm: 0,
        heightMm: 24,
        fillSlot: "secondary",
      },
      {
        shape: "path",
        path: "M 0 0 L 100 0 L 100 100 L 88 100 L 88 14 L 0 14",
        xFraction: 118 / 210,
        widthFraction: 92 / 210,
        topMm: 24,
        heightMm: 72,
        fillSlot: "secondary",
        endSlot: "accent",
        angleDeg: 135,
      },
    ],
  },
  letter: {
    ...BRIEF.letter,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "edge",
      label: "Edge",
      chrome: { footerOpacity: 0, useResolvedPaletteDefaults: true, geometryOnly: true },
      useResolvedMotifAccent: true,
      // The left rail is structural; only blue accents use the editor's motif opacity.
      baseMotifs: [EDGE_PAGE_MOTIFS[0]],
      motifs: [
        { shape: "rect", xFraction: 7 / 210, widthFraction: 1.2 / 210,
          topMm: 0, heightMm: 29, fillSlot: "secondary" },
        { shape: "rect", xFraction: 7 / 210, widthFraction: 36 / 210,
          topMm: 27.8, heightMm: 1.2, fillSlot: "accent", cornerRadiiMm: [0, 0.6, 0.6, 0] },
      ],
    },
  },
  cv: {
    ...MONO_LUXE.cv,
    appClassicFlow: {
      reviewedDefaultNameLeadTwips: -67,
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      measureDefaultEntryDateAdvance: true,
      reviewBoundedTitleAdvance: true,
      owner: "edge",
      label: "Edge",
      reviewedRubricLeadMm: { first: -2.8, following: 0.4, portraitGapCap: 2, defaultPaletteOnly: true },
      chrome: {
        footerOpacity: 0, useResolvedPaletteDefaults: true, geometryOnly: true,
        motifsBelowBands: true, edgeCvRail: true, emptyNativeFooterAtPageEdge: true,
      },
      measureClassicBody: true, measurePlainClassicFlow: true,
      measureRubricPaint: true,
      measuredTitleOnPaper: true,
      singleReferenceFlow: true,
      useResolvedMotifAccent: true,
      motifs: [
        { ...EDGE_PAGE_MOTIFS[0], opacity: 0.96 },
        { ...EDGE_PAGE_MOTIFS[1], heightMm: 27.8, opacity: 0.864 },
        { ...EDGE_PAGE_MOTIFS[2], widthFraction: 36 / 210, opacity: 0.96 },
        { shape: "rect", xFraction: 9.74 / 210, widthFraction: 190.52 / 210,
          topMm: 9.74, heightMm: 277.52, stroke: { slot: "accent", widthMm: 0.265 }, opacity: 0.4416 },
      ],
    },
  },
  chrome: {
    ...MONO_LUXE.chrome,
    defaultContact: { heightMm: 32, gapMm: 4 },
    band: {
      surfaceSource: "descriptor",
      surface: "motifs",
      fillSlot: "primary",
      accentSlot: "secondary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  pageMotifs: { letter: EDGE_PAGE_MOTIFS, cv: EDGE_PAGE_MOTIFS },
};
const GALLERY_COVER_MOTIFS: readonly TemplateMotif[] = [
  {
    shape: "rect",
    repeat: "first",
    paintLayer: 1,
    xFraction: 138 / 210,
    widthFraction: 72 / 210,
    topMm: 0,
    heightMm: 158,
    fillSlot: "primary",
    cornerRadiiMm: [0, 0, 0, 24],
  },
  {
    shape: "rect",
    paintLayer: 2,
    repeat: "first",
    xFraction: 0,
    widthFraction: 1,
    topMm: 232,
    heightMm: 65,
    fillSlot: "secondary",
    opacity: 0.82,
    cornerRadiiMm: [18, 0, 0, 0],
  },
];
/** Portrait tower and grounded callout, using native editable rows and shared CV flow. */
export const GALLERY: TemplateDefinition = {
  ...EDGE,
  id: "gallery",
  regularSameTemplateDossier: { owner: "gallery" },
  appCoverFont: {
    owner: "gallery", font: "sans", inlineTitle: true, inlineTitleMaxLines: 2,
    measureCssRoles: true, previewAnchorFlow: true, bodyBadge: true, photoPlaceholderFillSlot: "bg",
    photoTransform: { xMm: 62, yMm: -39, scale: 0.78 },
    textTransforms: {
      eyebrow: { xMm: 124, yMm: 8, widthMm: 54 },
      ortDatum: { xMm: 22, yMm: 82, widthMm: 58 },
      name: { xMm: -2, yMm: -72, widthMm: 102 },
      beruf: { xMm: -2, yMm: -72, widthMm: 102 },
      lehrbeginn: { xMm: -2, yMm: -72, widthMm: 102 },
      kontaktTitel: { xMm: 0, yMm: -1 }, kontakt: { xMm: 0, yMm: -1 },
      anTitel: { xMm: 0, yMm: -1 }, empfaenger: { xMm: 0, yMm: -1 },
    },
    tonedTextBackdrop: {
      fields: ["ortDatum"], xMm: 138, endXMm: 208, endYMm: 126,
      slot: "primary", behindSlot: "primary", opacity: 1, whiteTint: 0,
    },
    readingBackdrop: {
      fields: ["kontakt", "empfaenger", "beilagen"], slot: "secondary", opacity: 0.82,
      bounds: { leftMm: 10, topMm: 250, rightMm: 202, bottomMm: 295 },
    },
    structuralMotifs: GALLERY_COVER_MOTIFS,
  },
  colors: { ink: "2B2429", accent: "A97D6D", paper: "FBF7F2" },
  pagePaintOrder: "layer",
  margins: { top: 28, right: 36, bottom: 27, left: 20 },
  cover: {
    fontSource: "dossier",
    margins: { top: 22, right: 12, bottom: 20, left: 24 },
    order: [
      "eyebrow",
      "name",
      "beruf",
      "lehrbeginn",
      "foto",
      "ortDatum",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    photoAlign: "right",
    photoWidthMm: 60,
    heroSpaceMm: 0,
    heroInRows: true,
    fieldAlignments: { ortDatum: "right", name: "left", beruf: "left", lehrbeginn: "left" },
    fieldColorSlots: { ortDatum: "bg", eyebrow: "bg" },
    fieldPaletteMode: "uniform",
    fieldSpaceBeforeMm: { ortDatum: 8, name: 35 },
    decorationPlacement: "first-header",
    rows: [
      { fields: [[], "eyebrow"], widths: [114, 60] },
      {
        fields: [
          ["name", "beruf", "lehrbeginn"],
          ["foto", "ortDatum"],
        ],
        widths: [114, 60],
        beforeMm: 15,
      },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 84,
        fillSlot: "secondary",
      },
    ],
  },
  letter: {
    ...EDGE.letter,
    appSourceFlow: {
      owner: "gallery", label: "Gallery",
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true, transparentDefaultChrome: true },
      baseMotifs: [
        { shape: "rect", paintLayer: 1, xFraction: 201 / 210, widthFraction: 9 / 210,
          topMm: 0, heightMm: 297, fillSlot: "primary" },
      ],
      motifs: [
        // The named letter motif is positioned inside a wrapper at 5 / 18 mm.
        // Its bottom-aligned 10-mm strip actually prints at y42–52, not at the foot.
        { shape: "rect", paintLayer: 2, xFraction: 5 / 210, widthFraction: 205 / 210,
          topMm: 42, heightMm: 10, fillSlot: "secondary", opacity: 0.68, cornerRadiiMm: [8, 0, 0, 0] },
      ],
    },
  },
  chrome: { ...EDGE.chrome, footerSurfaceSlot: "secondary" },
  cv: {
    sectionSpaceMm: 3.6, headingRule: true, sidebarFraction: 0.3,
    appClassicFlow: {
      reviewedDefaultPhotoOffsetMm: 0.8,
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      measureDefaultEntryDateAdvance: true,
      reviewBoundedTitleAdvance: true,
      reviewedDefaultFirstPageLeadMm: -2 * 25.4 / 72,
      reviewedExperienceLeadMm: 1.75 * 25.4 / 72,
      owner: "gallery", label: "Gallery",
      measureClassicEntriesOnly: true,
      reviewedRubricLeadMm: { first: -2.8, following: 0.63, portraitGapCap: 2, defaultPaletteOnly: true },
      chrome: { footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true, transparentDefaultChrome: true },
      measureClassicBody: true, measuredTitleOnPaper: true, measureRubricPaint: true,
      singleReferenceFlow: true, compositeMotifs: true,
      motifs: [
        { shape: "rect", paintLayer: 1, xFraction: 184 / 210, widthFraction: 26 / 210,
          topMm: 0, heightMm: 297, fillSlot: "primary", opacity: 0.96 },
        { shape: "rect", paintLayer: 2, xFraction: 0, widthFraction: 1,
          topMm: 279, heightMm: 18, fillSlot: "secondary", opacity: 0.6912, cornerRadiiMm: [12, 0, 0, 0] },
      ],
    },
  },
  pageMotifs: {
    cover: GALLERY_COVER_MOTIFS,
    letter: [
      {
        shape: "rect",
        paintLayer: 1,
        xFraction: 201 / 210,
        widthFraction: 9 / 210,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
      },
      {
        shape: "rect",
        paintLayer: 2,
        xFraction: 0,
        widthFraction: 1,
        topMm: 287,
        heightMm: 10,
        fillSlot: "secondary",
        opacity: 0.68,
        cornerRadiiMm: [8, 0, 0, 0],
      },
    ],
    cv: [
      {
        shape: "rect",
        paintLayer: 1,
        xFraction: 184 / 210,
        widthFraction: 26 / 210,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
      },
      {
        shape: "rect",
        paintLayer: 2,
        xFraction: 0,
        widthFraction: 1,
        topMm: 279,
        heightMm: 18,
        fillSlot: "secondary",
        opacity: 0.72,
        cornerRadiiMm: [12, 0, 0, 0],
      },
    ],
  },
};
/** Authored column becomes an editable, growing native contact cell; shared CV flow is unchanged. */
export const KOLUMNE: TemplateDefinition = {
  id: "terracotta",
  regularSameTemplateDossier: { owner: "terracotta" },
  appCoverFont: {
    owner: "terracotta",
    font: "sans",
    measureCssRoles: true, previewAnchorFlow: true,
    stackedBackdrop: true,
    filledBackdropIds: ["decor-side-column"],
  },
  archetype: "editorial",
  typography: {
    font: "Arial",
    bodyPt: 10.5,
    namePt: 24,
    headingPt: 12,
    heroPt: 32,
  },
  colors: {
    ink: "2B211C",
    accent: "8C3F28",
    paper: "FDFAF6",
  },
  margins: {
    top: 24,
    right: 22,
    bottom: 22,
    left: 34,
  },
  cover: {
    margins: {
      top: 24,
      right: 20,
      bottom: 20,
      left: 14,
    },
    fontSource: "dossier",
    order: [
      "foto",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "ortDatum",
      "eyebrow",
      "kicker",
      "beruf",
      "name",
      "lehrbeginn",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    photoAlign: "left",
    photoWidthMm: 34,
    heroSpaceMm: 0,
    heroInRows: true,
    fieldColorSlots: {
      kontaktTitel: "secondary",
      kontakt: "bg",
      anTitel: "secondary",
      empfaenger: "bg",
      ortDatum: "bg",
    },
    fieldPaletteMode: "uniform",
    fieldSpaceBeforeMm: {
      kontaktTitel: 12,
      anTitel: 14,
      ortDatum: 18,
      kicker: 0,
      beruf: 76,
      name: 46,
      beilagenTitel: 12,
    },
    decorationPlacement: "first-header",
    rows: [
      {
        fields: [
          ["foto", "kontaktTitel", "kontakt", "anTitel", "empfaenger", "ortDatum"],
          [],
          ["eyebrow", "kicker", "beruf", "name", "lehrbeginn", "beilagenTitel", "beilagen"],
        ],
        widths: [70, 12, 94],
        cellSurfaceElementIds: ["decor-side-column", null, null],
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "terracotta",
      label: "Kolumne",
      chrome: { footerOpacity: 0, useResolvedPaletteDefaults: true, geometryOnly: true },
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 17 / 210, topMm: 0, heightMm: 297, fillSlot: "primary" },
      ],
      motifs: [],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: {
      heightMm: 32,
      gapMm: 4,
    },
    band: {
      surfaceSource: "descriptor",
      surface: "motifs",
      fillSlot: "primary",
      accentSlot: "accent",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    sectionSpaceMm: 3.6,
    headingRule: false,
    sidebarFraction: 0.3,
    appClassicFlow: {
      reviewedDefaultColumnPaint: true,
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      measureDefaultEntryDateAdvance: true,
      owner: "terracotta",
      reviewedDefaultStraightRubricRuleLeadMm: 0,
      label: "Kolumne",
      measureDefaultStraightRubricInk: true,
      reviewedFamilyAndLanguageFlow: { familyAfterMm: 1.36, languageLevelInsetMm: 1.79 },
      reviewedDefaultRubricLeadTwips: { family: 206, school: 111, experience: 13, languages: 39, listOpening: 31, listFollowing: 91, references: 92 },
      reviewedRubricLeadMm: { first: 1.45, following: -0.51, defaultPaletteOnly: true, includePlainHeadings: true },
      chrome: { footerOpacity: 0, useResolvedPaletteDefaults: true, geometryOnly: true },
      measureClassicBody: true,
      documentEyebrow: true,
      documentNameScale: 1.06,
      classicTextLineHeight: 1.02,
      dateContentGapMm: 1.8,
      singleReferenceFlow: true,
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 70 / 210, topMm: 0, heightMm: 297, fillSlot: "primary" },
      ],
      motifs: [
        { shape: "rect", xFraction: 6 / 210, widthFraction: 0.265 / 210, topMm: 20, heightMm: 38, fillSlot: "secondary", opacity: 0.75 },
      ],
    },
  },
  artwork: [],
  interiorPaletteSource: "dossier",
  pageMotifs: {
    cover: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 0.3333333333333333,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
        repeat: "continuation",
      },
      {
        shape: "rect",
        xFraction: 0.3142857142857143,
        widthFraction: 0.005714285714285714,
        topMm: 0,
        heightMm: 297,
        fillSlot: "secondary",
        opacity: 0.9,
        repeat: "continuation",
      },
    ],
    letter: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 0.08095238095238096,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
      },
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 0.08095238095238096,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
      },
    ],
  },
};
// Citrus: one connected gradient contour exposes native paper; editable solid rows grow independently.
export const CITRUS: TemplateDefinition = {
  id: "citrus",
  regularSameTemplateDossier: { owner: "citrus" },
  appCoverFont: {
    owner: "citrus",
    font: "sans",
    measureCssRoles: true, previewAnchorFlow: true,
    bodyBadge: true,
    gradientTextBackdrop: { decorationIds: [], paperCardMotif: 1 },
    containedText: {
      eyebrow: { leftMm: 0, topMm: 0, rightMm: 210, bottomMm: 49 },
      ortDatum: { leftMm: 0, topMm: 0, rightMm: 210, bottomMm: 49 },
    },
    structuralMotifs: [
      { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 297,
        fillSlot: "primary", endSlot: "secondary", angleDeg: 155, repeat: "first", paintLayer: 1 },
      { shape: "rect", xFraction: 14 / 210, widthFraction: 182 / 210, topMm: 50, heightMm: 233,
        fillSlot: "bg", cornerRadiiMm: [10, 10, 10, 10], repeat: "first", paintLayer: 2 },
    ],
  },

  archetype: "graphic",
  typography: {
    font: "Arial",
    bodyPt: 10.5,
    namePt: 24,
    headingPt: 12,
    heroPt: 28,
  },
  colors: {
    ink: "3F1D2B",
    accent: "FB7185",
    paper: "FFFDF9",
  },
  margins: {
    top: 27,
    right: 28,
    bottom: 26,
    left: 28,
  },
  interiorPaletteSource: "dossier",
  pagePaintOrder: "layer",
  artwork: [],
  cover: {
    margins: {
      top: 20,
      right: 14,
      bottom: 20,
      left: 14,
    },
    fontSource: "dossier",
    order: [
      "eyebrow",
      "ortDatum",
      "foto",
      "kicker",
      "beruf",
      "name",
      "lehrbeginn",
      "beilagenTitel",
      "beilagen",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
    ],
    align: "center",
    photoAlign: "center",
    photoWidthMm: 56,
    heroSpaceMm: 0,
    heroInRows: true,
    decorationPlacement: "first-header",
    rows: [
      {
        fields: ["eyebrow", "ortDatum"],
        widths: [1, 1],
      },
      {
        fields: [["foto", "kicker", "beruf", "name", "lehrbeginn", "beilagenTitel", "beilagen"]],
        widths: [1],
        cellFillSlots: ["bg"],
        beforeMm: 22,
      },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger"],
        ],
        widths: [1, 1],
        cellFillSlots: ["bg", "bg"],
        beforeMm: 12,
      },
    ],
    motifs: [
      {
        shape: "path",
        xFraction: 0.0,
        widthFraction: 1.0,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
        gradientStops: [
          {
            slot: "primary",
            offsetPct: 0,
          },
          {
            slot: "secondary",
            offsetPct: 100,
          },
        ],
        angleDeg: 155,
        paintLayer: 1,
        repeat: "first",
        path: "M0 0 L100 0 L100 100 L0 100 L0 0 L11.428571 16.835017 C8.798644 16.835017 6.6666667 18.342476 6.6666667 20.20202 L6.6666667 91.919192 C6.6666667 93.778737 8.798644 95.286195 11.428571 95.286195 L88.571429 95.286195 C91.201356 95.286195 93.333333 93.778737 93.333333 91.919192 L93.333333 20.20202 C93.333333 18.342476 91.201356 16.835017 88.571429 16.835017 L11.428571 16.835017 L0 0",
      },
    ],
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "citrus",
      label: "Citrus",
      paperCardColorSlot: "bg",
      chrome: {
        footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true, citrusChrome: true,
      },
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 297,
          fillSlot: "primary", endSlot: "secondary", angleDeg: 160, paintLayer: 1 },
        { shape: "rect", xFraction: 12 / 210, widthFraction: 186 / 210, topMm: 12, heightMm: 273,
          fillSlot: "sheet", cornerRadiiMm: [8, 8, 8, 8], paintLayer: 3 },
      ],
      motifGroupColorSlots: ["primary", "secondary"],
      motifs: [],
    },
  },
  chrome: {
    headerDistanceMm: 12,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: {
      heightMm: 32,
      gapMm: 4,
    },
    band: {
      surfaceSource: "descriptor",
      surface: "motifs",
      fillSlot: "primary",
      accentSlot: "primary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    appClassicFlow: {
      reviewedRubricOpticalMargins: { family: { before: 40 }, experience: { after: -26 }, languages: { after: -14 } },
      owner: "citrus",
      reviewBoundedTitleAdvance: true,
      label: "Citrus", measureDefaultDatedEntryGaps: true,
      measureDefaultEntryAdvance: true, reviewedEntryAdvanceMaxPct: 129,
      reviewedClassicEntryGapsMm: { title: 0.5, trailing: 0.6, language: 0.368, list: 0.329, defaultPaletteOnly: true },
      reviewedRubricLeadMm: { first: 5.35, following: -1.65, defaultPaletteOnly: true },
      chrome: {
        footerOpacity: 1, useResolvedPaletteDefaults: true, motifsBelowBands: true,
        citrusChrome: true, emptyNativeFooterAtPageEdge: true,
      },
      measureClassicBody: true,
      measureRubricPaint: true,
      softSolidRubric: true,
      singleReferenceFlow: true,
      motifGroupColorSlots: ["primary", "secondary"],
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 297,
          fillSlot: "primary", endSlot: "secondary", angleDeg: 160, paintLayer: 1 },
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 46, heightMm: 251,
          fillColor: "FFFDF9", cornerRadiiMm: [16, 0, 0, 0], paintLayer: 3, repeat: "first" },
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 10, heightMm: 277,
          fillSlot: "sheet", paintLayer: 3, repeat: "continuation" },
      ],
      motifs: [
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 46, heightMm: 251,
          fillColor: "FB7185", cornerRadiiMm: [16, 0, 0, 0], paintLayer: 4, repeat: "first", opacity: 0.16,
          radialFade: { innerPct: 0, outerPct: 100, placement: { xMm: 197.4, yMm: 20.08, radiusMm: 31 } } },
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 46, heightMm: 251,
          fillColor: "FBBF24", cornerRadiiMm: [16, 0, 0, 0], paintLayer: 4, repeat: "first", opacity: 0.13,
          radialFade: { innerPct: 0, outerPct: 100, placement: { xMm: 18.9, yMm: 245.98, radiusMm: 38 } } },
      ],
    },
    sectionSpaceMm: 3.6,
    headingRule: false,
    sidebarFraction: 0.3,
    headingBadge: true,
  },
  pageMotifs: {
    letter: [
      {
        shape: "path",
        xFraction: 0.0,
        widthFraction: 1.0,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
        gradientStops: [
          {
            slot: "primary",
            offsetPct: 0,
          },
          {
            slot: "secondary",
            offsetPct: 100,
          },
        ],
        angleDeg: 155,
        paintLayer: 1,
        path: "M0 0 L100 0 L100 100 L0 100 L0 0 L9.5238095 4.040404 C7.4198676 4.040404 5.7142857 5.246371 5.7142857 6.7340067 L5.7142857 93.265993 C5.7142857 94.753629 7.4198676 95.959596 9.5238095 95.959596 L90.47619 95.959596 C92.580132 95.959596 94.285714 94.753629 94.285714 93.265993 L94.285714 6.7340067 C94.285714 5.246371 92.580132 4.040404 90.47619 4.040404 L9.5238095 4.040404 L0 0",
      },
    ],
    cv: [
      {
        shape: "path",
        xFraction: 0.0,
        widthFraction: 1.0,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
        gradientStops: [
          {
            slot: "primary",
            offsetPct: 0,
          },
          {
            slot: "secondary",
            offsetPct: 100,
          },
        ],
        angleDeg: 155,
        paintLayer: 1,
        path: "M0 0 L100 0 L100 15.48821549 L7.619047619 15.48821549 C3.411163811 15.48821549 0 17.75708956 0 20.87542088",
        repeat: "first",
      },
      {
        shape: "path",
        xFraction: 0.0,
        widthFraction: 1.0,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
        gradientStops: [
          {
            slot: "primary",
            offsetPct: 0,
          },
          {
            slot: "secondary",
            offsetPct: 100,
          },
        ],
        angleDeg: 155,
        paintLayer: 1,
        path: "M0 0 L100 0 L100 100 L0 100 L0 0 L9.5238095 4.040404 C7.4198676 4.040404 5.7142857 5.246371 5.7142857 6.7340067 L5.7142857 93.265993 C5.7142857 94.753629 7.4198676 95.959596 9.5238095 95.959596 L90.47619 95.959596 C92.580132 95.959596 94.285714 94.753629 94.285714 93.265993 L94.285714 6.7340067 C94.285714 5.246371 92.580132 4.040404 90.47619 4.040404 L9.5238095 4.040404 L0 0",
        repeat: "continuation",
      },
    ],
  },
};
// Source fixed page geometry; semantic fields use shared editable cover/CV flow.
const SOFT_CARD: TemplateMotif = {
  shape: "rect",
  xFraction: 12 / 210,
  widthFraction: 186 / 210,
  topMm: 12,
  heightMm: 273,
  fillSlot: "sheet",
  cornerRadiiMm: [6, 6, 6, 6],
  paintLayer: 3,
};
const NEON_SURROUND: readonly TemplateMotif[] = [
  { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 297, fillSlot: "bg", paintLayer: 1 },
  ...[...NEON_SHEET_SPOTS].reverse().map((spot, index): TemplateMotif => {
    const x = 210 * spot.x;
    const y = 297 * spot.y;
    const radius = Math.hypot(Math.max(x, 210 - x), Math.max(y, 297 - y)) * NEON_SHEET_FADE;
    return {
      shape: "circle",
      xFraction: (x - radius) / 210,
      widthFraction: (2 * radius) / 210,
      topMm: y - radius,
      heightMm: 2 * radius,
      fillSlot: index === 0 ? "secondary" : "primary",
      radialFade: { innerPct: 0, outerPct: 100 },
      paintLayer: index + 2,
    };
  }),
];
const NEON_LETTER_SURROUND: readonly TemplateMotif[] = [
  ...NEON_SURROUND,
  { ...SOFT_CARD, paintLayer: 4 },
];
const NEON_CLASSIC_CV_SURFACE: readonly TemplateMotif[] = [
  ...NEON_SURROUND,
  { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 56, heightMm: 241, fillSlot: "sheet", paintLayer: 4, repeat: "first" },
  { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 10, heightMm: 277, fillSlot: "sheet", paintLayer: 4, repeat: "continuation" },
];
export const NEON: TemplateDefinition = {
  ...CITRUS,
  id: "neon",
  regularSameTemplateDossier: { owner: "neon" },
  appCoverFont: {
    owner: "neon",
    font: "sans",
    measureCssRoles: true, previewAnchorFlow: true,
    bodyBadge: true,
    textTransforms: {
      eyebrow: { xMm: 0, yMm: 0, widthMm: 77, onlyDefaultGeometry: true },
      // The painted badge's intrinsic width sits clear of the right bloom.
      // Retain that left rail instead of attributing the empty box to it.
      lehrbeginn: { xMm: 0, yMm: 0, widthMm: 96, onlyDefaultGeometry: true },
    },
  },
  archetype: "dark",
  pagePaintComposition: "single-asset",
  colors: { ink: "F8FAFC", accent: "E11D8F", paper: "0D0B2B" },
  cover: {
    ...CITRUS.cover,
    hiddenDecorationIds: ["trenner"],
    decorationPlacement: "first-header",
    nativePhotoPlaceholder: "editable-initials",
    align: "left",
    photoAlign: "right",
    margins: { top: 24, left: 22, right: 22, bottom: 22 },
    order: [
      "eyebrow",
      "ortDatum",
      "name",
      "kicker",
      "beruf",
      "lehrbeginn",
      "foto",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [1, 1] },
      {
        fields: [["name", "kicker", "beruf", "lehrbeginn"], "foto"],
        widths: [110, 56],
        beforeMm: 36,
      },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 10,
      },
    ],
    motifs: [],
  },
  letter: {
    ...CITRUS.letter,
    appSourceFlow: {
      owner: "neon",
      label: "Neon",
      chrome: {
        footerOpacity: 1,
        useResolvedPaletteDefaults: true,
        motifsBelowBands: true,
        neonGlowMasthead: true,
      },
      baseMotifs: NEON_LETTER_SURROUND,
      motifGroupColorSlots: ["bg", "primary", "secondary"],
      motifs: [],
    },
  },
  cv: {
    ...CITRUS.cv,
    appClassicFlow: {
      reviewedDefaultPortraitContact: true,
      reviewedOpeningBodyLeadMm: 3 * 25.4 / 72,
      owner: "neon",
      label: "Neon", measurePlainClassicFlow: true, extraClassicTextWeights: [750, 760, 780], maxVerticalPortraitGapMm: 2,
      reviewedDefaultRubricPaintOffsetPt: 1,
      reviewedClassicEntryGapsMm: { title: 0.5, trailing: 0.6, language: 0.232, defaultPaletteOnly: true },
      chrome: {
        footerOpacity: 1,
        useResolvedPaletteDefaults: true,
        motifsBelowBands: true,
        neonGlowMasthead: true,
        emptyNativeFooterAtPageEdge: true,
      },
      measureClassicBody: true,
      measureClassicHeaderGap: true,
      measureRubricPaint: true,
      motifGroupColorSlots: ["bg", "primary", "secondary"],
      singleReferenceFlow: true,
      baseMotifs: NEON_CLASSIC_CV_SURFACE,
      motifs: [],
    },
  },
  pageMotifs: {
    letter: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 297,
        fillSlot: "bg",
        paintLayer: 1,
      },
      {
        shape: "circle",
        xFraction: -0.2,
        widthFraction: 0.75,
        topMm: -45,
        heightMm: 150,
        fillSlot: "primary",
        radialFade: { innerPct: 0, outerPct: 100 },
        paintLayer: 2,
      },
      {
        shape: "circle",
        xFraction: 0.55,
        widthFraction: 0.75,
        topMm: 165,
        heightMm: 150,
        fillSlot: "secondary",
        radialFade: { innerPct: 0, outerPct: 100 },
        paintLayer: 2,
      },
      SOFT_CARD,
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 297,
        fillSlot: "bg",
        paintLayer: 1,
      },
      {
        shape: "circle",
        xFraction: -0.2,
        widthFraction: 0.75,
        topMm: -45,
        heightMm: 150,
        fillSlot: "primary",
        radialFade: { innerPct: 0, outerPct: 100 },
        paintLayer: 2,
      },
      {
        shape: "circle",
        xFraction: 0.55,
        widthFraction: 0.75,
        topMm: 165,
        heightMm: 150,
        fillSlot: "secondary",
        radialFade: { innerPct: 0, outerPct: 100 },
        paintLayer: 2,
      },
      SOFT_CARD,
    ],
  },
};
const VERLAUF_CARD: readonly TemplateMotif[] = [
  {
    shape: "rect",
    xFraction: 0,
    widthFraction: 1,
    topMm: 0,
    heightMm: 297,
    fillSlot: "primary",
    endSlot: "secondary",
    angleDeg: 145,
    paintLayer: 1,
  },
  SOFT_CARD,
];
export const VERLAUF: TemplateDefinition = {
  ...CITRUS,
  id: "verlauf",
  regularSameTemplateDossier: { owner: "verlauf" },
  appCoverFont: {
    owner: "verlauf",
    font: "sans",
    measureCssRoles: true, previewAnchorFlow: true,
    bodyBadge: true,
    authoredVisibleDecorationIds: ["decor-soft-circle-left", "decor-soft-circle-right"],
    gradientTextBackdrop: { decorationIds: ["decor-soft-circle-left", "decor-soft-circle-right"] },
    structuralMotifs: [{
      shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 297,
      fillSlot: "primary", endSlot: "secondary", angleDeg: 160, repeat: "first", paintLayer: 1,
    }],
  },
  pagePaintComposition: "single-asset",
  colors: { ink: "FFFFFF", accent: "7F5AF0", paper: "FFFFFF" },
  cover: {
    ...CITRUS.cover,
    nativePhotoPlaceholder: "editable-initials",
    margins: { top: 20, left: 22, right: 22, bottom: 20 },
    rows: [
      { fields: ["eyebrow", "ortDatum"], widths: [1, 1] },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 12,
      },
    ],
    motifs: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 160,
        paintLayer: 1,
        repeat: "first",
      },
    ],
  },
  letter: {
    ...CITRUS.letter,
    appSourceFlow: {
      owner: "verlauf",
      label: "Verlauf",
      chrome: {
        footerOpacity: 1,
        useResolvedPaletteDefaults: true,
        motifsBelowBands: true,
      },
      baseMotifs: VERLAUF_CARD,
      motifGroupColorSlots: ["primary", "secondary"],
      motifs: [],
    },
  },
  cv: {
    ...CITRUS.cv,
    headingBadge: undefined,
    appClassicFlow: {
      reviewedDefaultPortraitContact: true,
      reviewedOpeningBodyLeadMm: 3 * 25.4 / 72,
      owner: "verlauf",
      reviewedDefaultLanguageAndValue: { languageLeadTwips: 52, valueIndentTwips: 38 },
      label: "Verlauf", measurePlainClassicFlow: true, extraClassicTextWeights: [750, 760, 780], maxVerticalPortraitGapMm: 2,
      reviewedClassicEntryGapsMm: { title: 0.5, trailing: 0.6, language: 0.232, defaultPaletteOnly: true },
      chrome: {
        footerOpacity: 1,
        useResolvedPaletteDefaults: true,
        motifsBelowBands: true,
        emptyNativeFooterAtPageEdge: true,
      },
      measureClassicBody: true,
      measureClassicHeaderGap: true,
      measureRubricPaint: true,
      softGradientRubric: true,
      singleReferenceFlow: true,
      motifGroupColorSlots: ["primary", "secondary"],
      baseMotifs: [
        VERLAUF_CARD[0],
        { ...SOFT_CARD, paintLayer: 2, repeat: "first" },
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 46, heightMm: 251,
          fillSlot: "sheet", cornerRadiiMm: [14, 0, 0, 0], paintLayer: 3, repeat: "first" },
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 10, heightMm: 277,
          fillSlot: "sheet", paintLayer: 3, repeat: "continuation" },
      ],
      motifs: [],
    },
  },
  pageMotifs: {
    cover: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 297,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 160,
        paintLayer: 1,
        repeat: "continuation",
      },
    ],
    letter: VERLAUF_CARD,
    cv: VERLAUF_CARD,
  },
};
/** Approved Aurora adaptation: fixed gradient banner, growing native solid hero cells. */
const AURORA: TemplateDefinition = {
  id: "aurora",
  regularSameTemplateDossier: { owner: "aurora" },
  appCoverFont: {
    owner: "aurora",
    font: "sans",
    measureCssRoles: true, previewAnchorFlow: true,
    bodyBadge: true,
    authoredVisibleDecorationIds: ["decor-accent-line"],
    structuralMotifs: [{
      shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 128,
      fillSlot: "primary", endSlot: "secondary", angleDeg: 115,
      cornerRadiiMm: [0, 0, 60, 0], repeat: "first", paintLayer: 1,
    }],
    textTransforms: {
      eyebrow: { xMm: 0, yMm: 0, widthMm: 79, onlyDefaultGeometry: true },
      kicker: { xMm: 0, yMm: 0, widthMm: 117, onlyDefaultGeometry: true },
      beruf: { xMm: 0, yMm: 0, widthMm: 117, onlyDefaultGeometry: true },
    },
    containedText: {
      eyebrow: { leftMm: 0, topMm: 0, rightMm: 210, bottomMm: 68 },
      ortDatum: { leftMm: 0, topMm: 0, rightMm: 210, bottomMm: 68 },
      kicker: { leftMm: 0, topMm: 0, rightMm: 149, bottomMm: 127 },
      beruf: { leftMm: 0, topMm: 0, rightMm: 149, bottomMm: 127 },
    },
  },
  archetype: "graphic",
  typography: {
    font: "Arial",
    bodyPt: 10.5,
    namePt: 24,
    headingPt: 12,
    heroPt: 28,
  },
  colors: {
    ink: "111827",
    accent: "0EA5E9",
    paper: "FFFFFF",
  },
  margins: {
    top: 33,
    left: 25,
    right: 23,
    bottom: 24,
  },
  interiorPaletteSource: "dossier",
  pagePaintOrder: "layer",
  artwork: [],
  cover: {
    margins: {
      top: 18,
      left: 20,
      right: 20,
      bottom: 20,
    },
    fontSource: "dossier",
    order: [
      "eyebrow",
      "ortDatum",
      "kicker",
      "beruf",
      "foto",
      "name",
      "lehrbeginn",
      "kontaktTitel",
      "kontakt",
      "anTitel",
      "empfaenger",
      "beilagenTitel",
      "beilagen",
    ],
    align: "left",
    photoAlign: "right",
    photoWidthMm: 56,
    heroSpaceMm: 0,
    heroInRows: true,
    decorationPlacement: "first-header",
    rows: [
      {
        fields: ["eyebrow", "ortDatum"],
        widths: [1, 1],
      },
      {
        fields: [["kicker", "beruf"], "foto"],
        widths: [118, 52],
        beforeMm: 0,
        fillSlot: "primary",
        cellFillSlots: ["primary", "primary"],
      },
      {
        fields: [
          ["kontaktTitel", "kontakt"],
          ["anTitel", "empfaenger", "beilagenTitel", "beilagen"],
        ],
        widths: [1, 1],
        beforeMm: 10,
      },
    ],
    hiddenDecorationIds: ["decor-accent-line"],
    motifs: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 32,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 115,
        cornerRadiiMm: [0, 0, 0, 0],
        repeat: "first",
      },
      {
        shape: "rect",
        xFraction: 4 / 210,
        widthFraction: 12 / 210,
        topMm: 150,
        heightMm: 1.6,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 90,
        repeat: "first",
      },
    ],
    fieldSpaceBeforeMm: {
      name: 8,
    },
  },
  letter: {
    paragraphSpaceMm: 3,
    lineHeight: 1.2,
    recipientGapMm: 12,
    fontSource: "dossier",
    keepTailTogether: true,
    appSourceFlow: {
      owner: "aurora",
      label: "Aurora",
      chrome: {
        footerOpacity: 1,
        useResolvedPaletteDefaults: true,
        motifsBelowBands: true,
      },
      useResolvedMotifAccent: true,
      // The letter's stationery is separate from the 128 mm title-page hero.
      // Its decorative gradient blends into the underlying solid blue field;
      // the user's compact head and foot are painted above that field.
      baseMotifs: [
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 56, fillSlot: "primary", repeat: "first" },
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 14, fillSlot: "primary", repeat: "continuation" },
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 292, heightMm: 5, fillSlot: "accent" },
      ],
      motifs: [
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 56, fillSlot: "primary", endSlot: "secondary", angleDeg: 90, repeat: "first" },
        { shape: "rect", xFraction: 0, widthFraction: 1, topMm: 0, heightMm: 14, fillSlot: "primary", endSlot: "secondary", angleDeg: 90, repeat: "continuation" },
      ],
    },
  },
  chrome: {
    headerDistanceMm: 18,
    footerDistanceMm: 12,
    ignoreEmptyHeader: true,
    lineMetricFactor: 1.4,
    defaultContact: {
      heightMm: 32,
      gapMm: 4,
    },
    band: {
      surfaceSource: "descriptor",
      surface: "motifs",
      fillSlot: "primary",
      accentSlot: "primary",
      compactFirstMm: 14,
      compactContinuationMm: 14,
    },
  },
  cv: {
    appClassicFlow: {
      reviewedDefaultNameLeadTwips: -45,
      reviewedSecondPracticeLeadTwips: 20,
      measureDefaultEntryAdvance: true,
      reviewedEntryAdvanceMaxPct: 129,
      measureDefaultEntryDateAdvance: true,
      reviewBoundedTitleAdvance: true,
      owner: "aurora",
      label: "Aurora",
      reviewedNativeRubricBeforeTwips: { family: 0, school: 39, experience: 51, languages: 66, listOpening: 137, listFollowing: 79, references: 79 },
      reviewedRubricLeadMm: { first: -1.05, portraitGapCap: 2 },
      chrome: {
        footerOpacity: 1,
        useResolvedPaletteDefaults: true,
        defaultGradient: { angleDeg: 100, middlePct: 56 },
        emptyNativeFooterAtPageEdge: true,
      },
      measureClassicBody: true,
      measureRubricPaint: true,
      measuredTitleOnPaper: true,
      singleReferenceFlow: true,
      // The CV overlays the old sheet with opaque independent paper. Only its
      // running gradient masthead and shared footer remain visible.
      motifs: [],
    },
    sectionSpaceMm: 3.6,
    headingRule: false,
    sidebarFraction: 0.3,
  },
  pageMotifs: {
    letter: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 16,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 90,
      },
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 294,
        heightMm: 3,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 90,
      },
    ],
    cv: [
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 0,
        heightMm: 16,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 90,
      },
      {
        shape: "rect",
        xFraction: 0,
        widthFraction: 1,
        topMm: 294,
        heightMm: 3,
        fillSlot: "primary",
        endSlot: "secondary",
        angleDeg: 90,
      },
    ],
  },
  pagePaintComposition: "single-asset",
};

export const NEXT_TEMPLATES: Readonly<Record<string, TemplateDefinition>> = {
  brief: BRIEF,
  freundlich: WARM,
  prism: PRISM,
  human: HUMAN,
  orbit: ORBIT,
  cove: COVE,
  glow: GLOW,
  horizon: HORIZON,
  monoLuxe: MONO_LUXE,
  ledger: LEDGER,
  ribbon: RIBBON,
  sunrise: SUNRISE,
  forestFlow: FOREST_FLOW,
  violetPulse: VIOLET_PULSE,
  studio3: STUDIO_3,
  warm2: WARM_2,
  warm3: WARM_3,
  verlauf2: VERLAUF_2,
  verlauf3: VERLAUF_3,
  diagonal: DIAGONAL,
  klassisch: KLASSISCH,
  edel: EDEL,
  serioes: SERIOES,
  colorful: COLORFUL,
  blockig: BLOCKIG,
  welle: WELLE,
  modern: MODERN,
  pastell: PASTELL,
  sonne: SONNE,
  edelDark: EDEL_DARK,
  studio2: STUDIO_2,
  studio: STUDIO,
  edge: EDGE,
  gallery: GALLERY,
  terracotta: KOLUMNE,
  citrus: CITRUS,
  neon: NEON,
  verlauf: VERLAUF,
  aurora: AURORA,
};
export function registeredAppCoverProfile(id: string) {
  const profile = Object.hasOwn(NEXT_TEMPLATES, id) ? NEXT_TEMPLATES[id].appCoverFont : undefined;
  return profile?.owner === id ? profile : undefined;
}

export function registeredAppLetterProfile(id: string) {
  const profile = Object.hasOwn(NEXT_TEMPLATES, id)
    ? NEXT_TEMPLATES[id].letter.appSourceFlow
    : undefined;
  return profile && (profile.owner === undefined || profile.owner === id) ? profile : undefined;
}

export function registeredAppCvProfile(id: string) {
  const profile = Object.hasOwn(NEXT_TEMPLATES, id)
    ? NEXT_TEMPLATES[id].cv.appClassicFlow
    : undefined;
  return profile && (profile.owner === undefined || profile.owner === id) ? profile : undefined;
}

/** This opt-in concerns decorative measurements only. It never grants export access. */
export function hasReviewedDefaultOnlyStraightRubrics(id: string) {
  return Object.hasOwn(NEXT_TEMPLATES, id) && NEXT_TEMPLATES[id].cv.reviewedDefaultOnlyStraightRubrics === true;
}

export function registeredAppDossierProfile(id: string) {
  return (
    Object.hasOwn(NEXT_TEMPLATES, id) && NEXT_TEMPLATES[id].regularSameTemplateDossier?.owner === id
  );
}

export function nextTemplate(id: string): TemplateDefinition {
  const template = NEXT_TEMPLATES[id];
  if (!template) throw new Error(`DOCX Next template ${id} has not passed migration gates.`);
  return template;
}

import { letterElementBlocks } from "@/components/letter/free-elements";
import { customKind, lineText } from "@/components/cover/types";
import {
  customSectionForKey,
  cvSectionLayout,
  cvSectionOrder,
  entryFilled,
  isCustomSectionKey,
} from "@/components/cv/types";
import { normalizeCvPhotoPlacement, resolveCvPhotoPosition } from "@/components/cv/photo-place";
import { letterReadiness } from "@/components/letter/preflight";
import { cvPersonalInfoRows } from "@/lib/cv-personal-info";
import { referenceHasContent } from "@/lib/dossier-semantic-fields";
import {
  coverPdfDocumentFromSaved,
  coverPdfHasContent,
  cvPdfDocumentFromSaved,
  cvPdfHasContent,
  letterPdfDocumentFromSaved,
} from "@/lib/dossier-pdf-document";
import {
  COVER_STORAGE_KEY,
  CV_STORAGE_KEY,
  LETTER_STORAGE_KEY,
  readStoredDossierPart,
} from "@/lib/dossier-project";
import { resolveDossierChromeSnapshot } from "@/lib/dossier-resolved-chrome";
import { DEFAULT_DOSSIER_CHROME_STATE } from "@/lib/dossier-chrome";
import { captureDossierDocxNextSnapshot } from "./snapshot";
import type { DossierAppSnapshot, DossierCvSource } from "./source";
import { CV_EXPLICIT_SECOND_PAGE_ERROR, DocxDownloadError } from "./download-error";
import { sourceLetterFlowInputIssue } from "./letter-source-flow";
import { isBriefWordFont } from "./fonts";
import type { DocumentPart } from "./model";
import {
  NEXT_TEMPLATES,
  registeredAppLetterProfile,
  registeredAppCvProfile,
  registeredAppDossierProfile,
  registeredAppCoverProfile,
} from "./templates";

export { DocxDownloadError } from "./download-error";

export type AppDocxNextOptions = {
  /** Development-only fallback for comparing the previous header-owned bands.
   * No UI, URL or saved project setting exposes this option. */
  devCompactChromeInHeader?: true;
};

/** Keep implementation diagnostics out of the ordinary download interface. */
export function docxDownloadErrorMessage(error: unknown): string {
  return error instanceof DocxDownloadError
    ? error.message
    : "Die DOCX-Datei konnte mit diesen Einstellungen nicht erstellt werden. Bitte prüfe dein Dossier.";
}

function hasCvSectionContent(
  data: DossierCvSource["data"],
  key: ReturnType<typeof cvSectionOrder>[number],
) {
  if (key === "person") {
    const { adresse, plzOrt, telefon, email } = data.person;
    return (
      [adresse, plzOrt, telefon, email].some((value) => value.trim()) ||
      cvPersonalInfoRows(data.person).length > 0
    );
  }
  if (isCustomSectionKey(key)) return !!customSectionForKey(data, key)?.entries.some(entryFilled);
  if (data.hidden[key]) return false;
  if (key === "schule" || key === "erfahrung") return data[key].some(entryFilled);
  if (key === "sprachen") return data[key].some(({ name, niveau }) => name.trim() || niveau.trim());
  if (key === "referenzen") return data[key].some(referenceHasContent);
  return data[key].some((value) => value.trim());
}

/** Only populated blocks create explicit page assignments in the Word model. */
export function hasExplicitSecondCvPage({
  data,
  design,
  elements,
  elementStyles,
}: DossierCvSource) {
  const hasSecondPageRubric = cvSectionOrder(data).some(
    (key) => cvSectionLayout(data, key).page === 2 && hasCvSectionContent(data, key),
  );
  if (hasSecondPageRubric || !design.useElements) return hasSecondPageRubric;
  return elements.some((element) => {
    if (element.page !== 2 || elementStyles[element.id]?.hidden) return false;
    const kind = customKind(element);
    return kind === "shape" || !!element.src || (kind === "text" && !!element.text?.trim());
  });
}

function supportsClassicMasonry(source: DossierAppSnapshot): boolean {
  const { data, design } = source.cv;
  const order = cvSectionOrder(data);
  const person = cvSectionLayout(data, "person");
  if (
    source.settings.cvLayout !== "classic" ||
    design.useElements ||
    order[0] !== "person" ||
    person.page !== 1 ||
    person.width !== "full" ||
    person.packing !== "rows"
  )
    return false;
  const layouts = order
    .filter((key) => key === "person" || hasCvSectionContent(data, key))
    .map((key) => cvSectionLayout(data, key));
  return (
    layouts.every((layout) => layout.positioning === "flow") &&
    layouts.some((layout) => layout.width === "half" && layout.packing === "masonry")
  );
}

function isSingleTemplateDossier(
  source: DossierAppSnapshot,
  part: DocumentPart["id"] | undefined,
  template: "brief" | "serioes",
) {
  return (
    !part &&
    source.cover.template === template &&
    source.letter.design.template === template &&
    source.cv.design.template === template
  );
}

export function isBriefDossier(source: DossierAppSnapshot, part?: DocumentPart["id"]) {
  return isSingleTemplateDossier(source, part, "brief");
}

export function isSerioesDossier(source: DossierAppSnapshot, part?: DocumentPart["id"]) {
  return isSingleTemplateDossier(source, part, "serioes");
}

export function isBriefStandaloneCv(source: DossierAppSnapshot, part?: DocumentPart["id"]) {
  return part === "cv" && source.cv.design.template === "brief";
}

export function isSerioesStandaloneCv(source: DossierAppSnapshot, part?: DocumentPart["id"]) {
  return part === "cv" && source.cv.design.template === "serioes";
}

export function classicCvPhotoPosition(source: DossierAppSnapshot) {
  return resolveCvPhotoPosition(normalizeCvPhotoPlacement(source.settings.cvPhotoPlacement), {
    template: source.cv.design.template,
    layout: "classic",
    legacyMirrored: source.settings.sidebarSide === "right",
  });
}

function supportsClassicFullRows(source: DossierAppSnapshot) {
  const { data, design } = source.cv;
  const order = cvSectionOrder(data);
  return (
    source.settings.cvLayout === "classic" &&
    !design.useElements &&
    (!design.sectionTitlePill ||
      registeredAppCvProfile(design.template)?.softSolidRubric === true) &&
    order[0] === "person" &&
    order
      .filter((key) => key === "person" || hasCvSectionContent(data, key))
      .every((key) => {
        const { page, width, positioning, packing } = cvSectionLayout(data, key);
        return page === 1 && width === "full" && positioning === "flow" && packing === "rows";
      })
  );
}

function registeredDocxProfile(id: string) {
  return Object.hasOwn(NEXT_TEMPLATES, id) ? NEXT_TEMPLATES[id] : undefined;
}

export function isReviewedSameTemplateDossier(
  source: DossierAppSnapshot,
  part?: DocumentPart["id"],
) {
  const id = source.cover.template;
  return (
    !part &&
    source.letter.design.template === id &&
    source.cv.design.template === id &&
    registeredAppDossierProfile(id)
  );
}

export function reviewedAppSourceLetter(source: DossierAppSnapshot, part?: DocumentPart["id"]) {
  return part === "letter" || isReviewedSameTemplateDossier(source, part)
    ? registeredAppLetterProfile(source.letter.design.template)
    : undefined;
}

export function reviewedAppClassicCv(source: DossierAppSnapshot, part?: DocumentPart["id"]) {
  return part === "cv" || isReviewedSameTemplateDossier(source, part)
    ? registeredAppCvProfile(source.cv.design.template)
    : undefined;
}

/** The reviewed application composition, independently of the older URL-only trials. */
export function assertAppDocxNextSource(
  source: DossierAppSnapshot,
  part?: DocumentPart["id"],
): void {
  const includes = (id: DocumentPart["id"]) => !part || part === id;
  const briefDossier = isBriefDossier(source, part);
  const briefCover = includes("cover") && source.cover.template === "brief";
  const serioesDossier = isSerioesDossier(source, part);
  const reviewedDossier = isReviewedSameTemplateDossier(source, part);
  const coverProfile = registeredAppCoverProfile(source.cover.template)?.font;
  const briefLetter =
    briefDossier || (part === "letter" && source.letter.design.template === "brief");
  const serioesLetter =
    serioesDossier || (part === "letter" && source.letter.design.template === "serioes");
  const briefCv = briefDossier || isBriefStandaloneCv(source, part);
  const serioesCv = serioesDossier || isSerioesStandaloneCv(source, part);
  const profileLetter = reviewedAppSourceLetter(source, part);
  const profileCv = reviewedAppClassicCv(source, part);
  if (
    (includes("cover") &&
      source.cover.template !== "modern" &&
      !briefDossier &&
      !serioesDossier &&
      !reviewedDossier &&
      !(
        part === "cover" &&
        (coverProfile || ["brief", "serioes", "human"].includes(source.cover.template))
      )) ||
    (includes("letter") &&
      source.letter.design.template !== "modern" &&
      !briefLetter &&
      !serioesLetter &&
      !profileLetter) ||
    (includes("cv") &&
      (briefCv || serioesCv || profileCv
        ? !supportsClassicFullRows(source)
        : source.cv.design.template !== "modern" ||
          (source.settings.cvLayout !== "sidebar" &&
            !supportsClassicMasonry(source) &&
            !supportsClassicFullRows(source))))
  )
    throw new DocxDownloadError(
      part === "cover"
        ? "Der Titelblatt-Word-Download unterstützt momentan die Vorlagen «Modern», «Brief», «Seriös», «Human», «Editorial», «Warm», «Mono Luxe», «Edel», «Horizont», «Rahmen», «Forest Flow», «Edel Dark», «Studio 3», «Colorful», «Blockig», «Kolumne», «Sonne», «Studio», «Neon», «Aurora», «Verlauf», «Citrus», «Edge», «Glow», «Horizon», «Sunrise», «Violet Pulse», «Studio 2», «Warm 2», «Warm 3», «Verlauf 2», «Verlauf 3», «Ledger», «Prism», «Orbit», «Cove», «Ribbon», «Diagonal» und «Gallery»."
        : part === "letter"
          ? "Der Brief-Word-Download unterstützt momentan die Vorlagen «Modern», «Brief», «Seriös», «Human», «Editorial», «Warm», «Mono Luxe», «Edel», «Horizont», «Rahmen», «Forest Flow», «Edel Dark», «Studio 3», «Colorful», «Blockig», «Kolumne», «Sonne», «Studio», «Neon», «Aurora», «Verlauf», «Citrus», «Edge», «Glow», «Horizon», «Sunrise», «Violet Pulse», «Studio 2», «Warm 2», «Warm 3», «Verlauf 2», «Verlauf 3», «Ledger», «Prism», «Orbit», «Cove», «Ribbon», «Diagonal» und «Gallery»."
          : part === "cv"
            ? "Der CV-Word-Download unterstützt «Modern» mit seitlicher Spalte, vollen Rubriken oder Masonry sowie «Brief», «Seriös», «Human», «Editorial», «Warm», «Mono Luxe», «Edel», «Horizont», «Rahmen», «Forest Flow», «Edel Dark», «Studio 3», «Colorful», «Blockig», «Kolumne», «Sonne», «Studio», «Neon», «Aurora», «Verlauf», «Citrus», «Edge», «Glow», «Horizon», «Sunrise», «Violet Pulse», «Studio 2», «Warm 2», «Warm 3», «Verlauf 2», «Verlauf 3», «Ledger», «Prism», «Orbit», «Cove», «Ribbon», «Diagonal» und «Gallery» im klassischen Layout mit durchgehend fliessenden, vollen Rubriken. Bitte verwende sonst den PDF-Download."
            : "Der Word-Download unterstützt «Modern» mit seitlicher Spalte, vollen Rubriken oder fliessenden Masonry-Rubriken sowie vollständige «Brief»-, «Seriös»-, «Human»-, «Editorial»-, «Warm»-, «Mono-Luxe»-, «Edel»-, «Horizont»-, «Rahmen»-, «Forest-Flow»-, «Edel-Dark»-, «Studio-3»-, «Colorful»-, «Blockig»-, «Kolumne»-, «Sonne»-, «Studio»-, «Neon»-, «Aurora»-, «Verlauf»-, «Citrus»-, «Edge»-, «Glow»-, «Horizon»-, «Sunrise»-, «Violet-Pulse»-, «Studio-2»-, «Warm-2»-, «Warm-3»-, «Verlauf-2»-, «Verlauf-3»-, «Ledger»-, «Prism»-, «Orbit»-, «Cove»-, «Ribbon»-, «Diagonal»- und «Gallery»-Dossiers im klassischen Layout. Für gemischte oder nicht unterstützte Dossiers bitte den PDF-Download verwenden.",
    );
  if (briefCv && source.cv.data.person.foto && classicCvPhotoPosition(source) === "left")
    throw new DocxDownloadError(
      "Bei «Brief» das Foto rechts oder frei platzieren, um Word herunterzuladen. Alternativ kannst du das PDF herunterladen.",
    );
  const letterFont = profileLetter
    ? source.letter.design.fontOverride
    : (source.letter.design.fontOverride ?? source.letter.design.font);
  const cvFontBlocked =
    includes("cv") &&
    (briefCv
      ? !isBriefWordFont(source.cv.design.font)
      : source.cv.design.font !== (profileCv?.font ?? "sans"));
  const letterFontBlocked =
    includes("letter") &&
    (briefLetter ? !isBriefWordFont(letterFont) : letterFont !== (profileLetter?.font ?? "sans"));
  if (cvFontBlocked || letterFontBlocked)
    throw new DocxDownloadError(
      briefLetter || briefCv
        ? `Bitte ${cvFontBlocked && letterFontBlocked ? "im Motivationsschreiben und Lebenslauf" : cvFontBlocked ? "im Lebenslauf" : "im Motivationsschreiben"} «Cabin» oder «Sans» wählen.`
        : part === "cv"
          ? `Bitte im Lebenslauf die Schrift «${profileCv?.font === "times" ? "Times" : "Sans"}» wählen.`
          : part === "letter"
            ? `Bitte im Brief die Schrift «${profileLetter?.font === "times" ? "Times" : "Sans"}» wählen.`
            : `Bitte in Brief und Lebenslauf die Schrift «${profileLetter?.font === "times" && profileCv?.font === "times" ? "Times" : "Sans"}» wählen.`,
    );
  if (
    (part === "cover" || briefDossier || serioesDossier || reviewedDossier) &&
    (() => {
      const visibleFonts = new Set(
        source.cover.blocks
          .filter(
            (block) =>
              !block.style.hidden &&
              (!["empfaenger", "anTitel"].includes(block.id) ||
                source.cover.data.showBetriebOnCover !== false) &&
              (!["beilagen", "beilagenTitel"].includes(block.id) ||
                source.cover.data.showBeilagenOnCover !== false) &&
              ((block.kind === "text" && block.lines.some((line) => lineText(line).trim())) ||
                (block.kind === "photo" && !source.cover.data.foto)),
          )
          .map((block) => block.style.font),
      );
      return briefCover
        ? visibleFonts.size > 1 || [...visibleFonts].some((font) => !isBriefWordFont(font))
        : [...visibleFonts].some((font) => font !== (coverProfile ?? "sans"));
    })()
  )
    throw new DocxDownloadError(
      briefCover
        ? "Bitte für das ganze Titelblatt einheitlich «Cabin» oder «Sans» wählen."
        : `Bitte auf dem Titelblatt die Schrift «${coverProfile === "times" ? "Times" : "Sans"}» wählen.`,
    );
  if (
    includes("letter") &&
    letterElementBlocks(source.letter.design).some(
      (block) =>
        !block.style.hidden &&
        (block.kind === "shape" || block.src || block.lines.some((line) => lineText(line).trim())),
    )
  )
    throw new DocxDownloadError(
      "Freie Elemente im Anschreiben werden im Word-Download noch nicht unterstützt. Bitte verwende den PDF-Download.",
    );
  const letterIssue = includes("letter")
    ? sourceLetterFlowInputIssue(
        source,
        briefLetter
          ? "brief"
          : serioesLetter
            ? "serioes"
            : profileLetter
              ? source.letter.design.template
              : "modern",
      )
    : null;
  if (letterIssue)
    throw new DocxDownloadError(
      letterIssue === "rich-text"
        ? "Der Word-Download unterstützt formatierten Brieftext noch nicht. Bitte verwende den PDF-Download."
        : "Diese Brief-Einstellungen sind im Word-Download noch nicht unterstützt. Bitte verwende den PDF-Download.",
    );
  if (part === "cover") return;
  const chrome = resolveDossierChromeSnapshot(
    source,
    source.settings.chrome ?? DEFAULT_DOSSIER_CHROME_STATE,
  );
  if (
    briefLetter &&
    (chrome.letter.options.headerMode !== "compact" ||
      chrome.letter.options.headerDifferentFirstPage)
  )
    throw new DocxDownloadError(
      "Der Word-Download für «Brief» unterstützt den kompakten Kopfstreifen ohne abweichende erste Seite. Bitte verwende sonst PDF.",
    );
  if (
    (serioesLetter || profileLetter) &&
    (chrome.letter.options.headerMode !== "compact" ||
      chrome.letter.options.headerDifferentFirstPage)
  )
    throw new DocxDownloadError(
      `Der Word-Download für «${profileLetter?.label ?? "Seriös"}» unterstützt den kompakten Kopfstreifen ohne abweichende erste Seite. Bitte verwende sonst PDF.`,
    );
  if (
    (briefCv || serioesCv || profileCv) &&
    (chrome.cv.options.headerMode !== "compact" || chrome.cv.options.headerDifferentFirstPage)
  )
    throw new DocxDownloadError(
      "Der Word-Download für dieses CV unterstützt den kompakten Kopfstreifen ohne abweichende erste Seite. Bitte verwende sonst PDF.",
    );
  if (
    (part ? [chrome[part]] : [chrome.letter, chrome.cv]).some(
      ({ options }) =>
        !["compact", "contact"].includes(options.headerMode) || options.footerMode !== "compact",
    )
  )
    throw new DocxDownloadError(
      part === "cv"
        ? "Bitte im Lebenslauf eine kompakte Kopfzeile oder eine Kopfzeile mit Kontaktdaten und eine kompakte Fusszeile wählen."
        : part === "letter"
          ? "Bitte im Brief eine kompakte Kopfzeile oder eine Kopfzeile mit Kontaktdaten und eine kompakte Fusszeile wählen."
          : "Bitte in Brief und Lebenslauf eine kompakte Kopfzeile oder eine Kopfzeile mit Kontaktdaten und eine kompakte Fusszeile wählen.",
    );
  if (!part && chrome.letter.options.headerMode !== chrome.cv.options.headerMode)
    throw new DocxDownloadError("Bitte in Brief und Lebenslauf denselben Kopfzeilenmodus wählen.");
  if (
    (part ? [chrome[part]] : [chrome.letter, chrome.cv]).some(
      ({ options, content }) =>
        options.headerMode === "compact" &&
        (Object.values(content).some((value) => value?.trim()) ||
          options.headerGradientColor ||
          options.footerGradientColor ||
          options.headerContentOffsetYMm ||
          options.letterRecipientOffsetYMm),
    )
  )
    throw new DocxDownloadError(
      "Der Word-Download unterstützt kompakte Kopf- und Fussstreifen mit Vollfarben, ohne zusätzliche Kopf-/Fusszeilentexte und ohne verschobene Absender-/Empfängerblöcke.",
    );
  if (
    (part ? [chrome[part]] : [chrome.letter, chrome.cv]).some(
      ({ options }) =>
        options.headerMode === "compact" &&
        options.headerDifferentFirstPage !== false &&
        options.headerContinuationMode !== undefined &&
        options.headerContinuationMode !== "compact",
    )
  )
    throw new DocxDownloadError(
      "Bei kompaktem Header bitte «Header ab Seite 2» auf «Header kompakt» stellen oder «Erste Seite anders» ausschalten. Alternativ kannst du das PDF herunterladen.",
    );
  if (includes("cv") && source.cv.design.useElements && hasExplicitSecondCvPage(source.cv))
    throw new DocxDownloadError(CV_EXPLICIT_SECOND_PAGE_ERROR);
}

function captureSavedAppDocxNextInput(part?: DocumentPart["id"]) {
  // Optional documents can still supply the existing synchronized contact and
  // palette intent. Unreadable unrelated content is never rendered or saved.
  const read = <T>(id: DocumentPart["id"], capture: () => T): T | null => {
    try {
      return capture();
    } catch (error) {
      if (part && part !== id) return null;
      throw error;
    }
  };
  const cover = read("cover", () =>
    coverPdfDocumentFromSaved(readStoredDossierPart(COVER_STORAGE_KEY)),
  );
  const letter = read("letter", () =>
    letterPdfDocumentFromSaved(readStoredDossierPart(LETTER_STORAGE_KEY)),
  );
  const cv = read("cv", () => cvPdfDocumentFromSaved(readStoredDossierPart(CV_STORAGE_KEY)));
  const ready = {
    cover: !!cover && coverPdfHasContent(cover.data),
    letter: !!letter && letterReadiness(letter.data).readyToSend,
    cv: !!cv && cvPdfHasContent(cv.data),
  };
  if (part ? !ready[part] : !ready.cover || !ready.letter || !ready.cv)
    throw new DocxDownloadError(
      part === "cover"
        ? "Bitte zuerst das Titelblatt ausfüllen."
        : part === "letter"
          ? "Bitte zuerst das Motivationsschreiben vollständig ausfüllen."
          : part === "cv"
            ? "Bitte zuerst den Lebenslauf ausfüllen."
            : "Bitte zuerst Titelblatt, Motivationsschreiben und Lebenslauf vollständig ausfüllen.",
    );
  const source = captureDossierDocxNextSnapshot(
    cover ?? coverPdfDocumentFromSaved({ template: "modern", data: {}, font: "sans" })!,
    letter ??
      letterPdfDocumentFromSaved({ data: {}, design: { template: "modern", font: "sans" } })!,
    cv ?? cvPdfDocumentFromSaved({ data: {}, design: { template: "modern", font: "sans" } })!,
    {},
    part,
  );
  prepareAppWordLayout(source, part);
  assertAppDocxNextSource(source, part);
  return source;
}

/** Work on the detached export snapshot, not the template, preview or saved JSON.
 * Composers still consume their validated geometry/metric profiles; the package
 * selects Trebuchet MS for the actual editable Word text. */
function prepareAppWordLayout(source: DossierAppSnapshot, part?: DocumentPart["id"]) {
  const includes = (id: DocumentPart["id"]) => !part || part === id;
  if (includes("cover")) {
    const isBrief = source.cover.template === "brief";
    const active = source.cover.blocks.filter(
      (block) =>
        !block.style.hidden &&
        (!["empfaenger", "anTitel"].includes(block.id) ||
          source.cover.data.showBetriebOnCover !== false) &&
        (!["beilagen", "beilagenTitel"].includes(block.id) ||
          source.cover.data.showBeilagenOnCover !== false) &&
        ((block.kind === "text" && block.lines.some((line) => lineText(line).trim())) ||
          (block.kind === "photo" && !source.cover.data.foto)),
    );
    const font =
      isBrief && active.length > 0 && active.every((block) => block.style.font === "freundlich")
        ? "freundlich"
        : (registeredAppCoverProfile(source.cover.template)?.font ?? "sans");
    for (const block of source.cover.blocks) block.style.font = font;
  }
  if (includes("letter")) {
    const design = source.letter.design;
    const font =
      design.template === "brief" && design.font === "freundlich"
        ? "freundlich"
        : (registeredAppLetterProfile(design.template)?.font ?? "sans");
    design.font = design.fontOverride = font;
    for (const key of [
      "bodyFont",
      "dateFont",
      "salutationFont",
      "closingFont",
      "signatureFont",
      "attachmentsFont",
    ] as const)
      delete design[key];
    for (const key of ["senderTypography", "recipientTypography", "subjectTypography"] as const) {
      const style = design[key];
      if (!style) continue;
      delete style.font;
      if (Object.values(style).every((value) => value == null)) delete design[key];
    }
  }
  if (includes("cv")) {
    const design = source.cv.design;
    design.font =
      design.template === "brief" && design.font === "freundlich"
        ? "freundlich"
        : (registeredAppCvProfile(design.template)?.font ?? "sans");
  }
  // Kolumne starts in the on-screen sidebar, whose gradient frame is not an
  // editable Word surface. Use its native full-row stationery in Word only.
  if (
    includes("cv") &&
    source.cv.design.template === "terracotta" &&
    source.settings.cvLayout === "sidebar" &&
    !source.cv.design.useElements
  ) {
    source.settings.cvLayout = "classic";
    if (source.settings.flowPageTops) delete source.settings.flowPageTops.cv;
  }

  // These authored mastheads use a tighter native Word reserve than the
  // generic editor default. Do not change an explicitly customised band.
  const chrome = source.settings.chrome;
  for (const scope of ["letter", "cv"] as const) {
    if (!includes(scope) || !chrome) continue;
    const id = source[scope].design.template;
    if (id !== "citrus" && (scope !== "cv" || !["neon", "verlauf"].includes(id))) continue;
    const options = chrome.sync ? chrome.shared : chrome[scope];
    if (
      options.headerMode === "compact" &&
      !options.headerDifferentFirstPage &&
      options.headerHeightMm === null &&
      (options.headerGapMm ?? 12) === 12 &&
      !options.borderEnabled &&
      !options.headerContentOffsetYMm
    ) {
      Object.assign(options, { headerHeightMm: 4, headerGapMm: 4 });
      if (source.settings.flowPageTops) {
        delete source.settings.flowPageTops[scope];
        if (chrome.sync && includes("letter") && includes("cv")) source.settings.flowPageTops = {};
      }
    }
  }

  for (const [id, style] of Object.entries(source.settings.fieldStyles ?? {})) {
    delete style.font;
    if (Object.values(style).every((value) => value == null))
      delete source.settings.fieldStyles![id];
  }
}

export function captureSavedAppDocxNextSource(part?: DocumentPart["id"]): DossierAppSnapshot {
  return captureSavedAppDocxNextInput(part);
}

export function savedAppDocxNextAvailability(part?: DocumentPart["id"]): {
  available: boolean;
  reason: string;
} {
  try {
    captureSavedAppDocxNextInput(part);
    return { available: true, reason: "Bereit" };
  } catch (error) {
    return {
      available: false,
      reason: docxDownloadErrorMessage(error),
    };
  }
}

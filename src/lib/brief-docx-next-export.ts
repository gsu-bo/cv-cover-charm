import { normalizedCoverLabels, coverTextPresentation } from "@/components/cover/presentation";
import { captureCoverTextMetrics } from "@/components/cover/resolve";
import { FONT_STACKS, lineText } from "@/components/cover/types";
import { measureLines } from "@/lib/text-fit";
import { letterReadiness } from "@/components/letter/preflight";
import {
  coverPdfDocumentFromSaved,
  coverPdfHasContent,
  letterPdfDocumentFromSaved,
  cvPdfDocumentFromSaved,
  cvPdfHasContent,
} from "@/lib/dossier-pdf-document";
import {
  COVER_STORAGE_KEY,
  LETTER_STORAGE_KEY,
  CV_STORAGE_KEY,
  readStoredDossierPart,
} from "@/lib/dossier-project";
import { downloadBlob, safeFileName } from "@/lib/download";
import { captureDossierDocxNextSnapshot } from "./docx-next/snapshot";
import { composeSourceLetterFlow } from "./docx-next/letter-source-flow";
import { buildDossierDocModel } from "./docx-next/build-model";
import { renderDossierDocx } from "./docx-next/renderer";
import { walkBlocks, type DossierDocModel } from "./docx-next/model";
import { prepareBriefFontProfile } from "./docx-next/brief-fonts.browser";
import { briefDocxNextUiEnabled } from "./docx-next/brief-visibility";
import { captureCoverBadgeAdvances } from "./docx-next/cover-badges.browser";
import { resolveCvRubricOptions } from "@/components/cv/citrus-rubric";
import {
  NATIVE_BADGE_WORD_REJECTION,
  RUBRIC_ANCHOR_WORD_REJECTION,
} from "./docx-next/design-visibility";

/** Capture the same saved application inputs used by the actual dossier workflow. */
export function captureSavedBriefSnapshot() {
  return captureSavedAuthoredSnapshot("brief");
}

/** Explicitly bounded reuse for the independent Modern prototype. */
export function captureSavedAuthoredSnapshot(template: "brief" | "modern") {
  const cover = coverPdfDocumentFromSaved(readStoredDossierPart(COVER_STORAGE_KEY));
  const letter = letterPdfDocumentFromSaved(readStoredDossierPart(LETTER_STORAGE_KEY));
  const cv = cvPdfDocumentFromSaved(readStoredDossierPart(CV_STORAGE_KEY));
  if (
    !cover ||
    !letter ||
    !cv ||
    !coverPdfHasContent(cover.data) ||
    !cvPdfHasContent(cv.data) ||
    !letterReadiness(letter.data).readyToSend
  )
    throw new Error("Brief DOCX Next: Bitte alle drei Dossierteile vollständig ausfüllen.");
  if (
    cover.template !== template ||
    letter.design.template !== template ||
    cv.design.template !== template
  )
    throw new Error("Brief DOCX Next: Alle drei Dossierteile müssen die Vorlage Brief verwenden.");
  const snapshot = captureDossierDocxNextSnapshot(cover, letter, cv);
  if (snapshot.settings.cvLayout !== "classic")
    throw new Error("Brief DOCX Next: Dieser Test unterstützt nur das Standard-CV-Layout.");
  return snapshot;
}

/** The renderer's broad diagnostic switch must not waive unrelated model gates. */
export function validateBriefIntegrationModel(
  model: DossierDocModel,
  template: "brief" | "modern" = "brief",
  distinctBriefChrome = false,
) {
  if (model.issues.length)
    throw new Error(
      `Brief DOCX Next: Nicht unterstützte Einstellungen (${model.issues.map((i) => i.code).join(", ")}).`,
    );
  if (model.templateId !== template || model.floatingTableTextFlow !== undefined)
    throw new Error("Brief DOCX Next: Nicht freigegebene Vorlage oder Dokumentkomposition.");
  for (const part of [model.cover, model.letter, model.cv]) {
    const matchingFirstFooter =
      distinctBriefChrome &&
      template === "brief" &&
      part.firstHeader !== undefined &&
      JSON.stringify(part.firstFooter) ===
        JSON.stringify(
          part.footer.map((paragraph) => ({
            ...paragraph,
            id: paragraph.id.replace(`${part.id}.footer.`, `${part.id}.footer.first.`),
            runs: paragraph.runs.map((run) => ({
              ...run,
              id: run.id.replace(`${part.id}.footer.`, `${part.id}.footer.first.`),
            })),
          })),
        );
    if (
      (part.firstFooter !== undefined && !matchingFirstFooter) ||
      walkBlocks([
        ...part.blocks,
        ...part.header,
        ...(part.firstHeader ?? []),
        ...part.footer,
      ]).some(
        (b) =>
          (b.kind === "paragraph-frame" && (part.id !== "cover" || !part.blocks.includes(b))) ||
          b.kind === "parallel-flow" ||
          (b.kind === "paragraph" && b.controlPlacement !== undefined) ||
          (b.kind === "table" &&
            (b.position ||
              b.bodyBoundary !== undefined ||
              b.identityCarrier !== undefined ||
              b.rows.some((r) => r.cellEndKeepNext !== undefined))),
      )
    )
      throw new Error(
        "Brief DOCX Next: Diese Dokumentkomposition ist für den Brief-Test nicht freigegeben.",
      );
  }
}

/** Fresh, uncached capture at the application export boundary. No caller-supplied packet. */
export async function createSavedBriefDocxNext() {
  return createSavedAuthoredCoverDocxNext("brief", briefDocxNextUiEnabled(), {
    cvContentComposition: "reading-rows",
  });
}

export async function createSavedAuthoredCoverDocxNext(
  template: "brief" | "modern",
  enabled: boolean,
  candidate: {
    coverBadgeComposition?: "native-shape";
    inspectNativeInteriors?: boolean;
    cvRubricSpacing?: "previous-block";
    cvContentComposition?: "reading-rows";
  } = {},
) {
  if (!enabled) throw new Error("Brief DOCX Next: Testexport ist nicht aktiviert.");
  // Word feedback rejects the grouped surface, despite complete package text
  // and passing supplementary renders. Do not capture data or substitute the
  // previously reviewed composition when a caller explicitly requests it.
  if (candidate.coverBadgeComposition)
    throw Error(`Brief DOCX Next: ${NATIVE_BADGE_WORD_REJECTION}`);
  const snapshot = captureSavedAuthoredSnapshot(template);
  const hasRubricPills = resolveCvRubricOptions(snapshot.cv.design).pill;
  if (
    candidate.cvRubricSpacing &&
    (template !== "modern" || !candidate.inspectNativeInteriors || !hasRubricPills)
  )
    throw Error(
      "DOCX Next: Der Rubrik-Abstandstest benötigt Modern, Innenlayout-Test und aktivierte CV-Pills.",
    );
  if (
    template === "modern" &&
    candidate.inspectNativeInteriors &&
    hasRubricPills &&
    !candidate.cvRubricSpacing
  )
    throw Error(`DOCX Next: ${RUBRIC_ANCHOR_WORD_REJECTION}`);
  if (
    template === "modern" &&
    resolveCvRubricOptions(snapshot.cv.design).pill &&
    !candidate.inspectNativeInteriors
  )
    throw Error(
      "Brief DOCX Next: Rubrik-Pills benötigen eine eigene Word-Layoutprüfung. Dafür ist der getrennte Diagnoseexport verfügbar.",
    );
  if (
    candidate.inspectNativeInteriors &&
    (template !== "modern" || candidate.coverBadgeComposition)
  )
    throw Error(
      "Brief DOCX Next: Innenlayout-Diagnose und Pillenversuch müssen getrennt geprüft werden.",
    );
  const source = JSON.stringify(snapshot);
  const unchanged = () => {
    if (JSON.stringify(captureSavedAuthoredSnapshot(template)) !== source)
      throw new Error(
        "Brief DOCX Next: Gespeicherte Daten haben sich während des Exports geändert. Bitte erneut exportieren.",
      );
  };
  const blocks = normalizedCoverLabels(snapshot.cover.blocks, snapshot.cover.data.labelKontakt);
  const visible = blocks
    .filter(
      (b) =>
        !b.style.hidden &&
        (!["empfaenger", "anTitel"].includes(b.id) ||
          snapshot.cover.data.showBetriebOnCover !== false) &&
        (!["beilagen", "beilagenTitel"].includes(b.id) ||
          snapshot.cover.data.showBeilagenOnCover !== false),
    )
    .map((b) => ({
      ...b,
      style: coverTextPresentation(b, snapshot.cover.template, snapshot.cover.colors).style,
    }));
  const fontBlocks = visible.flatMap((b) => {
    if (b.kind === "text") return [b];
    if (b.kind === "photo" && !snapshot.cover.data.foto) {
      const initials = [snapshot.cover.data.vorname, snapshot.cover.data.nachname]
        .map((v) => v?.[0])
        .filter(Boolean)
        .join("")
        .toUpperCase();
      return [{ ...b, lines: [initials] }];
    }
    return [];
  });
  const fonts = await prepareBriefFontProfile(
    fontBlocks,
    template === "modern" ? [400, 600, 650, 700, 800] : undefined,
  );
  try {
    unchanged();
    fonts.verify();
    const metrics = captureCoverTextMetrics(blocks, snapshot.cover.fontScale, fonts.profile);
    if (template === "modern")
      captureCoverBadgeAdvances(blocks, template, snapshot.cover.colors, metrics);
    const context = document.createElement("canvas").getContext("2d");
    if (!context) throw new Error("Brief DOCX Next: Schriftmessung ist nicht verfügbar.");
    for (const b of visible.filter(
      (b) => b.kind === "text" && b.lines.some((line) => lineText(line).trim()),
    )) {
      const measured = metrics.blocks[b.id];
      const sizePt = Math.round(measured.sizePt * 2) / 2;
      const text = b.lines.map(lineText).join("\n");
      const input = {
        text,
        widthPx: (b.style.w * 96) / 25.4,
        fontFamily: FONT_STACKS[b.style.font],
        weight: b.style.weight,
        italic: b.style.italic,
        tracking: Math.round(b.style.tracking * measured.sizePt * 20) / 20 / sizePt,
        uppercase: b.style.uppercase,
        sizePt,
      };
      if (text && measureLines(input) !== measured.lines)
        throw new Error(
          `Brief DOCX Next: Word-Schriftgrössen ändern den Umbruch in «${b.id}». Bitte Text oder Breite anpassen.`,
        );
      context.font = `${b.style.weight} ${(sizePt * 96) / 72}px ${input.fontFamily}`;
      const shown = b.style.uppercase ? text.toUpperCase() : text;
      if (
        shown
          .split(/\s+/)
          .some(
            (word) =>
              context.measureText(word).width +
                ((input.tracking * sizePt * 96) / 72) * word.length >
              input.widthPx,
          )
      )
        throw new Error(
          `Brief DOCX Next: Ein Wort in «${b.id}» überschreitet die Feldbreite. Bitte Text oder Breite anpassen.`,
        );
    }
    const chrome = snapshot.settings.chrome;
    const contactHeaderAudit =
      candidate.inspectNativeInteriors &&
      chrome &&
      (chrome.sync ? [chrome.shared] : [chrome.letter, chrome.cv]).some(
        (options) =>
          options.headerMode === "contact" || options.headerContinuationMode === "contact",
      );
    const interiorMetrics =
      candidate.inspectNativeInteriors && chrome
        ? await (
            await import("./docx-next-interior-metrics.browser")
          ).captureInteriorTextMetrics(snapshot, fonts.profile, {
            ...(candidate.cvContentComposition === "reading-rows" ? { cvMasonry: true } : {}),
          })
        : undefined;
    unchanged();
    fonts.verify();
    const cvPersonalHeaderMetrics = await (
      await import("./docx-next-cv-personal-metrics.browser")
    ).captureCvPersonalHeaderMetrics(snapshot, fonts.profile);
    unchanged();
    fonts.verify();
    const model = buildDossierDocModel(snapshot, {
      ...(cvPersonalHeaderMetrics ? { cvPersonalHeaderMetrics } : {}),
      ...(candidate.cvContentComposition
        ? {
            cvContentComposition: candidate.cvContentComposition,
            ...(template === "brief" ? { cvReadingRhythm: "brief-preview" as const } : {}),
          }
        : {}),
      ...(candidate.cvRubricSpacing ? { cvRubricSpacing: candidate.cvRubricSpacing } : {}),
      ...(interiorMetrics ? { interiorTextMetrics: interiorMetrics } : {}),
      coverComposition: "authored-frames",
      coverTextMetrics: metrics,
      // Contact pairs and personal details share one value column, as in Web.
      // Separate tables shifted birthdays in the Brief Word export.
      cvContactComposition: "compact-grid",
      ...(candidate.coverBadgeComposition
        ? { coverBadgeComposition: candidate.coverBadgeComposition }
        : {}),
      // Keep the separate Modern contact-header audit on its measured path.
      ...(contactHeaderAudit ? {} : { compactChromeComposition: "source-bands" as const }),
      ...(template === "modern"
        ? { coverBadgePlacement: "body" as const }
        : { chromeFirstPageIdentity: "distinct-stories" as const }),
    });
    if (template === "brief") composeSourceLetterFlow(model.letter, snapshot, template);
    validateBriefIntegrationModel(model, template, template === "brief");
    const blob = await renderDossierDocx(model, {
      allowUnacceptedModelIssues: true,
      ...(template === "brief" ? { cvPhotoCropFallback: "brief-preview" as const } : {}),
      onDecorationFailure: (id) => {
        throw new Error(
          `Brief DOCX Next: Gestaltungselement «${id}» konnte nicht erstellt werden.`,
        );
      },
    });
    unchanged();
    fonts.verify();
    return { blob, snapshot, metrics, model, interiorMetrics, cvPersonalHeaderMetrics };
  } finally {
    fonts.dispose();
  }
}

export async function downloadSavedBriefDocxNext() {
  const { blob, snapshot } = await createSavedBriefDocxNext();
  const author = [snapshot.cover.data.vorname, snapshot.cover.data.nachname]
    .filter(Boolean)
    .join(" ");
  downloadBlob(blob, `${safeFileName(`Bewerbungsdossier-${author || "Brief"}-Brief-Test`)}.docx`);
}

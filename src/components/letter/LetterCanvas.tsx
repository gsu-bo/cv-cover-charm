import { NEON_INTERIOR } from "@/lib/neon-interior";
import { usesCompleteLetterFlow } from "./complete-body";
import { LETTER_FIELD_IDS, semanticListItemIds } from "@/lib/dossier-semantic-fields";
import { type ReactNode, useEffect, useMemo, useRef } from "react";
import { FONT_STACKS } from "@/components/cover/types";
import { onColorRoles } from "@/components/cv/palette";
import { DossierHeaderFooterChrome } from "@/components/dossier/DossierHeaderFooterChrome";
import type { DossierChromeContact, DossierChromeOptions } from "@/lib/dossier-chrome";
import {
  resolveDossierChromeDocumentContent,
  withDossierChromeDocumentContent,
} from "@/lib/dossier-chrome-content";
import { dossierThemeCssVariables, effectiveDossierFont } from "@/lib/dossier-theme";
import {
  defaultHeaderModeForTemplate,
  defaultFooterModeForTemplate,
  resolveTemplateChromeOptions,
} from "@/lib/template-chrome";
import { letterPageGeometry, visibleLetterAttachments } from "./layout-system";
import {
  DEFAULT_LETTER_CLOSING_GAP_MM,
  DEFAULT_LETTER_SIGNATURE_GAP_MM,
  LETTER_BODY_FONT_SIZE_MAX,
  LETTER_BODY_FONT_SIZE_MIN,
  LETTER_ROLE_FONT_SIZE_MAX,
  LETTER_ROLE_FONT_SIZE_MIN,
  normalizeLetterMotifOpacity,
  normalizeLetterSpacingMm,
  letterAttachmentValues,
  type LetterData,
  type LetterDesign,
  type LetterFlowImage,
  type LetterRoleTypography,
} from "./types";
import { letterRichHtml, plainTextToRichHtml } from "./rich-text";
import { LetterFlowImages } from "./LetterFlowImages";
import { LetterSheetBackground } from "./LetterSheetBackground";
import {
  normalizeLetterPaperColor,
  resolveLetterPalette,
  resolveLetterPaperColor,
} from "./letter-paper";
import {
  isWarmFirstPageCompactHeader,
  WARM_FIRST_PAGE_HEADER_HEIGHT_MM,
} from "./warm-letter-layout";
import "./fresh-letter-integrity.css";
import "./letter-user-typography.css";

function Lines({
  values,
  fieldIds,
  align = "left",
}: {
  values: Array<string | undefined>;
  fieldIds?: string[];
  align?: "left" | "right";
}) {
  const visible = values
    .map((value, index) => ({ value, fieldId: fieldIds?.[index] }))
    .filter(({ value }) => !!value?.trim());
  if (!visible.length) return null;
  return (
    <div style={{ textAlign: align }}>
      {visible.map(({ value, fieldId }, index) => (
        <div key={fieldId ?? index} data-dossier-field-id={fieldId}>
          {value}
        </div>
      ))}
    </div>
  );
}

function Separator({ color, marker }: { color: string; marker: string }) {
  return (
    <hr
      data-letter-pdf-rule={marker}
      className="my-[4mm] border-0 border-t"
      style={{ borderColor: color, opacity: 0.72 }}
    />
  );
}

/** Legacy/SSR adapter only. Live DossierChromeState is the single source of truth. */
function legacyChromeFromDesign(design: LetterDesign): DossierChromeOptions {
  return {
    headerMode: design.headerMode ?? defaultHeaderModeForTemplate(design.template),
    headerDifferentFirstPage: design.headerDifferentFirstPage,
    headerShowName: design.headerShowName !== false,
    headerShowAddress: design.headerShowAddress !== false,
    headerShowPhone: design.headerShowPhone !== false,
    headerShowEmail: design.headerShowEmail !== false,
    headerHeightMm: design.headerHeightMm ?? null,
    headerGapMm: 12,
    headerTextLayout: design.headerTextLayout === "inline" ? "inline" : "stacked",
    headerBackgroundColor: design.headerBackgroundColor ?? null,
    headerGradientColor: design.headerGradientColor ?? null,
    footerMode:
      design.footerMode === "attachments"
        ? "details"
        : design.footerMode === "none"
          ? "none"
          : design.footerMode === "compact"
            ? "compact"
            : defaultFooterModeForTemplate(design.template),
    footerHeightMm: design.footerHeightMm ?? null,
    footerTextLayout: design.footerTextLayout === "stacked" ? "stacked" : "inline",
    footerBackgroundColor: design.footerBackgroundColor ?? null,
    footerGradientColor: design.footerGradientColor ?? null,
    borderEnabled: design.chromeBorderEnabled === true,
    borderColor: design.chromeBorderColor ?? null,
    borderWidthMm: design.chromeBorderWidthMm ?? 0.6,
    textFont: design.chromeTextFont ?? null,
  };
}

function resolveLetterChrome(
  design: LetterDesign,
  chromeOptions?: DossierChromeOptions,
): DossierChromeOptions {
  const requested = chromeOptions ?? legacyChromeFromDesign(design);
  return resolveTemplateChromeOptions(design.template, design.colors, requested);
}

function roleSize(value?: LetterRoleTypography): number | undefined {
  if (typeof value?.fontSizePt !== "number" || !Number.isFinite(value.fontSizePt)) return undefined;
  return Math.max(LETTER_ROLE_FONT_SIZE_MIN, Math.min(LETTER_ROLE_FONT_SIZE_MAX, value.fontSizePt));
}

function roleColor(value?: LetterRoleTypography): string | undefined {
  const color = value?.color?.trim();
  return color && /^#[0-9a-f]{6}$/i.test(color) ? color : undefined;
}

export function LetterCanvas({
  data,
  design,
  exportMode = false,
  chromeOptions,
  chromeContact,
  onOverflowChange,
  onImageChange,
  onImageRemove,
  freeElementLayer,
  ariaLabel = "Vorschau Motivationsschreiben",
}: {
  data: LetterData;
  design: LetterDesign;
  exportMode?: boolean;
  chromeOptions?: DossierChromeOptions;
  chromeContact?: DossierChromeContact;
  onOverflowChange?: (overflow: boolean) => void;
  onImageChange?: (id: string, patch: Partial<LetterFlowImage>) => void;
  onImageRemove?: (id: string) => void;
  ariaLabel?: string;
  freeElementLayer?: ReactNode;
}) {
  const chromeDocumentContent = useMemo(
    () => resolveDossierChromeDocumentContent(design.chromeContent, "Motivationsschreiben"),
    [design.chromeContent],
  );
  const chrome = useMemo(
    () =>
      withDossierChromeDocumentContent(
        resolveLetterChrome(design, chromeOptions),
        chromeDocumentContent,
      ),
    [design, chromeOptions, chromeDocumentContent],
  );
  const effectiveDesign = useMemo<LetterDesign>(
    () => ({
      ...design,
      headerMode: chrome.headerMode,
      headerDifferentFirstPage: chrome.headerDifferentFirstPage,
      headerShowName: chrome.headerShowName,
      headerShowAddress: chrome.headerShowAddress,
      headerShowPhone: chrome.headerShowPhone,
      headerShowEmail: chrome.headerShowEmail,
      headerHeightMm: chrome.headerHeightMm,
      headerTextLayout: chrome.headerTextLayout,
      headerBackgroundColor: chrome.headerBackgroundColor,
      headerGradientColor: chrome.headerGradientColor,
      footerMode:
        chrome.footerMode === "details"
          ? "attachments"
          : chrome.footerMode === "none"
            ? "none"
            : "compact",
      footerHeightMm: chrome.footerHeightMm,
      footerTextLayout: chrome.footerTextLayout,
      footerBackgroundColor: chrome.footerBackgroundColor,
      footerGradientColor: chrome.footerGradientColor,
      chromeBorderEnabled: chrome.borderEnabled,
      chromeBorderColor: chrome.borderColor,
      chromeBorderWidthMm: chrome.borderWidthMm,
      chromeTextFont: chrome.textFont,
    }),
    [chrome, design],
  );
  const geometry = letterPageGeometry(data, effectiveDesign, { chromeOptions: chrome });
  const contentWidthMm = geometry.content.width;
  const palette = resolveLetterPalette(design);
  const paperColor = resolveLetterPaperColor(design);
  const paperColorOverride = normalizeLetterPaperColor(design.paperColor);
  const motifOpacity = normalizeLetterMotifOpacity(design.bgOpacity);
  const resolvedFont =
    design.template === "brief" ? design.font : (design.fontOverride ?? design.font);
  const fontFamily =
    design.template === "brief"
      ? FONT_STACKS[design.font]
      : effectiveDossierFont(design.template, design.fontOverride);
  const senderAlign = design.senderAlign ?? "left";
  const recipientAlign = design.recipientAlign ?? "left";
  const dateAlign = design.dateAlign ?? "left";
  const senderIntegrated = geometry.effectiveHeaderMode === "contact";
  const warmCompactHeader = isWarmFirstPageCompactHeader(
    design.template,
    geometry.effectiveHeaderMode,
    geometry.pageIndex,
  );
  const warmPrimary =
    design.colors.primary ?? design.colors.accent ?? design.colors.secondary ?? palette.accent;
  const warmHeaderInk = onColorRoles(
    warmPrimary,
    design.colors.secondary ?? design.colors.accent ?? palette.accent,
  ).ink;
  const senderOffsetY = chrome.headerContentOffsetYMm ?? 0;
  const recipientOffsetY = chrome.letterRecipientOffsetYMm ?? 0;
  const senderTransform = senderOffsetY === 0 ? undefined : `translateY(${senderOffsetY}mm)`;
  const recipientTransform =
    recipientOffsetY === 0 ? undefined : `translateY(${recipientOffsetY}mm)`;
  const recipientTopMargin = senderIntegrated
    ? "mt-[1mm]"
    : warmCompactHeader
      ? "mt-0"
      : "mt-[6mm]";
  const beilagen = visibleLetterAttachments(data);
  const showBeilagen = data.showBeilagen !== false && beilagen.length > 0;
  const showBeilagenInBody = showBeilagen && geometry.requestedFooterMode !== "attachments";
  const closingGapMm = normalizeLetterSpacingMm(data.grussAbstandMm, DEFAULT_LETTER_CLOSING_GAP_MM);
  const signatureGapMm = normalizeLetterSpacingMm(
    data.unterschriftAbstandMm,
    DEFAULT_LETTER_SIGNATURE_GAP_MM,
  );
  const placeholder =
    "Hier entsteht dein persönliches Motivationsschreiben. Erkläre, weshalb du dich für diesen Beruf und diesen Lehrbetrieb interessierst und was du mitbringst.";
  const bodyHtml = data.richTextHtml?.trim()
    ? letterRichHtml(data.richTextHtml, data.text)
    : data.text
      ? plainTextToRichHtml(data.text)
      : exportMode
        ? ""
        : plainTextToRichHtml(placeholder);
  const textLayerRef = useRef<HTMLDivElement>(null);

  const senderTypography = design.senderTypography;
  const recipientTypography = design.recipientTypography;
  const subjectTypography = design.subjectTypography;
  const senderSize = roleSize(senderTypography);
  const recipientSize = roleSize(recipientTypography);
  const subjectSize = roleSize(subjectTypography);
  const bodySize =
    typeof design.bodyFontSizePt === "number" && Number.isFinite(design.bodyFontSizePt)
      ? Math.max(
          LETTER_BODY_FONT_SIZE_MIN,
          Math.min(LETTER_BODY_FONT_SIZE_MAX, design.bodyFontSizePt),
        )
      : undefined;
  const senderColor = roleColor(senderTypography);
  const recipientColor = roleColor(recipientTypography);
  const subjectColor = roleColor(subjectTypography);

  useEffect(() => {
    if (!onOverflowChange) return;
    const textLayer = textLayerRef.current;
    if (!textLayer) return;

    let cancelled = false;
    let frame: number;
    const measure = () => {
      if (!cancelled) onOverflowChange(textLayer.scrollHeight > textLayer.clientHeight + 1);
    };
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(measure);
    });
    const observer = new ResizeObserver(measure);
    observer.observe(textLayer);
    void document.fonts?.ready.then(measure);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [bodyHtml, data, effectiveDesign, onOverflowChange]);

  return (
    <article
      data-letter-canvas
      data-dossier-template={design.template}
      data-letter-page
      data-letter-template={design.template}
      data-letter-header-mode={geometry.effectiveHeaderMode}
      data-letter-requested-header-mode={geometry.requestedHeaderMode}
      data-letter-footer-mode={geometry.effectiveFooterMode}
      data-letter-requested-footer-mode={geometry.requestedFooterMode}
      data-letter-layout-archetype={geometry.archetype}
      data-letter-page-index={geometry.pageIndex}
      data-letter-final-page={geometry.finalPage ? "true" : "false"}
      data-letter-font={resolvedFont}
      data-letter-paper-color={paperColor}
      data-letter-text-color={palette.ink}
      data-letter-motif-opacity={motifOpacity}
      data-letter-font-source={
        design.template === "brief" ? "standalone" : design.fontOverride ? "override" : "dossier"
      }
      data-letter-user-sender-font={senderTypography?.font ? "true" : undefined}
      data-letter-user-sender-size={senderSize !== undefined ? "true" : undefined}
      data-letter-user-sender-color={senderColor ? "true" : undefined}
      data-letter-user-sender-weight={senderTypography?.bold === undefined ? undefined : "true"}
      data-letter-user-sender-style={senderTypography?.italic === undefined ? undefined : "true"}
      data-letter-user-sender-decoration={
        senderTypography?.underline === undefined ? undefined : "true"
      }
      data-letter-user-recipient-font={recipientTypography?.font ? "true" : undefined}
      data-letter-user-recipient-size={recipientSize !== undefined ? "true" : undefined}
      data-letter-user-recipient-color={recipientColor ? "true" : undefined}
      data-letter-user-recipient-weight={
        recipientTypography?.bold === undefined ? undefined : "true"
      }
      data-letter-user-recipient-style={
        recipientTypography?.italic === undefined ? undefined : "true"
      }
      data-letter-user-recipient-decoration={
        recipientTypography?.underline === undefined ? undefined : "true"
      }
      data-letter-user-subject-font={subjectTypography?.font ? "true" : undefined}
      data-letter-user-subject-size={subjectSize !== undefined ? "true" : undefined}
      data-letter-user-subject-color={subjectColor ? "true" : undefined}
      data-letter-user-subject-weight={subjectTypography?.bold === undefined ? undefined : "true"}
      data-letter-user-subject-style={subjectTypography?.italic === undefined ? undefined : "true"}
      data-letter-user-subject-decoration={
        subjectTypography?.underline === undefined ? undefined : "true"
      }
      data-letter-user-body-font={design.bodyFont ? "true" : undefined}
      data-letter-user-body-size={bodySize !== undefined ? "true" : undefined}
      className="relative h-[1123px] w-[794px] overflow-hidden bg-white shadow-xl"
      style={
        {
          ...dossierThemeCssVariables(design.template, design.fontOverride),
          "--dossier-font": fontFamily,
          "--cover-paper": paperColor,
          "--cover-primary": design.colors.primary ?? design.colors.accent ?? palette.ink,
          "--cover-secondary": design.colors.secondary ?? design.colors.accent ?? palette.ink,
          "--cover-accent": palette.accent,
          "--cover-ink": palette.ink,
          color: palette.ink,
          fontFamily,
          backgroundColor: paperColor,
          "--dossier-motif-opacity": String(motifOpacity),
          "--letter-content-top": `${geometry.content.top}mm`,
          "--letter-user-sender-font": senderTypography?.font
            ? FONT_STACKS[senderTypography.font]
            : undefined,
          "--letter-user-sender-size": senderSize !== undefined ? `${senderSize}pt` : undefined,
          "--letter-user-sender-color": senderColor,
          "--letter-user-sender-weight":
            senderTypography?.bold === undefined
              ? undefined
              : senderTypography.bold
                ? "700"
                : "400",
          "--letter-user-sender-style":
            senderTypography?.italic === undefined
              ? undefined
              : senderTypography.italic
                ? "italic"
                : "normal",
          "--letter-user-sender-decoration":
            senderTypography?.underline === undefined
              ? undefined
              : senderTypography.underline
                ? "underline"
                : "none",
          "--letter-user-recipient-font": recipientTypography?.font
            ? FONT_STACKS[recipientTypography.font]
            : undefined,
          "--letter-user-recipient-size":
            recipientSize !== undefined ? `${recipientSize}pt` : undefined,
          "--letter-user-recipient-color": recipientColor,
          "--letter-user-recipient-weight":
            recipientTypography?.bold === undefined
              ? undefined
              : recipientTypography.bold
                ? "700"
                : "400",
          "--letter-user-recipient-style":
            recipientTypography?.italic === undefined
              ? undefined
              : recipientTypography.italic
                ? "italic"
                : "normal",
          "--letter-user-recipient-decoration":
            recipientTypography?.underline === undefined
              ? undefined
              : recipientTypography.underline
                ? "underline"
                : "none",
          "--letter-user-subject-font": subjectTypography?.font
            ? FONT_STACKS[subjectTypography.font]
            : undefined,
          "--letter-user-subject-size": subjectSize !== undefined ? `${subjectSize}pt` : undefined,
          "--letter-user-subject-color": subjectColor,
          "--letter-user-subject-weight":
            subjectTypography?.bold === undefined
              ? undefined
              : subjectTypography.bold
                ? "700"
                : "400",
          "--letter-user-subject-style":
            subjectTypography?.italic === undefined
              ? undefined
              : subjectTypography.italic
                ? "italic"
                : "normal",
          "--letter-user-subject-decoration":
            subjectTypography?.underline === undefined
              ? undefined
              : subjectTypography.underline
                ? "underline"
                : "none",
          "--letter-user-body-font": design.bodyFont ? FONT_STACKS[design.bodyFont] : undefined,
          "--letter-user-body-size": bodySize !== undefined ? `${bodySize}pt` : undefined,
        } as React.CSSProperties
      }
      aria-label={ariaLabel}
    >
      <LetterSheetBackground
        template={design.template}
        colors={design.colors}
        pageIndex={geometry.pageIndex}
        headerMode={geometry.effectiveHeaderMode}
        paperColor={paperColorOverride}
      />

      <DossierHeaderFooterChrome
        scope="letter"
        template={design.template}
        colors={design.colors}
        contact={
          chromeContact ?? {
            name: data.absenderName,
            address: data.absenderAdresse,
            place: data.absenderPlzOrt,
            phone: data.absenderTelefon,
            email: data.absenderEmail,
          }
        }
        pageIndex={geometry.pageIndex}
        options={chrome}
        documentContent={chromeDocumentContent}
        footerHeightMm={geometry.footer.height}
        footerLabel="Beilagen"
        footerDetails={geometry.footer.showAttachments ? beilagen : []}
        pageText={
          warmCompactHeader
            ? [
                {
                  selector: '[data-letter-warm-sender] [data-letter-pdf-text="sender"]',
                  text: [
                    data.absenderName,
                    data.absenderAdresse,
                    data.absenderPlzOrt,
                    data.absenderTelefon,
                    data.absenderEmail,
                  ].join(""),
                },
              ]
            : undefined
        }
        headerFontOverride={senderTypography?.font}
        footerFontOverride={design.attachmentsFont}
      />

      {warmCompactHeader ? (
        <div
          data-letter-warm-sender
          data-letter-section="sender"
          className="absolute z-[4] flex items-center text-[9.3pt] leading-[1.42]"
          style={{
            left: `${geometry.content.left}mm`,
            top: 0,
            width: "82mm",
            height: `${WARM_FIRST_PAGE_HEADER_HEIGHT_MM}mm`,
            boxSizing: "border-box",
            color: warmHeaderInk,
            textAlign: senderAlign,
            transform: senderTransform,
          }}
        >
          <div data-letter-pdf-text="sender" className="w-full min-w-0">
            {data.absenderName?.trim() ? (
              <div
                data-dossier-field-id={LETTER_FIELD_IDS.absenderName}
                className="mb-[1mm] text-[11pt] font-semibold leading-[1.25]"
              >
                {data.absenderName}
              </div>
            ) : null}
            <Lines
              values={[
                data.absenderAdresse,
                data.absenderPlzOrt,
                data.absenderTelefon,
                data.absenderEmail,
              ]}
              align={senderAlign}
            />
          </div>
        </div>
      ) : null}

      <div
        ref={textLayerRef}
        data-letter-text-layer
        data-letter-content-box={`${geometry.content.left},${geometry.content.top},${geometry.content.right},${geometry.content.bottom}`}
        className="absolute flex flex-col"
        style={{
          zIndex: freeElementLayer ? 3 : undefined,
          left: `${geometry.content.left}mm`,
          right: `${geometry.content.right}mm`,
          top: `${geometry.content.top}mm`,
          bottom: `${geometry.content.bottom}mm`,
          fontSize: "10.5pt",
          lineHeight: 1.48,
        }}
      >
        {!senderIntegrated && !warmCompactHeader ? (
          <>
            <div
              data-letter-section="sender"
              className="text-[9.5pt] leading-[1.45]"
              style={{ textAlign: senderAlign, transform: senderTransform }}
            >
              <div data-letter-pdf-text="sender">
                <Lines
                  values={[
                    data.absenderName,
                    data.absenderAdresse,
                    data.absenderPlzOrt,
                    data.absenderTelefon,
                    data.absenderEmail,
                  ]}
                  align={senderAlign}
                />
              </div>
            </div>
            {design.ruleAfterSender ? <Separator color={palette.accent} marker="sender" /> : null}
          </>
        ) : null}

        <div
          data-letter-section="recipient"
          className={`${recipientTopMargin} min-h-[24mm] text-[10pt] leading-[1.45]`}
          style={{ textAlign: recipientAlign, transform: recipientTransform }}
        >
          <div data-letter-pdf-text="recipient">
            <Lines
              fieldIds={[
                LETTER_FIELD_IDS.empfaengerFirma,
                LETTER_FIELD_IDS.empfaengerName,
                LETTER_FIELD_IDS.empfaengerAdresse,
                LETTER_FIELD_IDS.empfaengerPlzOrt,
              ]}
              values={[
                data.empfaengerFirma,
                data.empfaengerName,
                data.empfaengerAdresse,
                data.empfaengerPlzOrt,
              ]}
              align={recipientAlign}
            />
          </div>
        </div>

        {design.ruleAfterRecipient ? <Separator color={palette.accent} marker="recipient" /> : null}

        <div
          data-letter-section="date"
          data-letter-pdf-text="date"
          className="mt-[4mm] text-[9.5pt] leading-[1.45]"
          style={{
            color: palette.muted,
            textAlign: dateAlign,
            fontFamily: design.dateFont ? FONT_STACKS[design.dateFont] : undefined,
            fontSize:
              design.dateFontSizePt !== undefined ? `${design.dateFontSizePt}pt` : undefined,
          }}
        >
          <div>
            <span data-dossier-field-id={LETTER_FIELD_IDS.ort}>{data.ort}</span>
            {data.ort && data.datum ? ", " : ""}
            <span data-dossier-field-id={LETTER_FIELD_IDS.datum}>{data.datum}</span>
          </div>
        </div>

        <div className="mt-[7mm]">
          <div
            data-dossier-field-id={LETTER_FIELD_IDS.betreff}
            data-letter-pdf-text="subject"
            className="text-[12pt] font-semibold leading-tight"
            style={
              design.template === "neon"
                ? {
                    fontSize:
                      subjectSize === undefined ? `${NEON_INTERIOR.subjectPt}pt` : undefined,
                    color: subjectColor ? undefined : NEON_INTERIOR.violet,
                  }
                : undefined
            }
          >
            {data.betreff || (exportMode ? "" : "Bewerbung um eine Lehrstelle als …")}
          </div>
          {design.ruleAfterSubject ? (
            <Separator color={palette.accent} marker="subject" />
          ) : (
            <div className="h-[8mm]" aria-hidden="true" />
          )}

          <div data-letter-flow-zone>
            {!usesCompleteLetterFlow(data) && (
              <p
                data-dossier-field-id={LETTER_FIELD_IDS.anrede}
                data-letter-pdf-text="salutation"
                className="mb-[5mm]"
                style={{
                  fontFamily: design.salutationFont
                    ? FONT_STACKS[design.salutationFont]
                    : undefined,
                  fontSize:
                    design.salutationFontSizePt !== undefined
                      ? `${design.salutationFontSizePt}pt`
                      : undefined,
                }}
              >
                {data.anrede || (exportMode ? "" : "Guten Tag")}
              </p>
            )}

            <LetterFlowImages
              images={data.images ?? []}
              contentWidthMm={contentWidthMm}
              exportMode={exportMode}
              onChange={onImageChange}
              onRemove={onImageRemove}
            />

            <div
              data-letter-pdf-richtext="body"
              className="text-[10.5pt] leading-[1.55] [&_div]:min-h-[1.55em] [&_p]:min-h-[1.55em] [&_hr]:my-[5mm] [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-current [&_hr]:opacity-50"
              dangerouslySetInnerHTML={{ __html: bodyHtml }}
            />

            {!usesCompleteLetterFlow(data) && (
              <div
                data-letter-closing-gap-mm={closingGapMm}
                style={{ marginTop: `${closingGapMm}mm` }}
              >
                <div
                  data-dossier-field-id={LETTER_FIELD_IDS.gruss}
                  data-letter-pdf-text="closing"
                  style={{
                    fontFamily: design.closingFont ? FONT_STACKS[design.closingFont] : undefined,
                    fontSize:
                      design.closingFontSizePt !== undefined
                        ? `${design.closingFontSizePt}pt`
                        : undefined,
                  }}
                >
                  {data.gruss || (exportMode ? "" : "Freundliche Grüsse")}
                </div>
                <div
                  data-dossier-field-id={LETTER_FIELD_IDS.unterschrift}
                  data-letter-pdf-text="signature"
                  data-letter-signature-gap-mm={signatureGapMm}
                  className="font-medium"
                  style={{
                    marginTop: `${signatureGapMm}mm`,
                    fontFamily: design.signatureFont
                      ? FONT_STACKS[design.signatureFont]
                      : undefined,
                    fontSize:
                      design.signatureFontSizePt !== undefined
                        ? `${design.signatureFontSizePt}pt`
                        : undefined,
                  }}
                >
                  {data.unterschrift || data.absenderName}
                </div>
              </div>
            )}

            {showBeilagenInBody ? (
              <div
                className="mt-[9mm] text-[10pt] leading-[1.45]"
                style={{
                  fontFamily: design.attachmentsFont
                    ? FONT_STACKS[design.attachmentsFont]
                    : undefined,
                  fontSize:
                    design.attachmentsFontSizePt !== undefined
                      ? `${design.attachmentsFontSizePt}pt`
                      : undefined,
                }}
              >
                <div data-letter-pdf-text="attachments-heading" className="font-semibold">
                  Beilagen
                </div>
                <div data-letter-pdf-text="attachments-body" className="mt-[1.5mm]">
                  <Lines
                    fieldIds={semanticListItemIds(
                      letterAttachmentValues(data).length,
                      data.attachmentIds,
                    )
                      .filter((_, index) => letterAttachmentValues(data)[index].trim())
                      .map((id) => `letter.attachment:${id}`)}
                    values={beilagen}
                  />
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
      {freeElementLayer}
    </article>
  );
}

import {
  WARM_COMPACT_CV_SUN, WARM_LARGE_SUN, WARM_SUN_RING, WARM_SUN_COLOR,
  WARM_SUN_TEMPLATE, warmSunOpacity,
} from "@/lib/warm-interior-sun";
import type { CSSProperties } from "react";
import { FONT_STACKS, type FontKey } from "@/components/cover/types";
import { cvPalette, onColorRoles } from "@/components/cv/palette";
import {
  effectiveDossierHeaderModeForOptions,
  hasReducedContinuationHeader,
  dossierFooterVisualHeightMmForOptions,
  dossierHeaderVisualHeightMmForOptions,
  type DossierChromeContact,
  type DossierChromeInlineSeparator,
  type DossierChromeOptions,
  type DossierChromeScope,
} from "@/lib/dossier-chrome";
import { getDossierPageMargins } from "@/lib/dossier-page-margins";
import type { DossierChromeDocumentContent } from "@/lib/dossier-chrome-content";
import { resolveTemplateChromeOptions } from "@/lib/template-chrome";
import { pdfChromeTextContract, type PdfChromeTextField } from "@/lib/pdf-chrome-text-contract";
import { dossierChromeFieldId } from "@/lib/dossier-semantic-fields";
import { automaticBorderColor, dossierChromePaletteDefaults } from "@/lib/dossier-chrome-colors";
import "./chrome-policy.css";
import "./chrome-template-surfaces.css";

function surfaceBackground(first: string, second: string | null): string {
  return second ? `linear-gradient(90deg, ${first}, ${second})` : first;
}

function normalizedHex(value: string | null | undefined): string | null {
  if (!value) return null;
  const color = value.trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(color) ? color : null;
}

type ContactRow = {
  key: "name" | "address" | "place" | "phone" | "email";
  value: string;
  strong: boolean;
};

function InlineContactSeparator({
  style,
  index,
  compact = false,
}: {
  style: DossierChromeInlineSeparator;
  index: number;
  compact?: boolean;
}) {
  if (index === 0) return null;

  if (style === "space") {
    return (
      <span aria-hidden="true" className="shrink-0" style={{ width: compact ? "3.5ch" : "5ch" }} />
    );
  }

  const symbol = style === "slash" ? "/" : style === "pipe" ? "|" : "·";
  return (
    <span
      aria-hidden="true"
      className="shrink-0"
      style={{
        marginInline: compact ? "1.05mm" : "1.5mm",
        opacity: style === "pipe" ? 0.45 : 0.58,
      }}
    >
      {symbol}
    </span>
  );
}

export function DossierHeaderFooterChrome({
  scope,
  template,
  colors,
  contact,
  pageIndex = 0,
  options,
  footerHeightMm,
  footerLabel,
  footerDetails = [],
  footerLeft,
  footerRight,
  documentContent,
  pageText = [],
  motifOpacity = 0.25,
  headerFontOverride,
  footerFontOverride,
}: {
  scope: DossierChromeScope;
  template: string;
  colors: Record<string, string>;
  contact: DossierChromeContact;
  pageIndex?: number;
  options: DossierChromeOptions;
  footerHeightMm?: number;
  footerLabel?: string;
  footerDetails?: string[];
  footerLeft?: string;
  footerRight?: string;
  documentContent?: DossierChromeDocumentContent;
  pageText?: readonly PdfChromeTextField[];
  motifOpacity?: number;
  headerFontOverride?: FontKey;
  footerFontOverride?: FontKey;
}) {
  colors = options.resolvedPalette?.colors ?? colors;
  const paletteTemplate = options.resolvedPalette?.template ?? template;
  const resolvedContact = contact;
  const headerMode = effectiveDossierHeaderModeForOptions(options, pageIndex);
  const differentFirstPage = options.headerDifferentFirstPage !== false;
  // Keep document-level template styling stable for the footer, while allowing
  // an explicitly selected continuation contact header to receive the same
  // template-derived contact treatment as a first-page contact header.
  const visualOptions =
    options.headerMode === "contact"
      ? resolveTemplateChromeOptions(template, colors, options)
      : options;
  const headerVisualOptions =
    headerMode === options.headerMode
      ? visualOptions
      : headerMode === "contact"
        ? resolveTemplateChromeOptions(template, colors, { ...options, headerMode })
        : visualOptions;
  const templateHeaderVisualOptions = resolveTemplateChromeOptions(template, colors, {
    ...options,
    headerBackgroundColor: null,
    headerGradientColor: null,
  });
  const hasHeaderSurface = Boolean(options.headerBackgroundColor || options.headerGradientColor);
  const headerHasCustomSurface =
    hasHeaderSurface &&
    (normalizedHex(options.headerBackgroundColor) !==
      normalizedHex(templateHeaderVisualOptions.headerBackgroundColor) ||
      normalizedHex(options.headerGradientColor) !==
        normalizedHex(templateHeaderVisualOptions.headerGradientColor));
  const continuationContact = hasReducedContinuationHeader(options, pageIndex);
  const sourcePalette = cvPalette(colors);
  const { header: primary, footer: secondary } = dossierChromePaletteDefaults(
    paletteTemplate,
    colors,
  );
  const headerBackground = headerVisualOptions.headerBackgroundColor ?? primary;
  const footerBackground = visualOptions.footerBackgroundColor ?? secondary;
  const headerRoles = onColorRoles(
    headerBackground,
    headerVisualOptions.headerGradientColor ?? secondary,
  );
  const footerRoles = onColorRoles(footerBackground, visualOptions.footerGradientColor ?? primary);
  const headerTextColor = options.headerTextColor ?? headerRoles.ink;
  const footerTextColor = options.footerTextColor ?? footerRoles.ink;
  const headerFontSizePt = options.headerFontSizePt ?? null;
  const footerFontSizePt = options.footerFontSizePt ?? null;
  const headerSurface = surfaceBackground(
    headerBackground,
    headerVisualOptions.headerGradientColor,
  );
  const footerSurface = surfaceBackground(footerBackground, visualOptions.footerGradientColor);
  const borderColor =
    visualOptions.borderColor ??
    automaticBorderColor({
      colors,
      headerBackground,
      headerGradient: headerVisualOptions.headerGradientColor,
      footerBackground,
      footerGradient: visualOptions.footerGradientColor,
      palette: sourcePalette,
    });
  const borderStyle = visualOptions.borderEnabled
    ? `${visualOptions.borderWidthMm}mm solid ${borderColor}`
    : undefined;
  const textFontFamily = visualOptions.textFont ? FONT_STACKS[visualOptions.textFont] : undefined;
  const headerTextFontFamily = headerFontOverride
    ? FONT_STACKS[headerFontOverride]
    : textFontFamily;
  const footerTextFontFamily = footerFontOverride
    ? FONT_STACKS[footerFontOverride]
    : textFontFamily;
  const headerVisualHeight = dossierHeaderVisualHeightMmForOptions(options, pageIndex);
  const compactFooterHeight = dossierFooterVisualHeightMmForOptions(options);
  const detailsHeight = options.footerHeightMm ?? footerHeightMm ?? 10;
  const letter = scope === "letter";
  const pageMargins = getDossierPageMargins(scope);
  const chromeContentLeftMm = pageMargins?.left ?? 24;
  const chromeContentRightMm = pageMargins?.right ?? 23;
  const warmLetterOwnsFirstPageHeader =
    letter && template === "freundlich" && pageIndex === 0 && headerMode === "compact";
  const resolvedFooterLeft = footerLeft;
  const cvPageNumberFooter =
    scope === "cv" && footerRight ? /^seite\s+\d+$/i.test(footerRight.trim()) : false;
  const resolvedFooterRight = cvPageNumberFooter ? undefined : footerRight;
  const headerTitle = documentContent?.headerTitle?.trim() ?? "";
  const headerText = documentContent?.headerText?.trim() ?? "";
  const footerTitle = documentContent?.footerTitle?.trim() ?? "";
  const footerText = documentContent?.footerText?.trim() ?? "";
  const headerDocumentContentMm = (headerTitle ? 5 : 0) + (headerText ? 4 : 0);
  const footerCustomValues = [footerTitle, footerText].filter((value): value is string => !!value);
  const contactRows = [
    options.headerShowName && resolvedContact.name
      ? { key: "name", value: resolvedContact.name, strong: true }
      : null,
    options.headerShowAddress && resolvedContact.address
      ? { key: "address", value: resolvedContact.address, strong: false }
      : null,
    options.headerShowAddress && resolvedContact.place
      ? { key: "place", value: resolvedContact.place, strong: false }
      : null,
    options.headerShowPhone && resolvedContact.phone
      ? { key: "phone", value: resolvedContact.phone, strong: false }
      : null,
    options.headerShowEmail && resolvedContact.email
      ? { key: "email", value: resolvedContact.email, strong: false }
      : null,
  ].filter((row): row is ContactRow => row !== null);
  const stackedName = contactRows.find((row) => row.key === "name");
  const stackedAddressRows = contactRows.filter(
    (row) => row.key === "address" || row.key === "place",
  );
  const stackedPhoneRows = contactRows.filter((row) => row.key === "phone" || row.key === "email");
  const stackedGroups = [stackedAddressRows, stackedPhoneRows].filter((rows) => rows.length > 0);
  const continuationRows = [
    options.headerShowName && resolvedContact.name
      ? { key: "name", value: resolvedContact.name, strong: true }
      : null,
    options.headerShowEmail && resolvedContact.email
      ? { key: "email", value: resolvedContact.email, strong: false }
      : null,
    options.headerShowPhone && resolvedContact.phone
      ? { key: "phone", value: resolvedContact.phone, strong: false }
      : null,
  ].filter((row): row is ContactRow => row !== null);
  const footerValues = [resolvedFooterLeft, resolvedFooterRight].filter(
    (value): value is string => !!value?.trim(),
  );
  const requiredText = [...pageText];
  if (headerMode === "contact") {
    const contactSelector = continuationContact
      ? "[data-dossier-continuation-contact]"
      : "[data-dossier-integrated-contact]";
    for (const row of continuationContact ? continuationRows : contactRows)
      requiredText.push({
        selector: `[data-dossier-chrome] ${contactSelector} [data-dossier-contact-field="${row.key}"]`,
        text: row.value,
      });
  }
  if (headerMode !== "none" && !continuationContact)
    requiredText.push(
      {
        selector: `[data-dossier-chrome] [data-dossier-field-id="${dossierChromeFieldId(scope, "header", "title")}"]`,
        text: headerTitle,
      },
      {
        selector: `[data-dossier-chrome] [data-dossier-field-id="${dossierChromeFieldId(scope, "header", "text")}"]`,
        text: headerText,
      },
    );
  if (options.footerMode === "compact")
    requiredText.push({
      selector: "[data-dossier-chrome] [data-dossier-footer-custom-content]",
      text: footerCustomValues.join("·"),
    });
  if (options.footerMode === "details") {
    const separator = options.footerTextLayout === "stacked" ? "" : "·";
    const text = footerCustomValues.length
      ? footerCustomValues.join(separator)
      : footerLabel && footerDetails.length
        ? footerLabel + footerDetails.join(options.footerTextLayout === "inline" ? "·" : "")
        : footerValues.join(separator);
    requiredText.push({ selector: '[data-dossier-chrome] [data-dossier-footer="details"]', text });
  }
  const stackedHeader = options.headerTextLayout === "stacked";
  /**
   * IMPORTANT — USER-APPROVED WARM CONTRACT, DO NOT NORMALIZE OR REMOVE:
   * Warm's first-page contact header owns these gold shapes. They must live in
   * the shared header layer (not behind it), otherwise generic opaque chrome
   * hides the decoration again in CV preview and PDF export.
   */
  const warmGold = colors.secondary || WARM_SUN_COLOR;
  const warmContactDecoration =
    template === WARM_SUN_TEMPLATE && pageIndex === 0 && headerMode === "contact";
  // Old saved icon selections are rendered as plain separators too.
  const inlineSeparator =
    options.headerInlineSeparator === "icons" ? "dot" : (options.headerInlineSeparator ?? "dot");
  const headerContentOffsetY = options.headerContentOffsetYMm ?? 0;
  const footerContentOffsetY = options.footerContentOffsetYMm ?? 0;
  const headerContentTransform =
    headerContentOffsetY === 0 ? undefined : `translateY(${headerContentOffsetY}mm)`;
  const footerContentTransform =
    footerContentOffsetY === 0 ? undefined : `translateY(${footerContentOffsetY}mm)`;

  return (
    <div
      data-dossier-chrome={scope}
      data-pdf-chrome-text={pdfChromeTextContract(requiredText)}
      data-dossier-template-chrome={template}
      data-dossier-header-custom-surface={headerHasCustomSurface ? "true" : "false"}
      data-dossier-footer-custom-surface={
        options.footerBackgroundColor || options.footerGradientColor ? "true" : "false"
      }
      data-dossier-header-mode={options.headerMode}
      data-dossier-effective-header-mode={headerMode}
      data-dossier-continuation-mode={
        pageIndex > 0 && differentFirstPage
          ? (options.headerContinuationMode ?? "legacy")
          : undefined
      }
      data-dossier-first-page-different={differentFirstPage ? "true" : "false"}
      data-dossier-footer-mode={options.footerMode}
      data-dossier-header-text-layout={options.headerTextLayout}
      data-dossier-header-inline-separator={inlineSeparator}
      data-dossier-footer-text-layout={options.footerTextLayout}
      data-dossier-header-text-color={options.headerTextColor ?? "automatic"}
      data-dossier-footer-text-color={options.footerTextColor ?? "automatic"}
      data-dossier-header-font-size={headerFontSizePt ?? "automatic"}
      data-dossier-footer-font-size={footerFontSizePt ?? "automatic"}
      data-dossier-border-enabled={visualOptions.borderEnabled ? "true" : "false"}
      data-dossier-border-color={borderColor}
      data-dossier-border-width-mm={visualOptions.borderWidthMm}
      data-dossier-chrome-font={visualOptions.textFont ?? "template"}
      data-dossier-content-left-mm={chromeContentLeftMm}
      data-dossier-content-right-mm={chromeContentRightMm}
      data-letter-chrome={letter ? "" : undefined}
      data-letter-header-mode={letter ? options.headerMode : undefined}
      className="pointer-events-none absolute inset-0 z-[3] overflow-hidden"
      style={
        {
          fontFamily: textFontFamily,
          "--chrome-primary": primary,
          "--chrome-secondary": colors.secondary ?? secondary,
          "--chrome-accent": colors.accent ?? secondary,
          "--chrome-paper": colors.bg ?? sourcePalette.paper,
          "--chrome-ink": colors.ink ?? sourcePalette.ink,
          "--dossier-semantic-contact-surface": headerSurface,
          "--dossier-semantic-contact-ink": headerTextColor,
        } as CSSProperties
      }
    >
      {headerMode === "compact" && !warmLetterOwnsFirstPageHeader ? (
        <div
          data-dossier-compact-header
          data-dossier-header-height-mm={headerVisualHeight}
          className="absolute inset-x-0 top-0"
          style={{
            height: `${headerVisualHeight}mm`,
            boxSizing: "border-box",
            background: headerSurface,
            borderBottom: borderStyle,
          }}
          aria-hidden="true"
        />
      ) : null}

      {scope === "cv" && template === WARM_SUN_TEMPLATE && pageIndex === 0 &&
      headerMode === "compact" && motifOpacity > 0 ? (
        <div
          data-warm-compact-cv-sun
          className="absolute rounded-full"
          style={{
            width: `${WARM_COMPACT_CV_SUN.diameterMm}mm`,
            height: `${WARM_COMPACT_CV_SUN.diameterMm}mm`,
            right: `${WARM_COMPACT_CV_SUN.rightMm}mm`,
            top: `${WARM_COMPACT_CV_SUN.topMm}mm`,
            backgroundColor: warmGold,
            opacity: warmSunOpacity(motifOpacity),
          }}
          aria-hidden="true"
        />
      ) : null}

      {headerMode === "contact" ? (
        continuationContact ? (
          <div
            data-dossier-continuation-contact-header
            data-dossier-header-height-mm={headerVisualHeight}
            data-cv-continuation-header={scope === "cv" ? "" : undefined}
            data-letter-continuation-header={letter ? "" : undefined}
            className="absolute inset-x-0 top-0 flex items-center"
            style={{
              height: `${headerVisualHeight}mm`,
              padding: `0 ${chromeContentRightMm}mm 0 ${chromeContentLeftMm}mm`,
              boxSizing: "border-box",
              background: headerSurface,
              borderBottom: borderStyle,
              color: headerTextColor,
              fontFamily: headerTextFontFamily,
              fontSize: `${headerFontSizePt ?? 7.6}pt`,
              lineHeight: 1.1,
            }}
          >
            <div
              data-dossier-continuation-contact
              className="flex min-w-0 flex-1 flex-wrap items-center justify-center text-center opacity-95"
              style={{
                overflowWrap: "anywhere",
                // An A4 continuation begins flush at page top. Without this
                // inset, tall contact glyphs overhang the preceding page.
                transform: letter
                  ? `translateY(calc(3mm + ${headerContentOffsetY}mm))`
                  : headerContentTransform,
              }}
            >
              {continuationRows.map((row, index) => (
                <span key={row.key} className="inline-flex min-w-0 items-center">
                  <InlineContactSeparator style={inlineSeparator} index={index} compact />
                  <span
                    data-dossier-contact-field={row.key}
                    className={row.strong ? "min-w-0 font-semibold" : "min-w-0"}
                  >
                    {row.value}
                  </span>
                </span>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div
              data-dossier-contact-header-background
              data-dossier-header-height-mm={headerVisualHeight}
              className="absolute inset-x-0 top-0"
              style={{
                height: `${headerVisualHeight}mm`,
                boxSizing: "border-box",
                background: headerSurface,
                borderBottom: borderStyle,
                overflow: warmContactDecoration ? "hidden" : undefined,
              }}
              aria-hidden="true"
            >
              {warmContactDecoration ? (
                <>
                  <div
                    data-warm-contact-gold-ring
                    className="absolute rounded-full"
                    style={{
                      width: `${WARM_SUN_RING.diameterMm}mm`,
                      height: `${WARM_SUN_RING.diameterMm}mm`,
                      right: `${WARM_SUN_RING.rightMm}mm`,
                      top: `${WARM_SUN_RING.topMm}mm`,
                      border: `${WARM_SUN_RING.strokeMm}mm solid ${warmGold}`,
                      boxSizing: "border-box",
                      opacity: 0.78,
                    }}
                  />
                  <div
                    data-warm-contact-gold-orb
                    className="absolute rounded-full"
                    style={{
                      width: `${WARM_LARGE_SUN.diameterMm}mm`,
                      height: `${WARM_LARGE_SUN.diameterMm}mm`,
                      right: `${WARM_LARGE_SUN.rightMm}mm`,
                      top: `${WARM_LARGE_SUN.topMm}mm`,
                      backgroundColor: warmGold,
                      opacity: 0.9,
                    }}
                  />
                </>
              ) : null}
            </div>
            <div
              data-dossier-integrated-contact
              data-letter-integrated-contact={letter ? "" : undefined}
              className="absolute inset-x-0 top-0 flex"
              style={{
                height: `${headerVisualHeight}mm`,
                padding: stackedHeader
                  ? `${1 + headerDocumentContentMm}mm ${chromeContentRightMm}mm 1mm ${chromeContentLeftMm}mm`
                  : `${2 + headerDocumentContentMm}mm ${chromeContentRightMm}mm 2mm ${chromeContentLeftMm}mm`,
                boxSizing: "border-box",
                color: headerTextColor,
                fontFamily: headerTextFontFamily,
                fontSize: `${headerFontSizePt ?? (stackedHeader ? 8 : 8.5)}pt`,
                lineHeight: stackedHeader ? 1.08 : 1.18,
                overflow: "hidden",
              }}
            >
              {stackedHeader ? (
                <div
                  data-dossier-stacked-contact
                  className="my-auto min-w-0"
                  style={{ overflowWrap: "anywhere", transform: headerContentTransform }}
                >
                  {stackedName ? (
                    <div
                      data-dossier-contact-field="name"
                      className="font-semibold"
                      style={{
                        fontSize: `${headerFontSizePt ?? 9.5}pt`,
                        marginBottom: "0.2mm",
                      }}
                    >
                      {stackedName.value}
                    </div>
                  ) : null}
                  {stackedGroups.map((rows) => (
                    <div
                      key={rows.map((row) => row.key).join("-")}
                      className="flex min-w-0 flex-wrap items-center opacity-95"
                    >
                      {rows.map((row, index) => (
                        <span key={row.key} className="inline-flex min-w-0 items-center">
                          <InlineContactSeparator style={inlineSeparator} index={index} compact />
                          <span
                            data-dossier-contact-field={row.key}
                            className="min-w-0"
                            style={{ overflowWrap: "anywhere" }}
                          >
                            {row.value}
                          </span>
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  data-dossier-inline-contact
                  className="my-auto flex min-w-0 flex-1 flex-wrap items-center justify-center gap-y-[0.8mm] text-center"
                  style={{ overflowWrap: "anywhere", transform: headerContentTransform }}
                >
                  {contactRows.map((row, index) => (
                    <span key={row.key} className="inline-flex min-w-0 items-center">
                      <InlineContactSeparator style={inlineSeparator} index={index} />
                      <span
                        data-dossier-contact-field={row.key}
                        className={row.strong ? "min-w-0 font-semibold" : "min-w-0 opacity-95"}
                        style={{ overflowWrap: "anywhere" }}
                      >
                        {row.value}
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </>
        )
      ) : null}

      {headerMode !== "none" && !continuationContact && (headerTitle || headerText) ? (
        <div
          data-dossier-header-document-content
          className="absolute inset-x-0 top-0 flex min-w-0 flex-col justify-start"
          style={{
            height: `${headerVisualHeight}mm`,
            padding: `1.1mm ${chromeContentRightMm}mm 0 ${chromeContentLeftMm}mm`,
            boxSizing: "border-box",
            color: headerTextColor,
            fontFamily: headerTextFontFamily,
            lineHeight: 1.05,
            overflow: "hidden",
            transform: headerContentTransform,
          }}
        >
          {headerTitle ? (
            <div
              data-dossier-header-title
              data-dossier-field-id={dossierChromeFieldId(scope, "header", "title")}
              className="truncate font-semibold"
              style={{ fontSize: `${headerFontSizePt ?? 7.6}pt` }}
            >
              {headerTitle}
            </div>
          ) : null}
          {headerText ? (
            <div
              data-dossier-header-custom-text
              data-dossier-field-id={dossierChromeFieldId(scope, "header", "text")}
              className="truncate opacity-95"
              style={{ fontSize: `${headerFontSizePt ?? 6.6}pt` }}
            >
              {headerText}
            </div>
          ) : null}
        </div>
      ) : null}

      {options.footerMode === "compact" ? (
        <div
          data-dossier-footer="compact"
          data-dossier-footer-height-mm={compactFooterHeight}
          data-letter-footer={letter ? "compact" : undefined}
          data-letter-footer-height-mm={letter ? compactFooterHeight : undefined}
          className="absolute inset-x-0 bottom-0"
          style={{
            height: `${compactFooterHeight}mm`,
            boxSizing: "border-box",
            background: footerSurface,
            borderTop: borderStyle,
            opacity: 1,
          }}
          aria-hidden="true"
        />
      ) : null}

      {options.footerMode === "compact" && footerCustomValues.length ? (
        <div
          data-dossier-footer-custom-content
          className="absolute inset-x-0 bottom-0 flex min-w-0 items-center"
          style={{
            height: `${compactFooterHeight}mm`,
            padding: `0 ${chromeContentRightMm}mm 0 ${chromeContentLeftMm}mm`,
            boxSizing: "border-box",
            color: footerTextColor,
            fontFamily: footerTextFontFamily,
            fontSize: `${footerFontSizePt ?? 6.6}pt`,
            overflow: "hidden",
            transform: footerContentTransform,
          }}
        >
          {footerTitle ? (
            <span
              data-dossier-field-id={dossierChromeFieldId(scope, "footer", "title")}
              className="shrink-0 font-semibold"
            >
              {footerTitle}
            </span>
          ) : null}
          {footerTitle && footerText ? <span className="mx-[1.2mm] opacity-60">·</span> : null}
          {footerText ? (
            <span
              data-dossier-field-id={dossierChromeFieldId(scope, "footer", "text")}
              className="min-w-0 truncate opacity-95"
            >
              {footerText}
            </span>
          ) : null}
        </div>
      ) : null}

      {options.footerMode === "details" ? (
        <div
          data-dossier-footer="details"
          data-dossier-footer-height-mm={detailsHeight}
          data-letter-footer={letter ? "attachments" : undefined}
          data-letter-footer-height-mm={letter ? detailsHeight : undefined}
          className="absolute inset-x-0 bottom-0 leading-[1.3]"
          style={
            {
              height: `${detailsHeight}mm`,
              "--dossier-semantic-footer-surface": footerSurface,
              "--dossier-semantic-footer-ink": footerTextColor,
              padding: `2.2mm ${chromeContentRightMm}mm 2.2mm ${chromeContentLeftMm}mm`,
              boxSizing: "border-box",
              background: footerSurface,
              borderTop: borderStyle,
              color: footerTextColor,
              fontFamily: footerTextFontFamily,
              fontSize: `${footerFontSizePt ?? 8.5}pt`,
              overflow: "hidden",
            } as CSSProperties
          }
        >
          {footerCustomValues.length ? (
            options.footerTextLayout === "stacked" ? (
              <div
                data-dossier-footer-custom-content
                className="flex h-full min-w-0 flex-col justify-center"
                style={{ transform: footerContentTransform }}
              >
                {footerTitle ? (
                  <div
                    data-dossier-field-id={dossierChromeFieldId(scope, "footer", "title")}
                    className="font-semibold"
                  >
                    {footerTitle}
                  </div>
                ) : null}
                {footerText ? (
                  <div
                    data-dossier-field-id={dossierChromeFieldId(scope, "footer", "text")}
                    className="min-w-0 break-words opacity-95"
                  >
                    {footerText}
                  </div>
                ) : null}
              </div>
            ) : (
              <div
                data-dossier-footer-custom-content
                className="flex h-full min-w-0 items-center"
                style={{ transform: footerContentTransform }}
              >
                {footerTitle ? (
                  <span
                    data-dossier-field-id={dossierChromeFieldId(scope, "footer", "title")}
                    className="shrink-0 font-semibold"
                  >
                    {footerTitle}
                  </span>
                ) : null}
                {footerTitle && footerText ? <span className="mx-[2mm] opacity-60">·</span> : null}
                {footerText ? (
                  <span
                    data-dossier-field-id={dossierChromeFieldId(scope, "footer", "text")}
                    className="min-w-0 break-words opacity-95"
                  >
                    {footerText}
                  </span>
                ) : null}
              </div>
            )
          ) : footerLabel && footerDetails.length ? (
            options.footerTextLayout === "inline" ? (
              <div
                data-letter-footer-attachments={letter ? "" : undefined}
                className="flex h-full min-w-0 items-center gap-[3mm]"
                style={{ transform: footerContentTransform }}
              >
                <span
                  data-letter-pdf-text={letter ? "attachments-heading" : undefined}
                  className="shrink-0 font-semibold"
                >
                  {footerLabel}
                </span>
                <div
                  data-letter-pdf-text={letter ? "attachments-body" : undefined}
                  className="min-w-0 opacity-95"
                  style={{ overflowWrap: "anywhere" }}
                >
                  <div className="min-w-0">
                    {footerDetails.map((value, index) => (
                      <div key={value} className="inline">
                        {index ? " · " : ""}
                        {value}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div
                data-letter-footer-attachments={letter ? "" : undefined}
                className="flex h-full min-w-0 items-start gap-[8mm]"
                style={{ transform: footerContentTransform }}
              >
                <div
                  data-letter-pdf-text={letter ? "attachments-heading" : undefined}
                  className="shrink-0 font-semibold"
                >
                  {footerLabel}
                </div>
                <div
                  data-letter-pdf-text={letter ? "attachments-body" : undefined}
                  className="min-w-0 flex-1"
                  style={{ overflowWrap: "anywhere" }}
                >
                  <div>
                    {footerDetails.map((value) => (
                      <div key={value}>{value}</div>
                    ))}
                  </div>
                </div>
              </div>
            )
          ) : options.footerTextLayout === "stacked" ? (
            <div
              className="flex h-full min-w-0 flex-col justify-center"
              style={{ transform: footerContentTransform }}
            >
              {footerValues.map((value) => (
                <div key={value} className="min-w-0 whitespace-normal break-words">
                  {value}
                </div>
              ))}
            </div>
          ) : (
            <div
              className="flex h-full min-w-0 items-center justify-between gap-[8mm]"
              style={{ transform: footerContentTransform }}
            >
              <span className="min-w-0 whitespace-normal break-words">
                {footerValues.join(" · ")}
              </span>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

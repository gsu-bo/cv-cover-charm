import { letterRichHtml, plainTextToRichHtml, richHtmlToPlainText } from "./rich-text";
import type { LetterData } from "./types";

export type LetterBodyMode = "unified-v1" | "imported-unified-v1" | "legacy-import-v1";

export const usesCompleteLetterEditor = (data: Pick<LetterData, "bodyMode">) =>
  data.bodyMode === "unified-v1" || data.bodyMode === "imported-unified-v1";

export const usesCompleteLetterFlow = (data: Pick<LetterData, "bodyMode">) =>
  data.bodyMode === "unified-v1";

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const bodyStyles = [
  "salutationFont",
  "salutationFontSizePt",
  "closingFont",
  "closingFontSizePt",
  "signatureFont",
  "signatureFontSizePt",
];

/** Only file imports use this. Imported callers retain their authored split
 * roles as the rendering source until the first edit in the combined field.
 * This preserves exact old spacing, line breaks and typography on reimport. */
export function migrateImportedLetterBody(
  letter: Record<string, unknown>,
  letterTypography?: unknown,
): Record<string, unknown> {
  const data = record(letter.data);
  if (data.bodyMode !== undefined) return letter;
  const design = record(letter.design);
  const typography = record(letterTypography);
  const customRole =
    bodyStyles.some((key) => design[key] != null) ||
    Object.keys(typography).some((key) =>
      /^(?:letter\.)?(?:anrede|salutation|gruss|closing|unterschrift|signature)(?:\.|$)/.test(key),
    );
  const customSpacing =
    (data.grussAbstandMm != null && data.grussAbstandMm !== 4) ||
    (data.unterschriftAbstandMm != null && data.unterschriftAbstandMm !== 1);
  const anchoredImages = Array.isArray(data.images) && data.images.length > 0;
  // Old projects with custom role layout or anchored images remain exactly
  // as authored, including when a user subsequently edits their text.
  if (customRole || customSpacing || anchoredImages)
    return { ...letter, data: { ...data, bodyMode: "legacy-import-v1" } };
  const blank =
    ![data.text, data.richTextHtml, data.unterschrift].some(
      (part) => typeof part === "string" && part.trim(),
    ) &&
    (!data.anrede || data.anrede === "Guten Tag") &&
    (!data.gruss || data.gruss === "Freundliche Grüsse");
  if (blank)
    return {
      ...letter,
      data: { ...data, anrede: "", gruss: "", unterschrift: "", bodyMode: "unified-v1" },
    };
  const migratedData = { ...data, bodyMode: "imported-unified-v1" as const };
  const editorValue = completeLetterEditorValue(migratedData as LetterData);
  return { ...letter, data: { ...migratedData, importedBody: editorValue } };
}

export function completeLetterEditorValue(data: LetterData) {
  if (data.bodyMode !== "imported-unified-v1")
    return { text: data.text, richTextHtml: data.richTextHtml };
  if (data.importedBody) return data.importedBody;
  const bodyHtml = letterRichHtml(data.richTextHtml, data.text ?? "");
  const text = data.richTextHtml?.trim() ? richHtmlToPlainText(bodyHtml, true) : (data.text ?? "");
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const start = data.anrede?.trim() ?? "";
  const end = [data.gruss?.trim(), data.unterschrift?.trim()].filter(
    (line): line is string => !!line,
  );
  // If the original author already pasted the complete letter into the old
  // body, don't introduce an additional matching line in the combined editor.
  const prepend = start && start !== lines[0] ? start : "";
  const append = end.filter((line) => !lines.slice(-end.length).includes(line)).join("\n");
  const portions = [prepend, text, append].filter((part) => part.trim());
  const combined = portions.join("\n\n");
  return {
    text: combined,
    richTextHtml: data.richTextHtml?.trim()
      ? [prepend && plainTextToRichHtml(prepend), bodyHtml, append && plainTextToRichHtml(append)]
          .filter(Boolean)
          .join('<div data-align="justify"><br></div>')
      : undefined,
  };
}

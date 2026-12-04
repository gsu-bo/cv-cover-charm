import { expect, test } from "bun:test";
import {
  completeLetterEditorValue,
  migrateImportedLetterBody,
  usesCompleteLetterEditor,
  usesCompleteLetterFlow,
} from "../../src/components/letter/complete-body";
import { EMPTY_LETTER, type LetterData } from "../../src/components/letter/types";
import { parseDossierProject } from "../../src/lib/dossier-project";

const original = {
  data: {
    ...EMPTY_LETTER,
    anrede: "Liebe Frau Muster",
    text: "Absatz eins.\n\nAbsatz zwei.",
    gruss: "Beste Grüsse",
    unterschrift: "Lea Muster",
    empfaengerFirma: "Muster AG",
    beilagen: ["Zeugnis"],
  },
  design: { template: "modern", font: "sans" },
};

test("import presents old fields together without destroying the earlier page geometry", () => {
  const snapshot = structuredClone(original);
  const migrated = migrateImportedLetterBody(original);
  const data = migrated.data as LetterData;
  expect(original).toEqual(snapshot);
  expect(data).toMatchObject({
    ...snapshot.data,
    bodyMode: "imported-unified-v1",
    importedBody: {
      text: "Liebe Frau Muster\n\nAbsatz eins.\n\nAbsatz zwei.\n\nBeste Grüsse\nLea Muster",
    },
  });
  expect(usesCompleteLetterEditor(data)).toBe(true);
  expect(usesCompleteLetterFlow(data)).toBe(false);
  expect(completeLetterEditorValue(data).text).toBe(
    "Liebe Frau Muster\n\nAbsatz eins.\n\nAbsatz zwei.\n\nBeste Grüsse\nLea Muster",
  );
  expect(migrateImportedLetterBody(migrated)).toBe(migrated);
  const parsed = parseDossierProject({
    kind: "cv-cover-charm-dossier",
    version: 1,
    savedAt: "2026-12-03T00:00:00Z",
    letter: JSON.parse(JSON.stringify(migrated)),
  });
  expect(parsed?.letter).toEqual(JSON.parse(JSON.stringify(migrated)));
});

test("old whole pasted text and empty fields are never filled or duplicated", () => {
  const data: LetterData = {
    ...original.data,
    bodyMode: "imported-unified-v1",
    gruss: "",
    absenderName: "Senderfirma",
    text: "Liebe Frau Muster\n\nMein Brief.\n\nLea Muster",
  };
  expect(completeLetterEditorValue(data).text).toBe(data.text);
  const empty = migrateImportedLetterBody({ ...original, data: { ...EMPTY_LETTER } });
  expect(empty.data).toMatchObject({ bodyMode: "unified-v1", text: "", anrede: "", gruss: "" });
});

test("unsupported role styles, gaps and positioned photos retain the entire old form", () => {
  for (const [letter, typography] of [
    [{ ...original, design: { ...original.design, salutationFontSizePt: 15 } }, {}],
    [{ ...original, data: { ...original.data, grussAbstandMm: 12 } }, {}],
    [{ ...original, data: { ...original.data, images: [{ id: "image", xMm: 20 }] } }, {}],
    [original, { "letter.signature": { fontSizePt: 11 } }],
  ] as const) {
    const next = migrateImportedLetterBody(letter, typography);
    expect(next.data).toEqual({ ...letter.data, bodyMode: "legacy-import-v1" });
    expect(next.design).toEqual(letter.design);
    expect(migrateImportedLetterBody(next)).toBe(next);
  }
});

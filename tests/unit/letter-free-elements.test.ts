import { describe, expect, test } from "bun:test";
import { letterElementBlocks, normalizeLetterElements } from "@/components/letter/free-elements";
import { emptyLetterDesign, normalizeLetterDesign } from "@/components/letter/types";
import { pdfVisualContract, readPdfVisualContract } from "@/lib/pdf-visual-contract";

describe("letter free elements", () => {
  const draft = {
    ...emptyLetterDesign(),
    freeElements: {
      items: [
        {
          id: "custom-letter-1",
          kind: "text" as const,
          label: "Notiz",
          text: "Meine Notiz",
          page: 3,
        },
        {
          id: "custom-letter-2",
          kind: "shape" as const,
          shape: "line" as const,
          label: "Linie",
          text: "",
          page: 1,
        },
      ],
      styles: { "custom-letter-1": { x: 27, y: 252, w: 110 } },
    },
  };

  test("legacy documents do not receive elements; custom design round-trips", () => {
    expect(normalizeLetterDesign({}).freeElements).toBeUndefined();
    const restored = normalizeLetterDesign(JSON.parse(JSON.stringify(draft)));
    expect(JSON.parse(JSON.stringify(restored.freeElements))).toEqual(draft.freeElements);
    expect(letterElementBlocks(restored)[0].style).toMatchObject({ x: 27, y: 252, w: 110 });
  });

  test("does not change a stored page when the letter becomes shorter", () => {
    const restored = normalizeLetterElements(draft.freeElements)!;
    expect(restored.items[0].page).toBe(3);
    const [note, line] = letterElementBlocks(draft);
    const parsed = readPdfVisualContract(
      pdfVisualContract({
        kind: "letter",
        pages: [[line], [], [note]],
      }),
    );
    expect(parsed?.blocks).toEqual([
      { id: "custom-letter-2", page: 0, shape: "box" },
      { id: "custom-letter-1", page: 2, lines: ["MeineNotiz"] },
    ]);
  });

  test("rejects duplicates and external images while normalizing invalid pages", () => {
    const item = {
      id: "custom-pic",
      kind: "image",
      page: -1,
      src: "https://example.com/photo.png",
    };
    expect(normalizeLetterElements({ items: [item, item] })?.items).toMatchObject([
      { id: "custom-pic", page: 1, src: null },
    ]);
  });
});

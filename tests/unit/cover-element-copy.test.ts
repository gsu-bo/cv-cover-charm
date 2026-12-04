import { expect, test } from "bun:test";
import { coverCopyChoices, copyCoverElements } from "@/components/dossier/cover-element-copy";
import { coverPdfDocumentFromSaved } from "@/lib/dossier-pdf-document";

const source = () =>
  coverPdfDocumentFromSaved({
    template: "modern",
    data: { vorname: "Anna", nachname: "Beispiel" },
    fontScale: 1.3,
    colors: { modern: { primary: "#8b3178", accent: "#bf9940" } },
    customs: [
      { id: "custom-note", label: "Notiz", text: "Erste\nZweite", kind: "text" },
      {
        id: "custom-image",
        label: "Bild",
        text: "",
        kind: "image",
        src: "data:image/png;base64,AA==",
      },
      { id: "custom-line", label: "Linie", text: "", kind: "shape", shape: "line" },
    ],
    layout: {
      modern: {
        "custom-note": {
          x: 125,
          y: 290,
          w: 160,
          size: 10,
          color: "primary",
          bg: "accent",
          follows: "name",
          anchorBottom: true,
        },
        "custom-image": { x: 175, y: 311, w: 190, ratio: 2.5, radius: 7, imgZoom: 1.4 },
      },
    },
  })!;

test("only explicitly selected, saved cover custom elements are cloned", () => {
  const cover = source();
  expect(coverCopyChoices(null)).toEqual([]);
  expect(coverCopyChoices(cover).map((b) => b.id)).toEqual([
    "custom-note",
    "custom-image",
    "custom-line",
  ]);
  expect(copyCoverElements(cover, new Set(["name", "unavailable"]), [])).toEqual([]);
  const before = JSON.stringify(cover);
  const copies = copyCoverElements(cover, new Set(["name", "custom-note", "custom-image"]), [
    { label: "Notiz" },
  ]);
  expect(copies.map(({ field }) => field.label)).toEqual(["Notiz (2)", "Bild"]);
  expect(copies[0].field.id).toStartWith("custom-");
  expect(copies[0].field.id).not.toBe("custom-note");
  expect(copies[1].field.id).not.toBe(copies[0].field.id);
  expect(copies[0].field.text).toBe("Erste\nZweite");
  expect(copies[0].style).toMatchObject({
    x: 20,
    y: 24,
    color: "#8b3178",
    bg: "#bf9940",
    follows: null,
    anchorBottom: false,
    size: 13,
  });
  expect(copies[1].field.src).toBe("data:image/png;base64,AA==");
  const photo = copies[1].style;
  expect(photo).toMatchObject({ ratio: 2.5, radius: 7, imgZoom: 1.4 });
  expect(photo.x + photo.w).toBeLessThanOrEqual(190);
  expect(photo.y + photo.w * (photo.ratio ?? 1)).toBeLessThanOrEqual(277);
  copies[0].field.text = "Kopie geändert";
  copies[0].style.x = 5;
  expect(JSON.stringify(cover)).toBe(before);
});

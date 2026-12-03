import { buildCustomBlocks, type StyleOverrides } from "@/components/cover/layouts-base";
import { TEMPLATES, type BlockStyle, type CustomField } from "@/components/cover/types";
import type { LetterDesign } from "./types";

export type LetterElement = Omit<CustomField, "page"> & { page: number };
export type LetterElements = { items: LetterElement[]; styles: StyleOverrides };
export const EMPTY_LETTER_ELEMENTS: LetterElements = { items: [], styles: {} };

export function normalizeLetterElements(value: unknown): LetterElements | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { items, styles } = value as Partial<LetterElements>;
  if (!Array.isArray(items)) return undefined;
  const seen = new Set<string>();
  const normalized: LetterElement[] = [];
  for (const item of items) {
    if (
      !item ||
      typeof item.id !== "string" ||
      !/^custom-[\w-]+$/.test(item.id) ||
      seen.has(item.id) ||
      !["text", "image", "shape"].includes(item.kind ?? "")
    )
      continue;
    seen.add(item.id);
    normalized.push({
      id: item.id,
      label: typeof item.label === "string" ? item.label : "Eigenes Element",
      text: typeof item.text === "string" ? item.text : "",
      page: Number.isSafeInteger(item.page) && item.page >= 1 && item.page <= 100 ? item.page : 1,
      kind: item.kind,
      shape: (["circle", "rect", "line", "path"] as const).find((shape) => shape === item.shape),
      path: typeof item.path === "string" ? item.path : undefined,
      src:
        typeof item.src === "string" && /^data:image\//i.test(item.src)
          ? item.src
          : item.kind === "image"
            ? null
            : undefined,
    });
  }
  if (!normalized.length) return undefined;
  return {
    items: normalized,
    styles: Object.fromEntries(
      normalized.flatMap(({ id }) => {
        const style = styles?.[id];
        if (!style || typeof style !== "object" || Array.isArray(style)) return [];
        const primitives = Object.entries(style).filter(
          ([key, v]) =>
            !["__proto__", "constructor", "prototype"].includes(key) &&
            (v === null ||
              typeof v === "boolean" ||
              typeof v === "string" ||
              (typeof v === "number" && Number.isFinite(v))),
        );
        return [[id, Object.fromEntries(primitives) as Partial<BlockStyle>]];
      }),
    ),
  };
}

// Reuse the cover editor's element content and styling, with a separate page assignment.
export function letterElementFields(items: LetterElement[]): CustomField[] {
  return items.map(({ page: _page, ...item }) => item);
}

export function letterElementSlots(template: LetterDesign["template"]) {
  return TEMPLATES.find((item) => item.id === template)?.slots ?? [];
}

export function letterElementBlocks(design: LetterDesign) {
  const { items, styles } = design.freeElements ?? EMPTY_LETTER_ELEMENTS;
  return buildCustomBlocks(
    design.template,
    letterElementFields(items),
    styles,
    letterElementSlots(design.template),
  );
}

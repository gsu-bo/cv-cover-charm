import { resolveLayout } from "@/components/cover/resolve";
import {
  lineText,
  type Block,
  type BlockStyle,
  type CustomField,
  type CustomKind,
} from "@/components/cover/types";
import type { CoverPdfDocument } from "@/lib/dossier-pdf-document";

type CopyableBlock = Block & { kind: CustomKind };

export function coverCopyChoices(cover: CoverPdfDocument | null): CopyableBlock[] {
  if (!cover) return [];
  const customIds = new Set(cover.customFieldIds);
  return cover.blocks.filter(
    (block): block is CopyableBlock =>
      block.custom === true && block.kind !== "photo" && customIds.has(block.id),
  );
}

type ElementCopy = { field: CustomField; style: BlockStyle };

export function copyCoverElements(
  cover: CoverPdfDocument,
  selectedIds: ReadonlySet<string>,
  destination: readonly { label: string }[],
): ElementCopy[] {
  const labels = new Set(destination.map(({ label }) => label));
  const resolved = resolveLayout(cover.blocks, cover.fontScale);
  const color = (value: string) =>
    Object.hasOwn(cover.colors, value) ? (cover.colors[value] ?? value) : value;
  const optionalColor = (value: string | null | undefined) =>
    typeof value === "string" ? color(value) : value;

  return coverCopyChoices(cover)
    .filter(({ id }) => selectedIds.has(id))
    .map((block, index) => {
      const base = block.label.trim() || "Eigenes Element";
      let label = base;
      for (let n = 2; labels.has(label); n++) label = `${base} (${n})`;
      labels.add(label);

      const style = block.style;
      const x = 20 + (index % 4) * 6;
      const y = 24 + (index % 4) * 12;
      const isTall = block.kind === "image" || (block.kind === "shape" && block.shape !== "line");
      const availableHeight = 277 - y;
      const ratio = isTall
        ? Math.min(availableHeight / 5, Math.max(0.01, style.ratio ?? 1))
        : style.ratio;
      const maxWidth = isTall && ratio ? Math.min(190 - x, availableHeight / ratio) : 190 - x;
      const w = Math.max(5, Math.min(maxWidth, Number.isFinite(style.w) ? style.w : 90));

      return {
        field: {
          id: `custom-${crypto.randomUUID()}`,
          label,
          kind: block.kind,
          text: block.lines.map(lineText).join("\n"),
          shape: block.shape,
          path: block.path,
          src: block.src,
        },
        style: {
          ...style,
          x,
          y,
          w,
          h: style.h === undefined ? undefined : Math.min(style.h, availableHeight),
          ratio,
          hidden: false,
          follows: null,
          above: null,
          anchorBottom: false,
          color: color(style.color),
          bg: optionalColor(style.bg) ?? null,
          borderColor: optionalColor(style.borderColor) ?? undefined,
          fill: optionalColor(style.fill),
          gradFrom: optionalColor(style.gradFrom),
          gradTo: optionalColor(style.gradTo) ?? undefined,
          // The target does not inherit the cover's document-wide text scale.
          size: block.kind === "text" ? (resolved[block.id]?.size ?? style.size) : style.size,
        },
      };
    });
}

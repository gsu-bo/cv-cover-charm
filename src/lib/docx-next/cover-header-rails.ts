import type { Block, TemplateId } from "@/components/cover/types";

export type CoverHeaderRail = { id: string; x: number; width: number };

/** These templates have aligned text at opposite ends of partly overlapping Web boxes.
 * Native text frames need a real gutter. Keep both text edges and only remove
 * unused space; the caller must separately prove each whole line still fits.
 */
export function coverHeaderRails(template: TemplateId, blocks: Block[]): CoverHeaderRail[] {
  if (
    ![
      "serioes",
      "human",
      "klassisch",
      "freundlich",
      "monoLuxe",
      "edel",
      "edelDark",
      "welle",
      "pastell",
      "studio3",
      "colorful",
      "verlauf",
      "citrus",
    ].includes(template)
  )
    return [];
  const [left, right] = ["eyebrow", "ortDatum"].map((id) =>
    blocks.find(
      (block) =>
        block.id === id &&
        block.kind === "text" &&
        !block.style.hidden &&
        !block.style.bg &&
        !block.style.follows &&
        !block.style.above &&
        !block.style.anchorBottom &&
        block.lines.length === 1 &&
        typeof block.lines[0] === "string" &&
        block.lines[0].trim(),
    ),
  );
  if (!left || !right) return [];
  const l = left.style,
    r = right.style;
  if (
    l.align !== "left" ||
    r.align !== "right" ||
    l.y !== r.y ||
    l.x >= r.x ||
    l.x + l.w <= r.x ||
    l.x + l.w >= r.x + r.w
  )
    return [];
  const center = (l.x + l.w + r.x) / 2;
  const widthLeft = center - 1 - l.x;
  const widthRight = r.x + r.w - center - 1;
  if (!(widthLeft >= 20 && widthRight >= 20)) return [];
  return [
    { id: left.id, x: l.x, width: widthLeft },
    { id: right.id, x: center + 1, width: widthRight },
  ];
}

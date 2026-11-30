import { CV_SIDEBAR_SECTION_COLUMN_GAP_MM } from "@/components/cv/sidebar-geometry";
import type { DocBlock, TableBlock } from "./model";

export const CV_MAIN_RUBRIC_COLUMN_GAP_MM = 6;

export function halfWidthRubricRow(
  id: string,
  left: DocBlock[],
  right: DocBlock[],
  { indentMm = 0, sidebar = false } = {},
): TableBlock {
  return {
    kind: "table",
    id,
    widths: [1, 1, 1],
    columnWidthsMm: [
      null,
      sidebar ? CV_SIDEBAR_SECTION_COLUMN_GAP_MM : CV_MAIN_RUBRIC_COLUMN_GAP_MM,
      null,
    ],
    indentMm,
    rows: [{ cells: [left, [], right], keepTogether: false }],
    decoration: { borderColor: "FFFFFF", borderWidthMm: 0, paddingXMm: 0, paddingYMm: 0 },
  };
}

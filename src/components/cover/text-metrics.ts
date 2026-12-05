import type { Block } from "./types";
import type { UserStyledBlock } from "./user-style-precedence";

/** Font measurements, never DOM/page rectangles. Captured before pure model construction. */
export type CoverTextMetrics = {
  version: 1;
  sourceKey: string;
  /** Measured browser profile identifier, not proof of installed target-application fonts. */
  profile: string;
  /** Unrounded preview heights used by relative anchors before presentation styling. */
  anchorFlow?: {
    sourceKey: string;
    heightsMm: Record<string, number>;
  };
  blocks: Record<
    string,
    {
      sizePt: number;
      lines: number;
      badgeAdvanceMm?: number;
      headerRailAdvanceMm?: number;
      unwrappedInkWidthMm?: number;
      /** Single plain line, for opt-in mixed-backdrop native runs. */
      unwrappedGlyphs?: {
        advanceMm: number;
        spans: { text: string; leftMm: number; rightMm: number }[];
      };
    }
  >;
};

/** Exact stale-input check, deliberately excluding image bytes and rendered positions. */
export function coverTextMetricsKey(blocks: Block[], fontScale: number): string {
  return JSON.stringify({
    fontScale,
    blocks: blocks.map((block) => ({
      id: block.id,
      kind: block.kind,
      lines: block.lines,
      style: block.style,
      userStyleKeys: (block as UserStyledBlock).userStyleKeys,
    })),
  });
}

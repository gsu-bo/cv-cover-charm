export const DEFAULT_LETTER_MOTIF_OPACITY = 0.25;

/** Ein gemeinsamer 0..1-Vertrag für Preview, Pagination, Persistenz und Export. */
export function normalizeLetterMotifOpacity(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : DEFAULT_LETTER_MOTIF_OPACITY;
}

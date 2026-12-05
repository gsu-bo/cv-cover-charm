// Warm (freundlich) alone owns the gold sun in its first-page stationery.
// A 25% slider setting must still read as gold over teal, not as green.
export const WARM_SUN_TEMPLATE = "freundlich";
export const WARM_SUN_COLOR = "#f59e0b";
export const WARM_LARGE_SUN = { rightMm: -13, topMm: -31, diameterMm: 72 };
export const WARM_SUN_RING = { rightMm: -24, topMm: -41, diameterMm: 92, strokeMm: 0.8 };
export const WARM_COMPACT_CV_SUN = { rightMm: -9, topMm: -9, diameterMm: 26 };
export const WARM_SUN_CURVE = { gain: 3.6, maximum: 1 };
export const WARM_RING_CURVE = { gain: 2.4, maximum: 0.78 };

export function warmSunOpacity(strength: number) {
  return Math.min(WARM_SUN_CURVE.maximum, Math.max(0, strength) * WARM_SUN_CURVE.gain);
}

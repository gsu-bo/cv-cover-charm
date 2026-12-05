import { compositeTextColor } from "./colors";

type Bounds = { left: number; right: number; top: number; bottom: number };
type BackdropLayer = {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  opacity: number;
  /** Optional radius for a CSS rounded rectangular overlay, otherwise ellipse. */
  roundedRectRadius?: number;
  blurMm?: number;
};

/** Flatten editable text and its badge against a measured, gently varying
 * page gradient. Reject a larger colour error rather than pretending the
 * native solid ink can reproduce arbitrary transparency over artwork. */
export function boundedCoverGradientInkPaper(
  page: {
    width: number;
    height: number;
    angle: number;
    start: string;
    end: string;
    stops?: readonly { offsetPct: number; color: string }[];
  },
  bounds: Bounds,
  layers: readonly BackdropLayer[],
  alpha: number,
  balanceChannels = false,
) {
  const angle = (page.angle * Math.PI) / 180;
  const dx = Math.sin(angle),
    dy = -Math.cos(angle);
  const extent = Math.abs(dx) * page.width + Math.abs(dy) * page.height;
  const baseAt = (x: number, y: number) => {
    const fraction = Math.max(
      0,
      Math.min(1, 0.5 + ((x - page.width / 2) * dx + (y - page.height / 2) * dy) / extent),
    );
    if (!page.stops) return compositeTextColor(page.end, page.start, fraction);
    const t = 100 * fraction;
    if (t <= page.stops[0].offsetPct) return page.stops[0].color;
    const right = page.stops.findIndex((stop, i) => i > 0 && stop.offsetPct >= t);
    if (right < 0) return page.stops.at(-1)!.color;
    const a = page.stops[right - 1],
      b = page.stops[right];
    return compositeTextColor(b.color, a.color, (t - a.offsetPct) / (b.offsetPct - a.offsetPct));
  };
  const corners = [bounds.left, bounds.right].flatMap((x) =>
    [bounds.top, bounds.bottom].map((y) => [x, y] as const),
  );
  const cx = (bounds.left + bounds.right) / 2,
    cy = (bounds.top + bounds.bottom) / 2;
  let candidates = corners.map(([x, y]) => baseAt(x, y));
  if (page.stops) {
    const offsets = corners.map(
      ([x, y]) => 100 * (0.5 + ((x - page.width / 2) * dx + (y - page.height / 2) * dy) / extent),
    );
    candidates.push(
      ...page.stops
        .filter(
          ({ offsetPct }) => offsetPct > Math.min(...offsets) && offsetPct < Math.max(...offsets),
        )
        .map(({ color }) => color),
    );
  }
  let center = baseAt(cx, cy);
  for (const circle of layers) {
    const rx = circle.width / 2,
      ry = circle.height / 2;
    const x = circle.x + rx,
      y = circle.y + ry;
    const contains = (px: number, py: number) => {
      const radius = circle.roundedRectRadius;
      if (radius === undefined) return ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 <= 1;
      if (radius < 0 || radius > Math.min(rx, ry)) return false;
      const dx = Math.max(0, Math.abs(px - x) - (rx - radius));
      const dy = Math.max(0, Math.abs(py - y) - (ry - radius));
      return dx ** 2 + dy ** 2 <= radius ** 2;
    };
    const nearX = Math.max(bounds.left, Math.min(bounds.right, x));
    const nearY = Math.max(bounds.top, Math.min(bounds.bottom, y));
    if (circle.blurMm !== undefined) {
      // Bound the Gaussian blur of a disk from below by an inscribed disk
      // centred on the sample, and from above by a tangent half-plane.
      const radius = rx;
      const blur = circle.blurMm;
      const near = Math.hypot(nearX - x, nearY - y);
      const far = Math.max(...corners.map(([px, py]) => Math.hypot(px - x, py - y)));
      const lower = 1 - Math.exp(-0.5 * (Math.max(0, radius - far) / blur) ** 2);
      const outside = (near - radius) / blur;
      const upper = outside <= 0 ? 1 : 0.5 * Math.exp(-0.5 * outside ** 2);
      const blend = (background: string, strength: number) =>
        compositeTextColor(circle.fill, background, strength * circle.opacity);
      candidates = candidates.flatMap((background) => [
        blend(background, lower),
        blend(background, upper),
      ]);
      center = blend(center, (lower + upper) / 2);
      continue;
    }
    if (!contains(nearX, nearY)) continue;
    const blend = (background: string) =>
      compositeTextColor(circle.fill, background, circle.opacity);
    candidates = corners.every(([px, py]) => contains(px, py))
      ? candidates.map(blend)
      : [...candidates, ...candidates.map(blend)];
    if (contains(cx, cy)) center = blend(center);
  }
  // Half of the worst colour span is the best bound achievable with one
  // solid native ink. The cap stays the same if the ink crosses the capsule.
  if (balanceChannels) {
    center = [0, 2, 4]
      .map((offset) => {
        const samples = candidates.map((value) => parseInt(value.slice(offset, offset + 2), 16));
        return Math.round((Math.min(...samples) + Math.max(...samples)) / 2)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
      .toUpperCase();
  }
  const error = Math.max(
    ...candidates.flatMap((color) =>
      [0, 2, 4].map(
        (i) =>
          Math.abs(parseInt(color.slice(i, i + 2), 16) - parseInt(center.slice(i, i + 2), 16)) *
          (1 - alpha),
      ),
    ),
  );
  return error <= 6 ? center : undefined;
}

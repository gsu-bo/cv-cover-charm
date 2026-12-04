import { compositeTextColor } from "./colors";

type Bounds = { left: number; right: number; top: number; bottom: number };
type Circle = {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  opacity: number;
};

/** Flatten editable text and its badge against a measured, gently varying
 * page gradient. Reject a larger colour error rather than pretending the
 * native solid ink can reproduce arbitrary transparency over artwork. */
export function boundedCoverGradientInkPaper(
  page: { width: number; height: number; angle: number; start: string; end: string },
  bounds: Bounds,
  circles: readonly Circle[],
  alpha: number,
) {
  const angle = (page.angle * Math.PI) / 180;
  const dx = Math.sin(angle),
    dy = -Math.cos(angle);
  const extent = Math.abs(dx) * page.width + Math.abs(dy) * page.height;
  const baseAt = (x: number, y: number) =>
    compositeTextColor(
      page.end,
      page.start,
      Math.max(
        0,
        Math.min(1, 0.5 + ((x - page.width / 2) * dx + (y - page.height / 2) * dy) / extent),
      ),
    );
  const corners = [bounds.left, bounds.right].flatMap((x) =>
    [bounds.top, bounds.bottom].map((y) => [x, y] as const),
  );
  const cx = (bounds.left + bounds.right) / 2,
    cy = (bounds.top + bounds.bottom) / 2;
  let candidates = corners.map(([x, y]) => baseAt(x, y));
  let center = baseAt(cx, cy);
  for (const circle of circles) {
    const rx = circle.width / 2,
      ry = circle.height / 2;
    const x = circle.x + rx,
      y = circle.y + ry;
    const contains = (px: number, py: number) => ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 <= 1;
    const nearX = Math.max(bounds.left, Math.min(bounds.right, x));
    const nearY = Math.max(bounds.top, Math.min(bounds.bottom, y));
    if (!contains(nearX, nearY)) continue;
    const blend = (background: string) =>
      compositeTextColor(circle.fill, background, circle.opacity);
    candidates = corners.every(([px, py]) => contains(px, py))
      ? candidates.map(blend)
      : [...candidates, ...candidates.map(blend)];
    if (contains(cx, cy)) center = blend(center);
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

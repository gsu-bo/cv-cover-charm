import { authoredPolygonPath, shapePathPoints } from "./decoration";

type Point = { x: number; y: number };
type Bounds = { left: number; top: number; right: number; bottom: number };

/** Classify a conservative printable ink envelope against an editable closed triangle.
 * Unrecognised or degenerate saved paths are never treated as empty or opaque.
 */
export function classifyCoverTriangleBackdrop(
  authoredPath: string,
  frame: { x: number; y: number; width: number; height: number },
  ink: Bounds,
): "inside" | "outside" | "crossing" | undefined {
  if (
    ![frame.x, frame.y, frame.width, frame.height, ink.left, ink.top, ink.right, ink.bottom].every(Number.isFinite) ||
    frame.width <= 0 || frame.height <= 0 || ink.right <= ink.left || ink.bottom <= ink.top
  ) return;
  let points: Point[];
  try {
    points = shapePathPoints(authoredPolygonPath(authoredPath));
  } catch {
    return;
  }
  if (points.length !== 4 || points[0].x !== points[3].x || points[0].y !== points[3].y)
    return;
  const triangle = points.slice(0, 3).map(({ x, y }) => ({
    x: frame.x + (x * frame.width) / 100,
    y: frame.y + (y * frame.height) / 100,
  }));
  const cross = (a: Point, b: Point, p: Point) =>
    (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  const area = cross(triangle[0], triangle[1], triangle[2]);
  if (!Number.isFinite(area) || Math.abs(area) < 1e-6) return;
  const rect = [ink.left, ink.right].flatMap((x) => [ink.top, ink.bottom].map((y) => ({ x, y })));
  const edges = triangle.map((point, i) => [point, triangle[(i + 1) % triangle.length]] as const);
  const axes = [
    { x: 1, y: 0 }, { x: 0, y: 1 },
    ...edges.map(([a, b]) => ({ x: a.y - b.y, y: b.x - a.x })),
  ];
  for (const axis of axes) {
    const project = (point: Point) => point.x * axis.x + point.y * axis.y;
    const box = rect.map(project), polygon = triangle.map(project);
    if (Math.max(...box) < Math.min(...polygon) || Math.max(...polygon) < Math.min(...box))
      return "outside";
  }
  if (rect.every((point) => edges.every(([a, b]) => Math.sign(area) * cross(a, b, point) > 0)))
    return "inside";
  // Touching an edge is intentionally not considered either fully inside or disjoint.
  return "crossing";
}

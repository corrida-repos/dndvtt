import type { Point } from "./shared";
// Clip a convex template against one unit cell.
export function polygonArea(points: Point[], x: number, y: number) {
  for (const axis of ["x", "y"] as const)
    for (const edge of [0, 1]) {
      const border = (axis === "x" ? x : y) + edge,
        out: Point[] = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i],
          b = points[(i + 1) % points.length];
        const inside = (p: Point) =>
          edge ? p[axis] <= border : p[axis] >= border;
        if (inside(a)) out.push(a);
        if (inside(a) !== inside(b)) {
          const t = (border - a[axis]) / (b[axis] - a[axis]);
          out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
      }
      points = out;
    }
  return (
    Math.abs(
      points.reduce((sum, p, i) => {
        const q = points[(i + 1) % points.length];
        return sum + p.x * q.y - q.x * p.y;
      }, 0),
    ) / 2
  );
}
// Integrate the circle in each quadrant using the signed area from the origin.
export function diskArea(x: number, y: number, r: number) {
  const dist = Math.hypot(x + 0.5, y + 0.5);
  if (dist < r - Math.SQRT1_2) return 1;
  if (dist > r + Math.SQRT1_2) return 0;
  function area(a: number, b: number) {
    const u = Math.min(Math.abs(a), r),
      v = Math.min(Math.abs(b), r);
    const split = Math.min(u, Math.sqrt(Math.max(0, r * r - v * v)));
    const integral = (s: number) =>
      (s * Math.sqrt(Math.max(0, r * r - s * s)) + r * r * Math.asin(s / r)) /
      2;
    return Math.sign(a * b) * (v * split + integral(u) - integral(split));
  }
  return area(x + 1, y + 1) - area(x, y + 1) - area(x + 1, y) + area(x, y);
}

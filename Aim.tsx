import React from "react";
import type { Token, Point } from "./shared";
export type Aim = {
  name: string;
  shape: string;
  size: number;
  range: number;
  origin: Point;
  target: Point;
  id: string;
  formula?: string;
};
export const shapes = ["Circle", "Cone", "Line", "Cube", "Range"];
export function action(
  id: string,
  t: Token,
  line: string,
  shape?: string,
): Aim {
  const origin = { x: t.x + t.size / 2, y: t.y + t.size / 2 };
  const preset = /fireball/i.test(line)
    ? [20, 150]
    : /burning hands/i.test(line)
      ? [15, 0]
      : /lightning bolt/i.test(line)
        ? [100, 0]
        : undefined;
  shape =
    shape ||
    (/cone|burning hands/i.test(line)
      ? "Cone"
      : /\bline\b|lightning bolt/i.test(line)
        ? "Line"
        : /cube|square/i.test(line)
          ? "Cube"
          : /sphere|radius|fireball/i.test(line)
            ? "Circle"
            : "Range");
  const dim = line.match(
    /(\d+)\s*[- ]?(?:ft\.?|feet|foot)\s*[- ]?(?:radius|cone|line|cube|sphere|square)/i,
  );
  const range = line.match(/(?:range\s*:?\s*)?(\d+)\s*(?:ft\.?|feet|foot)/i);
  const size = Math.max(
    5,
    Math.min(
      600,
      Number(
        dim?.[1] ||
          preset?.[0] ||
          (shape === "Range" ? range?.[1] : 0) ||
          (shape === "Line" ? 60 : shape === "Cone" ? 15 : 20),
      ),
    ),
  );
  return {
    id,
    name:
      line
        .split(/\[| · |\d+\s*ft/)[0]
        .trim()
        .slice(0, 40) || shape,
    shape,
    size,
    range:
      preset?.[1] ??
      (shape === "Range"
        ? size
        : range && range[0] !== dim?.[0]
          ? Number(range[1])
          : 0),
    origin,
    target: { x: origin.x + Math.min(size / 5, 4), y: origin.y },
    formula: line.match(/\b\d+d\d+(?:\s*[-+]\s*\d+)?/i)?.[0],
  };
}
export function geometry(a: Aim) {
  const { origin: o, target: t, shape } = a,
    r = a.size / 5,
    ang = Math.atan2(t.y - o.y, t.x - o.x),
    dir = shape === "Line" || shape === "Cone",
    center = dir || shape === "Range" ? o : t;
  const inside = (x: number, y: number) => {
    const dx = x - center.x,
      dy = y - center.y,
      u = dx * Math.cos(ang) + dy * Math.sin(ang),
      v = Math.abs(-dx * Math.sin(ang) + dy * Math.cos(ang));
    if (dir) return u >= 0 && u <= r && v <= (shape === "Cone" ? u / 2 : 0.5);
    return shape === "Cube"
      ? Math.max(Math.abs(dx), Math.abs(dy)) <= r / 2
      : Math.hypot(dx, dy) <= r;
  };
  const hit = (t: Token) => {
    const n = Math.max(1, Math.ceil(t.size));
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        if (
          inside(t.x + ((i + 0.5) * t.size) / n, t.y + ((j + 0.5) * t.size) / n)
        )
          return true;
    return false;
  };
  return {
    center,
    ang,
    r,
    dir,
    hit,
    distance: Math.round(
      Math.max(Math.abs(t.x - o.x), Math.abs(t.y - o.y)) * 5,
    ),
  };
}
export function Overlay({ a, tokens }: { a: Aim; tokens: Token[] }) {
  const { center, ang, r, hit } = geometry(a),
    o = a.origin,
    t = a.target;
  return (
    <g
      className="template"
      stroke="#ffd484"
      strokeWidth=".055"
      fill="#ffb35644"
      pointerEvents="none"
    >
      {a.range > 0 && a.shape !== "Range" && (
        <circle
          cx={o.x}
          cy={o.y}
          r={a.range / 5}
          fill="none"
          strokeDasharray=".22 .13"
        />
      )}
      <line x1={o.x} y1={o.y} x2={t.x} y2={t.y} strokeDasharray=".14 .13" />
      <g transform={`translate(${center.x} ${center.y})`}>
        {a.shape === "Cube" ? (
          <rect x={-r / 2} y={-r / 2} width={r} height={r} />
        ) : a.shape === "Cone" ? (
          <path
            transform={`rotate(${(ang * 180) / Math.PI})`}
            d={`M0 0 L${r} ${-r / 2} V${r / 2} Z`}
          />
        ) : a.shape === "Line" ? (
          <rect
            transform={`rotate(${(ang * 180) / Math.PI})`}
            y={-0.5}
            width={r}
            height={1}
          />
        ) : (
          <circle r={r} />
        )}
      </g>
      {tokens.filter(hit).map((t) => (
        <rect
          key={t.id}
          x={t.x}
          y={t.y}
          width={t.size}
          height={t.size}
          stroke="#5af6d1"
          strokeWidth=".1"
          fill="none"
        />
      ))}
      <circle cx={o.x} cy={o.y} r=".2" fill="#ffe5ab" />
      <circle cx={t.x} cy={t.y} r=".24" stroke="white" fill="#1c2531" />
    </g>
  );
}

import React from "react";
import { ranges, rangeKeys, type Scene, type Token } from "./shared";
import type { Stats } from "./combat";

export function lightingPath(scene: Scene) {
  const base =
    scene.lighting === "Dim" ? "M0 0H" + scene.w + "V" + scene.h + "H0Z" : "";
  const g = scene.grid;
  return (
    base +
    (scene.shade || [])
      .map((cell) => {
        const [x, y] = cell.split(",").map(Number);
        return (
          "M" +
          (x * g.size + g.x) +
          " " +
          (y * g.size + g.y) +
          "h" +
          g.size +
          "v" +
          g.size +
          "h-" +
          g.size +
          "Z"
        );
      })
      .join("")
  );
}
export function Ranges({
  token,
  stats,
  scale,
}: {
  token: Token;
  stats: Stats;
  scale: number;
}) {
  const active = rangeKeys.filter((k) => stats[k]);
  return (
    <g className="visionRanges" pointerEvents="none">
      {active.map((key, i) => {
        const distance = stats[key]!;
        const extra = distance / 5;
        const left = token.x - extra,
          top = token.y - extra,
          side = token.size + extra * 2;
        const [name, color] = ranges[key];
        const offset = active
          .slice(0, i)
          .filter((k) => stats[k] === distance).length;
        return (
          <g key={key} stroke={color}>
            <rect
              x={left}
              y={top}
              width={side}
              height={side}
              fill="none"
              strokeWidth={2 / scale}
              strokeDasharray={
                key === "light" || key === "dimLight"
                  ? undefined
                  : [7 / scale, 4 / scale].join(" ")
              }
            />
            <text
              stroke="#0a1119"
              strokeWidth={3 / scale}
              paintOrder="stroke"
              fill={color}
              fontSize={12 / scale}
              textAnchor="middle"
              x={left + side / 2}
              y={top + (14 + offset * 15) / scale}
            >
              {name} · {distance} ft
            </text>
          </g>
        );
      })}
    </g>
  );
}

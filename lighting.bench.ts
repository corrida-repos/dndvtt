// Run with npx tsx lighting.bench.ts. Measures host computation only.
import { illuminated, fresh } from "./combat.ts";
import type { Scene } from "./shared.ts";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const tokens = Array.from({ length: 50 }, (_, i) => ({
  id: String(i),
  owner: String(i % 5),
  asset: "x",
  name: "x",
  size: 1,
  x: 10 + (i % 10) * 18,
  y: 15 + Math.floor(i / 10) * 35,
  locked: false,
  angle: 0,
}));
const battle = fresh();
for (const t of tokens)
  battle.units[t.id] = { manual: { light: 20, dimLight: 40, sight: 60 } };
const scene: Scene = {
  map: "",
  id: "bench",
  name: "Lighting",
  revision: "fixed",
  w: 8000,
  h: 8000,
  grid: { x: 0, y: 0, size: 40, opacity: 1, color: "#fff" },
  tokens,
  battle,
  lighting: "Dark",
  dark: false,
  cells: [],
  ink: [],
  stage: Array.from({ length: 20 }, (_, i) => ({
    key: String(i),
    kind: "Wall",
    width: 1,
    angle: 0,
    opacity: 1,
    x: i * 10,
    y: 15,
    end: { x: i * 10, y: 185 },
  })),
};
const times: number[] = [];
for (let j = 0; j < 20; j++) {
  const start = performance.now();
  const views = Array.from({ length: 5 }, (_, i) => {
    const a = illuminated(scene, String(i));
    return [a.cells, a.shade];
  });
  times.push(performance.now() - start);
  assert.equal(
    createHash("sha256").update(JSON.stringify(views)).digest("hex"),
    "25f6f40ea38337374fd2d3b67f5e0a8460d7a6d6023a2e35a87aa37a549be7b1",
  );
}
times.sort((a, b) => a - b);
console.log(
  "Five views, 50 lights and 20 walls. Median (ms)",
  ((times[9] + times[10]) / 2).toFixed(1),
);

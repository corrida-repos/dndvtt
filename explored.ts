import type { Scene } from "./shared";
export function explored(scene: Scene, seen: Set<string>) {
  const { grid: g, dark, cells } = scene,
    known = new Set(cells);
  const x0 = Math.floor(-g.x / g.size),
    y0 = Math.floor(-g.y / g.size),
    x1 = Math.ceil((scene.w - g.x) / g.size),
    y1 = Math.ceil((scene.h - g.y) / g.size);
  if (dark) {
    for (const cell of known) {
      const [x, y] = cell.split(",").map(Number);
      if (x >= x0 && x < x1 && y >= y0 && y < y1) seen.add(cell);
    }
  } else {
    for (let x = x0; x < x1; x++)
      for (let y = y0; y < y1; y++) {
        const key = x + "," + y;
        if (!known.has(key)) seen.add(key);
      }
  }
  const hidden = (x: number, y: number) => {
    const key = x + "," + y;
    return seen.has(key) && dark !== known.has(key);
  };
  let path = "";
  for (const key of seen) {
    const [x, y] = key.split(",").map(Number);
    if (!hidden(x, y)) continue;
    if (!hidden(x, y - 1)) path += "M" + x + " " + y + "h1";
    if (!hidden(x, y + 1)) path += "M" + x + " " + (y + 1) + "h1";
    if (!hidden(x - 1, y)) path += "M" + x + " " + y + "v1";
    if (!hidden(x + 1, y)) path += "M" + (x + 1) + " " + y + "v1";
  }
  return path;
}

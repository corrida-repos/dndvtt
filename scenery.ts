import sharp, { type OutputInfo, type OverlayOptions } from "sharp";
import type { Scene, Point, StageItem } from "./shared.ts";

// Shared by every ray test. Avoid allocating a helper for each cell and wall.
function side(p: Point, q: Point, x: Point) {
  return (q.x - p.x) * (x.y - p.y) - (q.y - p.y) * (x.x - p.x);
}

export function crosses(a: Point, b: Point, w: StageItem) {
  if (!w.end || w.kind === "Window" || w.open) return false;
  return (
    side(w, w.end, a) * side(w, w.end, b) < 0 &&
    side(a, b, w) * side(a, b, w.end) <= 0
  );
}
const cache = new Map<string, Promise<{ data: Buffer; info: OutputInfo }>>();
async function layer(dir: string, a: StageItem, scale: number) {
  const width = Math.max(1, Math.min(4096, Math.round(a.width * scale)));
  const key = [a.asset, width, a.angle, a.opacity].join("/");
  const found = cache.get(key);
  if (found) return found;
  const task = (async () => {
    const raw = await sharp(dir + "/" + a.asset)
      .resize({ width, height: 4096, fit: "inside" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (a.opacity < 1)
      for (let i = 3; i < raw.data.length; i += 4) raw.data[i] *= a.opacity;
    return sharp(raw.data, { raw: raw.info })
      .rotate(a.angle, { background: "#00000000" })
      .png()
      .toBuffer({ resolveWithObject: true });
  })();
  cache.set(key, task);
  if (cache.size > 6) cache.delete(cache.keys().next().value!);
  try {
    return await task;
  } catch (err) {
    cache.delete(key);
    throw err;
  }
}
export async function renderTile(
  s: Scene,
  dir: string,
  left: number,
  top: number,
  width: number,
  height: number,
  privateView: boolean,
  thumbnail = false,
  mapAsset?: string,
) {
  const map = mapAsset || s.map;
  const source = map
    ? sharp(dir + "/" + map)
    : sharp({ create: { width, height, channels: 4, background: "#283944" } });
  const mapped =
    map && map !== s.map ? source.resize(s.w, s.h, { fit: "fill" }) : source;
  const base = map
    ? thumbnail
      ? mapped.resize(width, height, { fit: "fill" }).ensureAlpha()
      : mapped.extract({ left, top, width, height }).ensureAlpha()
    : mapped;
  const overlays: OverlayOptions[] = [];
  for (const item of s.stage || []) {
    if (!item.asset || (item.hidden && !privateView)) continue;
    const { data, info } = await layer(dir, item, s.grid.size);
    const x = Math.round(
        s.grid.x + s.grid.size * item.x - left - info.width / 2,
      ),
      y = Math.round(s.grid.y + s.grid.size * item.y - top - info.height / 2);
    const w = Math.min(x + info.width, width) - Math.max(0, x),
      h = Math.min(y + info.height, height) - Math.max(0, y);
    if (w <= 0 || h <= 0) continue;
    const input = await sharp(data)
      .extract({
        left: Math.max(-x, 0),
        top: Math.max(-y, 0),
        width: w,
        height: h,
      })
      .toBuffer();
    overlays.push({ input, left: Math.max(x, 0), top: Math.max(y, 0) });
  }
  return overlays.length ? base.composite(overlays) : base;
}

// A room must be completely bounded. Leaving the board is a gap, never
// permission to flood all the remaining cells.
export function enclosed(s: Scene, start: Point) {
  const walls = (s.stage || [])
    .filter((w) => w.end && !w.open)
    .map((w) => ({ ...w, kind: "Wall" as const }));
  const g = s.grid,
    seen = new Set<string>(),
    queue = [{ x: Math.floor(start.x) + 0.5, y: Math.floor(start.y) + 0.5 }];
  for (let i = 0; i < queue.length; i++) {
    const a = queue[i],
      key = Math.floor(a.x) + "," + Math.floor(a.y);
    if (seen.has(key)) continue;
    const x = g.x + a.x * g.size,
      y = g.y + a.y * g.size;
    if (x < 0 || y < 0 || x >= s.w || y >= s.h || seen.size >= 4096)
      throw Object.assign(
        Error(
          "Close the room with walls or doors first (4096 squares maximum)",
        ),
        { statusCode: 400 },
      );
    seen.add(key);
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ]) {
      const b = { x: a.x + dx, y: a.y + dy };
      if (!walls.some((w) => crosses(a, b, w))) queue.push(b);
    }
  }
  return [...seen];
}

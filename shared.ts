export type Point = { x: number; y: number };
export type Grid = Point & { size: number; color: string; opacity: number };
export type Asset = {
  id: string;
  name: string;
  folder?: string;
  map: boolean;
  w: number;
  h: number;
  owner: string;
};
export type Token = Point & {
  nameSlot?: number;
  manualName?: boolean;
  alias?: string;
  publicAsset?: string;
  id: string;
  asset: string;
  name: string;
  size: number;
  angle: number;
  controller?: string;
  showLabel?: boolean;
  locked: boolean;
  owner: string;
};
// Allocate letters only on insertion. Existing slots belong to their tokens
// even after a manual rename. Older saves have no slot metadata.
export function nameNewTokens(
  tokens: Token[],
  start: number,
  baseFor: (asset: string) => string | undefined,
  imported = false,
) {
  const groups = new Map<string, Token[]>();
  for (const token of tokens.slice(start)) groups.set(token.asset, []);
  for (const token of tokens.slice(0, start))
    groups.get(token.asset)?.push(token);
  for (const [asset, existing] of groups) {
    const base = baseFor(asset);
    if (!base) continue;
    const added = tokens.slice(start).filter((t) => t.asset === asset);
    let next = existing.reduce((n, t) => Math.max(n, t.nameSlot ?? 0), 0);
    for (const t of existing) {
      if (!t.nameSlot) {
        t.nameSlot = ++next;
        if (t.name !== base) t.manualName = true;
      }
    }
    const used = new Set(existing.map((t) => t.name));
    if (imported) for (const t of added) if (t.manualName) used.add(t.name);
    const label = (index: number) => {
      let suffix = "";
      for (let n = index; n > 0; n = Math.floor((n - 1) / 26))
        suffix = String.fromCharCode(65 + ((n - 1) % 26)) + suffix;
      return base.slice(0, 63 - suffix.length).trimEnd() + " " + suffix;
    };
    if (existing.length + added.length > 1) {
      for (const t of existing) {
        if (t.manualName || t.name !== base) continue;
        while (used.has(label(t.nameSlot!))) t.nameSlot = ++next;
        t.name = label(t.nameSlot!);
        used.add(t.name);
      }
    }
    for (const t of added) {
      if (imported && t.manualName) {
        t.nameSlot = ++next;
        continue;
      }
      delete t.manualName;
      do {
        t.nameSlot = ++next;
      } while (used.has(label(next)));
      t.name = next === 1 && added.length === 1 ? base : label(next);
      used.add(t.name);
    }
  }
}

export const unknownPortrait = "unknown";
export function imageUrl(room: string, asset: string) {
  return asset === unknownPortrait
    ? "/unknown.svg"
    : "/api/image/" + room + "/" + asset;
}
export function playerToken(t: Token): Token {
  const { publicAsset, manualName, nameSlot, ...rest } = t;
  if (!t.alias) return rest;
  return { ...rest, name: t.alias, asset: publicAsset || t.asset };
}
export type Stroke = {
  id: string;
  owner: string;
  points: Point[];
  shape: string;
  width: number;
  color: string;
};
export type Effect = Pick<
  import("./Aim.tsx").Aim,
  "name" | "id" | "target" | "origin" | "shape" | "size" | "width"
> & { owner: string; key: string; attached: boolean };
export type StageItem = Point & {
  key: string;
  kind: "Wall" | "Door" | "Window" | "Map" | "Note";
  asset?: string;
  text?: string;
  width: number;
  angle: number;
  opacity: number;
  hidden?: boolean;
  open?: boolean;
  end?: Point;
};
export const ranges = {
  light: ["Bright light", "#ffd16b"],
  dimLight: ["Dim light", "#efa873"],
  sight: ["Darkvision", "#7aeab3"],
  devilSight: ["Devil’s Sight", "#ff95cb"],
  trueSight: ["Truesight", "#d4abff"],
  blindSight: ["Blindsight", "#79baff"],
  tremor: ["Tremorsense", "#daac77"],
} as const;
export type RangeKey = keyof typeof ranges;
export const rangeKeys = Object.keys(ranges) as RangeKey[];
export type Scene = {
  // Dim scenes list clear exceptions. Dark scenes list dim exceptions.
  shade?: string[];
  stage?: StageItem[];
  effects?: Effect[];
  lighting?: "Bright" | "Dim" | "Dark";
  battle?: import("./combat.ts").Battle;
  id: string;
  name: string;
  map: string;
  playerMap?: string;
  w: number;
  h: number;
  grid: Grid;
  tokens: Token[];
  ink: Stroke[];
  dark: boolean;
  cells: string[];
  revision: string;
};
export type Permissions = Partial<
  Record<"draw" | "move" | "upload" | "stats" | "endTurn" | "share", boolean>
>;
export type BeyondRoll = {
  key: string;
  event?: string;
  occurrence?: number;
  at: number;
  received: number;
  character?: string;
  who: string;
  label: string;
  formula: string;
  detail: string;
  total: number;
  audience?: "everyone" | "private" | "unknown";
  shared: boolean;
  applied?: boolean;
};
export type View = {
  gameLog?: BeyondRoll[];
  logStatus?: {
    enabled: boolean;
    automatic: boolean;
    last?: number;
    open?: boolean;
    recognized?: number;
    readerVersion?: string;
  };
  publicVision?: {
    tokens: string[];
    dark: boolean;
    cells: string[];
    shade?: string[];
  };
  lens?: {
    shade?: string[];
    id: string;
    tokens: string[];
    dark: boolean;
    cells: string[];
  };
  permissions?: Permissions;
  formOptions?: Record<string, import("./combat.ts").Template[]>;
  collection?: import("./combat.ts").Template[];
  legacy?: boolean;
  tracker: import("./combat.ts").Tracker;
  characters?: Character[];
  campaign?: string;
  synced?: number;
  offline?: boolean;
  linked?: boolean;

  name: string;
  active: string;
  scene: Scene;
  scenes: { id: string; name: string; revision: string }[];
  assets: Asset[];
  invite: string;
  me: string;
  dm: boolean;
  undo?: boolean;
  redo?: boolean;
  people: { id: string; name: string }[];
};
export function dueReminders(
  entry: import("./combat.ts").Entry,
  round: number,
) {
  const due = (entry.reminders ?? []).filter((r) => r.round <= round);
  const general = entry.stats?.reviewRound;
  if (general && general <= round)
    due.push({ key: entry.id, label: "conditions", round: general });
  return due;
}
export const feet = (a: Point, b: Point) =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * 5;
export function snap(p: Point, size = 1) {
  const step = Math.min(size, 1);
  return { x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step };
}
export function calibrate(a: Point, b: Point, n: number) {
  const size = Math.hypot(a.x - b.x, a.y - b.y) / n;
  return { size, x: a.x % size, y: a.y % size };
}
export function visible(
  s: Scene,
  t: Point & { size: number },
  cells = new Set(s.cells),
) {
  for (let x = Math.floor(t.x); x < Math.ceil(t.x + t.size); x++)
    for (let y = Math.floor(t.y); y < Math.ceil(t.y + t.size); y++)
      if (s.dark !== cells.has(x + "," + y)) return false;
  return true;
}
export function terrain(s: Scene, points: Point[], shape: string, r: number) {
  const g = s.grid,
    a = points[0],
    b = points.at(-1)!,
    keys = new Set<string>();
  const add = (x: number, y: number) => {
    if (
      x >= Math.floor(-g.x / g.size) &&
      y >= Math.floor(-g.y / g.size) &&
      x < (s.w - g.x) / g.size &&
      y < (s.h - g.y) / g.size
    )
      keys.add(x + "," + y);
  };
  if (shape === "Brush") {
    points.forEach((p, i) => {
      const prev = points[i - 1] || p,
        n = Math.max(1, Math.ceil(feet(p, prev) / 2.5));
      for (let j = 0; j <= n; j++) {
        const x = Math.floor(prev.x + ((p.x - prev.x) * j) / n),
          y = Math.floor(prev.y + ((p.y - prev.y) * j) / n);
        for (let u = 1 - r; u < r; u++)
          for (let v = 1 - r; v < r; v++) add(x + u, y + v);
      }
    });
  } else {
    const xs = points.map((p) => p.x),
      ys = points.map((p) => p.y);
    const right = Math.ceil(Math.max(...xs)),
      bottom = Math.ceil(Math.max(...ys));
    for (let x = Math.floor(Math.min(...xs)); x < right; x++)
      for (let y = Math.floor(Math.min(...ys)); y < bottom; y++) {
        let inside = shape === "Rectangle";
        if (!inside)
          points.forEach((p, i) => {
            const q = points[i - 1] || b;
            if (
              p.y > y + 0.5 !== q.y > y + 0.5 &&
              x + 0.5 < ((q.x - p.x) * (y + 0.5 - p.y)) / (q.y - p.y) + p.x
            )
              inside = !inside;
          });
        if (inside) add(x, y);
      }
  }
  return [...keys];
}

export function cursorColor(id: string) {
  const hue = Array.from(id).reduce(
    (a, c) => (a * 31 + c.charCodeAt(0)) % 360,
    0,
  );
  return "hsl(" + hue + " 85% 72%)";
}

export const abilities = ["STR", "DEX", "CON", "INT", "WIS", "CHA"] as const;
export type Character = {
  favorites?: string[];
  captured?: Record<string, number>;
  sections?: Record<string, string[]>;
  id: string;
  name: string;
  asset: string;
  level?: number;
  classes?: string;
  ac?: number;
  hp?: number;
  maxHp?: number;
  speed?: number;
  initiativeMode?: "normal" | "advantage" | "disadvantage";
  initiative?: number;
  passive?: number;
  scores: Partial<Record<(typeof abilities)[number], number>>;
  updated: number;
};
export function sheetLink(id: string) {
  return "https://www.dndbeyond.com/characters/" + id;
}
export function characterId(input: string) {
  const m = input
    .trim()
    .match(
      /^(?:https:\/\/(?:www\.)?dndbeyond\.com\/(?:profile\/[^/?#]+\/)?characters\/)?([1-9]\d{0,14})\/?(?:[?#].*)?$/i,
    );
  return m?.[1];
}

export const reviewKinds = [
  "Damage",
  "Healing",
  "Temporary HP",
  "Condition",
  "Concentration",
  "Death saves",
  "Life status",
  "Resource",
  "Other status",
] as const;
export const conditionChoices = [
  "Any condition",
  "Blinded",
  "Charmed",
  "Deafened",
  "Exhaustion",
  "Frightened",
  "Grappled",
  "Incapacitated",
  "Invisible",
  "Paralyzed",
  "Petrified",
  "Poisoned",
  "Prone",
  "Restrained",
  "Stunned",
  "Unconscious",
] as const;

export function druidLevel(classes?: string) {
  return Number(classes?.match(/\bdruid\s+(\d+)\b/i)?.[1] || 0);
}
export function shapeGuide(
  level: number,
  moon: boolean,
  legacy: boolean,
  form: import("./combat.ts").Template,
) {
  const circle = moon && level >= (legacy ? 2 : 3);
  const limit = circle
    ? Math.max(1, Math.floor(level / 3))
    : level >= 8
      ? 1
      : level >= 4
        ? 0.5
        : 0.25;
  const warnings: string[] = [];
  if (level < 2) warnings.push("Requires druid level 2.");
  if (form.kind?.toLowerCase() !== "beast")
    warnings.push(form.kind ? "Not a beast." : "Check creature type.");
  const cr = form.base.cr?.trim();
  if (!cr || !/^\d+(?:\.\d+|\/[1-9]\d*)?$/.test(cr)) warnings.push("Check CR.");
  else if (
    cr
      .split("/")
      .map(Number)
      .reduce((a, b) => a / b) > limit
  )
    warnings.push("Above CR limit.");
  if (level < 8 && form.fly !== 0)
    warnings.push(form.fly ? "Flight requires level 8." : "Check for flight.");
  if (legacy && level < 4 && form.swim !== 0)
    warnings.push(
      form.swim ? "Swimming requires level 4." : "Check for swimming.",
    );
  return {
    limit,
    warnings,
    circle,
    known: level >= 8 ? 8 : level >= 4 ? 6 : 4,
  };
}

type MapGeometry = Pick<Scene, "w" | "h" | "grid">;
type Footprint = Point & { size: number };
export function mapBounds({ grid, w, h }: MapGeometry) {
  return {
    left: -grid.x / grid.size,
    top: -grid.y / grid.size,
    right: (w - grid.x) / grid.size,
    bottom: (h - grid.y) / grid.size,
  };
}
// Prefer whole-square translations so a calibrated formation stays on its grid.
export function fitOffset(scene: MapGeometry, pieces: Footprint[], step = 1) {
  if (!pieces.length) return;
  const bounds = mapBounds(scene);
  function shift(low: number, high: number) {
    const min = Math.ceil((low - 1e-8) / step) * step;
    const max = Math.floor((high + 1e-8) / step) * step;
    if (min > max) return;
    return Math.min(max, Math.max(min, 0));
  }
  const x = shift(
    bounds.left - Math.min(...pieces.map((p) => p.x)),
    bounds.right - Math.max(...pieces.map((p) => p.x + p.size)),
  );
  const y = shift(
    bounds.top - Math.min(...pieces.map((p) => p.y)),
    bounds.bottom - Math.max(...pieces.map((p) => p.y + p.size)),
  );
  if (x !== undefined && y !== undefined) return { x, y };
}
export function onMap(scene: MapGeometry, p: Footprint) {
  const b = mapBounds(scene);
  return (
    p.x >= b.left - 1e-8 &&
    p.y >= b.top - 1e-8 &&
    p.x + p.size <= b.right + 1e-8 &&
    p.y + p.size <= b.bottom + 1e-8
  );
}
// Adjacent squares may share an edge. Compare complete footprints, even
// for half-square creatures and pieces dropped between grid lines.
export function overlaps(a: Footprint, b: Footprint) {
  return (
    a.x < b.x + b.size - 1e-8 &&
    b.x < a.x + a.size - 1e-8 &&
    a.y < b.y + b.size - 1e-8 &&
    b.y < a.y + a.size - 1e-8
  );
}

export function encounterConflicts(pieces: Footprint[], tokens: Footprint[]) {
  const internal = new Set<number>(),
    occupied = new Set<number>();
  pieces.forEach((p, i) => {
    if (tokens.some((t) => overlaps(p, t))) occupied.add(i);
    for (let j = 0; j < i; j++)
      if (overlaps(p, pieces[j])) {
        internal.add(j);
        internal.add(i);
      }
  });
  return { internal, occupied };
}

// Bound the search independently of map dimensions. Moving the entire group
// preserves gaps and sub-square offsets, but cannot resolve internal stacking.
export function nearbySpace(
  scene: MapGeometry,
  pieces: Footprint[],
  tokens: Footprint[],
) {
  if (!pieces.length || encounterConflicts(pieces, []).internal.size) return;
  const step = pieces.every((p) => p.size < 1) ? 0.5 : 1;
  const choices: Point[] = [];
  for (let y = -10; y <= 10; y += step)
    for (let x = -10; x <= 10; x += step)
      if (x * x + y * y <= 100) choices.push({ x, y });
  const obstacles = pieces.map((p) =>
    tokens.filter((t) =>
      overlaps({ ...p, x: p.x - 10, y: p.y - 10, size: p.size + 20 }, t),
    ),
  );
  return choices
    .sort((a, b) => a.x * a.x + a.y * a.y - b.x * b.x - b.y * b.y)
    .find(({ x, y }) =>
      pieces.every((p, i) => {
        const moved = { x: p.x + x, y: p.y + y, size: p.size };
        return (
          onMap(scene, moved) && !obstacles[i].some((t) => overlaps(moved, t))
        );
      }),
    );
}
export function formation(
  scene: MapGeometry,
  anchor: Point,
  count: number,
  size: number,
) {
  const b = mapBounds(scene);
  const capacity = Math.floor((b.right - b.left + 1e-8) / size);
  const widths = Array.from(
    { length: Math.min(count, capacity) },
    (_, i) => i + 1,
  ).sort((a, b) => Math.abs(a - 5) - Math.abs(b - 5) || b - a);
  for (const width of widths) {
    const pieces = Array.from({ length: count }, (_, i) => ({
      x: anchor.x + (i % width) * size,
      y: anchor.y + Math.floor(i / width) * size,
      size,
    }));
    const offset = fitOffset(scene, pieces, size < 1 ? 0.5 : 1);
    if (offset)
      return pieces.map((p) => ({
        ...p,
        x: p.x + offset.x,
        y: p.y + offset.y,
      }));
  }
}

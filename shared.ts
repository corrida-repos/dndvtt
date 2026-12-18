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
  alias?: string;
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
export type Scene = {
  stage?: StageItem[];
  effects?: Effect[];
  lighting?: "Bright" | "Dim" | "Dark";
  battle?: import("./combat.ts").Battle;
  id: string;
  name: string;
  map: string;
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
  };
  lens?: { id: string; tokens: string[]; dark: boolean; cells: string[] };
  permissions?: Permissions;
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

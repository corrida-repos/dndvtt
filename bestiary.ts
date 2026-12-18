import type { Stats } from "./combat";
const sizes: Record<string, number> = { T: 0.5, S: 1, M: 1, L: 2, H: 3, G: 4 };
export function formatEntries(data: any): string {
  if (!data) return "";
  if (Array.isArray(data)) return data.map(formatEntries).join("\n");
  if (typeof data === "object")
    return [data.name, formatEntries(data.entries || data.items || data.entry)]
      .filter(Boolean)
      .join(" · ");
  return String(data)
    .replace(
      /\{@hit ([+-]?\d+)\}/g,
      (_, n) => "[1d20" + (+n >= 0 ? "+" : "") + Number(n) + "]",
    )
    .replace(/\{@(?:damage|dice) ([^|}]+)[^}]*\}/g, "[$1]")
    .replace(/\{@\w+ ([^|}]+)[^}]*\}/g, "$1");
}
export function creature(m: any) {
  const cr = String(m.cr?.cr ?? m.cr ?? "—"),
    dex = Number(m.dex ?? 10),
    ac = m.ac?.[0]?.ac ?? m.ac?.[0],
    hp = m.hp?.average;
  const mod = (n: number) => (n < 0 ? String(n) : "+" + n);
  const notes = [
    m.name + " · " + m.source + " · CR " + cr,
    ["str", "dex", "con", "int", "wis", "cha"]
      .map(
        (k) =>
          k.toUpperCase() +
          " " +
          m[k] +
          " [1d20" +
          mod(Math.floor((m[k] - 10) / 2)) +
          "]",
      )
      .join("  "),
    ...["save", "skill"].map((key) =>
      Object.entries(m[key] || {})
        .filter(([, n]) => /^[+-]\d+$/.test(String(n)))
        .map(([k, n]) => k + " [1d20" + n + "]")
        .join(" "),
    ),
    ...(m.senses || []),
    ...["resist", "immune", "vulnerable", "conditionImmune"].map((k) =>
      m[k]
        ? k + " " + m[k].filter((x: any) => typeof x === "string").join(", ")
        : "",
    ),
    ...[
      m.trait,
      m.action,
      m.bonus,
      m.reaction,
      m.legendary,
      ...(m.spellcasting || []).flatMap((a: any) => [
        a.name,
        a.headerEntries,
        a.will,
        ...["daily", "spells", "rest"].flatMap((k) =>
          Object.entries(a[k] || {}).map(
            ([level, spells]: any) =>
              k + " " + level + " · " + formatEntries(spells.spells || spells),
          ),
        ),
        a.footerEntries,
      ]),
    ].map(formatEntries),
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 12000);
  const base: Stats = {
    dex,
    ac,
    hp,
    maxHp: hp,
    notes,
    cr,
    speed: m.speed?.walk?.number ?? m.speed?.walk,
    bonus:
      m.initiative?.initiative ??
      (m.initiative?.proficiency
        ? Math.floor((dex - 10) / 2) +
          m.initiative.proficiency *
            (2 + Math.floor((Math.max(1, Number(cr) || 1) - 1) / 4))
        : undefined),
    mode:
      m.initiative?.advantageMode === "dis"
        ? "disadvantage"
        : m.initiative?.advantageMode === "adv" ||
            /advantage on (?:its )?initiative/i.test(notes)
          ? "advantage"
          : "normal",
  };
  return {
    name: String(m.name),
    base,
    size: sizes[m.size?.[0]] || 1,
    source: String(m.source),
    caster: !!m.spellcasting?.length,
    kind: String(m.type?.type ?? m.type),
    environment: (m.environment || []).join(", "),
  };
}
export function difficulty(
  party: number[],
  monsters: string[],
  legacy = false,
) {
  const low = [
    50, 100, 150, 250, 500, 600, 750, 1000, 1300, 1600, 1900, 2200, 2600, 2900,
    3300, 3800, 4500, 5000, 5500, 6400,
  ];
  const mid = [
    75, 150, 225, 375, 750, 1000, 1300, 1700, 2000, 2300, 2900, 3700, 4200,
    4900, 5400, 6100, 7200, 8700, 10700, 13200,
  ];
  const high = [
    100, 200, 400, 500, 1100, 1400, 1700, 2100, 2600, 3100, 4100, 4700, 5400,
    6200, 7800, 9800, 11700, 14200, 17200, 22000,
  ];
  const xp = [
    10, 200, 450, 700, 1100, 1800, 2300, 2900, 3900, 5000, 5900, 7200, 8400,
    10000, 11500, 13000, 15000, 18000, 20000, 22000, 25000, 33000, 41000, 50000,
    62000, 75000, 90000, 105000, 120000, 135000, 155000,
  ];
  const budget = (a: number[]) =>
    party.reduce((sum, n) => sum + (a[n - 1] || 0), 0);
  const total = monsters.reduce(
    (sum, c) =>
      sum + ({ "1/8": 25, "1/4": 50, "1/2": 100 }[c] ?? xp[Number(c)] ?? 0),
    0,
  );
  if (legacy) {
    const i = [1, 2, 6, 10, 14, Infinity].findIndex(
      (x) => monsters.length <= x,
    );
    const multi = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5][
      i + (party.length < 3 ? 2 : party.length >= 6 ? 0 : 1)
    ];
    return (
      total * multi +
      " adjusted XP · Medium " +
      budget([
        50, 100, 150, 250, 500, 600, 750, 900, 1100, 1200, 1600, 2000, 2200,
        2500, 2800, 3200, 3900, 4200, 4900, 5700,
      ])
    );
  }
  return (
    total +
    " XP · Low " +
    budget(low) +
    " / Moderate " +
    budget(mid) +
    " / High " +
    budget(high)
  );
}

// Resolve direct copies and simple overrides. Do not silently use the base
// creature for a variant that needs unsupported instructions.
export function catalog(monsters: any[]) {
  const byName = new Map(monsters.map((m) => [m.source + "/" + m.name, m]));
  function resolve(m: any, depth = 0): any {
    if (!m || depth > 8) return;
    const c = m._copy;
    if (!c) return m;
    if (c._mod || c._templates) return;
    const parent = resolve(byName.get(c.source + "/" + c.name), depth + 1);
    if (parent) return { ...parent, ...m, _copy: undefined };
  }
  const rows: ReturnType<typeof creature>[] = [];
  for (const raw of monsters) {
    const m = resolve(raw);
    if (!m?.name || !Number.isFinite(m.dex)) continue;
    try {
      rows.push(creature(m));
    } catch {
      continue;
    }
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

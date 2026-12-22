import type { Entry } from "./combat";

export const coinTypes = ["cp", "sp", "ep", "gp", "pp"] as const;
export type Coin = (typeof coinTypes)[number];
export type Coins = Partial<Record<Coin, number>>;
export type TreasureItem = { name: string; quantity: number; gp?: number };
export type TreasureAward = {
  id: string;
  token: string;
  name: string;
  cr: string;
  source: string;
  kind: "individual" | "hoard";
  coins: Coins;
  items: TreasureItem[];
  collected?: boolean;
};
export type TreasureState = { awards: TreasureAward[] };
type Dice = (sides: number) => number;
export const treasureThemes = [
  "arcana",
  "armaments",
  "implements",
  "relics",
] as const;
type Theme = (typeof treasureThemes)[number];

export function challengeRating(value: string | undefined) {
  if (value === "1/8") return 0.125;
  if (value === "1/4") return 0.25;
  if (value === "1/2") return 0.5;
  if (!value || !/^\d{1,2}$/.test(value)) return;
  const cr = Number(value);
  if (cr <= 30) return cr;
}
export function treasureTargets(entries: Entry[]) {
  return entries.filter(
    (entry) =>
      !entry.stats?.party && challengeRating(entry.stats?.cr) !== undefined,
  );
}
const band = (cr: number) => (cr < 5 ? 0 : cr < 11 ? 1 : cr < 17 ? 2 : 3);
const levels = ["1-4", "5-10", "11-16", "17-20"];
const source = (legacy: boolean) => (legacy ? "DMG" : "XDMG");
export function lootDice(formula: string, dice: Dice) {
  const match = String(formula)
    .replace(/\s/g, "")
    .match(
      /^(?:(\d{0,3})d(\d{1,4})|([0-9]{1,6}))(?:\*(\d{1,5}))?([+-]\d{1,5})?$/i,
    );
  if (!match) throw Error("Unsupported treasure dice: " + formula);
  const count = Number(match[1] || 1),
    sides = Number(match[2]),
    multiplier = Number(match[4] || 1);
  if (match[2] && (count < 1 || count > 150 || sides < 2 || sides > 1000))
    throw Error("Treasure dice limits exceeded.");
  const total = match[2]
    ? Array.from({ length: count }, () => dice(sides)).reduce(
        (a, b) => a + b,
        0,
      )
    : Number(match[3]);
  return Math.max(0, total * multiplier + Number(match[5] || 0));
}
function choose<T>(items: T[], dice: Dice): T | undefined {
  return items.length ? items[dice(items.length) - 1] : undefined;
}
function rowFor(rows: any[], dice: Dice, sides = 100) {
  if (!Array.isArray(rows) || !rows.length)
    throw Error("Treasure table is missing.");
  const n = dice(sides);
  const row = rows.find(
    (row) =>
      Number.isFinite(row.min) && n >= row.min && n <= (row.max ?? row.min),
  );
  if (!row) throw Error("Treasure table has no result for " + n);
  return row;
}
function coinRoll(formulas: unknown, dice: Dice): Coins {
  const result: Coins = {};
  if (!formulas || typeof formulas !== "object") return result;
  for (const key of coinTypes) {
    const formula = (formulas as any)[key];
    if (formula != null) result[key] = lootDice(String(formula), dice);
  }
  return result;
}
// Mechanical fallback for individual rewards when no source library is yet available.
const legacyRows: { max: number; coins: Record<string, string> }[][] = [
  [
    { max: 30, coins: { cp: "5d6" } },
    { max: 60, coins: { sp: "4d6" } },
    { max: 70, coins: { ep: "3d6" } },
    { max: 95, coins: { gp: "3d6" } },
    { max: 100, coins: { pp: "1d6" } },
  ],
  [
    { max: 30, coins: { cp: "4d6*100", ep: "1d6*10" } },
    { max: 60, coins: { sp: "6d6*10", gp: "2d6*10" } },
    { max: 70, coins: { ep: "3d6*10", gp: "2d6*10" } },
    { max: 95, coins: { gp: "4d6*10" } },
    { max: 100, coins: { gp: "2d6*10", pp: "3d6" } },
  ],
  [
    { max: 20, coins: { sp: "4d6*100", gp: "1d6*100" } },
    { max: 35, coins: { ep: "1d6*100", gp: "1d6*100" } },
    { max: 75, coins: { gp: "2d6*100", pp: "1d6*10" } },
    { max: 100, coins: { gp: "2d6*100", pp: "2d6*10" } },
  ],
  [
    { max: 15, coins: { ep: "2d6*1000", gp: "8d6*100" } },
    { max: 55, coins: { gp: "1d6*1000", pp: "1d6*100" } },
    { max: 100, coins: { gp: "1d6*1000", pp: "2d6*100" } },
  ],
];
const currentRows = [
  { gp: "3d6" },
  { gp: "2d8*10" },
  { pp: "2d10*10" },
  { pp: "2d8*100" },
];
function challengeTable(
  data: any,
  kind: "individual" | "hoard",
  cr: number,
  legacy: boolean,
) {
  return Array.isArray(data?.[kind])
    ? data[kind].find(
        (table: any) =>
          table.source === source(legacy) &&
          cr >= table.crMin &&
          cr <= table.crMax,
      )
    : undefined;
}
export function individualTreasure(
  entry: Entry,
  legacy: boolean,
  data: unknown,
  dice: Dice,
  id: string,
): TreasureAward {
  const cr = challengeRating(entry.stats?.cr);
  if (cr === undefined)
    throw Error("This creature does not have a supported CR.");
  const table = challengeTable(data, "individual", cr, legacy);
  const index = band(cr);
  // Roll the legacy percentile only once, even when crossing several rows.
  function legacyFallback() {
    const percentile = dice(100);
    return legacyRows[index].find((row) => percentile <= row.max)!.coins;
  }
  const coinFormulas = table
    ? rowFor(table.table, dice).coins
    : legacy
      ? legacyFallback()
      : currentRows[index];
  return {
    id,
    token: entry.id,
    name: entry.name,
    cr: entry.stats!.cr!,
    kind: "individual",
    source: table
      ? source(legacy) + " p. " + table.page
      : source(legacy) + " · Random individual treasure",
    coins: coinRoll(coinFormulas, dice),
    items: [],
  };
}

function itemName(value: string) {
  return value
    .replace(
      /\{@item ([^|}]+)(?:\|[^|}]+)?(?:\|([^}]+))?\}/g,
      (_, name, display) => display || name,
    )
    .replace(/\{@[a-z]+ ([^|}]+)[^}]*\}/gi, "$1")
    .split("|")[0]
    .trim();
}
function addItem(items: TreasureItem[], name: string, gp?: number) {
  if (!name) return;
  const matching = items.find((i) => i.name === name && i.gp === gp);
  if (matching) matching.quantity++;
  else items.push({ name, quantity: 1, gp });
}
function resolveMagicChoice(
  data: any,
  selected: string,
  kind: string,
  legacy: boolean,
  dice: Dice,
) {
  const [name, book] = selected.split("|");
  const editionSource = book || source(legacy);
  if (kind === "fromGroup" && Array.isArray(data.itemGroup)) {
    const group = data.itemGroup.find(
      (entry: any) => entry.name === name && entry.source === editionSource,
    );
    const item = Array.isArray(group?.items)
      ? choose<string>(
          group.items.filter((item: unknown) => typeof item === "string"),
          dice,
        )
      : undefined;
    if (item) return itemName(item);
  }
  if (
    kind === "fromGeneric" &&
    Array.isArray(data.magicvariant) &&
    Array.isArray(data.baseitem)
  ) {
    const variant = data.magicvariant.find(
      (entry: any) =>
        entry.name === name && entry.inherits?.source === editionSource,
    );
    if (variant && Array.isArray(variant.requires)) {
      const baseSources = legacy ? ["PHB", "DMG"] : ["XPHB", "XDMG"];
      const matches = (entry: any, criteria: Record<string, unknown>) =>
        Object.entries(criteria).every(([key, value]) => entry[key] === value);
      const eligible = data.baseitem.filter(
        (entry: any) =>
          baseSources.includes(entry.source) &&
          typeof entry.name === "string" &&
          variant.requires.some((criteria: Record<string, unknown>) =>
            matches(entry, criteria),
          ) &&
          (!variant.excludes ||
            !Object.entries(variant.excludes).some(
              ([key, value]) => entry[key] === value,
            )),
      );
      const base = choose<any>(eligible, dice);
      if (base)
        return (
          (variant.inherits.namePrefix ?? "") +
          base.name +
          (variant.inherits.nameSuffix ?? "")
        );
    }
  }
  return itemName(selected);
}
function magicItem(
  data: any,
  type: string,
  legacy: boolean,
  dice: Dice,
): string {
  const table = Array.isArray(data.magicItems)
    ? data.magicItems.find(
        (t: any) => t.type === type && t.source === source(legacy),
      )
    : undefined;
  if (!table) throw Error("Missing magic item table: " + type);
  let row = rowFor(table.table, dice);
  if (Array.isArray(row.table))
    row = rowFor(
      row.table,
      dice,
      Math.max(...row.table.map((r: any) => r.max ?? r.min)),
    );
  const kind = ["fromItems", "fromGeneric", "fromGroup"].find((key) =>
    Array.isArray(row.choose?.[key]),
  );
  const options = kind ? row.choose[kind] : undefined;
  const selected = Array.isArray(options)
    ? choose<string>(options, dice)
    : undefined;
  return selected
    ? resolveMagicChoice(data, selected, kind!, legacy, dice)
    : typeof row.item === "string"
      ? itemName(row.item)
      : "Magic item from " + table.name;
}
function valuable(
  data: any,
  kind: "gems" | "artObjects",
  type: number,
  amount: string,
  legacy: boolean,
  dice: Dice,
  items: TreasureItem[],
) {
  const table = Array.isArray(data[kind])
    ? data[kind].find(
        (t: any) => t.type === type && t.source === source(legacy),
      )
    : undefined;
  if (!Array.isArray(table?.table)) throw Error("Missing valuable table");
  const count = lootDice(amount, dice);
  if (count > 200) throw Error("Too many valuables in one hoard.");
  for (let i = 0; i < count; i++)
    addItem(items, itemName(String(choose(table.table, dice))), type);
}
export function hoardTreasure(
  entry: Entry,
  legacy: boolean,
  data: any,
  dice: Dice,
  id: string,
  theme?: Theme,
): TreasureAward {
  const cr = challengeRating(entry.stats?.cr);
  if (cr === undefined) throw Error("Choose a creature with a valid CR.");
  const table = challengeTable(data, "hoard", cr, legacy);
  if (!table)
    throw Error("Load the edition's loot catalog before preparing a hoard.");
  const row = rowFor(table.table, dice),
    items: TreasureItem[] = [];
  const coins = coinRoll(table.coins, dice);
  if (row.gems)
    valuable(data, "gems", row.gems.type, row.gems.amount, legacy, dice, items);
  if (row.artObjects)
    valuable(
      data,
      "artObjects",
      row.artObjects.type,
      row.artObjects.amount,
      legacy,
      dice,
      items,
    );
  const themes =
    entry.stats?.treasureThemes?.filter((t): t is Theme =>
      treasureThemes.includes(t as Theme),
    ) ?? [];
  for (const magic of row.magicItems ?? []) {
    const count = lootDice(magic.amount, dice);
    if (count > 100) throw Error("Too many magic items in one hoard.");
    for (let i = 0; i < count; i++) {
      let type = magic.type;
      if (type === "randomByLevel") {
        const rarityTable = data.magicItems.find(
          (t: any) =>
            t.source === "XDMG" && t.type === "byLevel." + levels[band(cr)],
        );
        const rarity = rowFor(rarityTable?.table, dice).choose?.fromMatching
          ?.rarity;
        if (!rarity) throw Error("Missing rarity table.");
        type =
          (theme ??
            choose([...themes], dice) ??
            choose([...treasureThemes], dice)) +
          "." +
          rarity;
      }
      addItem(items, magicItem(data, type, legacy, dice));
    }
  }
  return {
    id,
    token: entry.id,
    name: entry.name,
    cr: entry.stats!.cr!,
    kind: "hoard",
    source: source(legacy) + " p. " + table.page,
    coins,
    items,
  };
}
export function coinTotalCp(coins: Coins) {
  const rates = { cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000 };
  return coinTypes.reduce(
    (sum, key) => sum + (coins[key] ?? 0) * rates[key],
    0,
  );
}
export function combineCoins(awards: TreasureAward[]): Coins {
  const combined: Coins = {};
  for (const award of awards)
    for (const key of coinTypes)
      combined[key] = (combined[key] ?? 0) + (award.coins[key] ?? 0);
  return combined;
}

import { createHash } from "node:crypto";
import { z } from "zod";
import { fresh, available, remind } from "./combat.ts";
import type { Scene, Character, BeyondRoll } from "./shared.ts";

const roll = z.object({
  event: z.string().max(160),
  occurrence: z.number().int().min(0).max(39).optional(),
  at: z.number().int().min(0).max(8640000000000000),
  character: z
    .string()
    .regex(/^[1-9]\d{0,14}$/)
    .optional(),
  who: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(100),
  formula: z.string().max(100),
  detail: z.string().max(180),
  total: z.number().int().min(-100000).max(100000),
  audience: z.enum(["everyone", "private", "unknown"]),
});
export const batch = z.array(roll).max(40);
export type Feed = {
  enabledAt: number;
  autoAt: number;
  rows: BeyondRoll[];
  seen: string[];
};
export function newFeed(): Feed {
  return { enabledAt: 0, autoAt: 0, rows: [], seen: [] };
}
type Campaign = { id: string; characters?: Character[] };
export function matchToken(
  r: Campaign,
  s: Scene,
  row: Pick<BeyondRoll, "character" | "who">,
) {
  const chars =
    r.characters?.filter((c) =>
      row.character
        ? c.id === row.character
        : c.name.trim().toLowerCase() === row.who.trim().toLowerCase(),
    ) || [];
  if (chars.length !== 1 || !chars[0].asset) return;
  const c = chars[0],
    pc = "pc:" + r.id + ":" + c.id;
  const tokens = s.tokens.filter(
    (t) => t.asset === c.asset && (t.controller || t.owner) === pc,
  );
  if (tokens.length !== 1) return;
  const t = tokens[0];
  if (!available(s, t) || s.battle?.units[t.id]?.excluded) return;
  return t;
}
export function admit(
  r: Campaign,
  s: Scene,
  feed: Feed,
  rows: z.infer<typeof batch>,
  now: number,
  baseline: boolean,
) {
  const richerLabel = (named: string, generic: string) =>
    (/^initiative(?: check)?$/i.test(named) && /^roll$/i.test(generic)) ||
    (/^(roll|to hit|damage|check|save|saving throw)$/i.test(generic) &&
      named.toLowerCase().endsWith(" · " + generic.toLowerCase()));
  const compatible = (item: BeyondRoll, row: z.infer<typeof roll>) =>
    item.character === row.character &&
    item.who === row.who &&
    item.total === row.total &&
    (item.label.toLowerCase() === row.label.toLowerCase() ||
      richerLabel(row.label, item.label) ||
      richerLabel(item.label, row.label)) &&
    (!item.formula || !row.formula || item.formula === row.formula) &&
    (!item.detail || !row.detail || item.detail === row.detail);
  function enrich(item: BeyondRoll, row: z.infer<typeof roll>) {
    if (item.audience !== row.audience || !compatible(item, row)) return false;
    const before = [item.label, item.formula, item.detail];
    if (richerLabel(row.label, item.label)) item.label = row.label;
    item.formula ||= row.formula;
    item.detail ||= row.detail;
    return (
      before[0] !== item.label ||
      before[1] !== item.formula ||
      before[2] !== item.detail
    );
  }
  let changed = false;
  for (const row of [...rows].reverse().sort((a, b) => a.at - b.at)) {
    const key = createHash("sha256")
      .update(
        JSON.stringify(
          row.event || [
            row.at,
            row.character,
            row.who,
            row.label,
            row.formula,
            row.detail,
            row.total,
            ...(row.occurrence ? [row.occurrence] : []),
          ],
        ),
      )
      .digest("hex");
    if (feed.seen.includes(key)) {
      const item = feed.rows.find((i) => i.key === key);
      if (item && enrich(item, row)) changed = true;
      continue;
    }
    // Collapsing a log entry can remove notation and breakdown from the DOM.
    // Only reconcile ambiguous IDs when an actual timestamp and matching roll
    // fields identify a single compatible record; keep explicit IDs distinct.
    if (!row.event && (row.at > 0 || row.occurrence !== undefined)) {
      const matches = feed.rows.filter(
        (item) =>
          !item.event &&
          item.at === row.at &&
          (item.occurrence ?? 0) === (row.occurrence ?? 0) &&
          compatible(item, row),
      );
      if (matches.length === 1) {
        const item = matches[0];
        enrich(item, row);
        feed.seen.unshift(key);
        changed = true;
        continue;
      }
    }
    feed.seen.unshift(key);
    const recent =
      !baseline &&
      row.at > feed.enabledAt &&
      row.at <= now + 2000 &&
      row.at > now - 120000;
    const item: BeyondRoll = {
      ...row,
      key,
      shared: recent && row.audience === "everyone",
      received: now,
    };
    const t = matchToken(r, s, row);
    if (
      t &&
      item.shared &&
      feed.autoAt &&
      row.at > feed.autoAt &&
      /^initiative(?: check)?$/i.test(row.label) &&
      row.total >= -100 &&
      row.total <= 100
    ) {
      const b = (s.battle ??= fresh()),
        unit = (b.units[t.id] ??= { manual: {} });
      // A Waystone roll or manual entry takes priority over subsequent Beyond rolls.
      if (
        unit.initiative === undefined ||
        (unit.beyondAt && unit.beyondAt < row.at)
      ) {
        unit.initiative = row.total;
        unit.beyondAt = row.at;
        item.applied = true;
      }
    }
    if (
      item.shared &&
      !/^initiative(?: check)?$/i.test(row.label) &&
      (t || /damage|heal|save|condition/i.test(row.label))
    ) {
      remind(
        (s.battle ??= fresh()),
        "Beyond · " + row.who + " · " + row.label + " · " + row.total,
        t?.id,
        !!t && /^(death save|concentration)/i.test(row.label),
      );
    }
    feed.rows.unshift(item);
    changed = true;
  }
  feed.seen.length = Math.min(feed.seen.length, 500);
  feed.rows.length = Math.min(feed.rows.length, 100);
  return changed;
}
export function playerRows(feed?: Feed) {
  return (
    feed?.rows
      .filter((x) => x.shared)
      .map(({ key, who, label, total, formula, detail, at, received }) => ({
        key,
        who,
        label,
        total,
        formula,
        detail,
        at,
        received,
        shared: true,
      })) || []
  );
}

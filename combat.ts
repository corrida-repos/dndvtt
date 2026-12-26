import {
  kitTemplate,
  makeKit,
  kitFieldValue,
  kitActionValues,
  kitRollFormula,
  kitRollCount,
  kitRollSuccess,
  kitRollTable,
  type Kit,
} from "./dm-kits.ts";
import {
  treasureTargets,
  individualTreasure,
  hoardTreasure,
  treasureThemes,
  type TreasureState,
} from "./treasure.ts";
import { crosses } from "./scenery.ts";
import { randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  damageDefenseSchema,
  damageTypes,
  resolveDamageTarget,
  type DamageTarget,
  type DamageTest,
} from "./damage.ts";
import {
  druidLevel,
  abilities,
  rangeKeys,
  conditionChoices,
  reviewKinds,
  feet,
  type Point,
  visible,
  type Token,
  type Scene,
  type Character,
} from "./shared.ts";

const value = z.number().int().min(-100).max(100000);
const fields = z
  .object({
    ...(Object.fromEntries(
      rangeKeys.map((k) => [k, z.number().int().min(0).max(300)]),
    ) as Record<(typeof rangeKeys)[number], z.ZodNumber>),
    inventory: z.string().max(4000),
    gold: value,
    tools: z.record(z.string().max(32), value),
    journal: z.record(z.string().max(32), z.string().max(2000)),
    hp: value,
    maxHp: value,
    temp: value,
    ac: value,
    speed: value,
    dex: value,
    con: value,
    saves: z.partialRecord(z.enum(abilities), value),
    treasureThemes: z
      .array(z.enum(["individual", "any", ...treasureThemes]))
      .max(6),
    bonus: value,
    tie: value,
    mode: z.enum(["normal", "advantage", "disadvantage"]),
    life: z.enum(["Active", "Stable", "Dead"]),
    reviewRound: z.number().int().min(1).max(9999),
    conditions: z.string().max(250),
    concentration: z.boolean(),
    success: z.number().int().min(0).max(3),
    failure: z.number().int().min(0).max(3),
    cr: z.string().max(10),
    xp: z.number().int().min(0).max(1000000),
    notes: z.string().max(12000),
    defenses: z.array(damageDefenseSchema).max(80),
    party: z.boolean(),
  })
  .partial();
export const template = z.object({
  name: z.string().trim().min(1).max(64),
  base: fields,
  size: z.number().min(0.5).max(4),
  asset: z.string().optional(),
  source: z.string().max(64).optional(),
  kind: z.string().max(80).optional(),
  fly: z.number().min(0).max(2000).optional(),
  swim: z.number().min(0).max(2000).optional(),
  tags: z.string().max(160).optional(),
});
export type Template = z.infer<typeof template>;
export type Stats = z.infer<typeof fields>;
type EffectReminder = { key: string; label: string; round: number };
export type Unit = {
  reminders?: EffectReminder[];
  beyondAt?: number;
  manual: Stats;
  initiative?: number;
  excluded?: boolean;
  hidden?: boolean;
  base?: Stats;
  form?: Template;
  appearance?: { asset: string; name: string };
  transformation?: {
    appearance: { asset: string; name: string };
    form?: Template;
    original: {
      appearance?: { asset: string; name: string };
      form?: Template;
      playerForm?: boolean;
    };
    playerForm: boolean;
  };
  permittedForms?: string[];
  playerForm?: boolean;
};
type Roll = {
  choices?: string[];
  request?: string;
  id: string;
  who: string;
  author: string;
  label: string;
  formula: string;
  detail: string;
  total: number;
  scope: string;
  token?: string;
};
type Review = { key: string; token?: string; message: string; direct: boolean };
export type DamageResolution = {
  key: string;
  label: string;
  created: number;
  edition: "2014" | "2024";
  status: "pending" | "applied" | "cancelled";
  rolls: {
    type: (typeof damageTypes)[number];
    formula: string;
    detail?: string;
    total?: number;
  }[];
  targets: (DamageTarget & { decisions: Record<string, boolean> })[];
};
export function remind(
  b: Battle,
  message: string,
  token?: string,
  direct = false,
) {
  const review = { key: randomUUID(), token, message, direct };
  b.reviews = [review, ...(b.reviews || []).slice(0, 99)];
}
export function reviewHealth(
  b: Battle,
  id: string,
  before: number | undefined,
  after: number | undefined,
  concentration: boolean,
  hp = true,
) {
  if (before == null || after == null || before === after) return;
  const reasons = [];
  if (hp && before > 0 && after <= 0)
    reasons.push("Check unconsciousness, life status and saves");
  if (hp && before <= 0 && after > 0)
    reasons.push("Review recovery, conditions and death saves");
  if (concentration && after < before)
    reasons.push(
      "Damage taken while concentrating · check whether a save is needed",
    );
  if (reasons.length) remind(b, reasons.join(" · "), id, true);
}
export type Battle = {
  kits?: Kit[];
  treasure?: TreasureState;
  reviews?: Review[];
  resolutions?: DamageResolution[];

  travel?: { key: string; dash: boolean; steps: Point[] };
  units: Record<string, Unit>;
  round: number;
  active: string;
  log: Roll[];
};
export type Entry = {
  reminders?: EffectReminder[];
  id: string;
  name: string;
  initiative?: number;
  stats?: Stats;
  overrides?: string[];
  form?: string;
  appearance?: { asset: string; name: string };
  transformed?: boolean;
  characterId?: string;
  permittedForms?: string[];
  playerForm?: boolean;
  excluded?: boolean;
  hidden?: boolean;
};
export type Tracker = {
  kits?: Kit[];
  treasure?: TreasureState;
  reviews?: Review[];
  resolutions?: DamageResolution[];
  movement?: { spent: number; speed?: number; dash: boolean };
  entries: Entry[];
  round: number;
  active: string;
  log: Roll[];
};
export function fresh(): Battle {
  return { units: {}, round: 0, active: "", log: [] };
}
type Actor = { id: string; dm: boolean; name: string };
export function roll(
  input: string,
  mode = "normal",
  critical = false,
  die = (n: number) => randomInt(1, n + 1),
) {
  const src = input.replace(/\s/g, "").toLowerCase();
  if (
    !/^[+-]?(?:\d{0,3}d\d{1,4}|\d{1,5})(?:[+-](?:\d{0,3}d\d{1,4}|\d{1,5})){0,11}$/.test(
      src,
    )
  )
    throw Error("Invalid formula");
  let total = 0,
    budget = 150;
  const detail = src
    .match(/[+-]?[^+-]+/g)!
    .map((term) => {
      const sign = term.startsWith("-") ? -1 : 1;
      const [count, sides] = term.replace(/^[+-]/, "").split("d");
      if (!sides) {
        total += Number(term);
        return term;
      }
      const n = Number(count || 1) * (critical ? 2 : 1),
        faces = Number(sides);
      if (n < 1 || faces < 2 || (budget -= n) < 0) throw Error("Dice limits");
      const dice = Array.from({ length: n }, () => die(faces));
      const pick = faces === 20 && n === 1 && mode !== "normal";
      if (pick) dice.push(die(faces));
      total +=
        sign *
        (pick
          ? mode === "advantage"
            ? Math.max(...dice)
            : Math.min(...dice)
          : dice.reduce((x, y) => x + y, 0));
      return (sign < 0 ? "−" : "+") + "[" + dice.join(", ") + "]";
    })
    .join(" ");
  return {
    formula:
      src +
      (critical ? " ×2 dice" : "") +
      (mode === "normal" ? "" : " " + mode),
    total,
    detail,
  };
}
export function available(s: Scene, t: Token, cells?: Set<string>) {
  return !s.battle?.units[t.id]?.hidden && visible(s, t, cells);
}
function controls(t: Token, u: Actor) {
  return u.dm || (t.controller || t.owner) === u.id;
}
const abilityNames: Record<(typeof abilities)[number], string> = {
  STR: "strength",
  DEX: "dexterity",
  CON: "constitution",
  INT: "intelligence",
  WIS: "wisdom",
  CHA: "charisma",
};
function characterSaves(c: Character) {
  return Object.fromEntries(
    abilities.flatMap((ability) => {
      const abbreviation = new RegExp("\\b" + ability + "\\b", "i");
      const fullName = new RegExp("\\b" + abilityNames[ability] + "\\b", "i");
      const row = c.sections?.Saves?.find(
        (value) => abbreviation.test(value) || fullName.test(value),
      );
      const printed = row?.match(/(?:^|\s)([+-]?\d+)\s*$/)?.[1];
      return printed == null ? [] : [[ability, Number(printed)]];
    }),
  );
}
function entries(s: Scene, chars: Character[], legacy = false): Entry[] {
  const b = s.battle;
  return s.tokens
    .map((t) => {
      const c = chars.find((c) => c.asset === t.asset),
        a = b?.units[t.id];
      const stats: Stats = {
        party: !!c || t.owner !== "dm",
        ...(c
          ? {
              hp: c.hp,
              maxHp: c.maxHp,
              ac: c.ac,
              speed: c.speed,
              dex: c.scores.DEX,
              con: c.scores.CON,
              saves: characterSaves(c),
              bonus: c.initiative,
              mode: c.initiativeMode,
            }
          : {}),
        ...a?.base,
        ...(a?.transformation ? a.transformation.form?.base : a?.form?.base),
        ...((a?.transformation ? a.transformation.form : a?.form) &&
        !legacy &&
        c &&
        druidLevel(c.classes)
          ? { hp: c.hp, maxHp: c.maxHp }
          : {}),
        ...a?.manual,
      };
      if (legacy && !c && a?.base && a.manual.bonus == null)
        stats.bonus = undefined;
      stats.bonus ??= Math.floor(((stats.dex ?? 10) - 10) / 2);
      return {
        id: t.id,
        name: t.name,
        initiative: a?.initiative,
        stats,
        hidden: a?.hidden,
        reminders: a?.reminders,
        form: (a?.transformation ? a.transformation.form : a?.form)?.name,
        appearance: a?.transformation?.appearance ?? a?.appearance,
        transformed: !!a?.transformation,
        characterId: c?.id,
        playerForm: a?.transformation?.playerForm ?? a?.playerForm,
        overrides: Object.keys(a?.manual || {}),
        excluded: a?.excluded,
      };
    })
    .sort(
      (a, b) =>
        Number(!!a.excluded) - Number(!!b.excluded) ||
        (b.initiative ?? -Infinity) - (a.initiative ?? -Infinity) ||
        (b.stats?.tie || 0) - (a.stats?.tie || 0) ||
        (b.stats?.bonus || 0) - (a.stats?.bonus || 0) ||
        (b.stats?.dex ?? 10) - (a.stats?.dex ?? 10) ||
        a.name.localeCompare(b.name, undefined, { numeric: true }) ||
        a.id.localeCompare(b.id),
    );
}
export function tracker(
  s: Scene,
  chars: Character[],
  tokens: Token[],
  u: Actor,
  legacy = false,
): Tracker {
  const b = s.battle || fresh(),
    allowed = new Map(tokens.map((t) => [t.id, t]));
  const aliases = new Map(
    s.tokens.filter((t) => !u.dm && t.alias).map((t) => [t.id, t.alias!]),
  );
  const list: Entry[] = entries(s, chars, legacy)
    .filter((e) => allowed.has(e.id) && (u.dm || !e.excluded))
    .map((e) => {
      const alias = aliases.get(e.id);
      if (!alias) return e;
      return {
        ...e,
        name: alias,
        form: undefined,
        appearance: undefined,
        stats: { ...e.stats, notes: undefined, inventory: undefined },
      };
    })
    .map((e) =>
      controls(allowed.get(e.id)!, u)
        ? u.dm
          ? { ...e, permittedForms: b.units[e.id]?.permittedForms }
          : {
              ...e,
              stats: {
                ...e.stats,
                tools: undefined,
                journal: undefined,
                treasureThemes: undefined,
              },
              overrides: e.overrides?.filter(
                (k) =>
                  ![
                    "journal",
                    "tools",
                    "treasureThemes",
                    ...rangeKeys,
                    "tie",
                    "party",
                  ].includes(k),
              ),
            }
        : { id: e.id, name: e.name, initiative: e.initiative },
    );
  const active = list.find((e) => e.id === b.active);
  const travel = b.travel;
  const spent =
    travel?.steps.reduce((n, p, i, a) => (i ? n + feet(p, a[i - 1]) : n), 0) ||
    0;
  return {
    kits: u.dm ? b.kits : undefined,
    treasure: u.dm ? b.treasure : undefined,
    movement: active?.stats
      ? { spent, speed: active.stats.speed, dash: !!travel?.dash }
      : undefined,
    reviews: b.reviews
      ?.filter(
        (r) =>
          u.dm ||
          (r.direct &&
            r.token &&
            list.some((e) => e.id === r.token && e.stats)),
      )
      .map((r) =>
        r.token && aliases.has(r.token) && r.message.startsWith("Beyond · ")
          ? { ...r, message: "Review status" }
          : r,
      ),
    resolutions: u.dm ? b.resolutions : undefined,
    entries: list,
    round: b.round,
    active: allowed.has(b.active) ? b.active : "",
    log: b.log
      .filter(
        (l) =>
          (!l.token || allowed.has(l.token)) &&
          (l.scope === "public" ||
            l.author === u.id ||
            (l.scope === "dm" && u.dm)),
      )
      .map((l) => {
        const row = l.author === u.id ? l : { ...l, choices: undefined };
        const alias = l.token && aliases.get(l.token);
        return alias
          ? {
              ...row,
              label:
                alias +
                (l.label.endsWith(" · Initiative")
                  ? " · Initiative"
                  : " · Roll"),
            }
          : row;
      }),
  };
}
function requireAccess(
  ok: unknown,
  message = "Combat action unavailable",
): asserts ok {
  if (!ok)
    throw Object.assign(Error(message), {
      statusCode: 403,
    });
}
const mode = z.enum(["normal", "advantage", "disadvantage"]);
export function combat(
  s: Scene,
  chars: Character[],
  u: Actor,
  d: any,
  legacy = false,
  lootTables?: unknown,
  die = (sides: number) => randomInt(1, sides + 1),
) {
  const b = (s.battle ??= fresh()),
    all = entries(s, chars, legacy),
    order = all.filter((e) => !e.excluded && e.initiative !== undefined);
  const unit = (id: string) => (b.units[id] ??= { manual: {} });
  const t = s.tokens.find((t) => t.id === d.id);
  const write = (
    label: string,
    formula: string,
    m: string,
    scope: string,
    id?: string,
    crit = false,
  ) => {
    const result = {
      ...roll(formula, m, crit, die),
      choices:
        d.op === "roll" && id && /^1?d20\b/i.test(formula) && d.choices?.length
          ? z
              .array(
                z
                  .string()
                  .max(100)
                  .regex(/^\d+d\d+(?:[+-]\d+(?:d\d+)?)*$/),
              )
              .max(8)
              .parse(d.choices)
          : undefined,
      request:
        d.op === "roll"
          ? z.string().uuid().optional().parse(d.request)
          : undefined,
      id: randomUUID(),
      label,
      scope,
      token: id,
      author: u.id,
      who: u.name,
    };
    b.log = [result, ...b.log.slice(0, 99)];
    return result.total;
  };
  const authorized =
    t && (u.dm || available(illuminated(s, u.id), t)) && controls(t, u);
  function selection() {
    requireAccess(u.dm);
    const ids = new Set(z.array(z.string()).min(1).parse(d.ids));
    requireAccess(all.filter((e) => ids.has(e.id)).length === ids.size);
    return ids;
  }
  if (d.op === "groupCondition") {
    const ids = selection();
    const condition = z.enum(conditionChoices).parse(d.condition);
    requireAccess(condition !== conditionChoices[0]);
    const remove = z.boolean().parse(d.remove);
    const changes = all
      .filter((e) => ids.has(e.id))
      .map((e) => {
        const current = e.stats?.conditions || "";
        const other = current
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);
        const kept = other.filter(
          (x) => x.toLowerCase() !== condition.toLowerCase(),
        );
        if (
          remove ? other.length === kept.length : other.length !== kept.length
        )
          return;
        if (!remove) kept.push(condition);
        return {
          id: e.id,
          value: fields.shape.conditions.parse(kept.join(", ")),
        };
      });
    for (const change of changes)
      if (change) {
        const actor = unit(change.id);
        const base =
          actor.form?.base.conditions ?? actor.base?.conditions ?? "";
        if (change.value === base) delete actor.manual.conditions;
        else actor.manual.conditions = change.value;
      }
    return;
  }
  if (d.op === "effectReminder") {
    requireAccess(authorized && t && (u.dm || !b.units[t.id]?.excluded));
    const actor = unit(t.id);
    const list = actor.reminders ?? [];
    if (d.key !== undefined) {
      const key = z.string().uuid().parse(d.key);
      requireAccess(list.some((r) => r.key === key));
      actor.reminders = list.filter((r) => r.key !== key);
    } else {
      const label = z.string().trim().min(1).max(64).parse(d.label);
      const round = z.number().int().min(1).max(9999).parse(d.round);
      requireAccess(
        list.length < 12 &&
          !list.some((r) => r.label === label && r.round === round),
      );
      actor.reminders = [...list, { key: randomUUID(), label, round }].sort(
        (a, b) => a.round - b.round,
      );
    }
    return;
  }
  if (d.op === "requestReview") {
    requireAccess(
      t &&
        (u.dm ||
          (available(illuminated(s, u.id), t) && !b.units[t.id]?.excluded)),
    );
    const kind = z.enum(reviewKinds).parse(d.kind);
    const amount = z
      .number()
      .int()
      .min(0)
      .max(100000)
      .optional()
      .parse(d.amount);
    const label =
      kind === "Condition"
        ? z.enum(["Add", "Remove", "Review"]).parse(d.change ?? "Review") +
          " · " +
          z.enum(conditionChoices).parse(d.condition ?? conditionChoices[0])
        : kind + (amount == null ? "" : " · " + amount);
    remind(b, u.name + " requested " + label, t.id, true);
    return;
  }
  if (d.op === "prepareDamage") {
    requireAccess(u.dm);
    const request = z.string().uuid().parse(d.request);
    const existing = b.resolutions?.find((r) => r.key === request);
    if (existing) return;
    const input = z
      .object({
        label: z.string().trim().min(1).max(100),
        critical: z.boolean(),
        rolls: z
          .array(
            z.object({
              formula: z.string().trim().min(1).max(100),
              type: z.enum(damageTypes),
            }),
          )
          .min(1)
          .max(8),
        test: z
          .discriminatedUnion("kind", [
            z.object({ kind: z.literal("manual") }),
            z.object({ kind: z.literal("none") }),
            z.object({
              kind: z.literal("attack"),
              formula: z
                .string()
                .trim()
                .min(1)
                .max(100)
                .refine((value) =>
                  /^1d20(?:[+-](?:\d{1,5}|\d{1,3}d\d{1,4}))*$/i.test(
                    value.replace(/\s/g, ""),
                  ),
                ),
              mode,
            }),
            z.object({
              kind: z.literal("save"),
              ability: z.enum(abilities),
              dc: z.number().int().min(1).max(100),
              mode,
              success: z.enum(["half", "negates"]),
            }),
          ])
          .default({ kind: "manual" }),
        targets: z
          .array(
            z.object({
              id: z.string().min(1).max(100),
              check: z.enum([
                "attack hit",
                "attack miss",
                "save failed",
                "save half",
                "save negates",
                "no check",
              ]),
              conditions: z
                .array(z.enum(conditionChoices))
                .max(conditionChoices.length),
            }),
          )
          .min(1)
          .max(100),
      })
      .parse(d);
    requireAccess(
      !input.critical || input.test.kind === "manual",
      "Force critical damage only with a manually confirmed result; attack rolls identify critical hits automatically.",
    );
    requireAccess(
      new Set(input.targets.map((target) => target.id)).size ===
        input.targets.length,
    );
    const sharedRolls =
      input.test.kind === "attack"
        ? []
        : input.rolls.map((part) => ({
            ...part,
            ...roll(part.formula, "normal", input.critical, die),
          }));
    const preparedRolls = input.rolls.map((part, index) => ({
      ...part,
      total: sharedRolls[index]?.total,
    }));
    const targets = input.targets.map((target) => {
      const entry = all.find((candidate) => candidate.id === target.id);
      requireAccess(
        entry?.stats?.hp != null && entry.stats.maxHp != null,
        "Each target needs current and maximum HP before damage can be prepared.",
      );
      requireAccess(
        !target.conditions.includes(conditionChoices[0]),
        "Choose a specific condition instead of Any condition.",
      );
      const defenses = damageDefenseSchema
        .array()
        .max(80)
        .parse(entry.stats.defenses ?? []);
      const before = {
        hp: entry.stats.hp,
        temp: entry.stats.temp ?? 0,
        maxHp: entry.stats.maxHp,
        ac: entry.stats.ac,
        saves: entry.stats.saves,
        defenses,
        conditions: entry.stats.conditions,
        concentration: entry.stats.concentration,
        life: entry.stats.life,
      };
      let check = target.check,
        test: DamageTest | undefined,
        targetRolls = sharedRolls;
      if (input.test.kind === "attack") {
        requireAccess(
          entry.stats.ac != null,
          entry.stats.ac == null
            ? entry.name + " has no AC; enter AC or use a known manual result."
            : "Attack could not be resolved.",
        );
        const result = roll(input.test.formula, input.test.mode, false, die);
        const dice = result.detail.match(/\[(\d+)(?:,\s*(\d+))?\]/);
        requireAccess(dice);
        const first = Number(dice[1]),
          second = dice[2] == null ? undefined : Number(dice[2]),
          face =
            second == null
              ? first
              : input.test.mode === "advantage"
                ? Math.max(first, second)
                : Math.min(first, second);
        const critical = face === 20;
        check =
          face === 1
            ? "attack miss"
            : face === 20 || result.total >= entry.stats.ac
              ? "attack hit"
              : "attack miss";
        test = {
          kind: "attack",
          formula: result.formula,
          mode: input.test.mode,
          total: result.total,
          die: face,
          targetNumber: entry.stats.ac,
          detail: result.detail,
          critical,
        };
        targetRolls = input.rolls.map((part) => ({
          ...part,
          ...roll(part.formula, "normal", input.critical || critical, die),
        }));
      } else if (input.test.kind === "save") {
        const bonus = entry.stats.saves?.[input.test.ability];
        requireAccess(
          bonus != null,
          entry.name +
            " has no recorded " +
            input.test.ability +
            " save modifier; use a known manual result.",
        );
        const formula = "1d20" + (bonus < 0 ? "" : "+") + bonus;
        const result = roll(formula, input.test.mode, false, die);
        const dice = result.detail.match(/\[(\d+)(?:,\s*(\d+))?\]/);
        requireAccess(dice);
        const first = Number(dice[1]),
          second = dice[2] == null ? undefined : Number(dice[2]),
          face =
            second == null
              ? first
              : input.test.mode === "advantage"
                ? Math.max(first, second)
                : Math.min(first, second);
        const succeeded = result.total >= input.test.dc;
        check = succeeded
          ? input.test.success === "half"
            ? "save half"
            : "save negates"
          : "save failed";
        test = {
          kind: "saving throw",
          formula: result.formula,
          mode: input.test.mode,
          total: result.total,
          die: face,
          targetNumber: input.test.dc,
          ability: input.test.ability,
          detail: result.detail,
        };
      }
      return {
        ...resolveDamageTarget({
          id: target.id,
          name: entry.name,
          check:
            input.test.kind === "none"
              ? "no check"
              : input.test.kind === "manual"
                ? target.check
                : check,
          conditions: [...new Set(target.conditions)],
          before,
          rolls: targetRolls,
          test,
        }),
        decisions: {},
      };
    });
    if ((b.resolutions?.length ?? 0) >= 100) {
      const completed = b.resolutions!.findIndex(
        (resolution) => resolution.status !== "pending",
      );
      requireAccess(
        completed >= 0,
        "Resolve or cancel an existing damage preview before preparing another.",
      );
      b.resolutions!.splice(completed, 1);
    }
    (b.resolutions ??= []).unshift({
      key: request,
      label: input.label,
      created: Date.now(),
      edition: legacy ? "2014" : "2024",
      status: "pending",
      rolls: input.test.kind === "attack" ? preparedRolls : sharedRolls,
      targets,
    });
    return;
  }
  if (
    d.op === "damageDefense" ||
    d.op === "damageApply" ||
    d.op === "damageCancel"
  ) {
    requireAccess(u.dm);
    const key = z.string().uuid().parse(d.resolution);
    const resolution = b.resolutions?.find((r) => r.key === key);
    requireAccess(resolution?.status === "pending");
    if (d.op === "damageDefense") {
      const targetId = z.string().min(1).max(100).parse(d.target);
      const target = resolution.targets.find(
        (candidate) => candidate.id === targetId,
      );
      const defenseKey = z.string().regex(/^\d+$/).parse(d.defense);
      requireAccess(target);
      const defense = target.before.defenses[Number(defenseKey)];
      requireAccess(
        defense &&
          (!!defense.condition || defense.types.includes("*")) &&
          target.components.some((component) =>
            component.defenses.some((item) => item.key === defenseKey),
          ),
      );
      target.decisions[defenseKey] = z.boolean().parse(d.applies);
      Object.assign(
        target,
        resolveDamageTarget({
          id: target.id,
          name: target.name,
          check: target.check,
          conditions: target.conditions,
          before: target.before,
          rolls: target.components.map((component) => ({
            type: component.type,
            formula: component.formula,
            detail: component.detail,
            total: component.raw,
          })),
          decisions: target.decisions,
          test: target.test,
        }),
      );
      return;
    }
    if (d.op === "damageCancel") {
      resolution.status = "cancelled";
      return;
    }
    requireAccess(
      resolution.targets.every(
        (target) => target.damage != null && !target.unresolved.length,
      ),
      "Resolve every conditional or unspecified defense before applying damage.",
    );
    const updates = resolution.targets.map((target) => {
      const entry = all.find((candidate) => candidate.id === target.id);
      const stats = entry?.stats;
      requireAccess(
        stats?.hp === target.before.hp &&
          (stats.temp ?? 0) === target.before.temp &&
          stats.maxHp === target.before.maxHp &&
          stats.ac === target.before.ac &&
          JSON.stringify(stats.saves ?? {}) ===
            JSON.stringify(target.before.saves ?? {}) &&
          JSON.stringify(stats.defenses ?? []) ===
            JSON.stringify(target.before.defenses) &&
          stats.conditions === target.before.conditions &&
          stats.concentration === target.before.concentration &&
          stats.life === target.before.life,
        "A target's combat state changed after preview. Prepare the damage again.",
      );
      const damage = target.damage!;
      const temp = Math.max(0, target.before.temp - damage);
      const hp = Math.max(
        0,
        target.before.hp - Math.max(0, damage - target.before.temp),
      );
      const conditions = (stats.conditions || "")
        .split(",")
        .map((condition) => condition.trim())
        .filter(Boolean);
      const combined = [...conditions];
      for (const condition of target.conditions)
        if (
          !combined.some(
            (item) => item.toLowerCase() === condition.toLowerCase(),
          )
        )
          combined.push(condition);
      return {
        id: target.id,
        before: stats,
        beforeTemp: target.before.temp,
        hp: value.parse(hp),
        temp: value.parse(temp),
        conditions: fields.shape.conditions.parse(combined.join(", ")),
      };
    });
    for (const update of updates) {
      const actor = unit(update.id);
      actor.manual.hp = update.hp;
      actor.manual.temp = update.temp;
      if (update.conditions) actor.manual.conditions = update.conditions;
      else delete actor.manual.conditions;
      reviewHealth(
        b,
        update.id,
        update.before.hp,
        update.hp,
        !!update.before.concentration,
      );
      if (update.before.hp === update.hp && update.beforeTemp > update.temp)
        reviewHealth(
          b,
          update.id,
          update.beforeTemp,
          update.temp,
          !!update.before.concentration,
          false,
        );
    }
    resolution.status = "applied";
    return;
  }
  if (d.op === "reviewed") {
    const review = b.reviews?.find((x) => x.key === d.key);
    requireAccess(
      review &&
        (u.dm || (review.direct && authorized && t && review.token === t.id)),
    );
    b.reviews = b.reviews?.filter((x) => x !== review);
    return;
  }
  if (d.op === "endTurn") {
    requireAccess(authorized && t && t.id === b.active && b.round === d.round);
    combat(s, chars, { ...u, dm: true }, { op: "next" }, legacy);
    return;
  }
  if (d.op === "dash" || d.op === "rewind") {
    requireAccess(authorized && t && t.id === b.active && b.round === d.round);
    const travel = travelFor(s, t)!;
    if (d.op === "dash") travel.dash = !travel.dash;
    else {
      const prev = travel.steps.at(-2);
      requireAccess(
        prev &&
          (u.dm ||
            (!t.locked &&
              visible(illuminated(s, u.id), { ...prev, size: t.size }))),
      );
      travel.steps.pop();
      Object.assign(t, prev);
    }
    return;
  }
  if (d.op === "roll") {
    requireAccess(!d.id || authorized);
    write(
      z
        .string()
        .max(100)
        .parse(d.label || "Dice"),
      z.string().max(100).parse(d.formula),
      mode.parse(d.mode),
      z.enum(["public", "private", "dm"]).parse(d.scope),
      t?.id,
      d.critical === true,
    );
    const result = b.log[0];
    if (
      (result.scope !== "private" || u.dm) &&
      (t || d.critical || !/d20\b/i.test(result.formula))
    ) {
      const own = /^(death save|concentration)(?:$| check| save)/i.test(
        result.label,
      );
      remind(
        b,
        result.who + " · " + result.label + " · " + result.total,
        t?.id,
        own && result.scope !== "private" && !u.dm,
      );
    }
  } else if (d.op === "initiative") {
    const group = z
      .enum(["all", "creatures", "missing", "one", "selection"])
      .parse(d.group);
    requireAccess(group === "one" ? authorized : u.dm);
    const ids = group === "selection" ? selection() : undefined;
    for (const e of all) {
      if (
        e.excluded ||
        (ids && !ids.has(e.id)) ||
        (group === "one" && e.id !== d.id) ||
        (group === "creatures" && e.stats?.party) ||
        (group === "missing" && e.initiative !== undefined)
      )
        continue;
      const bonus = e.stats?.bonus || 0;
      delete unit(e.id).beyondAt;
      unit(e.id).initiative = write(
        e.name + " · Initiative",
        "1d20" + (bonus < 0 ? "" : "+") + bonus,
        e.stats?.mode || "normal",
        "public",
        e.id,
      );
    }
  } else if (d.op === "field") {
    requireAccess(authorized && t);
    const k = z
      .enum(Object.keys(fields.shape) as [string, ...string[]])
      .parse(d.key);
    requireAccess(
      u.dm ||
        ![
          "xp",
          "cr",
          "tie",
          "party",
          ...rangeKeys,
          "tools",
          "journal",
          "treasureThemes",
          "defenses",
          "saves",
        ].includes(k),
    );
    const old = all.find((e) => e.id === t.id)?.stats;
    if (d.value === null) delete unit(t.id).manual[k as keyof Stats];
    else Object.assign(unit(t.id).manual, fields.parse({ [k]: d.value }));
    if (k === "hp" || k === "temp") {
      const next = entries(s, chars, legacy).find((e) => e.id === t.id)?.stats;
      reviewHealth(
        b,
        t.id,
        old?.[k],
        next?.[k],
        !!old?.concentration,
        k === "hp",
      );
    }
    if ((k === "success" || k === "failure") && d.value === 3 && old?.[k] !== 3)
      remind(
        b,
        "Three death save " +
          (k === "success" ? "successes" : "failures") +
          " · review life status and saves",
        t.id,
        true,
      );
  } else if (d.op === "set") {
    requireAccess(authorized && t);
    delete unit(t.id).beyondAt;
    unit(t.id).initiative = d.value === null ? undefined : value.parse(d.value);
  } else {
    requireAccess(u.dm);
    switch (d.op) {
      case "treasureGenerate": {
        const existing = b.treasure?.awards ?? [];
        const generated = treasureTargets(all).filter(
          (entry) =>
            !existing.some(
              (a) => a.kind === "individual" && a.token === entry.id,
            ),
        );
        const awards = generated.map((entry) =>
          individualTreasure(
            entry,
            legacy,
            lootTables,
            (sides) => randomInt(1, sides + 1),
            randomUUID(),
          ),
        );
        b.treasure = { awards: [...existing, ...awards] };
        break;
      }
      case "treasureHoard": {
        const entry = treasureTargets(all).find((e) => e.id === d.id);
        requireAccess(entry);
        const existing = b.treasure?.awards ?? [];
        requireAccess(
          !existing.some((a) => a.kind === "hoard" && a.token === entry.id),
        );
        const theme = z.enum(treasureThemes).optional().parse(d.theme);
        const award = hoardTreasure(
          entry,
          legacy,
          lootTables,
          (sides) => randomInt(1, sides + 1),
          randomUUID(),
          theme,
        );
        b.treasure = { awards: [...existing, award] };
        break;
      }
      case "treasureCollect": {
        const award = b.treasure?.awards.find((a) => a.id === d.award);
        requireAccess(award);
        award.collected = z.boolean().parse(d.value);
        break;
      }
      case "treasureDiscard": {
        requireAccess(b.treasure?.awards.some((a) => a.id === d.award));
        b.treasure!.awards = b.treasure!.awards.filter((a) => a.id !== d.award);
        break;
      }
      case "kitAdd": {
        const spec = kitTemplate.parse(d.spec);
        requireAccess((b.kits?.length ?? 0) < 40);
        for (const action of spec.actions)
          for (const die of action.rolls)
            roll(die.formula, "normal", false, () => 1);
        (b.kits ??= []).push(makeKit(spec, randomUUID()));
        break;
      }
      case "kitField":
      case "kitAdjust":
      case "kitNotes":
      case "kitReset":
      case "kitRemove":
      case "kitAction": {
        const kit = b.kits?.find((k) => k.id === d.kit);
        requireAccess(kit);
        switch (d.op) {
          case "kitField": {
            const key = z.string().parse(d.key);
            kit.values[key] = kitFieldValue(
              kit,
              key,
              z.number().parse(d.value),
            );
            break;
          }
          case "kitAdjust": {
            const key = z.string().parse(d.key);
            const field = kit.spec.fields.find((f) => f.key === key);
            requireAccess(field);
            const direction = z
              .union([z.literal(-1), z.literal(1)])
              .parse(d.direction);
            kit.values[key] = kitFieldValue(
              kit,
              key,
              kit.values[key] + direction * field.step,
            );
            break;
          }
          case "kitNotes":
            kit.notes = z.string().max(2000).parse(d.value);
            break;
          case "kitReset":
            kit.values = makeKit(kit.spec, kit.id).values;
            delete kit.last;
            break;
          case "kitRemove":
            b.kits = b.kits!.filter((k) => k.id !== kit.id);
            break;
          case "kitAction": {
            const index = z.number().int().min(0).parse(d.action);
            const action = kit.spec.actions[index];
            const values = kitActionValues(kit, index);
            requireAccess(action && values);
            const dice = action.rolls.flatMap((die) => {
              const count = kitRollCount(kit, die);
              return Array.from({ length: count }, (_, i) => ({
                die,
                label: die.label + (count > 1 ? " " + (i + 1) : ""),
                formula: kitRollFormula(kit, die),
              }));
            });
            requireAccess(dice.length <= 30);
            for (const die of dice) roll(die.formula, "normal", false, () => 1);
            let successes = 0,
              compared = 0;
            const tableResults: string[] = [];
            const results = dice.map((die) => {
              const mode =
                kit.spec.category === "Mob" && kit.values.mobMode === 1
                  ? "advantage"
                  : kit.spec.category === "Mob" && kit.values.mobMode === -1
                    ? "disadvantage"
                    : "normal";
              write(
                (kit.spec.title + " · " + die.label).slice(0, 100),
                die.formula,
                mode,
                "dm",
              );
              const { total, formula, detail } = b.log[0];
              const success = kitRollSuccess(kit, die.die, total);
              if (success !== undefined) {
                compared++;
                if (success) successes++;
              }
              const outcome = kitRollTable(kit, die.die, total);
              if (outcome) tableResults.push(outcome);
              return { label: die.label, total, formula, detail };
            });
            kit.values = values;
            if (results.length || action.note)
              kit.last = {
                action: action.label,
                rolls: results,
                opposed: action.opposed,
                summary:
                  [
                    compared
                      ? successes + " of " + compared + " successful"
                      : "",
                    ...tableResults,
                    action.note,
                  ]
                    .filter(Boolean)
                    .join("\n") || undefined,
              };
            break;
          }
        }
        break;
      }
      case "alias": {
        requireAccess(
          t && t.owner === "dm" && !chars.some((c) => c.asset === t.asset),
        );
        const alias = z.string().trim().max(64).parse(d.value);
        if (alias) {
          t.alias = alias;
          if (d.portrait !== undefined) t.publicAsset = d.portrait || undefined;
        } else {
          delete t.alias;
          delete t.publicAsset;
        }
        break;
      }
      case "track":
      case "journal": {
        requireAccess(t);
        const key = z
          .string()
          .regex(/^[A-Za-z][A-Za-z ()°]{0,31}$/)
          .parse(d.key);
        const data = unit(t.id).manual;
        if (d.op === "track") (data.tools ??= {})[key] = value.parse(d.value);
        else (data.journal ??= {})[key] = z.string().max(2000).parse(d.value);
        break;
      }
      case "mob": {
        requireAccess(t);
        const data = unit(t.id).manual.tools,
          save = d.save === true,
          bonus = data?.[save ? "Mob save bonus" : "Attack bonus"] || 0,
          count = Math.min(
            30,
            data?.[save ? "Saving creatures" : "Attackers"] || 0,
          );
        requireAccess(count > 0);
        for (let i = 1; i <= count; i++)
          write(
            t.name + (save ? " · Save " : " · Attack ") + i,
            "1d20" + (bonus < 0 ? "" : "+") + bonus,
            "normal",
            "dm",
            t.id,
          );
        remind(
          b,
          t.name +
            " · Review " +
            count +
            (save ? " saving throws" : " attacks") +
            " and request any status changes",
          t.id,
          false,
        );
        break;
      }
      case "hide":
      case "exclude": {
        requireAccess(t);
        const key = d.op === "hide" ? "hidden" : "excluded";
        unit(t.id)[key] = !unit(t.id)[key];
        break;
      }
      case "reset":
        for (const a of Object.values(b.units)) {
          delete a.initiative;
          delete a.beyondAt;
        }
      case "end":
        b.round = 0;
        b.active = "";
        break;
      case "start":
        requireAccess(order.length);
        b.active = order[0].id;
        b.round = 1;
        break;
      case "prev":
      case "next": {
        requireAccess(b.round && order.length);
        const i =
          order.findIndex((e) => e.id === b.active) +
          (d.op === "next" ? 1 : -1);
        if (i < 0 && b.round === 1) return;
        b.round += i < 0 ? -1 : i >= order.length ? 1 : 0;
        b.active = order[(i + order.length) % order.length].id;
        break;
      }
      default:
        requireAccess(false);
    }
  }
}
export function reconcile(s: Scene, chars: Character[], legacy = false) {
  const b = s.battle;
  if (!b) return;
  if (b.travel?.key !== b.active + "/" + b.round) delete b.travel;
  if (!b.active) return;
  const order = entries(s, chars, legacy).filter(
    (e) => !e.excluded && e.initiative !== undefined,
  );
  if (!order.some((e) => e.id === b.active)) b.active = order[0]?.id || "";
  if (!b.active) b.round = 0;
  if (b.travel?.key !== b.active + "/" + b.round) delete b.travel;
}

// Restrict a player's scene further than manual fog, never reveal a covered cell.
export function illuminated(s: Scene, viewer: string): Scene {
  if (s.lighting !== "Dark" && s.lighting !== "Dim") return s;
  const dim = s.lighting === "Dim",
    fog = new Set(s.cells);
  const walls =
    s.stage?.filter((w) => w.end && !w.open && w.kind !== "Window") ?? [];
  const sources = s.tokens.filter((t) => available(s, t, fog));
  const center = (t: Token) => ({ x: t.x + t.size / 2, y: t.y + t.size / 2 });
  const eyes = sources
    .filter((t) => (t.controller || t.owner) === viewer)
    .map(center);
  const clear = (a: Point, b: Point) => !walls.some((w) => crosses(a, b, w));
  const bright = new Set<string>(),
    low = new Set<string>(),
    night = new Set<string>();
  for (const t of sources) {
    const unit = s.battle?.units[t.id];
    const a = { ...unit?.base, ...unit?.form?.base, ...unit?.manual };
    const own = (t.controller || t.owner) === viewer;
    const light = a.light ?? 0,
      outer = dim ? 0 : (a.dimLight ?? 0);
    const sight = own ? (a.sight ?? 0) : 0;
    // Vibration alone never grants access to the artwork.
    const special = own
      ? Math.max(a.devilSight ?? 0, a.trueSight ?? 0, a.blindSight ?? 0)
      : 0;
    const radius = Math.max(light, outer, sight, special) / 5;
    if (!radius && (!own || dim)) continue;
    const origin = center(t),
      reach = radius + t.size / 2;
    const left = s.grid ? Math.floor(-s.grid.x / s.grid.size) : -Infinity,
      top = s.grid ? Math.floor(-s.grid.y / s.grid.size) : -Infinity;
    const right = s.grid ? (s.w - s.grid.x) / s.grid.size : Infinity,
      bottom = s.grid ? (s.h - s.grid.y) / s.grid.size : Infinity;
    for (
      let i = Math.max(left, Math.floor(origin.x - reach));
      i < Math.min(right, Math.ceil(origin.x + reach));
      i++
    )
      for (
        let j = Math.max(top, Math.floor(origin.y - reach));
        j < Math.min(bottom, Math.ceil(origin.y + reach));
        j++
      ) {
        const key = i + "," + j;
        if (bright.has(key) || s.dark !== fog.has(key)) continue;
        const point = { x: i + 0.5, y: j + 0.5 };
        const distance = Math.max(0, feet(origin, point) - t.size * 2.5);
        if (distance > radius * 5 || !clear(origin, point)) continue;
        if (!own && walls.length && !eyes.some((eye) => clear(eye, point)))
          continue;
        if (
          (light > 0 && distance <= light) ||
          (special > 0 && distance <= special) ||
          (dim && sight > 0 && distance <= sight)
        ) {
          bright.add(key);
          continue;
        }
        if (outer > 0 && distance <= outer) low.add(key);
        if (own && distance <= sight) night.add(key);
      }
  }
  if (dim) return { ...s, shade: [...bright] };
  const shade = new Set([...low, ...night]);
  for (const key of low) if (night.has(key)) bright.add(key);
  for (const key of bright) shade.delete(key);
  return { ...s, dark: true, cells: [...bright, ...shade], shade: [...shade] };
}

function travelFor(s: Scene, t: Token) {
  const b = s.battle;
  if (!b?.active || b.active !== t.id) return;
  const key = t.id + "/" + b.round;
  if (b.travel?.key !== key)
    b.travel = { key, dash: false, steps: [{ x: t.x, y: t.y }] };
  return b.travel;
}
export function recordMove(s: Scene, t: Token, p: Point) {
  const travel = travelFor(s, t);
  if (travel && feet(t, p) > 0) travel.steps.push({ x: p.x, y: p.y });
}

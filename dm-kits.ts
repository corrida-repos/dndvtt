import { z } from "zod";

const quantity = z.number().int().min(-100000).max(100000);
const key = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/);
const field = z.object({
  key,
  label: z.string().min(1).max(80),
  initial: quantity,
  min: quantity,
  max: quantity,
  step: z.number().int().min(1).max(1000).default(1),
  setup: z.boolean().optional(),
});
const requirement = z.object({
  field: key,
  min: quantity.optional(),
  max: quantity.optional(),
});
const change = z
  .object({
    field: key,
    set: quantity.optional(),
    add: quantity.optional(),
    from: key.optional(),
    factor: z.union([z.literal(-1), z.literal(1)]).optional(),
    clamp: z.boolean().optional(),
    damagePenalty: z
      .object({
        field: key,
        per: z.number().int().positive(),
        loss: z.number().int().positive(),
      })
      .optional(),
  })
  .refine(
    (c) =>
      Number(c.set !== undefined) +
        Number(c.add !== undefined) +
        Number(c.from !== undefined) ===
        1 &&
      (!c.damagePenalty || (c.add !== undefined && c.add > 0)),
  );
const die = z.object({
  label: z.string().min(1).max(64),
  formula: z.string().min(1).max(100),
  diceCount: key.optional(),
  extraDice: z
    .object({ field: key, sides: z.number().int().min(2).max(1000) })
    .optional(),
  modifier: key.optional(),
  repeat: key.optional(),
  threshold: key.optional(),
  table: z.number().int().min(0).max(11).optional(),
  attack: z.boolean().optional(),
});
const kitAction = z.object({
  label: z.string().min(1).max(80),
  note: z.string().max(2000).optional(),
  requires: z.array(requirement).max(12).default([]),
  changes: z.array(change).max(12).default([]),
  rolls: z.array(die).max(6).default([]),
  opposed: z.boolean().optional(),
});
export const toolCategories = [
  "Trap",
  "Siege",
  "Object",
  "Chase",
  "Vehicle",
  "Naval",
  "Aerial",
  "Mass combat",
  "Mob",
  "Morale",
  "Treasure",
] as const;
export type ToolCategory = (typeof toolCategories)[number];
export const kitTemplate = z
  .object({
    title: z.string().trim().min(1).max(96),
    category: z.enum([...toolCategories, "Reference"]),
    source: z.string().max(128),
    guide: z.string().max(20000),
    fields: z.array(field).max(48),
    actions: z.array(kitAction).max(80),
    crewActions: z
      .array(z.number().int().min(0).max(1000))
      .min(1)
      .max(10)
      .optional(),
    tables: z
      .array(
        z.object({
          caption: z.string().max(300),
          headers: z.array(z.string().max(500)).max(12),
          rows: z.array(z.array(z.string().max(2000)).max(12)).max(80),
        }),
      )
      .max(12)
      .default([]),
  })
  .superRefine((spec, ctx) => {
    const keys = new Set(spec.fields.map((f) => f.key));
    if (
      keys.size !== spec.fields.length ||
      (spec.crewActions && (!keys.has("crew") || !keys.has("actions"))) ||
      spec.fields.some((f) => f.initial < f.min || f.initial > f.max) ||
      spec.actions.some(
        (a) =>
          a.requires.some((r) => !keys.has(r.field)) ||
          a.changes.some(
            (c) =>
              !keys.has(c.field) ||
              (c.from && !keys.has(c.from)) ||
              (c.damagePenalty && !keys.has(c.damagePenalty.field)),
          ) ||
          a.rolls.some(
            (r) =>
              [r.modifier, r.repeat, r.threshold, r.diceCount].some(
                (k) => k && !keys.has(k),
              ) ||
              (r.diceCount !== undefined &&
                (!/^\d{0,3}d\d{1,4}$/.test(r.formula) ||
                  spec.fields.some(
                    (f) => f.key === r.diceCount && (f.min < 0 || f.max > 150),
                  ))) ||
              (r.extraDice !== undefined &&
                (!keys.has(r.extraDice.field) ||
                  r.diceCount === undefined ||
                  spec.fields.some(
                    (f) => f.key === r.extraDice!.field && f.min < 0,
                  ) ||
                  spec.fields
                    .filter(
                      (f) =>
                        f.key === r.diceCount || f.key === r.extraDice!.field,
                    )
                    .reduce((sum, f) => sum + f.max, 0) > 150)) ||
              (r.table !== undefined && r.table >= spec.tables.length),
          ),
      )
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Invalid kit fields or action references",
      });
    }
  });
export type KitTemplate = z.input<typeof kitTemplate>;
export type KitSpec = z.output<typeof kitTemplate>;
export type Kit = {
  id: string;
  spec: KitSpec;
  values: Record<string, number>;
  notes: string;
  last?: {
    action: string;
    rolls: { label: string; formula: string; total: number; detail: string }[];
    opposed?: boolean;
    summary?: string;
  };
};
export function makeKit(spec: KitSpec, id: string): Kit {
  return {
    id,
    spec,
    values: Object.fromEntries(spec.fields.map((f) => [f.key, f.initial])),
    notes: "",
  };
}
export function kitFieldValue(kit: Kit, key: string, value: number) {
  const field = kit.spec.fields.find((f) => f.key === key);
  if (
    !field ||
    !Number.isInteger(value) ||
    value < field.min ||
    value > field.max
  )
    throw Error("Value outside kit limits");
  return value;
}
export function kitActionValues(kit: Kit, index: number) {
  const action = kit.spec.actions[index];
  if (
    !action ||
    action.requires.some(
      (r) =>
        (r.min !== undefined && kit.values[r.field] < r.min) ||
        (r.max !== undefined && kit.values[r.field] > r.max),
    )
  )
    return;
  const values = { ...kit.values };
  for (const change of action.changes) {
    const delta = kitChangeDelta(kit, change);
    if (change.damagePenalty && !delta) return;
    let next = change.set ?? values[change.field] + delta;
    if (change.clamp) {
      const field = kit.spec.fields.find((f) => f.key === change.field)!;
      next = Math.max(field.min, Math.min(field.max, next));
    }
    try {
      values[change.field] = kitFieldValue(kit, change.field, next);
    } catch {
      return;
    }
  }
  if (
    kit.spec.crewActions &&
    values.actions > kit.values.actions &&
    values.actions > shipActionAllowance(kit)
  )
    return;
  return values;
}
export function kitChangeDelta(
  kit: Kit,
  change: KitSpec["actions"][number]["changes"][number],
) {
  const delta =
    change.add ??
    (change.from ? kit.values[change.from] * (change.factor ?? 1) : 0);
  if (!change.damagePenalty) return delta;
  const { field, per, loss } = change.damagePenalty;
  const max = kit.spec.fields.find((f) => f.key === field)!.max;
  return Math.max(
    0,
    delta - Math.floor((max - kit.values[field]) / per) * loss,
  );
}
export function shipActionAllowance(kit: Kit) {
  return (
    kit.spec.crewActions?.reduce(
      (max, crew, i) => (kit.values.crew >= crew ? i : max),
      0,
    ) ?? 0
  );
}
export function kitRollFormula(
  kit: Kit,
  die: KitSpec["actions"][number]["rolls"][number],
) {
  const bonus = die.modifier ? kit.values[die.modifier] : 0;
  const count =
    die.diceCount === undefined ? undefined : kit.values[die.diceCount];
  const formula =
    count === undefined
      ? die.formula
      : count === 0
        ? "0"
        : die.formula.replace(/^\d*/, String(count));
  const extra = die.extraDice ? kit.values[die.extraDice.field] : 0;
  return (
    formula +
    (extra ? `+${extra}d${die.extraDice!.sides}` : "") +
    (bonus ? (bonus > 0 ? "+" : "") + bonus : "")
  );
}
export function kitRollCount(
  kit: Kit,
  die: KitSpec["actions"][number]["rolls"][number],
) {
  return die.repeat ? Math.max(0, Math.min(30, kit.values[die.repeat])) : 1;
}
export function kitRollSuccess(
  kit: Kit,
  die: KitSpec["actions"][number]["rolls"][number],
  total: number,
) {
  if (!die.threshold) return;
  const d20 = total - (die.modifier ? kit.values[die.modifier] : 0);
  if (die.attack && d20 === 1) return false;
  if (die.attack && d20 === 20) return true;
  return total >= kit.values[die.threshold];
}
export function kitRollTable(
  kit: Kit,
  die: KitSpec["actions"][number]["rolls"][number],
  total: number,
) {
  if (die.table === undefined) return;
  const table = kit.spec.tables[die.table];
  const row = table.rows.find((row) => {
    const range = row[0]?.trim().match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/);
    return (
      range &&
      total >= Number(range[1]) &&
      total <= Number(range[2] ?? range[1])
    );
  });
  return row ? table.caption + " · " + row.slice(1).join(" · ") : undefined;
}
export function massCombatAdvice(attacker: number, defender: number) {
  const margin = attacker - defender;
  if (margin <= 0) return "No BR loss.";
  if (margin <= 10)
    return "Suggested defender BR loss: 2. Check the half-strength threshold.";
  return "Suggested defender BR loss: 5. Call for a DC 10 morale check and check the half-strength threshold.";
}
export function battleRating(cr: string | undefined, count: number) {
  const grouped: Record<string, number> = {
    "1/8": 20,
    "1/4": 10,
    "1/2": 5,
    "1": 2,
  };
  if (cr && grouped[cr]) return Math.floor(count / grouped[cr]);
  const rating = [
    1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 18, 22, 26, 30, 34, 38, 42, 46, 50,
  ][Number(cr) - 2];
  return rating === undefined ? undefined : rating * count;
}
const f = (
  key: string,
  label: string,
  initial: number,
  min = 0,
  max = 100000,
  step = 1,
  setup = false,
) => ({ key, label, initial, min, max, step, setup });
const r = (label: string, formula: string, modifier?: string) => ({
  label,
  formula,
  modifier,
});
const a = (
  label: string,
  rolls: ReturnType<typeof r>[] = [],
  changes: z.input<typeof change>[] = [],
  requires: z.input<typeof requirement>[] = [],
  opposed = false,
) => ({ label, rolls, changes, requires, opposed });
const srd = "SRD 5.2.1 · DM's Toolbox, Traps";
export const srdAttribution =
  "This work includes material from the System Reference Document 5.2.1 (SRD 5.2.1) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.";
export const tierLabels = [
  "Levels 1–4",
  "Levels 5–10",
  "Levels 11–16",
  "Levels 17–20",
];
export function trapPresets(tier: number): KitTemplate[] {
  const t = Math.max(0, Math.min(3, tier)),
    tierName = tierLabels[t];
  const damage = ["2d10", "4d10", "10d10", "18d10"][t];
  const save = [13, 15, 17, 19][t];
  const net = [10, 12, 14, 16][t];
  const pit = [10, 30, 60, 120][t];
  const needle = ["1d10", "2d10", "4d10", "10d10"][t];
  const basic = (
    title: string,
    guide: string,
    rolls: ReturnType<typeof r>[],
    limited = 1,
  ): KitTemplate => ({
    title: title + " · " + tierName,
    category: "Trap",
    source: srd,
    guide,
    fields: [f("uses", "Activations remaining", limited, 0, limited)],
    actions: [
      a(
        "Mark triggered",
        [],
        [{ field: "uses", add: -1 }],
        [{ field: "uses", min: 1 }],
      ),
      a("Rearm", [], [{ field: "uses", set: limited }]),
      ...rolls.map((d) => a(d.label, [d])),
    ],
  });
  return [
    basic(
      "Collapsing roof",
      `Trip wire pulls down an unstable ceiling. Search: Perception DC 11; cut or avoid the wire. Creatures underneath make Dexterity saves DC ${save}, ${damage} bludgeoning on failure, half on success. Debris leaves difficult terrain.`,
      [r("Roof damage", damage)],
    ),
    basic(
      "Falling net",
      `Trip wire drops a 10-ft-square net. Detect with Perception DC 11; cut or bypass the wire. Dexterity save DC ${net} to avoid Restrained; Huge or larger succeeds. An action and Athletics DC ${net} can release a victim. Destroying the net also frees them.`,
      [r("Escape check", "1d20")],
    ),
    basic(
      "Fire-casting statue",
      `A pressure plate triggers a ${[15, 30, 60, 120][t]}-ft cone. Dexterity save DC 15; ${damage} fire on failure, half on success. Perception DC 10 reveals the glyph within 5 ft, Arcana DC 15 identifies it, then deface it; the plate is detectable at DC 15 and can be wedged. Rearm at the beginning of the next turn.`,
      [r("Fire damage", damage)],
    ),
    basic(
      "Hidden pit",
      `A hinged floor cover drops the first creature into a ${pit}-ft pit. Investigation DC 15 detects the cover; wedge or secure it shut. Roll ${pit / 10}d6 bludgeoning from the fall. Climbing equipment or appropriate magic may be needed to escape.`,
      [r("Fall damage", `${pit / 10}d6`)],
    ),
    basic(
      "Poisoned darts",
      `A pressure plate releases darts. Dexterity save DC 13; on failure, roll the number of darts and ${["1d6", "2d6", "4d6", "7d6"][t]} poison per dart. Perception DC 15 detects holes or plate; plug holes or wedge plate. Up to three activations.`,
      [
        r("Darts per target", "1d3"),
        r("Poison per dart", ["1d6", "2d6", "4d6", "7d6"][t]),
      ],
      3,
    ),
    basic(
      "Poisoned needle",
      `Improperly opening the lock or failing to disarm it triggers the needle. Perception DC 15 finds it; Sleight of Hand DC 15 disarms it. Constitution save DC ${[11, 13, 15, 17][t]}; ${needle} poison and Poisoned for one hour on failure, half damage only on success. Opening with Knock avoids the trigger.`,
      [r("Poison damage", needle)],
    ),
  ];
}
function siege(
  title: string,
  ac: number,
  hp: number,
  attack: string,
  damage: string,
  range: string,
  type: string,
): KitTemplate {
  const effort = title === "Mangonel" || title === "Trebuchet" ? 2 : 1;
  return {
    title,
    category: "Siege",
    source: "Dungeon Master's Guide · Siege Equipment (2014/2024)",
    guide: `AC ${ac}; ${hp} HP; range ${range} ft. Spend ${effort} crew action(s) to load, ${effort} to aim and one to fire. Roll ${attack} for the attack, ${damage} ${type} on a hit. Review target AC and damage yourself.`,
    fields: [
      f("hp", "Equipment HP", hp, 0, hp),
      f("ammo", "Ammunition", 10, 0, 1000),
      f(
        "stage",
        effort === 1
          ? "State (0 empty, 1 loaded, 2 aimed)"
          : "Preparation actions completed",
        0,
        0,
        effort * 2,
      ),
    ],
    actions: [
      a(
        "Load",
        [],
        [
          { field: "ammo", add: -1 },
          { field: "stage", set: 1 },
        ],
        [
          { field: "ammo", min: 1 },
          { field: "stage", max: 0 },
          { field: "hp", min: 1 },
        ],
      ),
      ...(effort > 1
        ? [
            a(
              "Continue loading",
              [],
              [{ field: "stage", add: 1 }],
              [
                { field: "stage", min: 1, max: effort - 1 },
                { field: "hp", min: 1 },
              ],
            ),
          ]
        : []),
      a(
        "Aim",
        [],
        [{ field: "stage", add: 1 }],
        [
          { field: "stage", min: effort, max: effort * 2 - 1 },
          { field: "hp", min: 1 },
        ],
      ),
      a(
        "Fire",
        [r("Attack", attack)],
        [{ field: "stage", set: 0 }],
        [
          { field: "stage", min: effort * 2 },
          { field: "hp", min: 1 },
        ],
      ),
      a("Roll damage on confirmed hit", [r("Damage", damage)]),
      a("Roll critical damage", [
        r(
          "Critical damage",
          damage.replace(/^(\d+)d/, (_, n) => `${Number(n) * 2}d`),
        ),
      ]),
    ],
  };
}
export function chasePreset(legacy: boolean): KitTemplate {
  const move = (who: "quarry" | "pursuer", dash = false) =>
    a(
      (who === "quarry" ? "Quarry" : "Pursuer") + (dash ? " Dash" : " move"),
      [],
      [
        {
          field: "lead",
          from: who + "Speed",
          factor: who === "quarry" ? 1 : -1,
        },
        ...(dash ? [{ field: who + "Dashes", add: 1 }] : []),
      ],
    );
  return {
    title: "Foot chase",
    category: "Chase",
    source: `Dungeon Master's Guide · Chases (${legacy ? "2014" : "2024"})`,
    guide: `Use the scene tokens' lead, speed and Constitution. The default lead and speeds are 30 ft. Each Dash button records additional movement after the move. Free Dashes: 3 + CON modifier. Further Dashes require a DC 10 Constitution ${legacy ? "check" : "save"}. Review exhaustion on the original sheet; use the optional route complication roll and resolve escape or capture by judgment.`,
    fields: [
      f("round", "Round", 1, 1, 9999),
      f("lead", "Quarry lead (ft)", 30, -100000, 100000, 5),
      f("quarrySpeed", "Quarry speed", 30, 0, 1000, 5, true),
      f("pursuerSpeed", "Pursuer speed", 30, 0, 1000, 5, true),
      f("quarryCon", "Quarry CON modifier", 0, -5, 20, 1, true),
      f("pursuerCon", "Pursuer CON modifier", 0, -5, 20, 1, true),
      f("quarryDashes", "Quarry Dashes", 0),
      f("pursuerDashes", "Pursuer Dashes", 0),
      f("quarryExhaustion", "Quarry exhaustion (reference)", 0, 0, 6),
      f("pursuerExhaustion", "Pursuer exhaustion (reference)", 0, 0, 6),
    ],
    actions: [
      move("quarry"),
      move("quarry", true),
      move("pursuer"),
      move("pursuer", true),
      a("Quarry Constitution", [r("Constitution DC 10", "1d20", "quarryCon")]),
      a("Pursuer Constitution", [
        r("Constitution DC 10", "1d20", "pursuerCon"),
      ]),
      a("Roll complication", [r("Route complication", "1d20")]),
      a("Next chase round", [], [{ field: "round", add: 1 }]),
    ],
    tables: [
      {
        caption: "Optional Waystone route complications",
        headers: ["Roll", "Incident"],
        rows: [
          ["1–3", "Crowd blocks the route; squeeze through or detour."],
          ["4–6", "Closing gate; force it open or change routes."],
          ["7–9", "Fork in the trail; decide which direction is correct."],
          ["10–12", "Obscured sight; call for a suitable Perception check."],
          ["13–20", "Clear route."],
        ],
      },
    ],
  };
}
export const massCombatPreset: KitTemplate = {
  title: "Field battle · two formations",
  category: "Mass combat",
  source: "Unearthed Arcana · Mass Combat (2017 playtest)",
  guide:
    "Two prepared opposing formations start with BR 10 and morale 0. Scale BR from your units' challenge ratings. A 100-ft square can represent one unit. Initiative is 10 + morale + commander CHA; a unit's speed is ten times its slowest member's speed. Opposed BR checks produce a suggested BR loss and possible morale check. Apply losses to this private card only after adjudication. At half starting BR, check morale DC 15; when a nearby ally is destroyed, check DC 10.",
  fields: [
    f("round", "Battle round", 1, 1, 9999),
    f("aBr", "Allies current BR", 10, -1000, 1000),
    f("bBr", "Opposition current BR", 10, -1000, 1000),
    f("aStart", "Allies starting BR", 10, 0, 1000, 1, true),
    f("bStart", "Opposition starting BR", 10, 0, 1000, 1, true),
    f("aMorale", "Allies morale incl. commander", 0, -20, 20, 1, true),
    f("bMorale", "Opposition morale incl. commander", 0, -20, 20, 1, true),
  ],
  actions: [
    a(
      "Allies attack",
      [r("Allies BR", "1d20", "aBr"), r("Opposition BR", "1d20", "bBr")],
      [],
      [],
      true,
    ),
    a(
      "Opposition attacks",
      [r("Opposition BR", "1d20", "bBr"), r("Allies BR", "1d20", "aBr")],
      [],
      [],
      true,
    ),
    a("Allies morale", [r("Morale", "1d20", "aMorale")]),
    a("Opposition morale", [r("Morale", "1d20", "bMorale")]),
    a("Review allied losses −2 BR", [], [{ field: "aBr", add: -2 }]),
    a("Review allied heavy losses −5 BR", [], [{ field: "aBr", add: -5 }]),
    a("Review opposition losses −2 BR", [], [{ field: "bBr", add: -2 }]),
    a("Review opposition heavy losses −5 BR", [], [{ field: "bBr", add: -5 }]),
    a("Next battle round", [], [{ field: "round", add: 1 }]),
  ],
};
export function starterKits(legacy: boolean, tier: number): KitTemplate[] {
  return [
    ...trapPresets(tier),
    siege("Ballista", 15, 50, "1d20+6", "3d10", "120/480", "piercing"),
    siege("Cannon", 19, 75, "1d20+6", "8d10", "600/2400", "bludgeoning"),
    siege("Mangonel", 15, 100, "1d20+5", "5d10", "200/800", "bludgeoning"),
    siege("Trebuchet", 15, 150, "1d20+5", "8d10", "300/1200", "bludgeoning"),
    chasePreset(legacy),
    massCombatPreset,
    objectPreset(
      "Reinforced wooden door",
      15,
      27,
      "Large resilient wooden object",
    ),
    objectPreset("Stone barrier", 17, 27, "Large resilient stone object"),
    objectPreset("Iron gate", 19, 27, "Large resilient iron object"),
    sailingShip(),
    battleBalloon(),
    groundVehicle(),
    mobPreset(),
    moralePreset(),
  ];
}

function objectPreset(
  title: string,
  ac: number,
  hp: number,
  description: string,
): KitTemplate {
  return {
    title,
    category: "Object",
    source: "SRD 5.2.1 · Objects, sample construction",
    guide: `${description}. AC ${ac}; ${hp} HP. Consider vulnerabilities and damage immunities. Record a confirmed impact on this object separately from the table's creature HP.`,
    fields: [f("hp", "Object HP", hp, 0, hp)],
    actions: [],
  };
}
function sailingShip(): KitTemplate {
  return {
    title: "Sailing ship",
    category: "Naval",
    source: "Ghosts of Saltmarsh · Sailing Ship",
    crewActions: [0, 3, 10, 20],
    guide:
      "Hull AC 15, damage threshold 15. Sail speed is 45 ft, or 15 ft upwind and 60 ft downwind. With 20+ crew, the ship can take three actions, 10–19 crew allow two, and 3–9 allow one. Resolve attacks and movement through the DM; the hull, rigging and weapons have individual HP.",
    fields: [
      f("hull", "Hull HP", 300, 0, 300),
      f("helm", "Helm HP · AC 18", 50, 0, 50),
      f("sails", "Sails HP · AC 12", 100, 0, 100),
      f("ballista", "Ballista HP · AC 15", 50, 0, 50),
      f("mangonel", "Mangonel HP · AC 15", 100, 0, 100),
      f("crew", "Crew", 30, 0, 30),
      f("crewQuality", "Crew quality", 0, -10, 10, 1, true),
      f("distance", "Distance sailed (ft)", 0, 0, 100000, 5),
      f("actions", "Actions taken this turn", 0, 0, 3),
    ],
    actions: [
      a(
        "Sail 45 ft",
        [],
        [
          { field: "distance", add: 45 },
          { field: "actions", add: 1 },
        ],
        [
          { field: "sails", min: 1 },
          { field: "crew", min: 3 },
        ],
      ),
      a(
        "Sail into the wind",
        [],
        [
          { field: "distance", add: 15 },
          { field: "actions", add: 1 },
        ],
        [
          { field: "sails", min: 1 },
          { field: "crew", min: 3 },
        ],
      ),
      a(
        "Sail with the wind",
        [],
        [
          { field: "distance", add: 60 },
          { field: "actions", add: 1 },
        ],
        [
          { field: "sails", min: 1 },
          { field: "crew", min: 3 },
        ],
      ),
      a(
        "Ballista attack",
        [r("Ballista attack", "1d20+6")],
        [{ field: "actions", add: 1 }],
        [
          { field: "ballista", min: 1 },
          { field: "crew", min: 3 },
        ],
      ),
      a("Ballista damage", [r("Ballista damage", "3d10")]),
      a(
        "Mangonel attack",
        [r("Mangonel attack", "1d20+5")],
        [{ field: "actions", add: 1 }],
        [
          { field: "mangonel", min: 1 },
          { field: "crew", min: 3 },
        ],
      ),
      a("Mangonel damage", [r("Mangonel damage", "5d10")]),
      a("Crew check", [r("Crew check", "1d20", "crewQuality")]),
      a("Wind direction", [r("Wind direction", "1d8")]),
      a("Next ship turn", [], [{ field: "actions", set: 0 }]),
    ],
  };
}
function battleBalloon(): KitTemplate {
  return {
    title: "Battle balloon",
    category: "Aerial",
    source: "Acquisitions Incorporated · Battle Balloon",
    guide:
      "Hull AC 15, damage threshold 15. Flight speed 80 ft (50 into wind, 100 with wind). Keep the balloon, propeller, helm and weapons separate. Up to 20 crew. Roll attacks and damage as chosen; adjudicate all impacts and falling at the table.",
    fields: [
      f("hull", "Hull HP", 500, 0, 500),
      f("helm", "Helm HP · AC 18", 50, 0, 50),
      f("balloon", "Balloon HP · AC 12", 75, 0, 75),
      f("propeller", "Propeller HP · AC 12", 100, 0, 100),
      f("arbalester", "Arbalester HP · AC 15", 75, 0, 75),
      ...Array.from({ length: 3 }, (_, i) =>
        f("gun" + i, "Harpoon " + (i + 1) + " HP · AC 15", 50, 0, 50),
      ),
      f("crew", "Crew", 20, 0, 20),
      f("altitude", "Altitude (ft)", 100, 0, 100000, 10),
      f("distance", "Distance travelled (ft)", 0, 0, 100000, 5),
    ],
    actions: [
      a(
        "Fly 80 ft",
        [],
        [{ field: "distance", add: 80 }],
        [
          { field: "propeller", min: 1 },
          { field: "balloon", min: 1 },
        ],
      ),
      a(
        "Fly into the wind",
        [],
        [{ field: "distance", add: 50 }],
        [
          { field: "propeller", min: 1 },
          { field: "balloon", min: 1 },
        ],
      ),
      a(
        "Fly with the wind",
        [],
        [{ field: "distance", add: 100 }],
        [
          { field: "propeller", min: 1 },
          { field: "balloon", min: 1 },
        ],
      ),
      a(
        "Climb 10 ft",
        [],
        [{ field: "altitude", add: 10 }],
        [{ field: "balloon", min: 1 }],
      ),
      a("Descend 10 ft", [], [{ field: "altitude", add: -10 }]),
      a(
        "Arbalester attack",
        [r("Arbalester attack", "1d20+8")],
        [],
        [{ field: "arbalester", min: 1 }],
      ),
      a("Arbalester piercing damage", [r("Piercing damage", "3d10")]),
      ...Array.from({ length: 3 }, (_, i) =>
        a(
          "Harpoon " + (i + 1) + " attack",
          [r("Harpoon attack", "1d20+8")],
          [],
          [{ field: "gun" + i, min: 1 }],
        ),
      ),
      a("Harpoon damage", [r("Harpoon damage", "2d10")]),
      a("Wind direction", [r("Wind direction", "1d8")]),
    ],
  };
}
function groundVehicle(): KitTemplate {
  return {
    title: "Demon Grinder",
    category: "Vehicle",
    source: "Baldur's Gate: Descent into Avernus · Infernal War Machines",
    guide:
      "Speed 100 ft; hull 200 HP, damage threshold 10, mishap threshold 20. Assign a driver and crew to the weapon stations. Check the original mishap rules when the threshold is met. Attacks and vehicle distance are available with one click.",
    fields: [
      f("hull", "Hull HP", 200, 0, 200),
      f("distance", "Distance travelled (ft)", 0, 0, 100000, 5),
      f("driver", "Driver check modifier", 0, -10, 20, 1, true),
    ],
    actions: [
      a(
        "Move 100 ft",
        [],
        [{ field: "distance", add: 100 }],
        [{ field: "hull", min: 1 }],
      ),
      a("Driver check", [r("Driver check", "1d20", "driver")]),
      a("Mishap", [r("Mishap", "1d20")]),
      a("Chomper attack", [r("Chomper attack", "1d20+9")]),
      a("Chomper damage", [r("Chomper damage", "6d6+4")]),
      a("Wrecking ball attack", [r("Wrecking ball attack", "1d20+9")]),
      a("Wrecking ball damage", [r("Wrecking ball damage", "8d8+4")]),
      a("Harpoon attack", [r("Harpoon attack", "1d20+5")]),
      a("Harpoon damage", [r("Harpoon damage", "2d8")]),
    ],
  };
}
export function mobPreset(): KitTemplate {
  return {
    title: "Mob attack and saves",
    category: "Mob",
    source: "Dungeon Master's Guide · Handling Mobs",
    guide:
      "Roll a group of similar creatures together and review the number of hits or successful saves. Each result is private. The DM resolves damage and effects manually.",
    fields: [
      f("attackers", "Attackers", 8, 1, 30),
      f("attackBonus", "Attack modifier", 3, -20, 30, 1, true),
      f("ac", "Target AC", 15, -10, 50, 1, true),
      f("savers", "Creatures making saves", 8, 1, 30),
      f("saveBonus", "Save modifier", 2, -20, 30, 1, true),
      f("dc", "Save DC", 13, 0, 40, 1, true),
    ],
    actions: [
      {
        label: "Roll group attacks",
        rolls: [
          {
            label: "Attack",
            formula: "1d20",
            modifier: "attackBonus",
            repeat: "attackers",
            threshold: "ac",
            attack: true,
          },
        ],
      },
      {
        label: "Roll group saves",
        rolls: [
          {
            label: "Save",
            formula: "1d20",
            modifier: "saveBonus",
            repeat: "savers",
            threshold: "dc",
          },
        ],
      },
    ],
  };
}
export function mobEstimate(
  table: KitSpec["tables"][number],
  count: number,
  needed: number,
  mode = 0,
  attack = true,
) {
  if (!attack && needed <= 1) return { successes: count, basis: "All succeed" };
  if (!attack && needed > 20) return { successes: 0, basis: "None succeed" };
  const target = Math.max(1, Math.min(20, needed));
  const inRange = (cell: string) => {
    const range = cell?.trim().match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/);
    return (
      range &&
      target >= Number(range[1]) &&
      target <= Number(range[2] ?? range[1])
    );
  };
  if (table.caption === "Mob Attacks") {
    if (!attack) return;
    const row = table.rows.find((row) => inRange(row[0]));
    const group = Number(row?.[1]);
    return group > 0
      ? {
          successes: Math.floor(count / group),
          basis: `1 hit per ${group} attackers`,
        }
      : undefined;
  }
  if (table.caption !== "Mob Results") return;
  const row = table.rows.find((row) =>
    inRange(row[mode === 1 ? 1 : mode === -1 ? 2 : 0]),
  );
  if (!row)
    return { successes: 0, basis: "No successes indicated by the table" };
  const choices = [4, 5, 6, 8, 10];
  const divisor =
    choices.find((n) => count === n) ??
    [...choices].reverse().find((n) => count % n === 0) ??
    [...choices].sort((a, b) => Math.abs(a - count) - Math.abs(b - count))[0];
  const cell = row[3 + choices.indexOf(divisor)];
  const numerator = Number(cell?.split("/")[0]);
  if (!Number.isFinite(numerator)) return;
  return {
    successes: Math.round((count * numerator) / divisor),
    basis: `${numerator}/${divisor} of the group`,
  };
}
function moralePreset(): KitTemplate {
  return {
    title: "Enemy morale",
    category: "Morale",
    source: "Dungeon Master's Guide · Morale (optional)",
    guide:
      "When morale is in doubt, the DM can use a DC 10 Wisdom check or save as appropriate for the chosen edition and situation. Decide whether creatures flee, surrender or stay. This private card records the roll only.",
    fields: [
      f("bonus", "Wisdom modifier", 0, -10, 20, 1, true),
      f("dc", "Resolve DC", 10, 0, 40, 1, true),
    ],
    actions: [
      {
        label: "Check morale",
        rolls: [
          {
            label: "Morale",
            formula: "1d20",
            modifier: "bonus",
            threshold: "dc",
          },
        ],
      },
    ],
  };
}

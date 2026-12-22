import type { KitTemplate } from "./dm-kits";

type Effect = {
  name: string;
  note: string;
  dice: string[];
  tables: number[];
};
type SourceTrap = {
  name: string;
  sourceId: string;
  source: string;
  guide: string;
  trigger: string;
  active: Effect[];
  constant: Effect[];
  dynamic: Effect[];
  countermeasures: Effect[];
  tables: NonNullable<KitTemplate["tables"]>;
};
type Action = KitTemplate["actions"][number];
type Field = KitTemplate["fields"][number];
const active = [{ field: "trapState", min: 1, max: 1 }];
const field = (
  key: string,
  label: string,
  initial: number,
  min: number,
  max: number,
  setup = false,
): Field => ({ key, label, initial, min, max, setup });
const note = (text: string) => text.slice(0, 2000);

function common(trap: SourceTrap) {
  const fields: Field[] = [
    field("trapState", "State (0 dormant, 1 active, 2 stopped)", 0, 0, 2, true),
    field("round", "Trap round", 1, 1, 9999),
  ];
  const actions: Action[] = [
    {
      label: "Trigger trap",
      note: note(trap.trigger),
      requires: [{ field: "trapState", max: 0 }],
      changes: [
        { field: "trapState", set: 1 },
        { field: "round", set: 1 },
      ],
    },
    {
      label: "Stop trap",
      note: "Resolve the trigger or countermeasure with the table. The private trap is stopped.",
      requires: active,
      changes: [{ field: "trapState", set: 2 }],
    },
  ];
  return { fields, actions };
}

function sourceNote(effects: Effect[], name: string) {
  return note(
    effects.find((effect) =>
      effect.name.toLowerCase().startsWith(name.toLowerCase()),
    )?.note || "",
  );
}
function nextRound(requires: Action["requires"] = active): Action {
  return {
    label: "Next trap round",
    requires,
    changes: [{ field: "round", add: 1 }],
  };
}
function dynamicDamage(
  label: string,
  key: string,
  initial: string,
): NonNullable<Action["rolls"]>[number] {
  return { label, formula: initial, diceCount: key };
}

function sphere(trap: SourceTrap) {
  const { fields, actions } = common(trap);
  const continuing = [
    ...active,
    { field: "north", max: 2 },
    { field: "south", max: 2 },
  ];
  fields.push(
    field("sphereDice", "Sphere damage (d10)", 4, 0, 150),
    field("north", "Northern portal successes", 0, 0, 3),
    field("south", "Southern portal successes", 0, 0, 3),
    field("acted20", "Initiative 20 resolved", 0, 0, 1, true),
    field("acted10", "Initiative 10 resolved", 0, 0, 1, true),
  );
  for (const phase of [20, 10]) {
    const key = "acted" + phase;
    actions.push({
      label: `Initiative ${phase} · Sphere impact`,
      note:
        sourceNote(trap.active, "Sphere of Crushing Doom") +
        " Resolve the strength save and impact with the table. The sphere's next turn gains 2d10.",
      requires: [
        ...continuing,
        { field: key, max: 0 },
        ...(phase === 20
          ? [
              { field: "sphereDice", min: 10 },
              { field: "acted10", max: 0 },
            ]
          : []),
      ],
      rolls: [dynamicDamage("Sphere impact", "sphereDice", "4d10")],
      changes: [
        { field: key, set: 1 },
        { field: "sphereDice", add: 2, clamp: true },
      ],
    });
  }
  actions.push({
    ...nextRound([...continuing, { field: "acted10", min: 1 }]),
    changes: [
      { field: "round", add: 1 },
      { field: "acted20", set: 0 },
      { field: "acted10", set: 0 },
    ],
  });
  for (const portal of ["north", "south"]) {
    const label = portal === "north" ? "Northern portal" : "Southern portal";
    actions.push(
      {
        label: `${label} · Confirm Arcana success`,
        note: sourceNote(trap.countermeasures, "Disrupt the Portals"),
        requires: continuing,
        changes: [
          { field: portal, add: 1 },
          { field: "sphereDice", add: -2, clamp: true },
        ],
      },
      {
        label: `${label} · Confirm dispel magic success`,
        note: sourceNote(trap.countermeasures, "Disrupt the Portals"),
        requires: continuing,
        changes: [{ field: portal, add: 1 }],
      },
    );
  }
  return { fields, actions };
}

function tempest(trap: SourceTrap, table: number) {
  const { fields, actions } = common(trap);
  const continuing = [...active, { field: "blocked", max: 3 }];
  fields.push(
    field("gasDice", "Poison gas damage (d10)", 6, 0, 14),
    field("blocked", "Blocked statues", 0, 0, 4),
    field("cracked", "Cracked statues", 0, 0, 4),
    field("freeStatues", "Unblocked intact statues", 4, 0, 4, true),
    field("door", "Door countermeasure steps", 0, 0, 4),
  );
  actions[0].note = note(
    trap.trigger + "\n" + sourceNote(trap.active, "Locked Doors"),
  );
  actions.push(
    {
      label: "Initiative 20 · Poison gas damage",
      note: note(
        sourceNote(trap.active, "Poison Gas") +
          " Use the current dice shown on this card.",
      ),
      requires: continuing,
      rolls: [dynamicDamage("Poison gas", "gasDice", "6d10")],
    },
    {
      label: "Initiative 10 · Roll Tempest effect",
      note: sourceNote(trap.active, "Tempest"),
      requires: continuing,
      rolls: [{ label: "Tempest Effects", formula: "1d6", table }],
    },
    {
      label: "Tempest effect 2 · Explosion damage",
      note: "Use when the rolled gas effect meets an open flame. Resolve the Dexterity save and damage with the table.",
      requires: continuing,
      rolls: [{ label: "Explosion", formula: "4d10" }],
    },
    {
      label: "Tempest effect 6 · Poison gas damage",
      note: sourceNote(trap.active, "Poison Gas"),
      requires: continuing,
      rolls: [dynamicDamage("Poison gas", "gasDice", "6d10")],
    },
    {
      label: "Next round · Gas intensifies",
      requires: [...continuing, { field: "round", max: 2 }],
      changes: [
        { field: "round", add: 1 },
        { field: "gasDice", add: 2, clamp: true },
      ],
    },
    nextRound([...continuing, { field: "round", min: 3 }]),
  );
  actions.push(
    {
      label: "Confirm statue blocked",
      note: sourceNote(trap.countermeasures, "Disable the Statues"),
      requires: [...continuing, { field: "freeStatues", min: 1 }],
      changes: [
        { field: "freeStatues", add: -1 },
        { field: "blocked", add: 1 },
        { field: "gasDice", add: -1, clamp: true },
      ],
    },
    {
      label: "Release a blocked statue",
      note: "Record a statue no longer held closed. Its poison flow resumes.",
      requires: [...active, { field: "blocked", min: 1 }],
      changes: [
        { field: "freeStatues", add: 1 },
        { field: "blocked", add: -1 },
        { field: "gasDice", add: 1, clamp: true },
      ],
    },
    {
      label: "Confirm statue cracked",
      note: sourceNote(trap.countermeasures, "Disable the Statues"),
      requires: [...continuing, { field: "freeStatues", min: 1 }],
      changes: [
        { field: "freeStatues", add: -1 },
        { field: "cracked", add: 1 },
        { field: "gasDice", add: 1, clamp: true },
      ],
    },
  );
  for (const [i, label] of [
    "Find mechanism · Perception DC 20",
    "Disrupt force sphere · Arcana DC 20",
    "Pick lock · Thieves’ tools DC 20",
    "Push door open · Athletics DC 20",
  ].entries()) {
    actions.push({
      label: "Confirm success · " + label,
      requires: [...active, { field: "door", min: i, max: i }],
      changes: [{ field: "door", add: 1 }],
      note: sourceNote(trap.countermeasures, "Open the Doors"),
    });
  }
  return { fields, actions };
}

function blades(trap: SourceTrap) {
  const { fields, actions } = common(trap);
  const bladeActive = [...active, { field: "bladeBase", min: -7 }];
  const runeActive = [...active, { field: "runeChecks", max: 2 }];
  fields.push(
    field("bladeBase", "Blade mechanism attack bonus", 5, -9, 5, true),
    field("bladeAttack", "Current blade attack bonus", 5, -9, 105),
    field("missBonus", "Temporary attack bonus", 0, 0, 100, true),
    field("missDice", "Additional d6 from misses", 0, 0, 50),
    field("bladeDice", "Blade damage (d10)", 2, 2, 5),
    field("constantDice", "End-of-turn blade damage (d10)", 1, 1, 4),
    field("pillarDice", "Pillar damage (d10)", 2, 2, 5),
    field("runeDC", "Fear save DC", 15, 15, 18),
    field("runeChecks", "Rune countermeasure successes", 0, 0, 3),
  );
  for (const phase of ["Initiative 20", "End of turn"]) {
    const constant = phase === "End of turn";
    const text = sourceNote(
      constant ? trap.constant : trap.active,
      "Whirling Blades",
    );
    actions.push(
      {
        label: `${phase} · Blade attack`,
        note: text,
        requires: bladeActive,
        rolls: [
          { label: "Blade attack", formula: "1d20", modifier: "bladeAttack" },
        ],
      },
      {
        label: `${phase} · Confirm blade hit and roll damage`,
        note: "Resolve the damage with the table. The temporary acceleration resets after this confirmed hit.",
        requires: bladeActive,
        rolls: [
          {
            ...dynamicDamage(
              "Blade damage",
              constant ? "constantDice" : "bladeDice",
              constant ? "1d10" : "2d10",
            ),
            extraDice: { field: "missDice", sides: 6 },
          },
        ],
        changes: [
          { field: "bladeAttack", from: "missBonus", factor: -1 },
          { field: "missBonus", set: 0 },
          { field: "missDice", set: 0 },
        ],
      },
    );
  }
  actions.push(
    {
      label: "Confirm blade miss · Accelerate",
      note: sourceNote(trap.dynamic, "Blades Accelerate"),
      requires: bladeActive,
      changes: [
        { field: "bladeAttack", add: 2 },
        { field: "missBonus", add: 2 },
        { field: "missDice", add: 1 },
      ],
    },
    {
      label: "Confirm blade sabotage or destruction",
      note: sourceNote(trap.countermeasures, "Whirling Blades"),
      requires: bladeActive,
      changes: [
        { field: "bladeBase", add: -2 },
        { field: "bladeAttack", add: -2 },
      ],
    },
    {
      label: "Initiative 10 · Crushing pillar damage",
      note: sourceNote(trap.active, "Crushing Pillars"),
      requires: active,
      rolls: [dynamicDamage("Crushing pillar damage", "pillarDice", "2d10")],
    },
    {
      label: "Initiative 10 / end of turn · Fear rune",
      requires: runeActive,
      note:
        "Call for a Wisdom saving throw using the current Fear save DC. " +
        sourceNote(trap.active, "Rune of Fear"),
    },
    {
      label: "Confirm rune countermeasure success",
      note: sourceNote(trap.countermeasures, "Rune of Fear"),
      requires: runeActive,
      changes: [
        { field: "runeChecks", add: 1 },
        { field: "runeDC", add: 1 },
        { field: "bladeDice", add: 1 },
        { field: "constantDice", add: 1 },
        { field: "pillarDice", add: 1 },
      ],
    },
    nextRound(),
  );
  return { fields, actions };
}

function emitter(trap: SourceTrap) {
  const { fields, actions } = common(trap);
  const beam = [
    ...active,
    { field: "beamLocked", max: 0 },
    { field: "cables", max: 9 },
  ];
  const coils = [...active, { field: "coilChecks", max: 2 }];
  fields.push(
    field("cables", "Power cables severed", 0, 0, 10),
    field("cablePair", "Cable pair progress", 0, 0, 1, true),
    field("beamBonus", "Phase beam attack bonus", 5, 0, 5),
    field("beamLocked", "Beam swivel locked", 0, 0, 1, true),
    field("coilChecks", "Coil disabling successes", 0, 0, 3),
    field("breakerTools", "Breaker tools successes", 0, 0, 2),
    field("breakerArcana", "Breaker Arcana successes", 0, 0, 2),
  );
  actions.push(
    {
      label: "Initiative 20 · Phase beam",
      requires: beam,
      rolls: [{ label: "Phase beam", formula: "1d20", modifier: "beamBonus" }],
      note: sourceNote(trap.active, "Phase Beam"),
    },
    {
      label: "Initiative 10 · Phase beam from round 4",
      requires: [...beam, { field: "round", min: 4 }],
      rolls: [{ label: "Phase beam", formula: "1d20", modifier: "beamBonus" }],
      note: sourceNote(trap.active, "Phase Beam"),
    },
    {
      label: "Initiative 10 · Coil discharge",
      requires: coils,
      rolls: [{ label: "Coil discharge", formula: "3d6" }],
      note: sourceNote(trap.active, "Coil Discharge"),
    },
    {
      label: "End of turn · Coil discharge",
      requires: coils,
      rolls: [{ label: "Coil discharge", formula: "2d6" }],
      note: sourceNote(trap.constant, "Coil Discharge"),
    },
    {
      label: "Touch emitter · Heat damage",
      requires: [...active, { field: "cables", max: 9 }],
      rolls: [{ label: "Emitter heat", formula: "1d6" }],
      note: sourceNote(trap.constant, "Emitter Heat"),
    },
    {
      label: "Round 6 · Heat save DC 10",
      requires: [...active, { field: "round", min: 6, max: 6 }],
      note: sourceNote(trap.dynamic, "Room Heats Up"),
    },
    {
      label: "Round 9 · Heat save DC 13",
      requires: [...active, { field: "round", min: 9, max: 9 }],
      note: sourceNote(trap.dynamic, "Room Heats Up"),
    },
    {
      label: "Round 10 · Explosion",
      requires: [...coils, { field: "round", min: 10 }],
      rolls: [{ label: "Explosion", formula: "10d6" }],
      changes: [{ field: "trapState", set: 2 }],
      note: sourceNote(trap.dynamic, "Explosion"),
    },
    {
      label: "Confirm swivel locked",
      requires: beam,
      changes: [{ field: "beamLocked", set: 1 }],
      note: sourceNote(trap.countermeasures, "Phase Beam"),
    },
    {
      label: "Sever cable · First of pair",
      requires: [
        ...active,
        { field: "cables", max: 9 },
        { field: "cablePair", max: 0 },
      ],
      changes: [
        { field: "cables", add: 1 },
        { field: "cablePair", set: 1 },
      ],
      note: "Record a destroyed cable after adjudicating its AC 5 and 3 HP.",
    },
    {
      label: "Sever cable · Complete pair",
      requires: [
        ...active,
        { field: "cables", max: 9 },
        { field: "cablePair", min: 1 },
      ],
      changes: [
        { field: "cables", add: 1 },
        { field: "cablePair", set: 0 },
        { field: "beamBonus", add: -1 },
      ],
      note: "Every second cable reduces the beam attack bonus by 1. Ten severed cables disable the beam and emitter heat.",
    },
    {
      label: "Confirm coil Arcana success",
      requires: coils,
      changes: [{ field: "coilChecks", add: 1 }],
      note: sourceNote(trap.countermeasures, "Coil Discharge"),
    },
    {
      label: "Confirm coils dispelled",
      requires: coils,
      changes: [{ field: "coilChecks", set: 3 }],
      note: sourceNote(trap.countermeasures, "Coil Discharge"),
    },
    {
      label: "Confirm breaker tools success",
      requires: [...active, { field: "breakerTools", max: 1 }],
      changes: [{ field: "breakerTools", add: 1 }],
      note: "Two successful DC 20 thieves' tools checks open the casing.",
    },
    {
      label: "Confirm breaker Arcana success",
      requires: [...active, { field: "breakerArcana", max: 1 }],
      changes: [{ field: "breakerArcana", add: 1 }],
      note: "Two successful DC 16 Arcana checks open the casing.",
    },
    {
      label: "Confirm accessible breaker switched off",
      requires: active,
      changes: [{ field: "trapState", set: 2 }],
      note: "Confirm that the casing is open after the checks or 20 damage from a magic weapon. Switching off the breaker disables the entire trap.",
    },
    nextRound(),
  );
  return { fields, actions };
}

function generic(trap: SourceTrap) {
  const { fields, actions } = common(trap);
  for (const effect of [...trap.active, ...trap.constant]) {
    const rolls = effect.tables.flatMap((index) => {
      const table = trap.tables[index];
      const die = table?.headers[0]?.match(/^\d*d\d+$/i);
      return die
        ? [{ label: table.caption.slice(0, 64), formula: die[0], table: index }]
        : [];
    });
    if (rolls.length) {
      for (const roll of rolls)
        actions.push({
          label: `${effect.name} · Roll table`.slice(0, 80),
          rolls: [roll],
          requires: active,
          note: effect.note,
        });
    }
    for (const formula of effect.dice) {
      if (
        rolls.some(
          (roll) =>
            roll.formula.replace(/^1/, "") === formula.replace(/^1/, ""),
        )
      )
        continue;
      actions.push({
        label: `${effect.name} · ${formula}`.slice(0, 80),
        rolls: [{ label: effect.name.slice(0, 64), formula }],
        requires: active,
        note: effect.note,
      });
    }
    if (!rolls.length && !effect.dice.length)
      actions.push({
        label: effect.name.slice(0, 80),
        note: effect.note,
        requires: active,
      });
  }
  actions.push(nextRound());
  for (const effect of [...trap.dynamic, ...trap.countermeasures]) {
    actions.push({
      label: `Review · ${effect.name}`.slice(0, 80),
      note: effect.note,
    });
  }
  return { fields, actions };
}

export function complexTrapCard(trap: SourceTrap): KitTemplate {
  const table = trap.tables.findIndex(
    (table) => table.caption === "Tempest Effects",
  );
  const prepared =
    trap.sourceId === "XGE" && trap.name === "Sphere of Crushing Doom"
      ? sphere(trap)
      : trap.sourceId === "AZfyT" &&
          trap.name === "Malfunctioning Phase Transference Emitter"
        ? emitter(trap)
        : trap.sourceId === "XGE" && trap.name === "Path of Blades"
          ? blades(trap)
          : trap.sourceId === "XGE" &&
              trap.name === "Poisoned Tempest" &&
              table >= 0
            ? tempest(trap, table)
            : generic(trap);
  return {
    title: trap.name + " · " + trap.sourceId,
    category: "Trap",
    source: trap.source,
    guide: trap.guide,
    tables: trap.tables,
    ...prepared,
  };
}

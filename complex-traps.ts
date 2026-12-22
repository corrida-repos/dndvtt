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

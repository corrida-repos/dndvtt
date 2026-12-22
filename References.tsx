import React, { useEffect, useState } from "react";
import { book } from "./Library";
import { formatEntries } from "./bestiary";
import { formulas } from "./Aim";
import {
  chasePreset,
  mobPreset,
  kitTemplate,
  type KitTemplate,
  type ToolCategory,
} from "./dm-kits";
import { savedBook, sourceFilePath, storeBook } from "./source-library";
import { complexTrapCard } from "./complex-traps";

const fields: Record<string, string> = {
  entries: "Description",
  trigger: "Trigger",
  duration: "Duration",
  initiative: "Initiative",
  initiativeNote: "Timing",
  effect: "Effect",
  eActive: "Active effects",
  eDynamic: "Dynamic effects",
  eConstant: "Constant effects",
  countermeasures: "Countermeasures",
  ac: "AC",
  hp: "HP",
  hpNote: "Damage effects",
  dt: "Damage threshold",
  mt: "Mishap threshold",
  average: "Average",
  formula: "Dice",
  special: "Special",
  immune: "Immunities",
  resist: "Resistances",
  vulnerable: "Vulnerabilities",
  conditionImmune: "Condition immunities",
  speed: "Speed",
  walk: "Walk",
  fly: "Fly",
  swim: "Swim",
  hull: "Hull",
  capCrew: "Crew capacity",
  capPassenger: "Passenger capacity",
  capCargo: "Cargo capacity",
  pace: "Travel pace",
  dimensions: "Dimensions",
  actionThresholds: "Crew action thresholds",
  crew: "Crew",
  count: "Count",
  control: "Control",
  movement: "Movement",
  station: "Stations",
  actionStation: "Action stations",
  weapon: "Weapons",
  trait: "Traits",
  action: "Actions",
  actionEntries: "Actions",
  attackEntries: "Attack",
  hitEntries: "Hit",
  reaction: "Reactions",
  items: "",
  entry: "",
  rows: "Table",
  colLabels: "Columns",
  number: "",
  condition: "Condition",
  text: "",
  roll: "Roll",
  min: "Min",
  max: "Max",
  exact: "",
};
type ReferenceTable = { caption: string; headers: string[]; rows: string[][] };
function render(value: any, depth = 0, tables: ReferenceTable[] = []): string {
  if (depth > 10 || value == null) return "";
  if (Array.isArray(value))
    return value
      .map((v) => render(v, depth + 1, tables))
      .filter(Boolean)
      .join(" · ");
  if (typeof value !== "object")
    return formatEntries(
      String(value).replace(/\{@dc (\d+)\}/g, "DC $1"),
    ).replace(/\{@[^}]+\}/g, "");
  if (value.type === "instant") return "Instantaneous";
  if (value.type === "table" && Array.isArray(value.rows)) {
    const row = (cells: any) =>
      Array.isArray(cells) ? cells.map((c: any) => render(c, depth + 1)) : [];
    const caption =
      typeof value.caption === "string"
        ? formatEntries(value.caption)
        : "Table " + (tables.length + 1);
    const headers = row(value.colLabels ?? value.colLabelRows?.at(-1));
    const rows = value.rows
      .map((r: any) => row(r?.row ?? r))
      .filter((r: string[]) => r.length);
    tables.push({ caption, headers, rows });
    return "See " + caption;
  }
  return [
    typeof value.name === "string" ? render(value.name, depth + 1) : "",
    ...Object.keys(fields).flatMap((k) => {
      if (value[k] == null) return [];
      const line = render(value[k], depth + 1, tables);
      return line ? [fields[k] ? fields[k] + " " + line : line] : [];
    }),
  ]
    .filter(Boolean)
    .join("\n");
}
export function sourceChasePreset(
  data: unknown,
  legacy: boolean,
): KitTemplate | undefined {
  const tables: ReferenceTable[] = [];
  function collect(value: any) {
    if (!value || typeof value !== "object") return;
    if (
      value.type === "table" &&
      /^(Urban|Wilderness) Chase Complications$/i.test(value.caption ?? "")
    ) {
      render(value, 0, tables);
      return;
    }
    for (const child of Object.values(value)) collect(child);
  }
  collect(data);
  if (tables.length !== 2) return;
  const spec = chasePreset(legacy);
  return kitTemplate.parse({
    ...spec,
    guide: spec.guide.replace(
      "the optional route complication roll",
      "the published urban or wilderness complication roll",
    ),
    tables,
    actions: [
      ...spec.actions.filter((a) => a.label !== "Roll complication"),
      ...tables.map((table, index) => ({
        label: "Roll " + table.caption.toLowerCase(),
        rolls: [
          {
            label: table.caption,
            formula: legacy ? "1d20" : "1d12",
            table: index,
          },
        ],
      })),
    ],
  });
}
export function sourceMobPreset(
  data: unknown,
  legacy: boolean,
): KitTemplate | undefined {
  const caption = legacy ? "Mob Attacks" : "Mob Results";
  const tables: ReferenceTable[] = [];
  function collect(value: any) {
    if (!value || typeof value !== "object") return;
    if (value.type === "table" && value.caption === caption) {
      render(value, 0, tables);
      return;
    }
    for (const child of Object.values(value)) collect(child);
  }
  collect(data);
  if (tables.length !== 1) return;
  const spec = mobPreset();
  return kitTemplate.parse({
    ...spec,
    source: `Dungeon Master's Guide · ${caption} (${legacy ? "2014" : "2024"})`,
    guide:
      spec.guide +
      " Use the published table estimate to resolve a group without rolling each die.",
    tables,
    fields: [
      ...spec.fields,
      ...(!legacy
        ? [
            {
              key: "mobMode",
              label: "Group roll mode",
              initial: 0,
              min: -1,
              max: 1,
            },
          ]
        : []),
    ],
  });
}
export function references(data: any) {
  return ["trap", "hazard", "object", "vehicle", "vehicleUpgrade"]
    .flatMap((kind) =>
      (Array.isArray(data?.[kind]) ? data[kind] : []).flatMap((record: any) => {
        if (
          typeof record?.name !== "string" ||
          typeof record.source !== "string"
        )
          return [];
        const { name, source, page, ...rest } = record;
        const tables: ReferenceTable[] = [];
        const text = render(rest, 0, tables);
        return [
          {
            name: String(name),
            source: String(source),
            kind,
            record,
            title:
              name +
              " · " +
              source +
              " · " +
              kind +
              (typeof page === "number" ? " p. " + page : ""),
            text,
            tables,
            dice: formulas(text).filter((f) => f.length <= 100),
          },
        ];
      }),
    )
    .sort((a, b) => a.title.localeCompare(b.title));
}

export function referenceKit(
  reference: ReturnType<typeof references>[number],
  requestedCategory?: ToolCategory,
): KitTemplate {
  const { record, kind } = reference;
  const siege = record.objectType === "SW";
  const category =
    requestedCategory ??
    (siege
      ? "Siege"
      : kind === "vehicle" || kind === "vehicleUpgrade"
        ? "Vehicle"
        : kind === "object"
          ? "Object"
          : "Trap");
  if (category === "Trap" && record.trapHazType === "CMPX") {
    const effects = (items: any[]) =>
      (Array.isArray(items) ? items : [])
        .flatMap((item) => (Array.isArray(item?.items) ? item.items : [item]))
        .filter((item) => typeof item?.name === "string")
        .map((item) => {
          const tables: ReferenceTable[] = [];
          const note = render(item, 0, tables).slice(0, 2000);
          return {
            name: item.name,
            note,
            dice: formulas(note),
            tables: tables
              .map((table) =>
                reference.tables.findIndex(
                  (entry) => entry.caption === table.caption,
                ),
              )
              .filter((index) => index >= 0),
          };
        });
    return kitTemplate.parse(
      complexTrapCard({
        name: reference.name,
        sourceId: reference.source,
        source: reference.title,
        guide: reference.text,
        trigger: render(record.trigger),
        active: effects(record.eActive),
        constant: effects(record.eConstant),
        dynamic: effects(record.eDynamic),
        countermeasures: effects(record.countermeasures),
        tables: reference.tables,
      }),
    );
  }
  const fields: KitTemplate["fields"] = [];
  const actions: KitTemplate["actions"] = [];
  const addField = (
    label: string,
    value: unknown,
    min = 0,
    max = 100000,
    id?: string,
  ) => {
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < min ||
      value > max
    )
      return;
    const key = id ?? "field" + fields.length;
    fields.push({ key, label: label.slice(0, 80), initial: value, min, max });
    return key;
  };
  const crewActions = (() => {
    if (
      !Number.isInteger(record.capCrew) ||
      !record.actionThresholds ||
      typeof record.actionThresholds !== "object"
    )
      return;
    const entries = Object.entries(record.actionThresholds);
    if (
      entries.length < 1 ||
      entries.length > 10 ||
      entries.some(
        ([index, crew]) =>
          Number(index) < 0 ||
          !Number.isInteger(Number(index)) ||
          !Number.isInteger(crew) ||
          Number(crew) < 0,
      )
    )
      return;
    const thresholds = Array.from(
      { length: entries.length },
      (_, i) => record.actionThresholds[i],
    );
    if (thresholds.some((crew) => !Number.isInteger(crew))) return;
    return thresholds as number[];
  })();
  if (crewActions) {
    addField("Crew", record.capCrew, 0, record.capCrew, "crew");
    addField(
      "Actions taken this turn",
      0,
      0,
      crewActions.length - 1,
      "actions",
    );
  }
  const movement = Array.isArray(record.movement) ? record.movement : [];
  const expand = (items: any[]) =>
    items.flatMap((item) => {
      const count = Number.isInteger(item?.count)
        ? item.count
        : /each station/i.test(item?.name ?? "")
          ? Number(String(item.name).match(/^\d+/)?.[0] ?? 1)
          : 1;
      if (count < 2 || count > 12) return [item];
      return Array.from({ length: count }, (_, i) => ({
        ...item,
        name:
          String(item.name || "Station").replace(/^\d+\s+/, "") + " " + (i + 1),
      }));
    });
  const sections = [
    { ...record, name: record.name },
    ...(record.hull ? [{ ...record.hull, name: "Hull" }] : []),
    ...[
      record.control,
      movement,
      record.weapon,
      record.station,
      record.actionStation,
    ].flatMap((items) => (Array.isArray(items) ? expand(items) : [])),
  ];
  for (const section of sections) {
    const name = String(section?.name || "Station");
    const hp =
      typeof section?.hp === "number"
        ? section.hp
        : (section?.hp?.average ?? section?.hp?.hp);
    let hpKey: string | undefined;
    if (typeof hp === "number")
      hpKey = addField(
        name + " HP" + (section.ac !== undefined ? " · AC " + section.ac : ""),
        hp,
        0,
        hp,
      );
    if (!crewActions && typeof section?.capCrew === "number")
      addField(name + " crew", section.capCrew);
    if (typeof section?.capPassenger === "number")
      addField(name + " passengers", 0, 0, section.capPassenger);
    const parts =
      section === sections[0]
        ? [
            ...(Array.isArray(section.actionEntries)
              ? section.actionEntries
              : []),
            ...(Array.isArray(section.action) ? section.action : []),
          ]
        : Array.isArray(section.entries)
          ? [{ name, entries: section.entries }]
          : [];
    for (const part of parts) {
      const partName = typeof part?.name === "string" ? part.name : name;
      const dice = formulas(render(part));
      for (const formula of dice)
        actions.push({
          label: (partName + " · " + formula).slice(0, 80),
          rolls: [{ label: partName.slice(0, 64), formula }],
          requires:
            hpKey && /^1?d20[+-]/.test(formula)
              ? [{ field: hpKey, min: 1 }]
              : [],
        });
    }
  }
  const moveActions: KitTemplate["actions"] = [];
  for (const component of movement) {
    const speedEntries = Array.isArray(component?.speed) ? component.speed : [];
    for (const speed of speedEntries) {
      const text = render(speed);
      const matches = [...text.matchAll(/(\d+)\s*ft\b\.?([^;.]*)/gi)];
      const minCrew = Number(
        text.match(/requires at least (\d+) crew/i)?.[1] ?? 0,
      );
      for (const [index, match] of matches.entries()) {
        const distance = Number(match[1]);
        if (!Number.isInteger(distance) || distance < 1 || distance > 1000)
          continue;
        const suffix = /into the wind/i.test(match[2])
          ? " upwind"
          : /with the wind/i.test(match[2])
            ? " downwind"
            : index
              ? " option " + (index + 1)
              : "";
        const componentField = fields.find((f) =>
          f.label.startsWith(String(component.name) + " HP"),
        );
        const penalty =
          typeof component.hpNote === "string" &&
          component.hpNote.match(/-(\d+)\s*ft\.?\s*speed per (\d+) damage/i);
        const damagePenalty =
          componentField &&
          penalty &&
          Number(penalty[1]) > 0 &&
          Number(penalty[2]) > 0
            ? {
                field: componentField.key,
                loss: Number(penalty[1]),
                per: Number(penalty[2]),
              }
            : undefined;
        moveActions.push({
          label: (
            String(component.name || "Move") +
            " " +
            distance +
            " ft" +
            suffix
          ).slice(0, 80),
          changes: [
            { field: "distance", add: distance, damagePenalty },
            ...(crewActions ? [{ field: "actions", add: 1 }] : []),
          ],
          requires: [
            ...(componentField ? [{ field: componentField.key, min: 1 }] : []),
            ...(crewActions && minCrew
              ? [{ field: "crew", min: minCrew }]
              : []),
          ],
        });
      }
    }
  }
  const speed =
    typeof record.speed === "number"
      ? record.speed
      : typeof record.speed?.fly === "number"
        ? record.speed.fly
        : (record.speed?.fly?.number ?? record.speed?.walk);
  if (
    !moveActions.length &&
    Number.isInteger(speed) &&
    speed > 0 &&
    speed <= 1000
  )
    moveActions.push({
      label: "Move " + speed + " ft",
      changes: [{ field: "distance", add: speed }],
    });
  if (moveActions.length) {
    addField("Distance travelled (ft)", 0, 0, 100000, "distance");
    actions.unshift(...moveActions);
  }
  if (crewActions) {
    const sourceActions = Array.isArray(record.action)
      ? record.action.flatMap((part: any) =>
          Array.isArray(part?.items) ? part.items : [part],
        )
      : [];
    for (const part of sourceActions)
      if (typeof part?.name === "string" && !/^move$/i.test(part.name)) {
        actions.push({
          label: (part.name + " · spend ship action").slice(0, 80),
          changes: [{ field: "actions", add: 1 }],
        });
      }
    actions.push({
      label: "Next ship turn",
      changes: [{ field: "actions", set: 0 }],
    });
  }
  if (category === "Trap") addField("Activations", 0);
  if (category === "Trap")
    actions.push({
      label: "Mark triggered",
      changes: [{ field: fields.at(-1)!.key, add: 1 }],
    });
  for (const formula of reference.dice)
    if (
      !actions.some((action) =>
        action.rolls?.some((r) => r.formula === formula),
      )
    )
      actions.push({
        label: "Roll " + formula,
        rolls: [{ label: "Reference roll", formula }],
      });
  for (const table of reference.tables)
    for (const row of table.rows)
      for (const formula of formulas(row.join(" "))) {
        const label = (table.caption + " · " + row[0] + " · " + formula).slice(
          0,
          80,
        );
        if (!actions.some((a) => a.label === label))
          actions.push({
            label,
            rolls: [
              { label: (table.caption + " · " + row[0]).slice(0, 64), formula },
            ],
          });
      }
  if (siege && category === "Siege") {
    const name = reference.name;
    const usable = fields[0]?.label.includes(" HP")
      ? [{ field: fields[0].key, min: 1 }]
      : [];
    const setup: Record<string, [string, number][]> = {
      "Automatic Ballista": [["Aim", 1]],
      "Enchanted Ballista": [["Load", 1]],
      "Clockwork Trebuchet": [["Pull lever", 1]],
      "Decrepit Mangonel": [
        ["Load", 2],
        ["Aim", 1],
      ],
      "Forge Launcher": [["Aim", 1]],
      "Lightning Cannon": [["Aim", 1]],
      "Storm Cannon": [["Aim", 1]],
      Mangonel: [
        ["Load", 2],
        ["Aim", 2],
      ],
      Trebuchet: [
        ["Load", 2],
        ["Aim", 2],
      ],
      Boilerdrak: [
        ["Light", 1],
        ["Aim", 1],
      ],
      "Suspended Cauldron": [["Fill cauldron", 3]],
      Ram: reference.source === "XDMG" ? [["Position", 3]] : [],
    };
    const phases: [string, number][] =
      setup[name] ??
      (/requires load and aim|load(?:ed|ing)?[\s\S]{0,80}aim/i.test(
        reference.text,
      )
        ? [
            ["Load", 1],
            ["Aim", 1],
          ]
        : []);
    if (name === "Ram" && reference.source === "DMG") {
      const crew = addField("Operators", 4, 0, 20, "operators")!;
      for (const action of actions)
        if (action.rolls?.some((r) => /^1?d20[+-]/.test(r.formula)))
          action.requires = [...usable, { field: crew, min: 4 }];
    }
    if (name === "Flamethrower Coach") {
      addField("Distance travelled (ft)", 0, 0, 100000, "distance");
      actions.unshift({
        label: "Driver · Move 30 ft",
        requires: usable,
        changes: [{ field: "distance", add: 30 }],
      });
      for (const action of actions)
        if (action.rolls?.length) {
          action.label = "Gunner · " + action.label;
          action.requires = usable;
        }
    }
    if (phases.length) {
      const total = phases.reduce((count, [, steps]) => count + steps, 0);
      addField("Preparation actions completed", 0, 0, total, "stage");
      const manualFire = ["Gnomeflinger", "Decrepit Mangonel"].includes(name);
      const attack =
        name === "Boilerdrak"
          ? actions.find((action) =>
              action.rolls?.some((r) => /^1?d20$/.test(r.formula)),
            )
          : (actions.find((action) =>
              action.rolls?.some((r) => /^1?d20[+-]/.test(r.formula)),
            ) ??
            (!manualFire
              ? actions.find((action) => action.rolls?.length)
              : undefined));
      const firing: KitTemplate["actions"][number] = {
        ...(attack || { label: "Fire" }),
        label: attack ? "Fire · " + attack.rolls![0].formula : "Fire",
        note:
          name === "Boilerdrak"
            ? "On 1, resolve Explosion and mark the device destroyed. On 2–20, use Flames."
            : manualFire
              ? render(record.actionEntries).slice(0, 2000)
              : undefined,
        requires: [...usable, { field: "stage", min: total }],
        changes: [{ field: "stage", set: 0 }],
      };
      if (name === "Boilerdrak") {
        firing.label = "Fire · Roll misfire check";
        firing.rolls = [{ label: "Misfire check", formula: "1d20" }];
        if (usable.length)
          actions.push({
            label: "Confirm explosion destroys Boilerdrak",
            requires: usable,
            changes: [{ field: usable[0].field, set: 0 }],
            note: "Record destruction only after resolving the misfire and Explosion effect.",
          });
      }
      if (name === "Gnomeflinger") {
        addField("Launch distance (ft)", 60, 60, 300, "launchRange");
        addField(
          "Collision distance (10-ft increments)",
          6,
          1,
          30,
          "collisionDice",
        );
        for (const action of actions)
          if (action.rolls?.some((r) => r.formula === "1d6")) {
            action.label = "Roll confirmed collision damage";
            action.rolls = [
              {
                label: "Collision damage",
                formula: "1d6",
                diceCount: "collisionDice",
              },
            ];
          }
      }
      if (attack) actions.splice(actions.indexOf(attack), 1);
      let completed = 0;
      const preparation: KitTemplate["actions"] = [];
      for (const [label, steps] of phases) {
        const action: KitTemplate["actions"][number] = {
          label,
          requires: [
            ...usable,
            { field: "stage", min: completed, max: completed + steps - 1 },
          ],
          changes: [{ field: "stage", add: 1 }],
        };
        if (name === "Gnomeflinger" && label === "Aim") {
          for (const distance of [60, 150, 300])
            preparation.push({
              ...action,
              label: `Aim · ${distance} ft`,
              changes: [
                ...action.changes!,
                { field: "launchRange", set: distance },
              ],
            });
        } else preparation.push(action);
        completed += steps;
      }
      actions.unshift(...preparation, firing);
    }
  }
  return kitTemplate.parse({
    title: reference.name + " · " + reference.source,
    category,
    source: reference.title,
    guide: reference.text || "Consult the source entry.",
    crewActions,
    fields,
    actions,
    tables: reference.tables,
  });
}

export function References({
  path,
  roll,
  prepare,
  category,
}: {
  path: string;
  roll: (name: string, formula: string) => void;
  prepare?: (spec: KitTemplate) => void;
  category?: ToolCategory;
}) {
  const [rows, setRows] = useState<ReturnType<typeof references>>([]),
    [status, message] = useState(""),
    [query, search] = useState(""),
    [source, filter] = useState(""),
    [selection, select] = useState("");
  useEffect(() => {
    let active = true;
    savedBook(path + ".json")
      .then((data) => {
        if (!data || !active) return;
        const entries = references(data);
        setRows(entries);
        message(entries.length + " saved entries");
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [path]);
  async function load(file?: File) {
    message("Loading…");
    try {
      if (file && file.size > 12000000)
        throw Error("Choose a JSON file smaller than 12 MB.");
      const data = file
        ? JSON.parse(await file.text())
        : await book(path + ".json");
      const list = references(data);
      if (!list.length) throw Error("No supported entries in this file.");
      setRows(list);
      if (file) await storeBook(sourceFilePath(file), data).catch(() => {});
      search("");
      filter("");
      select("");
      message(list.length + " entries");
    } catch (e) {
      setRows([]);
      select("");
      message(e instanceof Error ? e.message : "Unable to open source.");
    }
  }
  const relevant = rows.filter((r) => {
    if (category === "Siege") return r.record.objectType === "SW";
    if (category === "Object")
      return r.kind === "object" && r.record.objectType !== "SW";
    const terrain = Array.isArray(r.record.terrain) ? r.record.terrain : [];
    if (category === "Naval")
      return (
        r.kind === "vehicleUpgrade" ||
        !terrain.length ||
        terrain.includes("sea")
      );
    if (category === "Aerial")
      return (
        r.kind === "vehicleUpgrade" ||
        !terrain.length ||
        terrain.includes("air") ||
        terrain.includes("space")
      );
    if (category === "Vehicle")
      return (
        r.kind === "vehicleUpgrade" ||
        !terrain.length ||
        terrain.includes("land")
      );
    return true;
  });
  const visible = relevant.filter(
    (r) =>
      (!source || r.source === source) &&
      r.title.toLowerCase().includes(query.toLowerCase()),
  );
  const chosen = visible.find((r) => r.title === selection);
  return (
    <details className="toolReference">
      <summary>
        {category ? category + " source catalogue" : "5etools reference"}
      </summary>
      <button disabled={status === "Loading…"} onClick={() => load()}>
        Load from 5etools
      </button>
      <label>
        Open local JSON
        <input
          type="file"
          accept=".json"
          disabled={status === "Loading…"}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) load(file);
            e.target.value = "";
          }}
        />
      </label>
      <output>{status}</output>
      {rows.length > 0 && (
        <>
          <select
            aria-label="Reference book"
            value={source}
            onChange={(e) => {
              filter(e.target.value);
              select("");
            }}
          >
            <option value="">All books</option>
            {[...new Set(relevant.map((r) => r.source))].sort().map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
          <input
            aria-label="Find reference"
            placeholder="Search by name or source"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              select("");
            }}
          />
          <select
            aria-label="Reference entry"
            value={selection}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">Choose from {visible.length} results</option>
            {visible.map((r) => (
              <option key={r.title}>{r.title}</option>
            ))}
          </select>
          {chosen && (
            <>
              <strong>{chosen.title}</strong>
              {prepare && (
                <button
                  className="primary"
                  onClick={() => {
                    try {
                      prepare(referenceKit(chosen, category));
                      message("Prepared in this scene.");
                    } catch (error) {
                      message(
                        error instanceof Error
                          ? error.message
                          : "Unable to prepare entry.",
                      );
                    }
                  }}
                >
                  Prepare playable card
                </button>
              )}
              <div className="cluster">
                {chosen.dice.map((f) => (
                  <button key={f} onClick={() => roll(chosen.name, f)}>
                    Roll {f}
                  </button>
                ))}
              </div>
              <div className="referenceText">
                {chosen.text || "Refer to the source book for details."}
                {chosen.tables.map((table, i) => (
                  <table key={i}>
                    <caption>{table.caption}</caption>
                    <thead>
                      <tr>
                        {table.headers.map((h, j) => (
                          <th key={j} scope="col">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {table.rows.map((cells, j) => (
                        <tr key={j}>
                          {cells.map((cell, k) => (
                            <td key={k}>
                              {cell}
                              {formulas(cell)
                                .filter((f) => f.length <= 100)
                                .map((f) => (
                                  <button
                                    key={f}
                                    onClick={() =>
                                      roll(chosen.name + " · " + cells[0], f)
                                    }
                                  >
                                    Roll {f}
                                  </button>
                                ))}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ))}
              </div>
              <small>
                Check the source for exceptions. Rolls are private. Request
                status changes below.
              </small>
            </>
          )}
        </>
      )}
    </details>
  );
}

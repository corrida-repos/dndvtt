import type { Stats } from "./combat";
import { treasureThemes } from "./treasure";
import { abilities } from "./shared";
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
function defenseText(key: string, value: any): string {
  if (Array.isArray(value))
    return value
      .map((entry) => defenseText(key, entry))
      .filter(Boolean)
      .join(", ");
  if (!value || typeof value !== "object") return formatEntries(value);
  return [
    formatEntries(value.name),
    formatEntries(value.preNote),
    defenseText(key, value[key]),
    formatEntries(value.special),
    formatEntries(value.note),
  ]
    .filter(Boolean)
    .join(" ");
}

function damageDefenses(m: any): NonNullable<Stats["defenses"]> {
  const defenses: NonNullable<Stats["defenses"]> = [];
  for (const kind of ["resistance", "immunity", "vulnerability"] as const) {
    const key =
      kind === "resistance"
        ? "resist"
        : kind === "immunity"
          ? "immune"
          : "vulnerable";
    const entries = Array.isArray(m[key]) ? m[key] : m[key] ? [m[key]] : [];
    for (const entry of entries) {
      const sourceTypes =
        typeof entry === "string"
          ? [entry]
          : Array.isArray(entry?.[key])
            ? entry[key]
            : entry?.[key]
              ? [entry[key]]
              : typeof entry?.name === "string"
                ? [entry.name]
                : [];
      const types = sourceTypes
        .flatMap((value: unknown) =>
          typeof value === "string"
            ? [value]
            : value && typeof value === "object" && "name" in value
              ? [String((value as { name: unknown }).name)]
              : [],
        )
        .filter((value: string) => value.length <= 40);
      const condition =
        typeof entry === "object"
          ? [
              entry.preNote,
              types.length ? entry.special : entry.special || entry[key],
              entry.note,
              entry.postNote,
            ]
              .filter(Boolean)
              .map(formatEntries)
              .join(" ")
              .slice(0, 500)
          : "";
      defenses.push({
        kind,
        types: types.length ? types : ["*"],
        ...(condition ? { condition } : {}),
        source: String(m.source || "").slice(0, 64) || undefined,
      });
    }
  }
  return defenses;
}

export function creature(m: any) {
  const cr = String(m.cr?.cr ?? m.cr ?? "—"),
    dex = Number(m.dex ?? 10),
    armor = m.ac?.[0]?.ac ?? m.ac?.[0],
    ac = Number.isFinite(armor) ? armor : undefined,
    hp = m.hp?.average;
  const mod = (n: number) => (n < 0 ? String(n) : "+" + n);
  const notes = [
    m.name + " · " + m.source + " · CR " + cr,
    m.ac?.[0]?.special && "AC · " + formatEntries(m.ac[0].special),
    m.hp?.special && "HP · " + formatEntries(m.hp.special),
    m.legendaryGroup?.name &&
      "Legendary group · " +
        m.legendaryGroup.name +
        " · " +
        m.legendaryGroup.source,
    m.languages?.length && "Languages · " + formatEntries(m.languages),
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
      m[k] ? k + " " + defenseText(k, m[k]) : "",
    ),
    ...[
      m.trait,
      m.actionHeader,
      m.action,
      m.bonus,
      m.reaction,
      m.legendaryHeader,
      m.legendary,
      m.mythic,
      m.variant,
      ...(m.spellcasting || []).flatMap((a: any) => [
        a.name,
        a.headerEntries,
        a.will,
        a.ritual?.length && "Ritual · " + formatEntries(a.ritual),
        a.chargesItem && "Charges · " + String(a.chargesItem).split("|")[0],
        ...Object.entries(a.charges ?? {}).map(([cost, list]) => {
          const count = cost.replace(/e$/, "");
          return (
            count +
            (count === "1" ? " charge" : " charges") +
            (cost.endsWith("e") ? " each" : "") +
            " · " +
            formatEntries(list)
          );
        }),
        ...[
          "daily",
          "spells",
          "rest",
          "restLong",
          "recharge",
          "legendary",
        ].flatMap((k) =>
          Object.entries(a[k] || {}).map(
            ([level, spells]: any) =>
              (k === "restLong" ? "long rest" : k) +
              " " +
              level +
              " · " +
              formatEntries(spells.spells || spells),
          ),
        ),
        a.footerEntries,
      ]),
    ].map(formatEntries),
  ]
    .filter(Boolean)
    .join("\n")
    .replace(/<\$(?:title_)?(?:short_)?name\$>/g, () => m.name)
    .slice(0, 12000);
  const senses = (m.senses || []).join(", ");
  const sense = (pattern: RegExp) => {
    const n = Number(senses.match(pattern)?.[1]);
    return n > 0 && n <= 300 ? n : undefined;
  };
  const base: Stats = {
    saves: Object.fromEntries(
      abilities.map((ability) => {
        const key = ability.toLowerCase();
        const score = Number(m[key] ?? 10);
        const printed = Number(m.save?.[key]);
        return [
          ability,
          Number.isFinite(printed) ? printed : Math.floor((score - 10) / 2),
        ];
      }),
    ),
    sight: sense(/darkvision\s+(\d+)\s*ft/i),
    blindSight: sense(/blindsight\s+(\d+)\s*ft/i),
    trueSight: sense(/truesight\s+(\d+)\s*ft/i),
    tremor: sense(/tremorsense\s+(\d+)\s*ft/i),
    devilSight: sense(/devil['’]s sight\s+(\d+)\s*ft/i),
    dex,
    con: Number.isInteger(m.con) ? m.con : undefined,
    treasureThemes: Array.isArray(m.treasure)
      ? m.treasure.filter((t: unknown) =>
          ["individual", "any", ...treasureThemes].includes(String(t)),
        )
      : undefined,
    ac,
    hp,
    maxHp: hp,
    notes,
    defenses: damageDefenses(m),
    cr,
    xp: Number.isInteger(m.cr?.xp) ? m.cr.xp : undefined,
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
    kind: String(m.type?.type ?? m.type ?? ""),
    fly:
      typeof m.speed?.fly === "number"
        ? m.speed.fly
        : (m.speed?.fly?.number ?? (m.speed?.fly ? undefined : 0)),
    swim:
      typeof m.speed?.swim === "number"
        ? m.speed.swim
        : (m.speed?.swim?.number ?? (m.speed?.swim ? undefined : 0)),
    environment: (m.environment || []).join(", "),
  };
}
function xpFor(c: string) {
  const xp = [
    10, 200, 450, 700, 1100, 1800, 2300, 2900, 3900, 5000, 5900, 7200, 8400,
    10000, 11500, 13000, 15000, 18000, 20000, 22000, 25000, 33000, 41000, 50000,
    62000, 75000, 90000, 105000, 120000, 135000, 155000,
  ];
  return { "1/8": 25, "1/4": 50, "1/2": 100 }[c] ?? xp[Number(c)] ?? 0;
}
export function difficulty(
  party: number[],
  monsters: (string | Pick<Stats, "cr" | "xp">)[],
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
  const budget = (a: number[]) =>
    party.reduce((sum, n) => sum + (a[n - 1] || 0), 0);
  const total = monsters.reduce(
    (sum, c) =>
      sum + (typeof c === "string" ? xpFor(c) : (c.xp ?? xpFor(c.cr ?? "—"))),
    0,
  );
  if (legacy) {
    const i = [1, 2, 6, 10, 14, Infinity].findIndex(
      (x) => monsters.length <= x,
    );
    const multi = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5][
      i + (party.length < 3 ? 2 : party.length >= 6 ? 0 : 1)
    ];
    const adjusted = total * multi;
    const bands = [
      [
        "Easy",
        budget([
          25, 50, 75, 125, 250, 300, 350, 450, 550, 600, 800, 1000, 1100, 1250,
          1400, 1600, 2000, 2100, 2400, 2800,
        ]),
      ],
      [
        "Medium",
        budget([
          50, 100, 150, 250, 500, 600, 750, 900, 1100, 1200, 1600, 2000, 2200,
          2500, 2800, 3200, 3900, 4200, 4900, 5700,
        ]),
      ],
      [
        "Hard",
        budget([
          75, 150, 225, 375, 750, 900, 1100, 1400, 1600, 1900, 2400, 3000, 3400,
          3800, 4300, 4800, 5900, 6300, 7300, 8500,
        ]),
      ],
      [
        "Deadly",
        budget([
          100, 200, 400, 500, 1100, 1400, 1700, 2100, 2400, 2800, 3600, 4500,
          5100, 5700, 6400, 7200, 8800, 9500, 10900, 12700,
        ]),
      ],
    ] as const;
    if (!bands[0][1]) return "Enter party levels from 1 to 20";
    const rating =
      bands.filter(([, threshold]) => adjusted >= threshold).at(-1)?.[0] ??
      "Below Easy";
    return (
      adjusted +
      " adjusted XP · " +
      rating +
      " · " +
      bands.map(([label, threshold]) => label + " " + threshold).join(" / ")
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

const sections = [
  "miscTags",
  "action",
  "actionHeader",
  "trait",
  "bonus",
  "reaction",
  "legendary",
  "mythic",
  "spellcasting",
  "variant",
  "legendaryHeader",
  "sense",
  "senses",
  "languages",
  "resist",
  "immune",
  "conditionImmune",
  "vulnerable",
  "environment",
  "ac",
];
function modifySpells(record: any, op: any) {
  if (
    !Array.isArray(record.spellcasting) ||
    record.spellcasting.length !== 1 ||
    Object.keys(op).some(
      (k) => !["mode", "will", "daily", "spells"].includes(k),
    )
  )
    return false;
  // Copy inherited lists before editing so sibling variants retain their own spells.
  const casting = structuredClone(record.spellcasting[0]);
  const edit = (rows: any[], changes: any[]) => {
    if (!Array.isArray(rows) || !Array.isArray(changes)) return false;
    for (const item of changes) {
      if (op.mode === "addSpells") {
        if (typeof item !== "string") return false;
        if (!rows.includes(item)) rows.push(item);
      } else {
        const original = op.mode === "removeSpells" ? item : item.replace;
        const index = rows.indexOf(original);
        if (typeof original !== "string" || index === -1) return false;
        if (op.mode === "removeSpells") rows.splice(index, 1);
        else {
          const values = Array.isArray(item.with) ? item.with : [item.with];
          if (
            !values.length ||
            values.some((v: unknown) => typeof v !== "string")
          )
            return false;
          rows.splice(index, 1, ...values);
        }
      }
    }
    return true;
  };
  if (op.will && !edit((casting.will ??= []), op.will)) return false;
  for (const [key, changes] of Object.entries(op.daily ?? {})) {
    if (!/^\d+e?$/.test(key)) return false;
    casting.daily ??= {};
    if (!edit((casting.daily[key] ??= []), changes as any[])) return false;
  }
  for (const [level, changes] of Object.entries<any>(op.spells ?? {})) {
    if (!/^[0-9]$/.test(level)) return false;
    const group = casting.spells?.[level];
    if (!group) return false;
    const add = op.mode === "addSpells";
    if (add && Object.keys(changes).some((k) => k !== "spells")) return false;
    if (!edit(group.spells, add ? changes.spells : changes)) return false;
  }
  record.spellcasting = [casting];
  return true;
}
function modify(record: any, changes: Record<string, any>) {
  // Allow data operations only. Never compile expressions from imported files.
  const list = (v: any) => (Array.isArray(v) ? v : [v]);
  if (!Object.keys(changes).length) return;
  let budget = 500000;
  for (const [key, operations] of Object.entries(changes)) {
    for (const op of list(operations)) {
      if (key === "_" && op.mode === "setProp" && sections.includes(op.prop)) {
        record[op.prop] = op.value;
        continue;
      }
      if (
        key === "_" &&
        ["addSpells", "removeSpells", "replaceSpells"].includes(op.mode)
      ) {
        if (!modifySpells(record, op)) return;
        continue;
      }
      if (key === "_" && op.mode === "addSkills") {
        const skills = { ...record.skill };
        for (const [name, rank] of Object.entries(op.skills)) {
          const ability = (
            {
              intimidation: "cha",
              perception: "wis",
              stealth: "dex",
              athletics: "str",
              arcana: "int",
              survival: "wis",
              acrobatics: "dex",
              "sleight of hand": "dex",
              history: "int",
              investigation: "int",
              nature: "int",
              religion: "int",
              "animal handling": "wis",
              insight: "wis",
              medicine: "wis",
              deception: "cha",
              performance: "cha",
              persuasion: "cha",
            } as Record<string, string>
          )[name];
          const rating = String(record.cr?.cr ?? record.cr);
          if (
            !ability ||
            !Number.isFinite(record[ability]) ||
            !/^([0-9]+|1\/[248])$/.test(rating) ||
            !(rank === 1 || rank === 2)
          )
            return;
          const prof =
            2 + Math.floor((Math.max(1, Number(rating) || 1) - 1) / 4);
          const bonus = Math.floor((record[ability] - 10) / 2) + prof * rank;
          if (skills[name] == null || Number(skills[name]) < bonus)
            skills[name] = (bonus >= 0 ? "+" : "") + bonus;
        }
        record.skill = skills;
        continue;
      }
      if (key === "_" && op.mode === "addSenses") {
        const rows = [...(record.senses || [])];
        for (const sense of list(op.senses)) {
          if (!/^[a-z ]+$/.test(sense.type) || !Number.isFinite(sense.range))
            return;
          const i = rows.findIndex((s) => s.startsWith(sense.type + " "));
          if (
            i >= 0 &&
            parseInt(rows[i].slice(sense.type.length)) >= sense.range
          )
            continue;
          rows[i < 0 ? rows.length : i] =
            sense.type + " " + sense.range + " ft.";
        }
        record.senses = rows;
        continue;
      }
      if (key === "_" && op.mode === "maxSize" && op.max === "L") {
        if (!Array.isArray(record.size)) return;
        record.size = [
          ...new Set(
            record.size.map((s: string) => (["H", "G"].includes(s) ? "L" : s)),
          ),
        ];
        continue;
      }
      if (
        key === "_" &&
        op.mode === "scalarMultXp" &&
        op.scalar === 0.5 &&
        op.floor === true
      ) {
        const cr = String(record.cr?.cr ?? record.cr);
        const xp = record.cr?.xp ?? xpFor(cr);
        if (!Number.isFinite(xp) || xp <= 0) return;
        record.cr = { cr, xp: Math.floor(xp / 2) };
        continue;
      }
      if (
        key === "hp" &&
        op.mode === "scalarMultProp" &&
        op.prop === "average" &&
        op.scalar === 0.5 &&
        op.floor === true
      ) {
        if (!Number.isFinite(record.hp?.average)) return;
        record.hp = {
          ...record.hp,
          average: Math.floor(record.hp.average / 2),
        };
        continue;
      }
      if (
        key === "hp" &&
        op.mode === "prefixSuffixStringProp" &&
        op.prop === "formula"
      ) {
        if (record.hp?.formula)
          record.hp = {
            ...record.hp,
            formula:
              String(op.prefix ?? "") +
              record.hp.formula +
              String(op.suffix ?? ""),
          };
        continue;
      }
      if (
        (key === "save" || key === "skill") &&
        op.mode === "scalarAddProp" &&
        op.prop === "*" &&
        op.scalar === -2
      ) {
        if (!record[key]) continue;
        const bonuses = { ...record[key] };
        for (const [name, n] of Object.entries(bonuses)) {
          if (!/^[+-]?\d+$/.test(String(n))) return;
          const v = Number(n) - 2;
          bonuses[name] = (v >= 0 ? "+" : "") + v;
        }
        record[key] = bonuses;
        continue;
      }
      if (
        sections.includes(key) &&
        ["scalarAddHit", "scalarAddDc"].includes(op.mode) &&
        op.scalar === -2
      ) {
        const tag = op.mode === "scalarAddHit" ? "hit" : "dc";
        const adjust = (value: any): any => {
          if (typeof value === "string")
            return value.replace(
              /\{@(hit|dc) ([+-]?\d+)(?=[}|])/g,
              (match, kind, n) =>
                kind === tag ? "{@" + kind + " " + (Number(n) - 2) : match,
            );
          if (Array.isArray(value)) return value.map(adjust);
          if (value && typeof value === "object")
            return Object.fromEntries(
              Object.entries(value).map(([k, v]) => [k, adjust(v)]),
            );
          return value;
        };
        if (record[key]) record[key] = adjust(record[key]);
        continue;
      }
      if (key !== "*" && !sections.includes(key)) return;
      if (op.mode === "replaceTxt") {
        const word =
          typeof op.replace === "string" &&
          op.replace.startsWith("(^| )") &&
          typeof op.with === "string" &&
          op.with.startsWith("$1");
        const boundary =
          typeof op.replace === "string" && op.replace.startsWith("\\b");
        const end = boundary && op.replace.endsWith("\\b");
        const search = boundary
          ? op.replace.slice(2, end ? -2 : undefined)
          : word
            ? op.replace.slice(5)
            : op.replace;
        // Match only the fixed patterns used by the shadow dragon template.
        // Never run an arbitrary pattern or replacement expression from a book.
        const breath =
          key === "action" &&
          op.replace ===
            "^(The dragon exhales .* damage on a failed save, or half as much damage on a successful one\\.$)" &&
          typeof op.with === "string" &&
          op.with.startsWith("$1");
        const element =
          key === "action" &&
          [
            "(Acid|Cold|Fire|Lightning|Poison) Breath",
            "(acid|cold|fire|lightning|poison)",
            "(Acid|Cold|Fire|Lightning|Poison)",
          ].includes(op.replace);
        const namesOnly =
          Array.isArray(op.props) &&
          op.props.length === 1 &&
          op.props[0] === "name";
        const replacement = word || breath ? op.with.slice(2) : op.with;
        if (
          typeof op.replace !== "string" ||
          !search ||
          typeof op.with !== "string" ||
          !["i", "g", "gi", "ig", ""].includes(op.flags || "") ||
          (!element && !breath && /[.*+?^$(){}|[\]\\]/.test(search)) ||
          (op.props && !namesOnly) ||
          replacement.includes("$")
        )
          return;
        const find = breath
          ? /^(The dragon exhales .* damage on a failed save, or half as much damage on a successful one\.$)/
          : element
            ? op.replace.endsWith(" Breath")
              ? /(Acid|Cold|Fire|Lightning|Poison) Breath/g
              : op.replace.startsWith("(acid")
                ? /(acid|cold|fire|lightning|poison)/g
                : /(Acid|Cold|Fire|Lightning|Poison)/g
            : new RegExp(
                boundary
                  ? "\\b" + search + (end ? "\\b" : "")
                  : word
                    ? "(^| )" + search
                    : search,
                op.flags?.includes("i") ? "gi" : "g",
              );
        function text(v: any): any {
          if (typeof v === "string") {
            budget -= v.length;
            if (budget < 0) throw Error("Variant too large");
            return v.replace(find, (_, prefix) => {
              budget -= op.with.length;
              if (budget < 0) throw Error("Variant too large");
              return word || breath ? prefix + replacement : replacement;
            });
          }
          if (Array.isArray(v)) return v.map(text);
          if (v && typeof v === "object")
            return Object.fromEntries(
              Object.entries(v).map(([field, x]) => [
                field,
                (
                  namesOnly
                    ? field === "name"
                    : (element && field === "name") ||
                      [
                        "entries",
                        "entry",
                        "items",
                        "headerEntries",
                        "footerEntries",
                      ].includes(field)
                )
                  ? text(x)
                  : x,
              ]),
            );
          return v;
        }
        for (const field of key === "*" ? sections : [key])
          if (record[field]) record[field] = text(record[field]);
        continue;
      }
      if (key === "*") return;
      if (op === "remove") {
        delete record[key];
        continue;
      }
      const rows = [...(record[key] || [])];
      const index = (name: string) =>
        rows.findIndex((row) => (row?.name ?? row) === name);
      if (op.mode === "removeArr") {
        if (!op.names && !op.items) return;
        for (const name of list(op.names ?? op.items)) {
          const at = index(name);
          if (at < 0 && !op.force) return;
          if (at >= 0) rows.splice(at, 1);
        }
      } else {
        if (!op.items) return;
        const items = list(op.items);
        switch (op.mode) {
          case "appendIfNotExistsArr":
            for (const item of items)
              if (!rows.some((r) => JSON.stringify(r) === JSON.stringify(item)))
                rows.push(item);
            break;
          case "appendArr":
            rows.push(...items);
            break;
          case "prependArr":
            rows.unshift(...items);
            break;
          case "insertArr":
            if (
              !Number.isInteger(op.index) ||
              op.index < 0 ||
              op.index > rows.length
            )
              return;
            rows.splice(op.index, 0, ...items);
            break;
          case "replaceArr": {
            const at = index(op.replace);
            if (typeof op.replace !== "string" || at < 0) return;
            rows.splice(at, 1, ...items);
            break;
          }
          default:
            return;
        }
      }
      record[key] = rows;
    }
  }
  return record;
}

// Do not silently use the base
// creature for a variant that needs unsupported instructions.
export function matchesEdition(source: string, legacy = false) {
  return !(legacy ? ["XMM", "XPHB", "XDMG"] : ["MM", "PHB", "DMG"]).includes(
    source,
  );
}
export function catalog(
  monsters: any[],
  templates: any[] = [],
  skipped: string[] = [],
) {
  const rules = new Map(templates.map((t) => [t.source + "/" + t.name, t]));
  function templateRule(ref: any) {
    const t = rules.get(ref.source + "/" + ref.name);
    if (!t?._copy) return t?.apply;
    const c = t._copy,
      base = rules.get(c.source + "/" + c.name)?.apply,
      op = c._mod?._;
    if (
      base &&
      Object.keys(c._mod || {}).length === 1 &&
      op?.mode === "setProp" &&
      op.prop === "apply._root.type"
    )
      return { ...base, _root: { ...base._root, type: op.value } };
  }
  const byName = new Map(monsters.map((m) => [m?.source + "/" + m?.name, m]));
  function resolve(m: any, depth = 0): any {
    if (!m) throw Error("Invalid record");
    if (depth > 8) throw Error("Circular or deeply nested copy");
    const c = m._copy;
    if (!c) return m;

    const key = c.source + "/" + c.name;
    const parentRecord =
      byName.get(key) ??
      monsters.find(
        (row) =>
          row?.source === c.source &&
          typeof row.name === "string" &&
          row.name.toLowerCase() === String(c.name).toLowerCase(),
      );
    if (!parentRecord) throw Error("Missing base " + key);
    const parent = resolve(parentRecord, depth + 1);
    const record = { ...parent, ...m, _copy: undefined };
    if (c._mod && !modify(record, c._mod))
      throw Error("Unsupported changes to " + Object.keys(c._mod).join(", "));
    for (const ref of c._templates || []) {
      const rule = templateRule(ref);
      if (
        !rule ||
        Object.keys(rule).some((k) => !["_root", "_mod"].includes(k))
      )
        throw Error(
          "Missing or unsupported template " + ref.source + "/" + ref.name,
        );
      for (const [field, value] of Object.entries(rule._root || {})) {
        if (!["type", "size", "speed", "int", "legendaryGroup"].includes(field))
          throw Error("Unsupported template field " + field);
        if (!Object.hasOwn(m, field)) record[field] = value;
      }
      if (rule._mod && !modify(record, rule._mod))
        throw Error("Unsupported template changes in " + ref.name);
    }
    return record;
  }
  const rows: ReturnType<typeof creature>[] = [];
  for (const raw of monsters) {
    try {
      const m = resolve(raw);
      if (!m?.name) throw Error("Missing name");
      if (!Number.isFinite(m.dex)) throw Error("Missing or invalid Dexterity");
      rows.push(creature(m));
    } catch (error) {
      skipped.push(
        String(raw?.name || "Unnamed") +
          " · " +
          String(raw?.source || "unknown source") +
          " · " +
          (error instanceof Error && !(error instanceof TypeError)
            ? error.message
            : "Invalid record format"),
      );
    }
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

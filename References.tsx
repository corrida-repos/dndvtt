import React, { useState } from "react";
import { book } from "./Library";
import { formatEntries } from "./bestiary";
import { formulas } from "./Aim";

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
function render(value: any, depth = 0): string {
  if (depth > 10 || value == null) return "";
  if (Array.isArray(value))
    return value
      .map((v) => render(v, depth + 1))
      .filter(Boolean)
      .join(" · ");
  if (typeof value !== "object")
    return formatEntries(String(value)).replace(/\{@[^}]+\}/g, "");
  return [
    typeof value.name === "string" ? value.name : "",
    ...Object.keys(fields).flatMap((k) => {
      if (value[k] == null) return [];
      const line = render(value[k], depth + 1);
      return line ? [fields[k] ? fields[k] + " " + line : line] : [];
    }),
  ]
    .filter(Boolean)
    .join("\n");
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
        const text = render(rest);
        return [
          {
            name: String(name),
            source: String(source),
            title:
              name +
              " · " +
              source +
              " · " +
              kind +
              (typeof page === "number" ? " p. " + page : ""),
            text,
            dice: formulas(text).filter((f) => f.length <= 100),
          },
        ];
      }),
    )
    .sort((a, b) => a.title.localeCompare(b.title));
}

export function References({
  path,
  roll,
}: {
  path: string;
  roll: (name: string, formula: string) => void;
}) {
  const [rows, setRows] = useState<ReturnType<typeof references>>([]),
    [status, message] = useState(""),
    [query, search] = useState(""),
    [source, filter] = useState(""),
    [selection, select] = useState("");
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
  const visible = rows.filter(
    (r) =>
      (!source || r.source === source) &&
      r.title.toLowerCase().includes(query.toLowerCase()),
  );
  const chosen = visible.find((r) => r.title === selection);
  return (
    <details className="toolReference">
      <summary>5etools reference</summary>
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
            {[...new Set(rows.map((r) => r.source))].sort().map((b) => (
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
              <div className="cluster">
                {chosen.dice.map((f) => (
                  <button key={f} onClick={() => roll(chosen.name, f)}>
                    Roll {f}
                  </button>
                ))}
              </div>
              <div className="referenceText">
                {chosen.text || "Refer to the source book for details."}
              </div>
              <small>
                Check the source for tables and exceptions. Rolls are private.
                Request status changes below.
              </small>
            </>
          )}
        </>
      )}
    </details>
  );
}

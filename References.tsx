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
    const headers = row(value.colLabels);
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

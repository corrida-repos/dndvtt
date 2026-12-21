import React, { useState } from "react";
import { formatEntries } from "./bestiary";
import type { Token } from "./shared";
import { action, type Aim } from "./Aim";
import { storeBook, sourceRoot } from "./source-library";
export const root = sourceRoot;
export async function book(path: string) {
  const decoded = path.split("/").map(decodeURIComponent).join("/");
  const host = await fetch(
    "/api/compendium/book?path=" + encodeURIComponent(decoded),
  );
  if (host.ok) return host.json();
  const isDm = host.status === 404;
  const url = root + path,
    cache = await window.caches
      ?.open("waystone-books-v1")
      .catch(() => undefined);
  const cached = await cache?.match(url);
  if (cached) {
    const data = await cached.json();
    if (isDm) await storeBook(decoded, data).catch(() => {});
    return data;
  }
  const r = await fetch(url, {
    credentials: "omit",
    signal: AbortSignal.timeout(22000),
  });
  if (!r.ok) throw Error("Source unavailable. Check your connection.");
  await cache?.put(url, r.clone()).catch(() => {});
  const data = await r.json();
  if (isDm) await storeBook(decoded, data).catch(() => {});
  return data;
}
export function spellAim(t: Token, s: any, slot: number) {
  const range = s.range?.distance,
    measure =
      range?.type === "feet" ? range.amount : range?.type === "touch" ? 5 : 0;
  const shape = (
    {
      cone: "Cone",
      line: "Line",
      cube: "Cube",
      radius: "Emanation",
      sphere: "Emanation",
      cylinder: "Cylinder",
      emanation: "Emanation",
    } as Record<string, string>
  )[s.range?.type];
  const desc = formatEntries(s.entries);
  const a = action(t.id, t, s.name + " " + desc, shape);
  a.name = s.name;
  if (shape && measure) a.size = measure;
  a.range = shape ? 0 : measure;
  if (a.shape === "Range" && measure) a.size = measure;
  const step = JSON.stringify(s.entriesHigherLevel || []).match(
    /\{@scale(?:damage|dice) (\d+)d(\d+)\|[^|]+\|(\d+)d(\d+)\}/i,
  );
  if (step && step[2] === step[4]) {
    const base = step[1] + "d" + step[2];
    a.formulas = a.formulas.map((f) =>
      f.replace(base, +step[1] + (slot - s.level) * +step[3] + "d" + step[2]),
    );
  }
  return a;
}
function Spell({
  s,
  t,
  preview,
}: {
  s: any;
  t: Token;
  preview: (a: Aim) => void;
}) {
  const [slot, L] = useState<number>(s.level);
  const a = spellAim(t, s, slot);
  return (
    <details className="actionRow">
      <summary>
        {s.level || "Cantrip"} · {s.name}{" "}
        {s.duration?.some((d: any) => d.concentration) ? "◈" : ""}
        {s.meta?.ritual ? " Ritual" : ""}
      </summary>
      <p>
        {s.source} · {s.time?.[0]?.number} {s.time?.[0]?.unit} ·{" "}
        {s.range?.distance?.amount} {s.range?.distance?.type} ·{" "}
        {Object.keys(s.components || {})
          .join(" ")
          .toUpperCase()}
      </p>
      {s.components?.m && (
        <p>{s.components.m.text || String(s.components.m)}</p>
      )}
      {s.level > 0 && (
        <label>
          Slot level
          <select value={slot} onChange={(e) => L(Number(e.target.value))}>
            {Array.from({ length: 10 - s.level }, (_, i) => (
              <option key={i}>{s.level + i}</option>
            ))}
          </select>
        </label>
      )}
      <button onClick={() => preview(a)}>
        Aim · {a.shape} {a.formulas.join(", ")}
      </button>
      <p>{formatEntries(s.entries)}</p>
      <p>{formatEntries(s.entriesHigherLevel)}</p>
    </details>
  );
}
export function Spellbook({
  sheet,
  t,
  preview,
  legacy,
}: {
  t: Token;
  preview: (a: Aim) => void;
  legacy?: boolean;
  sheet?: import("./shared").Character;
}) {
  const [matched, match] = useState(false);
  const known = sheet?.sections?.Spells || [];
  const spells = known.map(
    (row) => " " + row.toLowerCase().replace(/[^a-z0-9]+/g, " ") + " ",
  );
  const onSheet = (name: string) =>
    spells.some((row) =>
      row.includes(" " + name.toLowerCase().replace(/[^a-z0-9]+/g, " ") + " "),
    );
  const [rows, R] = useState<any[]>([]),
    [query, Q] = useState(""),
    [level, L] = useState(""),
    [time, T] = useState(""),
    [status, S] = useState("");
  async function load() {
    S("Loading…");
    try {
      const index = await book("spells/index.json");
      const files = Object.entries(index).filter(
        ([id]) => id !== (legacy ? "XPHB" : "PHB"),
      );
      let missing = 0;
      const data: any[] = [];
      for (let i = 0; i < files.length; i += 4)
        await Promise.all(
          files.slice(i, i + 4).map(async ([, path]) => {
            try {
              const source = await book(
                "spells/" + encodeURIComponent(String(path)),
              );
              data.push(...source.spell.filter((s: any) => s.name && !s._copy));
            } catch {
              missing++;
            }
          }),
        );
      R(data.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)));
      S(data.length + " spells · " + missing + " sources unavailable");
    } catch (e: any) {
      S(e.message);
    }
  }
  return (
    <details>
      <summary>Spell reference</summary>
      <button disabled={status === "Loading…"} onClick={load}>
        Load spell books
      </button>
      <small>{status}</small>
      {sheet && (
        <>
          <p>
            Beyond slots ·{" "}
            {sheet.sections?.Slots?.join(" · ") || "No slot rows captured"}
          </p>
          <label>
            <input
              type="checkbox"
              checked={matched}
              onChange={(e) => match(e.target.checked)}
            />{" "}
            Match names in {known.length} synced spell rows
          </label>
          <small>
            Text matches only. Verify preparations and remaining slots on the
            sheet.
          </small>
        </>
      )}
      <input
        placeholder="Find spell"
        value={query}
        onChange={(e) => Q(e.target.value)}
      />
      <div className="cluster">
        <select
          aria-label="Spell level"
          value={level}
          onChange={(e) => L(e.target.value)}
        >
          <option value="">All levels</option>
          {Array.from({ length: 10 }, (_, i) => (
            <option key={i}>{i}</option>
          ))}
        </select>
        <select
          aria-label="Casting time"
          value={time}
          onChange={(e) => T(e.target.value)}
        >
          <option value="">All times</option>
          {["action", "bonus", "reaction", "minute", "hour"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      {rows
        .filter(
          (s) =>
            (!matched || !sheet || onSheet(s.name)) &&
            s.name.toLowerCase().includes(query.toLowerCase()) &&
            (!time || s.time?.some((x: any) => x.unit === time)) &&
            (!level || s.level === Number(level)),
        )
        .slice(0, 60)
        .map((s) => (
          <Spell key={s.source + s.name} s={s} t={t} preview={preview} />
        ))}
    </details>
  );
}

import React, { useState } from "react";
import { book } from "./Library";
import { creature, difficulty, catalog } from "./bestiary";
import type { View } from "./shared";
import type { Template } from "./combat";
import { api } from "./api";
const root = "bestiary/";
let indexed: ReturnType<typeof catalog> = [];
export function Creatures({
  v,
  send,
  room,
  place,
}: {
  v: View;
  send: (type: string, data: any) => void;
  room: string;
  place: (key: string, count: number, hidden: boolean) => void;
}) {
  const [books, B] = useState<Record<string, string>>({}),
    [items, I] = useState(indexed),
    [filter, F] = useState<Record<string, string>>({}),
    [caster, C] = useState(false),
    [preview, prepare] = useState<{ name: string; x: number; y: number }[]>([]),
    [collectionSearch, search] = useState(""),
    [query, Q] = useState(""),
    [msg, M] = useState(""),
    [count, N] = useState(1),
    [hide, H] = useState(true),
    [art, A] = useState<File>(),
    [unit, U] = useState<Template>({ name: "", size: 1, base: {} }),
    [levels, L] = useState(
      v.characters?.map((c) => c.level || 1).join(",") || "1,1,1,1",
    );
  const load = (data: any) => {
    const rows = catalog(data.monster, data.monsterTemplate);
    I(rows);
    F({});
    M(
      rows.length +
        " loaded · " +
        (data.monster.length - rows.length) +
        " unsupported variants skipped",
    );
  };
  async function indexAll() {
    const files = Object.values(await book(root + "index.json")) as string[];
    let skipped = 0;
    const all: any[] = [];
    for (let i = 0; i < files.length; i += 4) {
      M("Indexing " + (i + 1) + " of " + files.length);
      await Promise.all(
        files.slice(i, i + 4).map(async (file) => {
          try {
            all.push(...(await book(root + encodeURIComponent(file))).monster);
          } catch {
            skipped++;
          }
        }),
      );
    }
    const templates = await book(root + "template.json").catch(() => {
      skipped++;
      return {};
    });
    indexed = catalog(all, templates.monsterTemplate);
    F({});
    I(indexed);
    M(
      indexed.length +
        " creatures · " +
        skipped +
        " sources unavailable · " +
        (all.length - indexed.length) +
        " unsupported records skipped",
    );
  }
  const filters = React.useMemo(
    () => ({
      kind: [...new Set(items.map((i) => i.kind))].sort(),
      source: [...new Set(items.map((i) => i.source))].sort(),
      cr: [...new Set(items.map((i) => String(i.base.cr)))].sort(),
      environment: [...new Set(items.flatMap((i) => i.environment.split(", ")))]
        .filter(Boolean)
        .sort(),
    }),
    [items],
  );
  const placed = v.scene.tokens.flatMap((t) => {
    const ref = v.collection?.find((u) => u.asset === t.asset);
    return ref ? [{ name: ref.name, x: t.x, y: t.y }] : [];
  });
  function download(rows: typeof placed) {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "Waystone encounter.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  async function run(fn: () => Promise<void>) {
    M("Loading…");
    try {
      await fn();
    } catch (e: any) {
      M(e.message);
    }
  }
  async function save() {
    if (!unit.name.trim()) throw Error("Enter a name");
    const form = new FormData();
    let file: Blob | undefined = art;
    if (
      !file &&
      unit.source !== "Hazard" &&
      unit.source &&
      /^[\w-]+$/.test(unit.source)
    ) {
      const url =
        "https://raw.githubusercontent.com/5etools-mirror-3/5etools-img/main/bestiary/tokens/" +
        unit.source +
        "/" +
        encodeURIComponent(unit.name) +
        ".webp";
      try {
        const res = await fetch(url, {
          credentials: "omit",
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok && res.headers.get("content-type")?.startsWith("image/"))
          file = await res.blob();
      } catch {}
    }
    if (!file) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 256;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#643648";
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = "#ffe6aa";
      ctx.font = "bold 130px serif";
      ctx.textAlign = "center";
      ctx.fillText(unit.name[0], 128, 173);
      file = await (await fetch(canvas.toDataURL())).blob();
    }
    form.append("file", file, unit.name + ".webp");
    const asset = await api("upload/" + room + "/token", form);
    send("saveUnit", { unit: { ...unit, asset: asset.id } });
    M("Saved to this room.");
  }
  const monsters = v.tracker.entries
    .filter((e) => !e.excluded && !e.stats?.party && e.stats?.cr)
    .map((e) => e.stats!.cr!);
  return (
    <section className="combat">
      <h3>Collection</h3>
      <div className="cluster">
        <label>
          Quantity
          <input
            type="number"
            min={1}
            max={30}
            value={count}
            onChange={(e) => N(+e.target.value)}
          />
        </label>
        <button onClick={() => H(!hide)}>{hide ? "Hidden" : "Visible"}</button>
      </div>
      {!!v.collection?.length && (
        <input
          placeholder="Search collection"
          value={collectionSearch}
          onChange={(e) => search(e.target.value)}
        />
      )}
      {v.collection
        ?.filter((u) =>
          [u.name, u.source, u.base.cr]
            .join(" ")
            .toLowerCase()
            .includes(collectionSearch.toLowerCase()),
        )
        .map((u) => (
          <div key={u.asset} className="cluster">
            <button onClick={() => place(u.asset!, count, hide)}>
              Place {u.name}
            </button>
            <button
              onClick={() => {
                U(u);
                A(undefined);
              }}
            >
              Edit copy
            </button>
            <button
              aria-label={"Forget " + u.name}
              onClick={() => send("forget", { asset: u.asset })}
            >
              ×
            </button>
          </div>
        ))}
      <details>
        <summary>Prepared encounter · JSON</summary>
        <button disabled={!placed.length} onClick={() => download(placed)}>
          Export placed creatures ({placed.length})
        </button>
        {!!preview.length && (
          <>
            <svg
              viewBox={`0 0 ${v.scene.w / v.scene.grid.size} ${v.scene.h / v.scene.grid.size}`}
              style={{ background: "#213441", width: "100%", maxHeight: 190 }}
            >
              {preview.map((p, i) => (
                <circle
                  cx={p.x + 0.5}
                  cy={p.y + 0.5}
                  r=".45"
                  fill={
                    v.collection?.some((c) => c.name === p.name)
                      ? "#7edcb4"
                      : "#f88"
                  }
                  key={i}
                />
              ))}
            </svg>
            <p>{preview.map((p) => p.name).join(", ")}</p>
            <p>
              {difficulty(
                levels.split(",").map(Number),
                preview.map(
                  (p) =>
                    v.collection?.find((c) => c.name === p.name)?.base.cr ||
                    "—",
                ),
                v.legacy,
              )}
            </p>
            <button
              disabled={preview.some(
                (p) => !v.collection?.some((c) => c.name === p.name),
              )}
              onClick={() => {
                send("prepare", { rows: preview });
                prepare([]);
              }}
            >
              Place hidden group
            </button>
          </>
        )}
        <p>
          Import an array of saved unit names with grid positions. All arrive
          hidden. Example
        </p>
        <code>{'[{"name":"Wolf","x":2,"y":3}]'}</code>
        <input
          type="file"
          accept=".json"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f)
              run(async () => {
                const rows = JSON.parse(await f.text());
                if (
                  !Array.isArray(rows) ||
                  !rows.length ||
                  rows.length > 100 ||
                  rows.some(
                    (p) =>
                      typeof p?.name !== "string" ||
                      !Number.isFinite(p.x) ||
                      !Number.isFinite(p.y),
                  )
                )
                  throw Error("Invalid encounter");
                prepare(rows);
                M("");
              });
          }}
        />
      </details>
      <h3>5etools bestiary</h3>
      <button
        disabled={msg.startsWith("Indexing")}
        onClick={() => run(indexAll)}
      >
        Index all books
      </button>
      <small>{msg}</small>
      <button
        onClick={() =>
          run(async () => {
            B(await book(root + "index.json"));
            M("");
          })
        }
      >
        Browse source books
      </button>
      {!!Object.keys(books).length && (
        <select
          aria-label="Source"
          defaultValue=""
          onChange={(e) =>
            run(async () =>
              load(await book(root + encodeURIComponent(e.target.value))),
            )
          }
        >
          <option value="" disabled>
            Choose a source
          </option>
          {Object.entries(books)
            .sort()
            .map(([k, f]) => (
              <option key={k} value={f}>
                {k}
              </option>
            ))}
        </select>
      )}
      <label>
        Or load bestiary JSON
        <input
          type="file"
          accept=".json"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) run(async () => load(JSON.parse(await f.text())));
          }}
        />
      </label>
      {!!items.length && (
        <>
          <input
            aria-label="Filter creatures"
            placeholder="Name, type, CR, habitat, size"
            value={query}
            onChange={(e) => Q(e.target.value)}
          />
          <div className="cluster">
            {Object.entries(filters).map(([k, arr]) => (
              <select
                key={k}
                aria-label={k}
                value={filter[k] || ""}
                onChange={(e) => F({ ...filter, [k]: e.target.value })}
              >
                <option value="">All {k}</option>
                {arr.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            ))}
            <button className={caster ? "on" : ""} onClick={() => C(!caster)}>
              Spellcasters
            </button>
          </div>
          <div className="order" style={{ maxHeight: 180, overflow: "auto" }}>
            {items
              .filter(
                (i) =>
                  (!caster || i.caster) &&
                  (!filter.kind || filter.kind === i.kind) &&
                  (!filter.source || filter.source === i.source) &&
                  (!filter.environment ||
                    i.environment.split(", ").includes(filter.environment)) &&
                  (!filter.cr || i.base.cr === filter.cr),
              )
              .filter((i) =>
                query
                  .toLowerCase()
                  .split(" ")
                  .every((q) =>
                    [
                      i.name,
                      i.kind,
                      i.environment,
                      "CR" + i.base.cr,
                      i.source,
                      "size" + i.size,
                    ]
                      .join(" ")
                      .toLowerCase()
                      .includes(q),
                  ),
              )
              .slice(0, 120)
              .map((i, j) => (
                <button
                  key={j}
                  onClick={() => {
                    U(i);
                    A(undefined);
                  }}
                >
                  <b>{i.base.cr}</b>
                  {i.name}
                  <small>{i.kind}</small>
                </button>
              ))}
          </div>
        </>
      )}
      <h3>Unit editor</h3>
      <div className="cluster">
        <button onClick={() => U({ name: "", size: 1, base: {} })}>
          Homebrew
        </button>
        <button
          onClick={() => {
            U({
              name: "Pit trap",
              source: "Hazard",
              size: 2,
              base: {
                notes:
                  "Check the trigger manually. Dexterity save [1d20] · Fall [1d6]",
              },
            });
            H(true);
          }}
        >
          Trap
        </button>
        <button
          onClick={() => {
            U({
              name: "Burning ground",
              source: "Hazard",
              size: 2,
              base: { notes: "Fire [2d6] · 10 ft cube" },
            });
            H(true);
          }}
        >
          Hazard
        </button>
      </div>
      <input
        aria-label="Unit name"
        value={unit.name}
        placeholder="New creature"
        onChange={(e) => U({ ...unit, name: e.target.value })}
      />
      <div className="statgrid">
        {(["hp", "ac", "dex", "bonus", "speed", "cr"] as const).map((k) => (
          <label key={k}>
            {k.toUpperCase()}
            <input
              type={k === "cr" ? "text" : "number"}
              value={unit.base[k] ?? ""}
              onChange={(e) => {
                const val = e.target.value;
                U({
                  ...unit,
                  base: {
                    ...unit.base,
                    [k]: val === "" ? undefined : k === "cr" ? val : +val,
                    ...(k === "hp" ? { maxHp: +val } : {}),
                  },
                });
              }}
            />
          </label>
        ))}
      </div>
      <label>
        Size in squares
        <select
          value={unit.size}
          onChange={(e) => U({ ...unit, size: +e.target.value })}
        >
          {[0.5, 1, 2, 3, 4].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <textarea
        rows={5}
        value={unit.base.notes || ""}
        placeholder="Bite [1d20+4] damage [2d6+2]"
        onChange={(e) =>
          U({ ...unit, base: { ...unit.base, notes: e.target.value } })
        }
      />
      <label>
        Custom portrait
        <input
          type="file"
          accept="image/*"
          onChange={(e) => A(e.target.files?.[0])}
        />
      </label>
      <button className="primary" onClick={() => run(save)}>
        Save creature
      </button>
      <output>{msg}</output>
      <label>
        Party levels
        <input value={levels} onChange={(e) => L(e.target.value)} />
      </label>
      <p>
        {monsters.length} creatures with CR ·{" "}
        {difficulty(levels.split(",").map(Number), monsters, v.legacy)}
      </p>
    </section>
  );
}

import React, { useState } from "react";
import { creature, difficulty } from "./bestiary";
import type { View } from "./shared";
import type { Template } from "./combat";
import { api } from "./api";
const root =
  "https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data/bestiary/";
async function json(url: string) {
  const r = await fetch(url, {
    credentials: "omit",
    signal: AbortSignal.timeout(18000),
  });
  if (!r.ok) throw Error("Could not load book. Try a local JSON file.");
  return r.json();
}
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
    [items, I] = useState<ReturnType<typeof creature>[]>([]),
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
    I(
      data.monster
        .filter((m: any) => !m._copy && m.name && m.dex)
        .map(creature),
    );
    M("Loaded direct stat blocks. Derived variants omitted.");
  };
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
      {v.collection?.map((u) => (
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
                send("prepare", { rows: JSON.parse(await f.text()) });
                M("");
              });
          }}
        />
      </details>
      <h3>5etools bestiary</h3>
      <button
        onClick={() =>
          run(async () => {
            B(await json(root + "index.json"));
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
              load(await json(root + encodeURIComponent(e.target.value))),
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
          <div className="order" style={{ maxHeight: 180, overflow: "auto" }}>
            {items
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

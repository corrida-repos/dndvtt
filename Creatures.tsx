import { NamePicker, type NameTarget } from "./NamePicker";
import { PortraitCrop } from "./PortraitCrop";
import React, { useState } from "react";
import { book } from "./Library";
import { creature, difficulty, catalog, matchesEdition } from "./bestiary";
import {
  encounterConflicts,
  nearbySpace,
  onMap,
  mapBounds,
  fitOffset,
  type View,
} from "./shared";
import type { Template } from "./combat";
import { api } from "./api";
const root = "bestiary/";
let indexIssues: string[] = [];
let indexed: ReturnType<typeof catalog> = [];
function rating(cr: string) {
  if (/^1\/[248]$/.test(cr)) return 1 / Number(cr.slice(2));
  return /^\d+$/.test(cr) ? Number(cr) : NaN;
}
function savedFilters(key: string) {
  const filter: Record<string, string> = {};
  try {
    const data = JSON.parse(localStorage.getItem(key) || "{}");
    for (const k of ["kind", "source", "environment", "cr", "min", "max"]) {
      const value = data?.filter?.[k];
      if (typeof value === "string") filter[k] = value;
    }
    return {
      filter,
      caster: data?.caster === true,
      query: typeof data?.query === "string" ? String(data.query) : "",
    };
  } catch {
    return { filter, caster: false, query: "" };
  }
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
  place: (
    key: string,
    count: number,
    hidden: boolean,
    names?: string[],
  ) => void;
}) {
  const crop = React.useRef<HTMLCanvasElement>(null);
  const [cropBusy, setCropBusy] = useState(false);
  const [portraitKey, resetPortrait] = React.useReducer((n) => n + 1, 0);
  function resetArt() {
    resetPortrait();
    setCropBusy(false);
  }
  const [fantasy, useFantasy] = useState(false);
  const [naming, startNaming] = useState<{
    targets: NameTarget[];
    apply: (names: string[]) => void;
    button: string;
  }>();
  const namingChoice = (
    <label>
      Group naming
      <select
        value={fantasy ? "fantasy" : "letters"}
        onChange={(e) => useFantasy(e.target.value === "fantasy")}
      >
        <option value="letters">Letters</option>
        <option value="fantasy">Fantasy names</option>
      </select>
    </label>
  );
  const storageKey = "waystone:filters:" + room;
  const [initial] = useState(() => savedFilters(storageKey));
  const [books, B] = useState<Record<string, string>>({}),
    [loaded, I] = useState(indexed),
    [problems, setProblems] = useState(indexIssues),
    [filter, F] = useState(initial.filter),
    [caster, C] = useState(initial.caster),
    [preview, prepare] = useState<
      { name: string; x: number; y: number; customName?: string }[]
    >([]),
    [collectionSearch, search] = useState(""),
    [query, Q] = useState(initial.query),
    [msg, M] = useState(""),
    [count, N] = useState(1),
    [hide, H] = useState(true),
    [unit, U] = useState<Template>({ name: "", size: 1, base: {} }),
    [levels, L] = useState(
      v.characters?.map((c) => c.level || 1).join(",") || "1,1,1,1",
    );
  React.useEffect(() => {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ filter, query, caster }),
      );
    } catch {
      /* Filters still work without persistent browser storage. */
    }
  }, [storageKey, filter, query, caster]);
  const items = React.useMemo(
    () => loaded.filter((i) => matchesEdition(i.source, v.legacy)),
    [loaded, v.legacy],
  );
  const load = (data: any) => {
    const problems: string[] = [];
    const rows = catalog(data.monster, data.monsterTemplate, problems);
    setProblems(problems);
    I(rows);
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
    indexIssues = [];
    indexed = catalog(all, templates.monsterTemplate, indexIssues);
    setProblems(indexIssues);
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
      cr: [...new Set(items.map((i) => String(i.base.cr)))].sort(
        (a, b) => rating(a) - rating(b),
      ),
      environment: [...new Set(items.flatMap((i) => i.environment.split(", ")))]
        .filter(Boolean)
        .sort(),
    }),
    [items],
  );
  const issues = new Map<string, string>();
  for (const row of preview) {
    const matches = v.collection?.filter((c) => c.name === row.name) ?? [];
    if (matches.length !== 1)
      issues.set(row.name, matches.length ? "Duplicate name" : "Missing unit");
  }
  const footprints = preview.map((p) => ({
    ...p,
    size: v.collection?.find((c) => c.name === p.name)?.size ?? 1,
  }));
  const outside = footprints.filter((p) => !onMap(v.scene, p));
  const offset = fitOffset(
    v.scene,
    footprints,
    footprints.every((p) => p.size < 1) ? 0.5 : 1,
  );
  const bounds = mapBounds(v.scene);
  const { internal, occupied } = encounterConflicts(footprints, v.scene.tokens);
  const conflict = internal.size > 0 || occupied.size > 0;
  const nearby =
    !issues.size && !outside.length && !internal.size && occupied.size > 0
      ? nearbySpace(v.scene, footprints, v.scene.tokens)
      : undefined;
  function shiftGroup(delta: { x: number; y: number }) {
    prepare(preview.map((p) => ({ ...p, x: p.x + delta.x, y: p.y + delta.y })));
  }
  const placed = v.scene.tokens.flatMap((t) => {
    const ref = v.collection?.find((u) => u.asset === t.asset);
    return ref
      ? [
          {
            name: ref.name,
            x: t.x,
            y: t.y,
            customName: t.manualName ? t.name : undefined,
          },
        ]
      : [];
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
    let file: Blob | undefined;
    if (crop.current)
      file = await new Promise<Blob>((resolve, reject) =>
        crop.current!.toBlob(
          (image) =>
            image ? resolve(image) : reject(Error("Could not crop portrait")),
          "image/png",
        ),
      );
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
    .map((e) => e.stats!);
  return (
    <section className="combat">
      {naming && (
        <NamePicker
          targets={naming.targets}
          existing={v.scene.tokens.map((t) => t.name)}
          cancel={() => startNaming(undefined)}
          apply={(names) => {
            startNaming(undefined);
            naming.apply(names);
          }}
          button={naming.button}
        />
      )}
      <h3>Collection</h3>
      <details>
        <summary>Transfer collection</summary>
        <p>
          Include saved stats, tags and portraits. Imports add new names only.
          Resolve duplicate names before importing. Maximum 200 units and 64 MB.
        </p>
        {!!v.collection?.length && (
          <a href={"/api/collection/" + room} download>
            Export collection
          </a>
        )}
        <label>
          Import collection
          <input
            type="file"
            accept=".json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file)
                run(async () => {
                  if (file.size > 64 * 1024 * 1024)
                    throw Error("Collection exceeds 64 MB");
                  const pack = JSON.parse(await file.text());
                  if (
                    pack?.format !== "waystone-collection-1" ||
                    !Array.isArray(pack.units)
                  )
                    throw Error("Choose a Waystone collection");
                  if (
                    !confirm(
                      "Add " + pack.units.length + " saved units to this room?",
                    )
                  ) {
                    M("");
                    return;
                  }
                  const result = await api("collection/" + room, pack);
                  M("Imported " + result.count + " units");
                });
            }}
          />
        </label>
        <small>{msg}</small>
      </details>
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
        {count > 1 && namingChoice}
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
          [u.name, u.source, u.base.cr, u.tags]
            .join(" ")
            .toLowerCase()
            .includes(collectionSearch.toLowerCase()),
        )
        .map((u) => (
          <div key={u.asset} className="cluster">
            {u.tags
              ?.split(",")
              .map((t) => t.trim())
              .filter(Boolean)
              .map((tag, i) => (
                <button key={i} onClick={() => search(tag)}>
                  #{tag}
                </button>
              ))}
            <button
              disabled={!Number.isInteger(count) || count < 1 || count > 30}
              onClick={() =>
                fantasy && count > 1
                  ? startNaming({
                      targets: Array(count).fill(u),
                      button: "Choose position",
                      apply: (names) => place(u.asset!, count, hide, names),
                    })
                  : place(u.asset!, count, hide)
              }
            >
              Place {u.name}
            </button>
            <button
              onClick={() => {
                U(u);
                resetArt();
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
              aria-label="Encounter placement preview"
              viewBox={[
                bounds.left,
                bounds.top,
                bounds.right - bounds.left,
                bounds.bottom - bounds.top,
              ].join(" ")}
              style={{ background: "#213441", width: "100%", maxHeight: 190 }}
            >
              {v.scene.tokens.map((t) => (
                <rect
                  key={t.id}
                  x={t.x}
                  y={t.y}
                  width={t.size}
                  height={t.size}
                  fill="#8396ab"
                />
              ))}
              {footprints.map((p, i) => (
                <circle
                  cx={p.x + p.size / 2}
                  cy={p.y + p.size / 2}
                  r={p.size * 0.45}
                  fill={
                    !issues.has(p.name) && onMap(v.scene, p)
                      ? internal.has(i) || occupied.has(i)
                        ? "#ffc365"
                        : "#7edcb4"
                      : "#f88"
                  }
                  key={i}
                />
              ))}
            </svg>
            {outside.length > 0 && (
              <div role="status">
                <p>
                  {outside.length} of {preview.length} outside the map. First
                  affected · {outside[0].name} at ({outside[0].x},{" "}
                  {outside[0].y}).
                </p>
                {offset ? (
                  <button
                    disabled={issues.size > 0}
                    onClick={() => shiftGroup(offset)}
                  >
                    Fit group to map
                  </button>
                ) : (
                  <p>
                    The formation cannot fit with its current spacing. Adjust
                    the positions or grid.
                  </p>
                )}
              </div>
            )}
            {!issues.size && !outside.length && conflict && (
              <div role="status">
                <strong>Overlapping tokens</strong>
                <p>
                  Gray squares mark existing tokens. Gold circles mark overlaps.
                </p>
                {internal.size > 0 && (
                  <p>
                    {internal.size} imported pieces overlap each other. Change
                    their positions in the file to separate them.
                  </p>
                )}
                {occupied.size > 0 && (
                  <p>
                    {occupied.size} of {preview.length} overlap existing tokens.
                  </p>
                )}
                {nearby ? (
                  <button onClick={() => shiftGroup(nearby)}>
                    Move preview to open space
                  </button>
                ) : (
                  !internal.size && (
                    <p>
                      No clear space within 10 squares. Adjust the file or place
                      the group stacked.
                    </p>
                  )
                )}
              </div>
            )}
            <p>{preview.map((p) => p.customName || p.name).join(", ")}</p>
            {v.collection
              ?.filter(
                (u) =>
                  preview.some((p) => p.name === u.name) &&
                  !matchesEdition(u.source || "", v.legacy),
              )
              .map((u) => (
                <p key={u.asset} role="status">
                  {u.name} uses a different edition · {u.source}. You can still
                  place it.
                </p>
              ))}
            <p>
              {difficulty(
                levels.split(",").map(Number),
                preview.map(
                  (p) =>
                    v.collection?.find((c) => c.name === p.name)?.base || "—",
                ),
                v.legacy,
              )}
            </p>
            {[...issues].map(([name, reason]) => (
              <p key={name}>
                {reason} · {name}
              </p>
            ))}
            {preview.length > 1 &&
              preview.some((p) => !p.customName) &&
              namingChoice}
            <button
              disabled={issues.size > 0 || outside.length > 0}
              onClick={() => {
                const submit = (names?: string[]) => {
                  send("prepare", {
                    rows: names
                      ? preview.map((p, i) => ({
                          ...p,
                          customName: p.customName ?? names[i],
                        }))
                      : preview,
                  });
                  prepare([]);
                };
                if (
                  fantasy &&
                  preview.length > 1 &&
                  preview.some((p) => !p.customName)
                )
                  startNaming({
                    targets: preview.map((p) => ({
                      ...p,
                      kind: v.collection?.find((c) => c.name === p.name)?.kind,
                    })),
                    button: conflict
                      ? "Place with overlaps"
                      : "Place hidden group",
                    apply: submit,
                  });
                else submit();
              }}
            >
              {conflict && !issues.size && !outside.length
                ? "Place hidden group with overlaps"
                : "Place hidden group"}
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
                prepare([]);
                e.target.value = "";
                const rows = JSON.parse(await f.text());
                if (
                  !Array.isArray(rows) ||
                  !rows.length ||
                  rows.length > 100 ||
                  rows.some(
                    (p) =>
                      typeof p?.name !== "string" ||
                      !p.name.trim() ||
                      p.name.length > 64 ||
                      (p.customName !== undefined &&
                        (typeof p.customName !== "string" ||
                          !p.customName.trim() ||
                          p.customName.length > 64)) ||
                      !Number.isFinite(p.x) ||
                      !Number.isFinite(p.y),
                  )
                )
                  throw Error("Invalid encounter");
                prepare(
                  rows.map(({ name, x, y, customName }) => ({
                    name: name.trim(),
                    x,
                    y,
                    customName: customName?.trim(),
                  })),
                );
                M("");
              });
          }}
        />
      </details>
      <h3>5etools bestiary</h3>
      <small>
        Core books · {v.legacy ? "2014" : "2024"}
        {loaded.length > items.length
          ? " · " +
            (loaded.length - items.length) +
            " from the other edition hidden"
          : ""}
      </small>
      {!!problems.length && (
        <details>
          <summary>Skipped records · {problems.length}</summary>
          <div style={{ maxHeight: 190, overflow: "auto" }}>
            {problems.map((msg, i) => (
              <p key={i}>{msg}</p>
            ))}
          </div>
        </details>
      )}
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
            .filter(([k]) => matchesEdition(k, v.legacy))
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
                onChange={(e) =>
                  F({
                    ...filter,
                    ...(k === "cr" ? { min: "", max: "" } : {}),
                    [k]: e.target.value,
                  })
                }
              >
                <option value="">All {k}</option>
                {filter[k] && !arr.includes(filter[k]) && (
                  <option value={filter[k]}>{filter[k]} (unavailable)</option>
                )}
                {arr.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            ))}
            {(["min", "max"] as const).map((k) => {
              const label = k === "min" ? "Minimum CR" : "Maximum CR";
              return (
                <label key={k}>
                  {label}
                  <select
                    aria-label={label}
                    value={filter[k] || ""}
                    onChange={(e) =>
                      F({ ...filter, cr: "", [k]: e.target.value })
                    }
                  >
                    <option value="">Any</option>
                    {[
                      "0",
                      "1/8",
                      "1/4",
                      "1/2",
                      ...Array.from({ length: 30 }, (_, i) => String(i + 1)),
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              );
            })}
            {rating(filter.min) > rating(filter.max) && (
              <small>Minimum CR exceeds maximum CR.</small>
            )}
            <button
              onClick={() => {
                F({});
                Q("");
                C(false);
              }}
            >
              Clear filters
            </button>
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
                  (!filter.cr || i.base.cr === filter.cr) &&
                  (!filter.min ||
                    rating(String(i.base.cr)) >= rating(filter.min)) &&
                  (!filter.max ||
                    rating(String(i.base.cr)) <= rating(filter.max)),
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
                    resetArt();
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
        <button
          onClick={() => {
            resetArt();
            U({ name: "", size: 1, base: {} });
          }}
        >
          Homebrew
        </button>
        <button
          onClick={() => {
            resetArt();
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
            resetArt();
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
        aria-label="Tags"
        maxLength={160}
        placeholder="Tags, separated by commas"
        value={unit.tags ?? ""}
        onChange={(e) => U({ ...unit, tags: e.target.value })}
      />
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
                    ...(k === "cr" ? { xp: undefined } : {}),
                    ...(k === "hp" ? { maxHp: +val } : {}),
                  },
                });
              }}
            />
          </label>
        ))}
      </div>
      <label>
        Creature type
        <input
          placeholder="Beast"
          maxLength={80}
          value={unit.kind ?? ""}
          onChange={(e) => U({ ...unit, kind: e.target.value })}
        />
      </label>
      <div className="statgrid">
        {(["fly", "swim"] as const).map((k) => (
          <label key={k}>
            {k} (ft)
            <input
              type="number"
              placeholder="Unknown"
              min={0}
              max={2000}
              value={unit[k] ?? ""}
              onChange={(e) =>
                U({
                  ...unit,
                  [k]: e.target.value === "" ? undefined : +e.target.value,
                })
              }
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
      <PortraitCrop key={portraitKey} canvas={crop} busy={setCropBusy} />
      <button className="primary" disabled={cropBusy} onClick={() => run(save)}>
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

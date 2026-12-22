import React, { useEffect, useState } from "react";
import {
  kitTemplate,
  kitActionValues,
  kitChangeDelta,
  massCombatAdvice,
  starterKits,
  tierLabels,
  srdAttribution,
  shipActionAllowance,
  battleRating,
  mobEstimate,
  type Kit,
  type KitTemplate,
  type ToolCategory,
} from "./dm-kits";
import { References, sourceChasePreset, sourceMobPreset } from "./References";
import { savedBook } from "./source-library";
import { book } from "./Library";
import { feet, type View } from "./shared";
import { actionRows, formulas } from "./Aim";
import type { Entry } from "./combat";

export function scenePreset(
  spec: KitTemplate,
  v: Pick<View, "scene" | "tracker">,
  first?: Entry,
  second?: Entry,
): KitTemplate {
  if (!first || !second || first.id === second.id) return spec;
  const token = (entry: Entry) => v.scene.tokens.find((t) => t.id === entry.id);
  const group = (entry: Entry) => {
    const piece = token(entry);
    if (!piece) return 1;
    return (
      v.tracker.entries.filter(
        (e) =>
          token(e)?.asset === piece.asset &&
          e.stats?.party === entry.stats?.party &&
          e.stats?.cr === entry.stats?.cr &&
          e.stats?.notes === entry.stats?.notes,
      ).length || 1
    );
  };
  const values: Record<string, number | undefined> = {};
  const mod = (score: number | undefined) =>
    score === undefined ? undefined : Math.floor((score - 10) / 2);
  if (spec.category === "Chase") {
    const quarry = token(first),
      pursuer = token(second);
    Object.assign(values, {
      quarrySpeed: first.stats?.speed,
      pursuerSpeed: second.stats?.speed,
      quarryCon: mod(first.stats?.con),
      pursuerCon: mod(second.stats?.con),
      lead: quarry && pursuer ? Math.round(feet(quarry, pursuer)) : undefined,
    });
  } else if (spec.category === "Mob") {
    const attack = actionRows(first.stats?.notes || "")
      .flatMap(formulas)
      .find((f) => /^1d20[+-]\d+$/.test(f));
    Object.assign(values, {
      attackers: group(first),
      savers: group(first),
      attackBonus: attack ? Number(attack.slice(4)) : undefined,
      ac: second.stats?.ac,
    });
  } else if (spec.category === "Mass combat") {
    const a = battleRating(first.stats?.cr, group(first)),
      b = battleRating(second.stats?.cr, group(second));
    Object.assign(values, { aBr: a, aStart: a, bBr: b, bStart: b });
  } else return spec;
  return {
    ...spec,
    guide: `${first.name} / ${second.name}. ${spec.guide}`,
    fields: spec.fields.map((f) => ({
      ...f,
      initial:
        values[f.key] === undefined
          ? f.initial
          : Math.max(f.min, Math.min(f.max, values[f.key]!)),
    })),
  };
}

function cardJson(spec: KitTemplate) {
  return JSON.stringify({ format: "waystone-kit-1", spec }, null, 2);
}
function download(spec: KitTemplate) {
  const url = URL.createObjectURL(
    new Blob([cardJson(spec)], {
      type: "application/json",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = spec.title.replace(/[^\w-]+/g, "-") + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function Card({
  kit,
  send,
}: {
  kit: Kit;
  send: (op: string, extra?: object) => void;
}) {
  const [copyState, setCopyState] = useState<"" | "copied" | "manual">("");
  const action = (op: string, data: object = {}) =>
    send(op, { kit: kit.id, ...data });
  const chase =
    kit.spec.category === "Chase" &&
    kit.spec.fields.some((f) => f.key === "quarryDashes");
  const mass = kit.last?.opposed && kit.last.rolls.length === 2;
  const mobTable =
    kit.spec.category === "Mob"
      ? kit.spec.tables.find(
          (t) => t.caption === "Mob Results" || t.caption === "Mob Attacks",
        )
      : undefined;
  const attacks = mobTable
    ? mobEstimate(
        mobTable,
        kit.values.attackers,
        kit.values.ac - kit.values.attackBonus,
        kit.values.mobMode,
        true,
      )
    : undefined;
  const saves = mobTable
    ? mobEstimate(
        mobTable,
        kit.values.savers,
        kit.values.dc - kit.values.saveBonus,
        kit.values.mobMode,
        false,
      )
    : undefined;
  const fieldEditor = (f: Kit["spec"]["fields"][number]) => (
    <div key={f.key} className="kitField">
      <label>
        {f.label}
        <input
          aria-label={f.label}
          type="number"
          min={f.min}
          max={f.max}
          step={f.step}
          key={kit.values[f.key]}
          defaultValue={kit.values[f.key]}
          onBlur={(e) => {
            const parsed = Number(e.target.value);
            if (
              e.target.value &&
              Number.isInteger(parsed) &&
              parsed >= f.min &&
              parsed <= f.max &&
              parsed !== kit.values[f.key]
            )
              action("kitField", { key: f.key, value: parsed });
            else e.target.value = String(kit.values[f.key]);
          }}
        />
      </label>
      <div className="cluster">
        <button
          aria-label={"Decrease " + f.label}
          disabled={kit.values[f.key] - f.step < f.min}
          onClick={() => action("kitAdjust", { key: f.key, direction: -1 })}
        >
          −
        </button>
        <button
          aria-label={"Increase " + f.label}
          disabled={kit.values[f.key] + f.step > f.max}
          onClick={() => action("kitAdjust", { key: f.key, direction: 1 })}
        >
          +
        </button>
      </div>
    </div>
  );
  return (
    <details className="kitCard" open>
      <summary>{kit.spec.title}</summary>
      <small>{kit.spec.source}</small>
      <details className="kitRules">
        <summary>Rules and reference</summary>
        <div className="kitGuide">{kit.spec.guide}</div>
      </details>
      {kit.spec.category === "Siege" && kit.values.stage !== undefined && (
        <p className="kitState" role="status">
          {kit.spec.fields
            .find((f) => f.key === "stage")
            ?.label.startsWith("Preparation")
            ? `Preparation: ${kit.values.stage}/${kit.spec.fields.find((f) => f.key === "stage")!.max} actions${kit.values.stage === kit.spec.fields.find((f) => f.key === "stage")!.max ? " · Ready to fire" : ""}`
            : `Weapon state: ${["Unloaded", "Loaded", "Aimed"][kit.values.stage]}`}
        </p>
      )}
      {kit.spec.category === "Trap" && kit.values.trapState !== undefined && (
        <p className="kitState" role="status">
          {kit.values.trapState === 0
            ? "Dormant"
            : kit.values.trapState === 2 ||
                kit.values.blocked === 4 ||
                kit.values.north === 3 ||
                kit.values.south === 3
              ? "Stopped"
              : `Active · Round ${kit.values.round}`}
          {kit.values.blocked === 4 && " · All four statues blocked"}
          {(kit.values.north === 3 || kit.values.south === 3) &&
            " · Portal neutralized"}
          {kit.values.bladeBase <= -8 && " · Blades disabled"}
          {kit.values.runeChecks === 3 && " · Fear rune disabled"}
          {(kit.values.beamLocked === 1 || kit.values.cables === 10) &&
            " · Phase beam disabled"}
          {kit.values.coilChecks === 3 && " · Coils and explosion disabled"}
        </p>
      )}
      {kit.spec.crewActions && (
        <p role="status">
          Actions available:{" "}
          {Math.max(0, shipActionAllowance(kit) - kit.values.actions)} of{" "}
          {shipActionAllowance(kit)}
        </p>
      )}
      {kit.spec.fields.some(
        (f) => /^Helm HP/.test(f.label) && kit.values[f.key] === 0,
      ) && (
        <p role="status">
          Helm destroyed. Review turning restrictions in the source rules.
        </p>
      )}
      {chase && (
        <p role="status">
          Quarry free Dashes remaining{" "}
          {Math.max(0, 3 + kit.values.quarryCon - kit.values.quarryDashes)} ·
          Pursuer free Dashes remaining{" "}
          {Math.max(0, 3 + kit.values.pursuerCon - kit.values.pursuerDashes)}.
          {kit.values.quarryDashes > Math.max(0, 3 + kit.values.quarryCon) ||
          kit.values.pursuerDashes > Math.max(0, 3 + kit.values.pursuerCon)
            ? " Check Constitution for extra Dashes."
            : ""}
        </p>
      )}
      {mobTable && (
        <div className="kitResult">
          {kit.values.mobMode !== undefined && (
            <label>
              Group roll mode
              <select
                value={kit.values.mobMode}
                onChange={(e) =>
                  action("kitField", {
                    key: "mobMode",
                    value: Number(e.target.value),
                  })
                }
              >
                <option value={0}>Normal</option>
                <option value={1}>Advantage</option>
                <option value={-1}>Disadvantage</option>
              </select>
            </label>
          )}
          {attacks && (
            <p role="status">
              Suggested hits: {attacks.successes} of {kit.values.attackers} ·{" "}
              {attacks.basis}
            </p>
          )}
          {saves && (
            <p role="status">
              Suggested successful saves: {saves.successes} of{" "}
              {kit.values.savers} · {saves.basis}
            </p>
          )}
        </div>
      )}
      <div className="kitActions">
        {kit.spec.actions.map((a, i) => {
          const movement = a.changes.find((c) => c.damagePenalty);
          const label = movement
            ? a.label.replace(/\d+ ft/, kitChangeDelta(kit, movement) + " ft")
            : a.label;
          return (
            <button
              key={i}
              disabled={!kitActionValues(kit, i)}
              onClick={() => action("kitAction", { action: i })}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div className="kitFields">
        {kit.spec.fields
          .filter((f) => !f.setup && f.key !== "stage" && f.key !== "mobMode")
          .map(fieldEditor)}
      </div>
      {kit.spec.fields.some((f) => f.setup || f.key === "stage") && (
        <details className="kitRules">
          <summary>Setup and overrides</summary>
          <div className="kitFields">
            {kit.spec.fields
              .filter((f) => f.setup || f.key === "stage")
              .map(fieldEditor)}
          </div>
        </details>
      )}
      {kit.last && (
        <section className="kitResult" aria-live="polite">
          <strong>{kit.last.action}</strong>
          {kit.last.summary && <p role="status">{kit.last.summary}</p>}
          {kit.last.rolls.map((r, i) => (
            <div className="result" key={i}>
              <b>{r.total}</b>
              {r.label}
              <small>
                {r.formula} {r.detail}
              </small>
            </div>
          ))}
          {mass && (
            <p>
              {massCombatAdvice(
                kit.last.rolls[0].total,
                kit.last.rolls[1].total,
              )}
            </p>
          )}
        </section>
      )}
      {kit.spec.tables.map((t, i) => (
        <details className="kitRules" key={i}>
          <summary>{t.caption}</summary>
          <div className="referenceText">
            <table>
              <caption>{t.caption}</caption>
              <thead>
                <tr>
                  {t.headers.map((h, j) => (
                    <th key={j} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.rows.map((row, j) => (
                  <tr key={j}>
                    {row.map((cell, k) => (
                      <td key={k}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ))}
      <label>
        DM notes
        <textarea
          defaultValue={kit.notes}
          rows={2}
          maxLength={2000}
          onBlur={(e) => {
            if (e.target.value !== kit.notes)
              action("kitNotes", { value: e.target.value });
          }}
        />
      </label>
      <div className="cluster">
        <button onClick={() => send("kitAdd", { spec: kit.spec })}>
          Add a fresh copy
        </button>
        <button onClick={() => download(kit.spec)}>Export card</button>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(cardJson(kit.spec));
              setCopyState("copied");
            } catch {
              setCopyState("manual");
            }
          }}
        >
          Copy card
        </button>
        <button onClick={() => action("kitReset")}>Reset counters</button>
        <button onClick={() => action("kitRemove")}>Remove card</button>
      </div>
      {copyState === "copied" && <output>Card copied.</output>}
      {copyState === "manual" && (
        <label>
          Copy this card JSON
          <textarea
            rows={3}
            readOnly
            value={cardJson(kit.spec)}
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
    </details>
  );
}

const describe: Record<
  ToolCategory,
  { title: string; choose: string; path?: string }
> = {
  Trap: {
    title: "Traps and hazards",
    choose: "Choose trap",
    path: "trapshazards",
  },
  Siege: {
    title: "Siege equipment",
    choose: "Choose siege equipment",
    path: "objects",
  },
  Object: {
    title: "Objects and barriers",
    choose: "Choose object",
    path: "objects",
  },
  Chase: { title: "Chase tracker", choose: "Choose chase" },
  Vehicle: {
    title: "Ground vehicles",
    choose: "Choose vehicle",
    path: "vehicles",
  },
  Naval: { title: "Naval encounters", choose: "Choose ship", path: "vehicles" },
  Aerial: {
    title: "Aerial encounters",
    choose: "Choose airship",
    path: "vehicles",
  },
  "Mass combat": { title: "Mass battles", choose: "Choose battle" },
  Mob: { title: "Mob attacks and saves", choose: "Choose mob" },
  Morale: { title: "Morale", choose: "Choose morale check" },
  Treasure: { title: "Treasure", choose: "Choose reward" },
};

export function SpecialistTools({
  v,
  send,
  category,
  onCategory,
}: {
  v: View;
  send: (type: string, data: any) => void;
  category: ToolCategory;
  onCategory: (category: ToolCategory) => void;
}) {
  const [tier, setTier] = useState(0),
    [index, choose] = useState(0),
    [firstId, setFirst] = useState(""),
    [secondId, setSecond] = useState(""),
    [status, setStatus] = useState(""),
    [pasted, setPasted] = useState(""),
    [publishedSource, setPublishedSource] = useState<{
      path: string;
      spec?: KitTemplate;
    }>(),
    [sourceLoading, setSourceLoading] = useState(false);
  const bookPath = `book/book-${v.legacy ? "dmg" : "xdmg"}.json`;
  const sourceActivity = category === "Chase" || category === "Mob";
  const sourcePreset =
    category === "Chase" ? sourceChasePreset : sourceMobPreset;
  useEffect(() => {
    if (category !== "Chase" && category !== "Mob") return;
    let active = true;
    savedBook(bookPath)
      .then((data) => {
        if (active)
          setPublishedSource({
            path: bookPath,
            spec: sourcePreset(data, !!v.legacy),
          });
      })
      .catch(() => {
        if (active) setPublishedSource({ path: bookPath });
      });
    return () => {
      active = false;
    };
  }, [category, bookPath]);
  const available = starterKits(!!v.legacy, tier).filter(
    (spec) => spec.category === category,
  );
  if (
    sourceActivity &&
    publishedSource?.path === bookPath &&
    publishedSource.spec
  )
    available[0] = publishedSource.spec;
  const config = describe[category];
  const usesTokens = ["Chase", "Mob", "Mass combat"].includes(category);
  const entries = v.tracker.entries;
  const first =
    entries.find((e) => e.id === firstId) ??
    entries.find((e) =>
      category === "Mass combat" ? e.stats?.party : !e.stats?.party,
    ) ??
    entries[0];
  const second =
    entries.find((e) => e.id === secondId && e.id !== first?.id) ??
    entries.find(
      (e) => e.id !== first?.id && e.stats?.party !== first?.stats?.party,
    ) ??
    entries.find((e) => e.id !== first?.id);
  const spec =
    available[index] &&
    (usesTokens
      ? scenePreset(available[index], v, first, second)
      : available[index]);
  const active =
    v.tracker.kits?.filter((kit) => kit.spec.category === category) ?? [];
  const act = (op: string, extra: object = {}) =>
    send("combat", { op, ...extra });
  const add = (spec: KitTemplate) => act("kitAdd", { spec });
  const importCard = (json: string) => {
    try {
      if (json.length > 500000)
        throw Error("Choose a card smaller than 500 KB");
      const data = JSON.parse(json);
      if (data.format !== "waystone-kit-1")
        throw Error("Choose a Waystone card");
      const spec = kitTemplate.parse(data.spec);
      if (spec.category === "Reference")
        throw Error("Choose a specialist card");
      add(spec);
      setStatus("Card imported into this scene.");
      setPasted("");
      onCategory(spec.category);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to read card");
    }
  };
  const privateRoll = (label: string, formula: string) =>
    act("roll", {
      label: label.slice(0, 100),
      formula,
      mode: "normal",
      scope: "dm",
    });
  return (
    <section className="readyKits">
      <h3>{config.title}</h3>
      {active.map((kit) => (
        <Card key={kit.id} kit={kit} send={act} />
      ))}
      {!!available.length && (
        <div className="specialistStart">
          {category === "Trap" && (
            <label>
              Party tier
              <select
                aria-label="Trap tier"
                value={tier}
                onChange={(e) => setTier(Number(e.target.value))}
              >
                {tierLabels.map((t, i) => (
                  <option key={i} value={i}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          )}
          {available.length > 1 && (
            <label>
              {config.choose}
              <select
                aria-label={config.choose}
                value={index}
                onChange={(e) => choose(Number(e.target.value))}
              >
                {available.map((spec, i) => (
                  <option key={i} value={i}>
                    {spec.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {usesTokens && entries.length > 1 && (
            <div className="cluster">
              <label>
                {category === "Chase"
                  ? "Quarry"
                  : category === "Mob"
                    ? "Attacking group"
                    : "Allied formation"}
                <select
                  value={first?.id ?? ""}
                  onChange={(e) => setFirst(e.target.value)}
                >
                  {entries.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {category === "Chase"
                  ? "Pursuer"
                  : category === "Mob"
                    ? "Target"
                    : "Opposing formation"}
                <select
                  value={second?.id ?? ""}
                  onChange={(e) => setSecond(e.target.value)}
                >
                  {entries
                    .filter((e) => e.id !== first?.id)
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          )}
          <p>{spec.guide}</p>
          {usesTokens && first && second && (
            <small>
              {category === "Chase"
                ? `Starting lead ${spec.fields.find((f) => f.key === "lead")?.initial} ft`
                : category === "Mob"
                  ? `${spec.fields.find((f) => f.key === "attackers")?.initial} attackers · target AC ${spec.fields.find((f) => f.key === "ac")?.initial}`
                  : `Allies BR ${spec.fields.find((f) => f.key === "aBr")?.initial} · opposition BR ${spec.fields.find((f) => f.key === "bBr")?.initial}`}
            </small>
          )}
          {sourceActivity &&
            (publishedSource?.path === bookPath && publishedSource.spec ? (
              <small>
                {category === "Chase"
                  ? "Published urban and wilderness complications ready."
                  : "Published mob results ready."}
              </small>
            ) : (
              <button
                disabled={sourceLoading}
                onClick={async () => {
                  setSourceLoading(true);
                  try {
                    const loaded = sourcePreset(
                      await book(bookPath),
                      !!v.legacy,
                    );
                    setPublishedSource({ path: bookPath, spec: loaded });
                    setStatus(loaded ? "" : "Published tables unavailable.");
                  } catch {
                    setStatus("Published tables unavailable.");
                  } finally {
                    setSourceLoading(false);
                  }
                }}
              >
                {sourceLoading
                  ? "Loading published tables…"
                  : category === "Chase"
                    ? "Load published chase tables"
                    : "Load published mob table"}
              </button>
            ))}
          <button
            className="primary"
            disabled={(v.tracker.kits?.length ?? 0) >= 40}
            onClick={() => add(spec)}
          >
            Add {available[index].title}
          </button>
        </div>
      )}
      {config.path && (
        <References
          key={config.path}
          path={config.path}
          category={category}
          roll={privateRoll}
          prepare={add}
        />
      )}
      <details className="toolReference">
        <summary>Import a prepared feature</summary>
        <label>
          Import prepared card
          <input
            aria-label="Import prepared card"
            type="file"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                if (file.size > 500000)
                  throw Error("Choose a card smaller than 500 KB");
                importCard(await file.text());
              } catch (error) {
                setStatus(
                  error instanceof Error
                    ? error.message
                    : "Unable to read card",
                );
              }
            }}
          />
        </label>
        <label>
          Paste prepared card
          <textarea
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            maxLength={500000}
            rows={3}
          />
        </label>
        <button disabled={!pasted.trim()} onClick={() => importCard(pasted)}>
          Prepare pasted card
        </button>
        <output>{status}</output>
      </details>
      {category === "Trap" && (
        <details>
          <summary>Sources and license</summary>
          <small>{srdAttribution}</small>
        </details>
      )}
      {category === "Mass combat" && (
        <small>
          <a
            href="https://media.wizards.com/2017/dnd/downloads/2017_UAMassCombat_MCUA_v1.pdf"
            target="_blank"
            rel="noreferrer"
          >
            2017 Mass Combat playtest
          </a>
        </small>
      )}
    </section>
  );
}

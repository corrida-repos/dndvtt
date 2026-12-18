import React, { useState } from "react";
import { druidLevel, shapeGuide, type View, type Character } from "./shared";
import type { Entry } from "./combat";

export function Forms({
  v,
  entry,
  sheet,
  send,
  room,
}: {
  v: View;
  entry: Entry;
  sheet?: Character;
  send: (type: string, data: any) => void;
  room: string;
}) {
  const [asset, select] = useState(""),
    [level, setLevel] = useState<number>(),
    [moon, setMoon] = useState<boolean>();
  const { id } = entry,
    options = (v.dm ? v.collection : v.formOptions?.[id]) ?? [];
  const revert =
    entry.form &&
    (v.dm || (entry.playerForm && v.permissions?.stats !== false));
  if (!v.dm && !options.length && !revert) return null;
  const chosen = options.find((f) => f.asset === asset),
    allowed = entry.permittedForms?.includes(asset);
  const legacy = !!v.legacy,
    linked = druidLevel(sheet?.classes),
    n = level ?? linked,
    circle = moon ?? /\bmoon\b/i.test(sheet?.classes ?? "");
  const guide = chosen && shapeGuide(n, circle, legacy, chosen);
  return (
    <details className="forms">
      <summary>Wild Shape</summary>
      {revert && (
        <button onClick={() => send("form", { id, asset: "" })}>
          Restore original · {entry.form}
        </button>
      )}
      {options.length ? (
        <select
          aria-label="Preview saved form"
          value={chosen ? asset : ""}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">Preview a saved form</option>
          {options.map((f) => (
            <option key={f.asset} value={f.asset}>
              {v.dm && entry.permittedForms?.includes(f.asset!) ? "✓ " : ""}
              {f.name}
            </option>
          ))}
        </select>
      ) : (
        v.dm && <p>Save a unit in Creatures first.</p>
      )}
      {chosen && guide && (
        <>
          <div className="formPreview">
            <img
              width="54"
              height="54"
              src={"/api/image/" + room + "/" + asset}
              alt="Form portrait"
            />
            <div>
              <strong>{chosen.name}</strong> · {chosen.kind || "Unknown type"} ·
              CR {chosen.base.cr ?? "?"}
              <br />
              HP {chosen.base.hp ?? "?"} · AC {chosen.base.ac ?? "?"} · Walk{" "}
              {chosen.base.speed ?? "?"} ft
              <br />
              Fly {chosen.fly ?? "?"} ft · Swim {chosen.swim ?? "?"} ft
            </div>
          </div>
          <small>{legacy ? "2014" : "2024"} eligibility guide only</small>
          <label>
            Druid level
            <input
              type="number"
              min={1}
              max={20}
              value={n || ""}
              placeholder="Level"
              onChange={(e) =>
                setLevel(Math.max(0, Math.min(20, Math.floor(+e.target.value))))
              }
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={circle}
              onChange={(e) => setMoon(e.target.checked)}
            />{" "}
            Circle of the Moon
          </label>
          {n >= 2 && (
            <p>
              CR ≤ {guide.limit} ·{" "}
              {legacy && !guide.circle ? "Action" : "Bonus action"} ·{" "}
              {legacy
                ? "Must have seen this beast"
                : guide.known + " known forms"}
            </p>
          )}
          {guide.warnings.length > 0 && (
            <p className="formWarnings">{guide.warnings.join(" ")}</p>
          )}
          <small>
            {legacy
              ? "Use form HP. Track excess damage manually on return."
              : linked
                ? "Keeps Beyond HP. "
                : "Saved HP replaces base HP. Check your HP manually. "}
            {!legacy &&
              n >= 2 &&
              "Review " + n * (guide.circle ? 3 : 1) + " temporary HP. "}
            Manual overrides stay in place. Track uses and revert manually.
          </small>
          {v.dm && (
            <button
              disabled={!!v.scene.tokens.find((t) => t.id === id)?.alias}
              onClick={() =>
                send("allowForm", { id, asset, enabled: !allowed })
              }
            >
              {allowed
                ? "Revoke controller access"
                : "Share stats and art with controller"}
            </button>
          )}
          <button
            className="primary"
            onClick={() => send("form", { id, asset })}
          >
            Apply form
          </button>
        </>
      )}
    </details>
  );
}

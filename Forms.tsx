import React, { useState } from "react";
import {
  druidLevel,
  shapeGuide,
  type View,
  type Character,
  type Token,
} from "./shared";
import type { Entry } from "./combat";

export function Forms({
  v,
  entry,
  token,
  sheet,
  send,
  room,
}: {
  v: View;
  entry: Entry;
  token?: Token;
  sheet?: Character;
  send: (type: string, data: any) => void;
  room: string;
}) {
  const [asset, select] = useState(""),
    [replacementAsset, selectReplacement] = useState(""),
    [statsAsset, selectStats] = useState(""),
    [level, setLevel] = useState<number>(),
    [moon, setMoon] = useState<boolean>();
  const { id } = entry,
    options = (v.dm ? v.collection : v.formOptions?.[id]) ?? [];
  const controlled =
    token &&
    !token.alias &&
    !entry.excluded &&
    !entry.hidden &&
    (token.controller || token.owner) === v.me;
  const canTransform = v.dm || (controlled && v.permissions?.stats !== false),
    canRevertAppearance = v.dm || !!controlled,
    replacements = canTransform
      ? v.assets.filter((a) => !a.map && (v.dm || a.owner === v.me))
      : [];
  const revert =
    entry.form &&
    (v.dm || (entry.playerForm && v.permissions?.stats !== false));
  if (
    !v.dm &&
    !options.length &&
    !revert &&
    !replacements.length &&
    !entry.appearance
  )
    return null;
  const chosen = options.find((f) => f.asset === asset),
    replacement = replacements.find((a) => a.id === replacementAsset),
    allowed = entry.permittedForms?.includes(asset);
  const legacy = !!v.legacy,
    linked = druidLevel(sheet?.classes),
    n = level ?? linked,
    circle = moon ?? /\bmoon\b/i.test(sheet?.classes ?? "");
  const guide = chosen && shapeGuide(n, circle, legacy, chosen);
  return (
    <details className="forms">
      <summary>Forms &amp; transformations</summary>
      <h4>Temporary token replacement</h4>
      {(entry.transformed || entry.appearance) && canRevertAppearance && (
        <button onClick={() => send("transform", { id, asset: "" })}>
          Restore previous token and stats
        </button>
      )}
      {replacements.length ? (
        <>
          <select
            aria-label="Temporary token replacement"
            value={replacement ? replacementAsset : ""}
            onChange={(e) => selectReplacement(e.target.value)}
          >
            <option value="">Choose token artwork</option>
            {replacements.map((a) => (
              <option key={a.id} value={a.id}>
                {a.folder ? a.folder + " / " : ""}
                {a.name}
              </option>
            ))}
          </select>
          {options.length > 0 && (
            <label>
              Combat stats
              <select
                aria-label="Transformation combat stats"
                value={statsAsset}
                onChange={(e) => selectStats(e.target.value)}
              >
                <option value="">Keep current stats</option>
                {options.map((f) => (
                  <option key={f.asset} value={f.asset}>
                    {f.name} · AC {f.base.ac ?? "?"} · HP {f.base.hp ?? "?"}
                  </option>
                ))}
              </select>
            </label>
          )}
          <small>
            Applies to characters and NPCs. Without a combat-stat form, only
            token artwork changes and current stats remain. Saved form stats
            replace them for now; manually track unmodeled rules and duration.
          </small>
          <button
            className="primary"
            disabled={!replacement}
            onClick={() =>
              replacement &&
              send("transform", {
                id,
                asset: replacement.id,
                formAsset: statsAsset || undefined,
              })
            }
          >
            Transform token temporarily
          </button>
        </>
      ) : (
        <small>
          Upload token artwork to your library to transform characters or NPCs.
        </small>
      )}
      <h4>Wild Shape / creature form</h4>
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

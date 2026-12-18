import React, { useState } from "react";
import type { View } from "./shared";
import type { Stats } from "./combat";
const modes = {
  Trap: [
    "Detection DC",
    "Disarm DC",
    "Search bonus",
    "Tools bonus",
    "Save DC",
    "Save bonus",
    "Damage dice",
  ],
  Treasure: ["Gold pool", "Shares", "Gems", "Art objects"],
  Vehicle: [
    "Speed (ft)",
    "Driver bonus",
    "Handling DC",
    "Hull HP",
    "Hull AC",
    "Threshold",
    "Passengers",
  ],
  Morale: ["Resolve DC", "Wisdom bonus"],
  Mob: ["Attackers", "Attack bonus", "Target AC"],
  Chase: ["Lead (ft)", "Dashes", "CON bonus", "Exhaustion"],
  Naval: [
    "Hull HP",
    "Hull AC",
    "Crew",
    "Crew quality",
    "Heading °",
    "Speed (ft)",
  ],
  Aerial: ["Altitude (ft)", "Speed (ft)", "Pilot bonus", "Velocity (ft)"],
  "Mass combat": [
    "Strength",
    "Battle rating",
    "Opposition rating",
    "Casualties",
  ],
};
export function Tools({
  v,
  send,
}: {
  v: View;
  send: (op: string, data: any) => void;
}) {
  const [mode, M] = useState<keyof typeof modes>("Morale"),
    [id, S] = useState("");
  const unit =
    v.tracker.entries.find((e) => e.id === id) || v.tracker.entries[0];
  const data = unit?.stats?.tools || {};
  const n = (key: string, def = 0) => data[key] ?? def;
  const label = mode + " · " + (unit?.name || "");
  const act = (op: string, extra: object) =>
    send("combat", { op, id: unit?.id, ...extra });
  function check(key: string, formula = "1d20", name = mode as string) {
    const mod = n(key);
    return (
      <button
        onClick={() =>
          act("roll", {
            label: name + " · " + unit?.name,
            scope: "dm",
            mode: "normal",
            formula: formula + (mod === 0 ? "" : mod > 0 ? "+" + mod : mod),
          })
        }
      >
        Roll {name}
      </button>
    );
  }
  const minimum = Math.max(2, Math.min(20, n("Target AC") - n("Attack bonus")));
  const group =
    minimum <= 5
      ? 1
      : minimum <= 12
        ? 2
        : minimum <= 14
          ? 3
          : minimum <= 16
            ? 4
            : minimum === 17
              ? 5
              : minimum === 18
                ? 6
                : minimum === 19
                  ? 10
                  : 20;
  return (
    <section className="combat">
      <h3>DM tools</h3>
      <label>
        Rules
        <select
          value={v.legacy ? "2014" : "2024"}
          onChange={(e) =>
            send("edition", { legacy: e.target.value === "2014" })
          }
        >
          <option>2024</option>
          <option>2014</option>
        </select>
      </label>
      <p>Changes the XP budget and rules guidance. Outcomes stay manual.</p>
      <div className="cluster">
        {(Object.keys(modes) as (keyof typeof modes)[]).map((k) => (
          <button
            key={k}
            className={mode === k ? "on" : ""}
            onClick={() => M(k)}
          >
            {k}
          </button>
        ))}
      </div>
      {!unit ? (
        <p>Place a token to start tracking.</p>
      ) : (
        <>
          <select
            aria-label="Participant"
            value={unit.id}
            onChange={(e) => S(e.target.value)}
          >
            {v.tracker.entries.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          <div className="statgrid">
            {modes[mode].map((k) => (
              <label key={unit.id + k}>
                {k}
                <input
                  type="number"
                  key={data[k]}
                  defaultValue={data[k]}
                  onBlur={(e) => {
                    if (e.target.value !== String(data[k] ?? ""))
                      act("track", { key: k, value: Number(e.target.value) });
                  }}
                />
              </label>
            ))}
          </div>
          {mode === "Trap" && (
            <>
              <p>
                Describe a clue and choose a trigger. Compare the search and
                tools checks with their DCs. On a trigger, call for a save and
                decide the result manually.
              </p>
              {check("Search bonus", "1d20", "Search")}
              {check("Tools bonus", "1d20", "Disarm")}
              {check("Save bonus", "1d20", "Save")}
              {n("Damage dice") >= 1 &&
                n("Damage dice") <= 20 &&
                check("", n("Damage dice") + "d6", "Trap damage")}
            </>
          )}
          {mode === "Treasure" && (
            <>
              <p>
                {n("Shares") > 0 && n("Gold pool") >= 0
                  ? Math.floor(n("Gold pool") / n("Shares")) +
                    " gp per share · " +
                    (n("Gold pool") % n("Shares")) +
                    " gp left"
                  : "Enter a gold pool and positive share count."}{" "}
                Record awards by hand in each inventory.
              </p>
              {check("", "1d100", "Treasure table")}
            </>
          )}
          {mode === "Vehicle" && (
            <>
              <p>
                Choose a driver and a maneuver. Compare the result against the
                handling DC. Mark damage against the hull only after checking
                the threshold.
              </p>
              {check("Driver bonus", "1d20", "Handling")}
            </>
          )}
          {mode === "Morale" && (
            <>
              <p>
                Choose a DC. Compare a Wisdom save when the unit loses its
                leader or suffers heavy losses. Decide whether to hold, retreat
                or surrender.
              </p>
              {check("Wisdom bonus")}
            </>
          )}
          {mode === "Mob" && (
            <>
              <p>
                Needs {minimum}+ on the die.{" "}
                {v.legacy
                  ? "2014 group estimate " + Math.floor(n("Attackers") / group)
                  : "Expected hits " +
                    ((n("Attackers") * (21 - minimum)) / 20).toFixed(1)}
                . Record hits manually.
              </p>
              <button
                disabled={n("Attackers") < 1}
                onClick={() => act("mob", {})}
              >
                Roll up to 30 attacks
              </button>
            </>
          )}
          {mode === "Chase" && (
            <>
              <p>
                Free Dash allowance {Math.max(0, 3 + n("CON bonus"))}. Check
                Constitution after additional dashes. Use a d20 for
                complications.
              </p>
              {check("CON bonus", "1d20", "Constitution")}
              {check("", "1d20", "Complication")}
              <details>
                <summary>Optional chase table</summary>
                <p>
                  1–3 · A crossing cart blocks the path. Try Acrobatics or
                  detour.
                </p>
                <p>
                  4–6 · A gate is closing. Force it with Athletics or lose
                  ground.
                </p>
                <p>
                  7–9 · A trail branches. Use Survival or risk following a false
                  lead.
                </p>
                <p>10–12 · Dust obscures the quarry. Call for Perception.</p>
                <p>13–20 · Clear stretch. No complication.</p>
              </details>
            </>
          )}
          {mode === "Naval" && (
            <>
              <p>
                Plot a heading and record hull and station changes. Use crew
                quality for group checks.
              </p>
              {check("Crew quality", "1d20", "Crew")}
              {check("", "1d8", "Wind direction")}
              <p>
                Read 1 as north, then clockwise in 45° steps. Assign a helm,
                lookout and gunners before calling for station checks.
              </p>
              {check("Crew quality", "1d20", "Lookout")}
              {check("Crew quality", "1d20", "Helm")}
            </>
          )}
          {mode === "Aerial" && (
            <>
              <p>
                Review altitude before landing or falling. Fall preview uses 1d6
                per full 10 ft, up to 20 dice.
              </p>
              {check("Pilot bonus", "1d20", "Pilot")}
              {n("Altitude (ft)") >= 10 &&
                check(
                  "",
                  Math.min(20, Math.floor(n("Altitude (ft)") / 10)) + "d6",
                  "Fall",
                )}
            </>
          )}
          {mode === "Mass combat" && (
            <>
              <p>
                Compare opposed unit checks. Remaining strength estimate{" "}
                {Math.max(0, n("Strength") - n("Casualties"))}.
              </p>
              {check("Battle rating", "1d20", "Formation")}
              {check("Opposition rating", "1d20", "Opposition")}
            </>
          )}
          <label>
            DM notes · {label}
            <textarea
              key={unit.id + mode}
              rows={3}
              defaultValue={unit.stats?.journal?.[mode]}
              onBlur={(e) =>
                act("journal", { key: mode, value: e.target.value })
              }
            />
          </label>
        </>
      )}
      {v.tracker.log.slice(0, 8).map((l) => (
        <div className="result" key={l.id}>
          <b>{l.total}</b>
          {l.label}
          <small>
            {l.formula} {l.detail}
          </small>
        </div>
      ))}
    </section>
  );
}
export function Inventory({
  a,
  field,
}: {
  a: Stats;
  field: (key: keyof Stats, value: unknown) => void;
}) {
  return (
    <details>
      <summary>Loot &amp; inventory</summary>
      <p>
        Record quantities and transfers here. Beyond equipment stays separate.
      </p>
      <label>
        Gold pieces
        <input
          type="number"
          key={a.gold}
          defaultValue={a.gold}
          onBlur={(e) =>
            field("gold", e.target.value === "" ? null : Number(e.target.value))
          }
        />
      </label>
      <textarea
        rows={5}
        aria-label="Inventory"
        placeholder="2 × potions, rope…"
        key={a.inventory}
        defaultValue={a.inventory}
        onBlur={(e) => field("inventory", e.target.value)}
      />
    </details>
  );
}

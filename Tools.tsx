import React, { useState } from "react";
import { SpecialistTools } from "./Kits";
import { Treasure } from "./TreasureDesk";
import { CompendiumLibrary } from "./CompendiumLibrary";
import { toolCategories, type ToolCategory } from "./dm-kits";
import { reviewKinds, type View } from "./shared";
import type { Stats } from "./combat";
const modes = {
  Siege: [],
  Trap: [
    "Detection DC",
    "Disarm DC",
    "Search bonus",
    "Tools bonus",
    "Save DC",
    "Save bonus",
    "Damage dice",
  ],
  Object: ["Object AC", "Object HP", "Object threshold"],
  Treasure: ["Gold pool", "Shares", "Gems", "Art objects"],
  Vehicle: [
    "Speed (ft)",
    "Driver bonus",
    "Handling DC",
    "Hull HP",
    "Hull AC",
    "Threshold",
    "Passengers",
    "Mishap threshold",
    "Distance moved (ft)",
  ],
  Morale: ["Resolve DC", "Wisdom bonus"],
  Mob: [
    "Attackers",
    "Attack bonus",
    "Target AC",
    "Saving creatures",
    "Mob save bonus",
    "Mob save DC",
  ],
  Chase: ["Lead (ft)", "Dashes", "CON bonus", "Exhaustion"],
  Naval: [
    "Hull HP",
    "Hull AC",
    "Crew",
    "Crew quality",
    "Heading °",
    "Weapon bonus",
    "Station HP",
    "Station AC",
    "Speed (ft)",
  ],
  Aerial: ["Altitude (ft)", "Speed (ft)", "Pilot bonus", "Velocity (ft)"],
  "Mass combat": [
    "Strength",
    "Battle rating",
    "Opposition rating",
    "Casualties",
    "Commander CHA",
    "Morale bonus",
  ],
};
export function Tools({
  v,
  send,
}: {
  v: View;
  send: (op: string, data: any) => void;
}) {
  const [mode, M] = useState<ToolCategory>("Trap"),
    [id, S] = useState("");
  const unit =
    v.tracker.entries.find((e) => e.id === id) || v.tracker.entries[0];
  const data = unit?.stats?.tools || {};
  const n = (key: string, def = 0) => data[key] ?? def;
  const [recipient, choose] = useState(""),
    [kind, request] = useState<string>(reviewKinds[0]);
  const label = mode + " · " + (unit?.name || "");
  const act = (op: string, extra: object) =>
    send("combat", { op, id: unit?.id, ...extra });
  const journal = unit?.stats?.journal ?? {};
  const note = (key: string, choices?: string[]) => (
    <label key={unit.id + key}>
      {key}
      {choices ? (
        <select
          value={journal[key] ?? ""}
          onChange={(e) => act("journal", { key, value: e.target.value })}
        >
          <option value="">Unassigned</option>
          {choices.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      ) : (
        <input
          defaultValue={journal[key] ?? ""}
          maxLength={200}
          onBlur={(e) => {
            if (e.target.value !== (journal[key] ?? ""))
              act("journal", { key, value: e.target.value });
          }}
        />
      )}
    </label>
  );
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
      <CompendiumLibrary
        prepare={(spec, category) => {
          send("combat", { op: "kitAdd", spec });
          M(category);
        }}
      />
      <nav className="dmToolNav" aria-label="DM activities">
        {toolCategories.map((k) => (
          <button
            key={k}
            className={mode === k ? "on" : ""}
            aria-label={k}
            aria-pressed={mode === k}
            onClick={() => M(k)}
          >
            {k}
            {v.tracker.kits?.some((kit) => kit.spec.category === k) && (
              <span className="toolCount">
                {v.tracker.kits.filter((kit) => kit.spec.category === k).length}
              </span>
            )}
          </button>
        ))}
      </nav>
      {mode === "Treasure" ? (
        <Treasure v={v} send={send} />
      ) : (
        <SpecialistTools
          key={"activity-" + mode}
          v={v}
          send={send}
          category={mode}
          onCategory={M}
        />
      )}
      {unit && mode !== "Siege" && (
        <details
          className="toolReference tokenSpecific"
          key={"token-controls-" + mode}
        >
          <summary>Token-specific controls</summary>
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
          {mode === "Object" && (
            <>
              <p>
                Material AC guide · cloth or rope 11 · glass or ice 13 · wood or
                bone 15 · stone 17 · iron or steel 19 · mithral 21 · adamantine
                23.
              </p>
              <p>
                Check immunity to poison and psychic damage, other resistances
                and the threshold. Record HP manually.
              </p>
              {note("Material")}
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
              {note("Driver")}
              {check("Driver bonus", "1d20", "Handling")}
              {check("", "1d20", "Mishap")}
              <small>
                Compare damage to the moving vehicle’s mishap threshold. Use the
                source table to check for fire, steering or weapon faults and
                review affected riders.
              </small>
              {n("Distance moved (ft)") >= 10 && (
                <>
                  <p>
                    Impact guide · 1d6 per full 10 ft. For a crash, check
                    riders’ DC 15 Strength saves. For a ram, check the target’s
                    DC 10 Dexterity save.
                  </p>
                  {n("Distance moved (ft)") < 1510 ? (
                    check(
                      "",
                      Math.floor(n("Distance moved (ft)") / 10) + "d6",
                      "Impact",
                    )
                  ) : (
                    <small>Split rolls above 150 dice.</small>
                  )}
                </>
              )}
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
              <p>
                Save DC {n("Mob save DC")} · needs{" "}
                {n("Mob save DC") - n("Mob save bonus")} or higher on the die.
                Compare each roll manually.
              </p>
              <button
                disabled={n("Saving creatures") < 1}
                onClick={() => act("mob", { save: true })}
              >
                Roll up to 30 saves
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
              {note("Chase role", ["Quarry", "Pursuer"])}
              {note("Travel", ["On foot", "Mounted", "Vehicle"])}
              {note("Route", ["Urban", "Wilderness", "Water", "Sky"])}
              <small>
                {v.legacy ? "Constitution check" : "Constitution save"} · DC 10
                after each extra Dash. Review exhaustion manually. Compare the
                quarry’s escape attempt with pursuers’ passive Perception.
              </small>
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
              {check("Weapon bonus", "1d20", "Station attack")}
              {check("", "1d6", "Full speed")}
              <small>
                Full speed ahead · multiply the die by 5 ft. Review movement
                manually.
              </small>
            </>
          )}
          {(mode === "Naval" || mode === "Aerial") && (
            <details className="toolReference">
              <summary>Officers and stations</summary>
              {[
                "Captain",
                "First mate",
                "Bosun",
                "Quartermaster",
                "Surgeon",
                "Cook",
                "Pilot",
                "Station",
                "Gunner",
              ].map((key) => note(key))}
              {note("Station order", [
                "Load",
                "Aim",
                "Fire",
                "Repair",
                "Stand by",
              ])}
            </details>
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
              {note("Commander")}
              {note("Side")}
              {note("Formation order", [
                "Attack",
                "Dash",
                "Defend",
                "Disengage",
                "Guard",
              ])}
              <label>
                Formation roster
                <textarea
                  key={unit.id + "roster"}
                  rows={4}
                  maxLength={2000}
                  placeholder="Ranks, counts, riders, mounts and attached characters"
                  defaultValue={journal.Roster}
                  onBlur={(e) =>
                    act("journal", { key: "Roster", value: e.target.value })
                  }
                />
              </label>
              {check("Morale bonus", "1d20", "Formation morale")}
              {check("Commander CHA", "1d20", "Command")}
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
        </details>
      )}
      {unit && (
        <details className="toolReference">
          <summary>Request a status review</summary>
          <label>
            Affected token
            <select value={recipient} onChange={(e) => choose(e.target.value)}>
              <option value="">Choose token</option>
              {v.tracker.entries.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Review type
            <select value={kind} onChange={(e) => request(e.target.value)}>
              {reviewKinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <button
            disabled={!v.tracker.entries.some((e) => e.id === recipient)}
            onClick={() => {
              act("requestReview", { kind, id: recipient });
              choose("");
            }}
          >
            Notify DM and controller
          </button>
          <small>
            Only the request is shared. Confirm the change manually in Combat.
          </small>
        </details>
      )}
      {v.tracker.log.slice(0, mode === "Mob" ? 30 : 8).map((l) => (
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

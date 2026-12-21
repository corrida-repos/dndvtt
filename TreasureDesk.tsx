import React, { useEffect, useRef, useState } from "react";
import { book } from "./Library";
import { savedBook, storeBook } from "./source-library";
import {
  challengeRating,
  treasureTargets,
  treasureThemes,
  coinTypes,
  coinTotalCp,
  combineCoins,
  type Coins,
  type TreasureAward,
} from "./treasure";
import type { View } from "./shared";

function coinText(coins: Coins) {
  return (
    coinTypes
      .flatMap((coin) =>
        coins[coin]
          ? [coins[coin]!.toLocaleString() + " " + coin.toUpperCase()]
          : [],
      )
      .join(" · ") || "No coins"
  );
}
function awardText(award: TreasureAward) {
  return [
    award.name +
      " (CR " +
      award.cr +
      ")" +
      (award.kind === "hoard" ? " hoard" : ""),
    coinText(award.coins),
    ...award.items.map(
      (item) =>
        item.quantity +
        " × " +
        item.name +
        (item.gp !== undefined ? " (" + item.gp + " gp each)" : ""),
    ),
  ].join("\n");
}
export function Treasure({
  v,
  send,
}: {
  v: View;
  send: (op: string, data: any) => void;
}) {
  const [sourceStatus, setSourceStatus] = useState<
    "loading" | "ready" | "offline"
  >("loading");
  const [leader, setLeader] = useState(""),
    [theme, setTheme] = useState(""),
    [copyState, setCopyState] = useState("");
  const targets = treasureTargets(v.tracker.entries);
  const missing = v.tracker.entries.filter(
    (e) => !e.stats?.party && challengeRating(e.stats?.cr) === undefined,
  );
  const awards = v.tracker.treasure?.awards ?? [];
  const pending = targets.filter(
    (t) => !awards.some((a) => a.kind === "individual" && a.token === t.id),
  );
  const signature = pending
    .map((t) => t.id)
    .sort()
    .join(",");
  const requested = useRef("");
  const act = (op: string, extra: object = {}) =>
    send("combat", { op, ...extra });
  const load = async () => {
    setSourceStatus("loading");
    try {
      const data = await book("loot.json");
      if (!(await savedBook("loot.json"))) await storeBook("loot.json", data);
      setSourceStatus("ready");
    } catch {
      setSourceStatus("offline");
    }
  };
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    if (
      sourceStatus === "loading" ||
      !signature ||
      requested.current === v.scene.id + ":" + signature
    )
      return;
    requested.current = v.scene.id + ":" + signature;
    act("treasureGenerate");
  }, [signature, sourceStatus, v.scene.id]);
  const hoardLeader =
    targets.find((t) => t.id === leader) ??
    [...targets].sort(
      (a, b) => challengeRating(b.stats?.cr)! - challengeRating(a.stats?.cr)!,
    )[0];
  const uncollected = awards.filter((a) => !a.collected);
  const coins = combineCoins(uncollected),
    value = coinTotalCp(coins);
  const shares = new Set(
    v.tracker.entries
      .filter((e) => e.stats?.party)
      .map((e) => e.characterId ?? e.id),
  ).size;
  const text = uncollected.map(awardText).join("\n\n");
  return (
    <section className="treasureDesk readyKits">
      <h3>Encounter treasure</h3>
      <p>
        {targets.length} eligible non-party creatures ·{" "}
        {v.legacy ? "2014" : "2024"} rules. Individual rewards are generated
        once per creature from its CR. Loot remains private until you choose to
        award it.
      </p>
      <small role="status">
        {sourceStatus === "loading"
          ? "Loading treasure tables…"
          : sourceStatus === "ready"
            ? "5etools loot catalog saved on this host."
            : "Offline individual treasure tables available."}
      </small>
      {!!pending.length && (
        <button
          className="primary"
          disabled={sourceStatus === "loading"}
          onClick={() => act("treasureGenerate")}
        >
          Generate {pending.length} remaining creature
          {pending.length === 1 ? "" : "s"}
        </button>
      )}
      {sourceStatus === "offline" && (
        <button onClick={() => void load()}>Load full loot catalog</button>
      )}
      {!!missing.length && (
        <details>
          <summary>
            {missing.length} non-party token{missing.length === 1 ? "" : "s"}{" "}
            without a valid CR
          </summary>
          <p>
            {missing.map((e) => e.name).join(", ")}. Set a creature CR in Combat
            if it should receive rolled treasure.
          </p>
        </details>
      )}
      <div className="treasureTotal">
        <small>Uncollected coins</small>
        <strong>{coinText(coins)}</strong>
        {shares > 0 && (
          <p>
            {shares} party share{shares === 1 ? "" : "s"} ·{" "}
            {(Math.floor(value / shares) / 100).toFixed(2)} GP equivalent each
            {value % shares ? " · " + (value % shares) + " CP remainder" : ""}.
            Gem, art and item awards remain separate.
          </p>
        )}
      </div>
      {awards.map((award) => (
        <details key={award.id} className="kitCard" open={!award.collected}>
          <summary>
            {award.name} · CR {award.cr}
            {award.kind === "hoard" ? " · Hoard" : ""}
            {award.collected ? " · Collected" : ""}
          </summary>
          <small>{award.source}</small>
          <strong>{coinText(award.coins)}</strong>
          {award.items.map((item, i) => (
            <div key={i}>
              {item.quantity} × {item.name}
              {item.gp !== undefined ? " · " + item.gp + " GP each" : ""}
            </div>
          ))}
          <div className="cluster">
            <button
              onClick={() =>
                act("treasureCollect", {
                  award: award.id,
                  value: !award.collected,
                })
              }
            >
              {award.collected ? "Mark uncollected" : "Mark collected"}
            </button>
            {award.kind === "hoard" && (
              <button
                onClick={() => act("treasureDiscard", { award: award.id })}
              >
                Discard hoard
              </button>
            )}
          </div>
        </details>
      ))}
      {!!hoardLeader && (
        <details className="toolReference">
          <summary>Prepare a treasure hoard</summary>
          <p>
            Use a leader’s CR for a group stash or the owner’s CR for a single
            creature’s hoard.
          </p>
          <label>
            Hoard owner
            <select
              aria-label="Hoard owner"
              value={hoardLeader.id}
              onChange={(e) => {
                setLeader(e.target.value);
                setTheme("");
              }}
            >
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · CR {t.stats!.cr}
                </option>
              ))}
            </select>
          </label>
          {!v.legacy && (
            <label>
              Treasure theme
              <select
                aria-label="Treasure theme"
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
              >
                <option value="">From creature / random</option>
                {treasureThemes.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          )}
          <button
            className="primary"
            disabled={
              sourceStatus !== "ready" ||
              awards.some(
                (a) => a.token === hoardLeader.id && a.kind === "hoard",
              )
            }
            onClick={() =>
              act("treasureHoard", {
                id: hoardLeader.id,
                theme: theme || undefined,
              })
            }
          >
            Generate hoard for {hoardLeader.name}
          </button>
        </details>
      )}
      {!!uncollected.length && (
        <details className="toolReference">
          <summary>Copy treasure for the party</summary>
          <textarea
            aria-label="Treasure to copy"
            readOnly
            value={text}
            rows={Math.min(14, Math.max(3, uncollected.length * 3))}
          />
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setCopyState("Treasure copied.");
              } catch {
                setCopyState("Select and copy the reward list.");
              }
            }}
          >
            Copy treasure
          </button>
          <output>{copyState}</output>
        </details>
      )}
    </section>
  );
}

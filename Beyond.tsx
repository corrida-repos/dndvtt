import { useEffect, useState } from "react";
import {
  ExternalLink,
  Shield,
  Heart,
  Footprints,
  Link2,
  Plus,
} from "lucide-react";
import { api } from "./api";
import {
  characterId,
  sheetLink,
  abilities,
  type View,
  type Character,
} from "./shared";

declare global {
  interface Window {
    waystoneNative?: {
      connect: (payload: {
        campaign: string;
        code: string;
      }) => Promise<{ ok: boolean }>;
    };
  }
}

export type Roster = {
  campaign: boolean;
  ready: boolean;
  characters: (Pick<Character, "name" | "id" | "asset"> & { taken: boolean })[];
};
export function CharacterPicker({
  invite,
  roster,
  select,
  selected,
}: {
  invite: string;
  roster: Roster;
  select: (id: string) => void;
  selected: string;
}) {
  const [link, setLink] = useState("");
  const chosen = roster.characters.find((c) => c.id === selected);
  if (!roster.ready)
    return (
      <p>
        Waiting for the DM to sync the campaign. This list updates
        automatically.
      </p>
    );
  return (
    <div className="picker">
      <div className="choices">
        {roster.characters.map((c) => (
          <button
            type="button"
            className={selected === c.id ? "on" : ""}
            aria-pressed={selected === c.id}
            disabled={c.taken}
            key={c.id}
            onClick={() => {
              select(c.id);
              setLink("");
            }}
          >
            {c.asset ? (
              <img
                alt=""
                src={"/api/portrait/" + invite + "/" + c.id + "?v=" + c.asset}
              />
            ) : (
              <span>{c.name[0]}</span>
            )}
            <strong>{c.name}</strong>
            {c.taken ? <small>In play</small> : selected === c.id ? "✓" : null}
          </button>
        ))}
      </div>
      {!roster.characters.length && <p>No characters on this campaign yet.</p>}
      <label htmlFor="sheetLink">Or paste your D&amp;D Beyond sheet link</label>
      <input
        id="sheetLink"
        value={link}
        placeholder="https://www.dndbeyond.com/characters/…"
        onChange={(e) => {
          setLink(e.target.value);
          select(characterId(e.target.value) || "");
        }}
      />
      {link && !chosen && (
        <p role="alert">That character isn’t on this campaign’s roster.</p>
      )}
      {chosen?.taken && <p role="alert">This character is already in play.</p>}
    </div>
  );
}

function CharacterCard({
  c,
  room,
  place,
}: {
  c: Character;
  room: string;
  place: (asset: string) => void;
}) {
  const [status, statusTo] = useState("");
  useEffect(() => statusTo(""), [c.updated]);
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="characterCard">
      <div className="row">
        {c.asset && <img alt="" src={"/api/image/" + room + "/" + c.asset} />}
        <div>
          <h3>{c.name}</h3>
          <p>{c.classes || (c.level ? "Level " + c.level : "")}</p>
        </div>
      </div>
      <div className="vitals">
        <span title="Hit points">
          <Heart />
          {c.hp ?? "–"}/{c.maxHp ?? "–"}
        </span>
        <span title="Armor class">
          <Shield />
          {c.ac ?? "–"}
        </span>
        <span title="Walking speed">
          <Footprints />
          {c.speed ?? "–"} ft
        </span>
      </div>
      <div className="abilities">
        {abilities.map((k) => (
          <div key={k}>
            <small>{k}</small>
            <b>{c.scores[k] ?? "–"}</b>
          </div>
        ))}
      </div>
      <p>
        Initiative {c.initiative ?? "–"} · Passive {c.passive ?? "–"}
      </p>
      <small>
        {!c.updated
          ? "Waiting for sheet"
          : (now - c.updated > 150000 ? "Last seen " : "Synced ") +
            new Date(c.updated).toLocaleTimeString()}
      </small>
      <button
        onClick={async () => {
          try {
            await api("characters/" + room, {
              action: "refresh",
              character: c.id,
            });
            statusTo("Requested a fresh reading from the DM’s sheet tab.");
          } catch (e: any) {
            statusTo(e.message);
          }
        }}
      >
        Refresh snapshot
      </button>
      {status && <small>{status}</small>}
      {Object.entries(c.sections || {}).map(([title, rows]) => (
        <details key={title}>
          <summary>
            {title} · {rows.length}
          </summary>
          <small>
            {c.captured?.[title]
              ? "Captured " + new Date(c.captured[title]).toLocaleString()
              : "Saved section"}
          </small>
          {rows.map((row, i) => (
            <p key={i}>{row}</p>
          ))}
        </details>
      ))}
      <a
        href={sheetLink(c.id)}
        className="row"
        target="_blank"
        rel="noreferrer"
      >
        Open sheet <ExternalLink />
      </a>
      {c.asset ? (
        <button className="primary" onClick={() => place(c.asset)}>
          <Plus /> Place token
        </button>
      ) : (
        <p>Waiting for portrait</p>
      )}
    </div>
  );
}

export function BeyondPanel({
  room,
  v,
  place,
}: {
  room: string;
  v: View;
  place: (asset: string) => void;
}) {
  const [campaign, set] = useState(
    v.campaign ? "https://www.dndbeyond.com/campaigns/" + v.campaign : "",
  );
  const [notice, show] = useState("");
  const [busy, wait] = useState(false);
  const waitingSheets = v.characters?.filter((c) => !c.updated).length ?? 0;
  useEffect(() => {
    const listener = (e: MessageEvent) => {
      if (
        e.origin === location.origin &&
        e.source === window &&
        e.data?.type === "waystone-result"
      )
        show(
          e.data.ok
            ? ""
            : "Could not reach the extension. Reload Waystone and retry.",
        );
    };
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, []);
  async function pair() {
    const id = campaign
      .trim()
      .match(
        /^(?:https:\/\/(?:www\.)?dndbeyond\.com\/campaigns\/)?([1-9]\d{0,14})\/?(?:[?#].*)?$/i,
      )?.[1];
    if (!id) return show("Use the campaign page URL, not a join link.");
    if (
      !window.waystoneNative &&
      !document.documentElement.dataset.waystoneBeyond
    )
      return show(
        "Desktop app: use the native D&D Beyond connection. Browser: load the Waystone Beyond extension, then reload.",
      );
    if (
      !v.campaign &&
      v.people.some((p) => p.id !== "dm") &&
      !confirm(
        "Current guests will need to rejoin as their characters. Continue?",
      )
    )
      return;
    wait(true);
    try {
      const { code } = await api("characters/" + room, {
        action: "pair",
        campaign: id,
      });
      if (window.waystoneNative) {
        const result = await window.waystoneNative.connect({
          campaign: id,
          code,
        });
        show(
          result.ok ? "Opening the campaign…" : "Could not open D&D Beyond.",
        );
      } else {
        window.postMessage(
          { type: "waystone-connect", campaign: id, code },
          location.origin,
        );
        show("Opening the campaign…");
      }
    } catch (e: any) {
      show(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="beyondPanel">
      <h2>{v.dm ? "D&D Beyond" : "Your character"}</h2>
      {v.dm && (
        <>
          <p>
            On the desktop app, sign in to D&D Beyond in the native window.
            Waystone opens the campaign and character sheets automatically and
            keeps their snapshots current. Browser hosting still uses the
            Waystone Beyond extension.
          </p>
          <input
            aria-label="Campaign URL"
            value={campaign}
            onChange={(e) => set(e.target.value)}
            readOnly={!!v.campaign}
            placeholder="Paste campaign URL"
          />
          <button className="primary" disabled={busy} onClick={pair}>
            <Link2 />
            {v.campaign ? "Reconnect campaign" : "Link campaign"}
          </button>
          {waitingSheets > 0 && (
            <p role="status">
              Waiting for {waitingSheets}{" "}
              {waitingSheets === 1 ? "sheet" : "sheets"}. Desktop Waystone opens
              character sheets automatically; browser hosting uses tabs.
            </p>
          )}
          {!!v.characters?.length && (
            <details open>
              <summary>Party overview</summary>
              <div className="partyOverview">
                {v.characters.map((c) => {
                  const actors = v.scene.tokens.filter(
                    (t) =>
                      t.asset === c.asset ||
                      v.tracker.entries.some(
                        (e) => e.id === t.id && e.characterId === c.id,
                      ),
                  );
                  const actor = actors.length === 1 ? actors[0] : undefined;
                  const entry = v.tracker.entries.find(
                    (e) => e.id === actor?.id,
                  );
                  const a = entry?.stats;
                  const controller =
                    actor?.controller ||
                    actor?.owner ||
                    "pc:" + room + ":" + c.id;
                  const person = v.people.find((p) => p.id === controller);
                  const flags = [
                    a?.life !== "Active" && a?.life,
                    a?.conditions,
                    a?.concentration && "Concentrating",
                    a?.reviewRound &&
                      v.tracker.round >= a.reviewRound &&
                      "Review",
                  ].filter(Boolean);
                  return (
                    <section key={c.id}>
                      <h4>{c.name}</h4>
                      <small>
                        Level {c.level ?? "–"} ·{" "}
                        {actors.length > 1
                          ? "Multiple tokens"
                          : person
                            ? "Controller · " + person.name
                            : "Offline"}
                        {actors.length === 0 && " · Unplaced"}
                      </small>
                      <dl>
                        <div>
                          <dt>HP</dt>
                          <dd>
                            {a?.hp ?? c.hp ?? "–"}/{a?.maxHp ?? c.maxHp ?? "–"}
                          </dd>
                        </div>
                        <div>
                          <dt>Temp HP</dt>
                          <dd>{a?.temp ?? "–"}</dd>
                        </div>
                        <div>
                          <dt>AC</dt>
                          <dd>{a?.ac ?? c.ac ?? "–"}</dd>
                        </div>
                        <div>
                          <dt>Initiative</dt>
                          <dd>{entry?.initiative ?? "–"}</dd>
                        </div>
                        <div>
                          <dt>Passive</dt>
                          <dd>{c.passive ?? "–"}</dd>
                        </div>
                        <div>
                          <dt>Speed</dt>
                          <dd>{a?.speed ?? c.speed ?? "–"}</dd>
                        </div>
                      </dl>
                      {flags.length > 0 && <p>{flags.join(" · ")}</p>}
                    </section>
                  );
                })}
              </div>
              {!v.synced && (
                <button
                  onClick={() => {
                    if (
                      confirm(
                        "Allow joins from the last saved roster? Membership changes will not be checked until you reconnect.",
                      )
                    )
                      api("characters/" + room, { action: "snapshot" }).catch(
                        (e) => show(e.message),
                      );
                  }}
                >
                  Use saved roster
                </button>
              )}
            </details>
          )}
          {v.campaign && (
            <>
              <p>
                {v.offline
                  ? "Using saved roster"
                  : v.synced
                    ? "Roster connected"
                    : v.linked
                      ? "Waiting for campaign data…"
                      : "Reconnect before guests join."}
              </p>
              <button
                onClick={async () => {
                  if (
                    confirm(
                      "Disconnect this campaign and its guests? Placed artwork stays on the board.",
                    )
                  ) {
                    await api("characters/" + room, { action: "stop" });
                    show("");
                    set("");
                  }
                }}
              >
                Disconnect campaign
              </button>
            </>
          )}
          {notice && <p role="alert">{notice}</p>}
        </>
      )}
      {v.characters?.map((c) => (
        <CharacterCard key={c.id} c={c} room={room} place={place} />
      ))}
    </div>
  );
}

import React, { useEffect, useState } from "react";
import type { View } from "./shared";
export function GameLog({
  v,
  send,
}: {
  v: View;
  send: (type: string, data: any) => void;
}) {
  const status = v.logStatus;
  const [query, search] = useState(""),
    [now, tick] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);
  const act = (op: string, extra = {}) => send("gameLog", { op, ...extra });
  const rows = (v.gameLog || []).filter((row) =>
    (row.who + " " + row.label)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="combat beyondLog">
      <h3>D&amp;D Beyond · Game Log</h3>
      {status && (
        <>
          <button
            className={status.enabled ? "on" : "primary"}
            disabled={!v.linked && !status.enabled}
            onClick={() => act("sync", { enabled: !status.enabled })}
          >
            {status.enabled ? "Pause log sync" : "Start log sync"}
          </button>
          <p role="status">
            {!v.linked
              ? "Link or reconnect the campaign in Party."
              : !status.enabled
                ? "Open the Game Log on the DM’s Beyond campaign page. Leave that tab open."
                : !status.last || now - status.last > 65000
                  ? "Waiting for D&D Beyond sync. Refresh the campaign window and open its Game Log."
                  : !status.open
                    ? "Open Game Log on the Beyond campaign page."
                    : status.recognized
                      ? "Connected · " +
                        status.recognized +
                        " visible results · " +
                        new Date(status.last).toLocaleTimeString()
                      : "Connected · No completed rolls recognized yet."}
          </p>
          {status.enabled && status.last && (
            <small>
              {status.readerVersion
                ? "Reporting reader: Waystone Beyond " + status.readerVersion
                : "Reporting reader version unavailable. Reload Waystone Beyond and refresh the campaign tab."}
            </small>
          )}
          <small>
            New rolls marked public are shared. Beyond can omit the audience
            from its Game Log. Confirm a roll was public before sharing it with
            the party. Explicitly private rolls stay with the DM.
          </small>
          {status.enabled && v.linked && (
            <>
              <label className="autoRoll">
                <input
                  type="checkbox"
                  checked={status.automatic}
                  onChange={(e) => act("auto", { enabled: e.target.checked })}
                />{" "}
                Auto-apply public initiative
              </label>
              <small>
                Matches one visible campaign token in the live scene. Manual and
                Waystone results take priority. Reconnect resets this option.
              </small>
            </>
          )}
        </>
      )}
      {!!v.gameLog?.length && (
        <input
          type="search"
          aria-label="Filter Beyond rolls"
          placeholder="Find character or roll"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      {!rows.length && (
        <p>
          {query
            ? "No matching rolls."
            : v.dm
              ? "No imported rolls yet."
              : "No rolls shared yet."}
        </p>
      )}
      {rows.map((row) => (
        <article key={row.key}>
          <div className="result">
            <b>{row.total}</b>
            <span>
              {row.who} · {row.label}
            </span>
            <small>
              {row.formula} {row.detail}
            </small>
            <small>
              {row.at
                ? new Date(row.at).toLocaleString()
                : "Imported " + new Date(row.received).toLocaleTimeString()}
              {v.dm &&
                " · " +
                  (row.shared
                    ? "Shared"
                    : row.audience === "private"
                      ? "Private"
                      : row.audience === "unknown"
                        ? "Audience unmarked · DM view"
                        : "DM view")}
              {row.applied ? " · Initiative applied" : ""}
            </small>
          </div>
          {v.dm && row.audience !== "private" && (
            <div className="cluster">
              <button
                onClick={() =>
                  act("share", { key: row.key, enabled: !row.shared })
                }
              >
                {row.shared ? "Hide from party" : "Share with party"}
              </button>
              {/^initiative(?: check)?$/i.test(row.label) &&
                v.scene.id === v.active &&
                !row.applied && (
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          "Set " +
                            row.who +
                            "’s initiative to " +
                            row.total +
                            " in the live scene? Players can see the new initiative.",
                        )
                      )
                        act("apply", { key: row.key });
                    }}
                  >
                    Apply initiative
                  </button>
                )}
            </div>
          )}
        </article>
      ))}
      {v.dm && !!v.gameLog?.length && (
        <button
          onClick={() => {
            if (
              confirm(
                "Clear imported rolls for this room? Initiative stays unchanged.",
              )
            )
              act("clear");
          }}
        >
          Clear Beyond log
        </button>
      )}
    </section>
  );
}

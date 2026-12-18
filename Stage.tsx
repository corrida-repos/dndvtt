import React, { useState } from "react";
import type { View, Scene, StageItem, Point } from "./shared";
type Send = (type: string, data?: any) => void;
export type Draft = Partial<StageItem> & { kind: StageItem["kind"] };
export function Stage({
  v,
  send,
  start,
  locate,
}: {
  v: View;
  send: Send;
  start: (d: Draft) => void;
  locate: (id: string) => void;
}) {
  const [asset, pick] = useState(""),
    [text, write] = useState("");
  const a = v.assets.find((a) => a.id === asset);
  const edit = (key: string, update: Partial<StageItem>) =>
    send("stage", { key, update });
  return (
    <section className="combat">
      <h3>Scene layers</h3>
      <select
        aria-label="Layer artwork"
        value={asset}
        onChange={(e) => pick(e.target.value)}
      >
        <option value="">Select artwork</option>
        {v.assets
          .filter((a) => a.map)
          .map((a) => (
            <option key={a.id} value={a.id}>
              Map · {a.name}
            </option>
          ))}
      </select>
      <button
        disabled={!a}
        onClick={() =>
          a &&
          start({
            kind: "Map",
            asset: a.id,
            text: a.name,
            width: 10,
          })
        }
      >
        Place map layer
      </button>
      <textarea
        placeholder="Note or label"
        value={text}
        onChange={(e) => write(e.target.value)}
        maxLength={500}
      />
      <div className="cluster">
        {["Label", "Secret"].map((kind) => (
          <button
            key={kind}
            disabled={!text.trim()}
            onClick={() =>
              start({ kind: "Note", text, hidden: kind === "Secret" })
            }
          >
            {kind}
          </button>
        ))}
      </div>
      <h3>Barriers</h3>
      <p>
        Tap the two ends on grid intersections. In dark scenes walls and closed
        doors block vision. Windows let light through.
      </p>
      <div className="cluster">
        {(["Wall", "Door", "Window"] as const).map((kind) => (
          <button key={kind} onClick={() => start({ kind })}>
            {kind}
          </button>
        ))}
      </div>
      <h3>Outliner</h3>
      {v.scene.tokens.map((t) => (
        <button key={t.id} onClick={() => locate(t.id)}>
          Locate · {t.name}
        </button>
      ))}
      {[...(v.scene.stage || [])].reverse().map((i) => (
        <details key={i.key}>
          <summary>
            {i.kind} · {i.text || i.key.slice(0, 4)}{" "}
            {i.hidden ? "(private)" : ""}
          </summary>
          <div className="cluster">
            {i.kind === "Door" && (
              <button onClick={() => edit(i.key, { open: !i.open })}>
                {i.open ? "Close door" : "Open door"}
              </button>
            )}
            {i.kind === "Note" && (
              <textarea
                defaultValue={i.text}
                onBlur={(e) => edit(i.key, { text: e.target.value })}
              />
            )}
            {!i.end && (
              <button onClick={() => edit(i.key, { hidden: !i.hidden })}>
                {i.hidden ? "Show" : "Hide"}
              </button>
            )}
            <button onClick={() => start(i)}>Reposition</button>
            <button onClick={() => send("stage", { key: i.key, op: "front" })}>
              Front
            </button>
            <button onClick={() => send("stage", { key: i.key, op: "remove" })}>
              Remove
            </button>
          </div>
          {i.asset && (
            <div className="statgrid">
              {(["width", "angle", "opacity"] as const).map((k) => (
                <label key={k}>
                  {k}
                  <input
                    key={i[k]}
                    type="number"
                    step={k === "opacity" ? 0.1 : 1}
                    defaultValue={i[k]}
                    onBlur={(e) => edit(i.key, { [k]: Number(e.target.value) })}
                  />
                </label>
              ))}
            </div>
          )}
        </details>
      ))}
    </section>
  );
}
export function Scenery({
  s,
  g,
  dm,
  draft,
}: {
  s: Scene;
  g: Scene["grid"];
  dm: boolean;
  draft?: Point;
}) {
  return (
    <>
      {s.stage
        ?.filter((i) => i.kind === "Note")
        .map((i) => (
          <div
            key={i.key}
            className={"mapNote " + (i.hidden ? "secretNote" : "")}
            style={{ left: g.x + i.x * g.size, top: g.y + i.y * g.size }}
          >
            {i.text}
          </div>
        ))}
      {dm && (
        <svg
          className="absolute inset-0 pointer-events-none"
          width={s.w}
          height={s.h}
        >
          <g transform={`translate(${g.x} ${g.y}) scale(${g.size})`}>
            {s.stage?.map(
              (i) =>
                i.end && (
                  <line
                    key={i.key}
                    x1={i.x}
                    y1={i.y}
                    x2={i.end.x}
                    y2={i.end.y}
                    strokeWidth=".09"
                    strokeDasharray={i.open ? ".18 .15" : ""}
                    stroke={
                      i.kind === "Door"
                        ? i.open
                          ? "#65deb4"
                          : "#ffb75a"
                        : i.kind === "Window"
                          ? "#72cdff"
                          : "#e6869e"
                    }
                  />
                ),
            )}
            {draft && (
              <circle cx={draft.x} cy={draft.y} r=".2" fill="#ffb75a" />
            )}
          </g>
        </svg>
      )}
    </>
  );
}

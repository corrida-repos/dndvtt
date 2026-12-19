import type { Aim } from "./Aim";
import React from "react";
import { dueReminders, type Token, type View } from "./shared";
type Send = (type: string, data?: any) => void;
export function Ribbon({
  recent,
  repeat,
  v,
  send,
  locate,
  actions,
}: {
  v: View;
  send: Send;
  locate: (id: string) => void;
  actions: (id: string) => void;
  recent: Aim[];
  repeat: (a: Aim) => void;
}) {
  const { active, entries, round, movement: m } = v.tracker;
  const order = entries.filter((e) => !e.excluded && e.initiative != null);
  const position = order.findIndex((e) => e.id === active);
  const next = position < 0 ? undefined : order[(position + 1) % order.length];
  const notice =
    v.dm || position < 0
      ? ""
      : order[position].stats
        ? "Your turn"
        : next?.stats
          ? "Up next"
          : "";
  const ref = React.useRef<HTMLDivElement>(null);
  const tap = React.useRef<{ id: number; x: number; y: number } | undefined>(
    undefined,
  );
  const lastTouch = React.useRef(-Infinity);
  React.useEffect(() => {
    ref.current
      ?.querySelector("[aria-current=true]")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active]);
  const op = (op: string) => send("combat", { op, id: active, round });
  const limit = m?.speed != null ? m.speed * (m.dash ? 2 : 1) : null;
  return (
    <div className="ribbon">
      <div className="queue" ref={ref}>
        <strong>R{round}</strong>
        {notice && (
          <span className="turnNotice" role="status">
            {notice}
          </span>
        )}
        {order.map((e) => (
          <button
            key={e.id}
            aria-current={e.id === active}
            onClick={() => locate(e.id)}
          >
            {e.initiative} {e.name}
          </button>
        ))}
      </div>
      {m && (
        <div className="turnBar">
          <button onClick={() => actions(active)}>Actions</button>
          <span
            style={{
              color: limit != null && m.spent > limit ? "#ff9478" : "#94dcc9",
            }}
          >
            {m.spent}
            {limit != null ? "/" + limit : ""} ft
          </span>
          <button
            aria-pressed={m.dash}
            className={m.dash ? "on" : ""}
            onClick={() => op("dash")}
          >
            Dash
          </button>
          <button
            disabled={!m.spent}
            onPointerDown={(e) => {
              tap.current =
                e.pointerType === "touch" && e.isPrimary
                  ? { id: e.pointerId, x: e.clientX, y: e.clientY }
                  : undefined;
              lastTouch.current = -Infinity;
            }}
            onPointerCancel={() => (tap.current = undefined)}
            onPointerUp={(e) => {
              const start = tap.current;
              tap.current = undefined;
              if (!start || start.id !== e.pointerId) return;
              // Some touch browsers suppress the click following a map drag.
              // Consume the tap once and ignore the compatibility click.
              lastTouch.current = e.timeStamp;
              if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 10)
                op("rewind");
            }}
            onClick={(e) => {
              if (e.detail === 0 || e.timeStamp - lastTouch.current > 800)
                op("rewind");
            }}
          >
            Rewind
          </button>
          {(v.dm || v.permissions?.endTurn !== false) && (
            <button className="primary" onClick={() => op("endTurn")}>
              End turn
            </button>
          )}
          {recent
            .filter((a) => a.id === active)
            .slice(0, 3)
            .map((a) => (
              <button
                key={a.name}
                title={"Preview " + a.name}
                onClick={() => repeat(a)}
              >
                ↺ {a.name}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
export function Badges({ v, t }: { v: View; t: Token }) {
  const entry = v.tracker.entries.find((e) => e.id === t.id),
    a = entry?.stats;
  if (!a) return null;
  const labels = [
    a.life !== "Active" && a.life,
    a.conditions,
    dueReminders(entry, v.tracker.round).length > 0 && "Review",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      {a.maxHp != null && a.hp != null && a.maxHp > 0 && (
        <div className="hpMeter" title={a.hp + "/" + a.maxHp}>
          <div
            style={{
              width: Math.min(100, Math.max(0, (100 * a.hp) / a.maxHp)) + "%",
              background: a.hp * 2 > a.maxHp ? "#72dcb0" : "#fb996f",
            }}
          />
        </div>
      )}
      {(labels || a.concentration) && (
        <small className="conditionBadge" title={labels}>
          {a.concentration ? "◈ " : ""}
          {labels}
        </small>
      )}
    </>
  );
}
export function Permissions({ v, send }: { v: View; send: Send }) {
  return (
    <details className="combat">
      <summary>Player permissions</summary>
      {Object.entries({
        move: "Move unlocked tokens",
        upload: "Upload tokens",
        draw: "Draw and erase",
        stats: "Edit own stats",
        endTurn: "End own turn",
        share: "Share templates",
      }).map(([key, title]) => (
        <label key={key} style={{ display: "flex", alignItems: "center" }}>
          <input
            type="checkbox"
            style={{ width: 20 }}
            checked={
              v.permissions?.[key as keyof typeof v.permissions] !== false
            }
            onChange={(e) =>
              send("permission", { key, value: e.target.checked })
            }
          />
          {title}
        </label>
      ))}
    </details>
  );
}

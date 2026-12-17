import React, { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import {
  MousePointer2,
  Hand,
  Ruler,
  Pencil,
  Eraser,
  CloudFog,
  Radio,
  Link2,
  PanelRight,
  Grid3X3,
  Magnet,
  Scan,
  Minus,
  Plus,
  Lock,
  LockOpen,
  Copy,
  Trash2,
  Upload,
  ChevronLeft,
  Settings2,
  X,
  Users,
  RotateCw,
} from "lucide-react";
import {
  type Point,
  type View,
  type Grid,
  type Stroke,
  type Token,
  calibrate,
  snap,
  feet,
  terrain,
} from "./shared";
import { api, invite } from "./api";
import { Tiles } from "./Map";
const tools = {
  Select: MousePointer2,
  Pan: Hand,
  Measure: Ruler,
  Draw: Pencil,
  Erase: Eraser,
  Fog: CloudFog,
  Ping: Radio,
  Align: Settings2,
};
const zero = { x: 0, y: 0 };
function path(ps: Point[]) {
  return ps.map(({ x, y }, i) => (i ? "L" : "M") + x + " " + y).join(" ");
}
function line(shape: string, ps: Point[]) {
  const a = ps[0],
    b = ps.at(-1)!;
  if (shape === "Circle")
    return <circle cx={a.x} cy={a.y} r={Math.hypot(a.x - b.x, a.y - b.y)} />;
  if (shape === "Rectangle")
    return (
      <rect
        x={Math.min(a.x, b.x)}
        y={Math.min(a.y, b.y)}
        width={Math.abs(a.x - b.x)}
        height={Math.abs(a.y - b.y)}
      />
    );
  return (
    <path
      d={
        path(shape === "Line" ? [a, b] : ps) + (shape === "Polygon" ? "Z" : "")
      }
    />
  );
}
const compact = () =>
  matchMedia("(max-width: 960px), (max-height: 500px)").matches;
function Board({
  room,
  v,
  send,
  motion,
  ping,
  notify,
}: {
  room: string;
  v: View;
  send: (type: string, data?: any) => void;
  motion: any;
  ping: any;
  notify: (s: string) => void;
}) {
  const s = v.scene,
    dm = v.dm;
  const area = useRef<HTMLDivElement>(null),
    drag = useRef<any>(null),
    touch = useRef(new Map<number, Point>()),
    pinch = useRef<any>(null);
  const [menu, menuAt] = useState<Point | null>(null),
    hold = useRef<any>(null);
  const [cam, C] = useState({ ...zero, z: 1 }),
    [panel, P] = useState(!compact()),
    [tab, B] = useState("Tokens"),
    [tool, T] = useState("Select"),
    [grid, G] = useState(true),
    [mag, M] = useState(true),
    [sel, S] = useState(""),
    [asset, A] = useState(""),
    [temp, D] = useState<Token | null>(null),
    [ps, L] = useState<Point[]>([]),
    [shape, H] = useState("Brush"),
    [color, K] = useState("#ffba61"),
    [width, W] = useState(3),
    [hide, F] = useState(false),
    [draft, Q] = useState<Grid>(s.grid),
    [n, N] = useState(5),
    [covered, U] = useState(true),
    [way, Y] = useState(false),
    [busy, J] = useState(false);
  const g = tool === "Align" ? draft : s.grid,
    t = s.tokens.find((a) => a.id === sel);
  const pixel = (p: Point) => ({
    x: p.x * g.size + g.x,
    y: p.y * g.size + g.y,
  });
  const local = (e: any) => ({
    x: e.clientX - area.current!.getBoundingClientRect().left,
    y: e.clientY - area.current!.getBoundingClientRect().top,
  });
  const image = (p: Point) => ({
    x: (p.x - cam.x) / cam.z,
    y: (p.y - cam.y) / cam.z,
  });
  const world = (p: Point) => ({
    x: (image(p).x - g.x) / g.size,
    y: (image(p).y - g.y) / g.size,
  });
  function center() {
    return {
      x: area.current!.clientWidth / 2,
      y: area.current!.clientHeight / 2,
    };
  }
  function fit() {
    if (!area.current) return;
    const p = center(),
      z = 0.94 * Math.min((2 * p.x) / s.w, (2 * p.y) / s.h);
    C({ z, x: p.x - (s.w * z) / 2, y: p.y - (s.h * z) / 2 });
  }
  useEffect(() => {
    const observer = new ResizeObserver(fit);
    observer.observe(area.current!);
    return () => {
      observer.disconnect();
      clearTimeout(hold.current);
    };
  }, []);
  function zoom(f: number, p = center()) {
    const z = Math.max(0.025, Math.min(16, cam.z * f));
    C({ z, x: p.x - image(p).x * z, y: p.y - image(p).y * z });
  }
  function mode(k: string) {
    menuAt(null);
    S("");
    A("");
    T(k);
    L([]);
    D(null);
    H("Brush");
    Q(s.grid);
    if (k === "Align") G(true);
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") mode("Select");
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [s.grid]);
  const pos = (p: Point, size = 1) => (mag ? snap(p, size) : p);
  function place(id: string, p: Point) {
    send("place", { asset: id, ...pos({ x: p.x - 0.5, y: p.y - 0.5 }) });
    A("");
  }
  function fog(points: Point[]) {
    if (points.some((p) => Math.abs(p.x) > 300 || Math.abs(p.y) > 300)) {
      L([]);
      notify("Select a smaller area");
      return;
    }
    send("fog", { keys: terrain(s, points, shape, width), hide });
    L([]);
  }
  function down(e: React.PointerEvent) {
    const a = local(e),
      p = world(a);
    menuAt(null);
    clearTimeout(hold.current);
    touch.current.set(e.pointerId, a);
    area.current!.setPointerCapture(e.pointerId);
    if (touch.current.size > 1) {
      drag.current = null;
      D(null);
      const [a, b] = [...touch.current.values()];
      pinch.current = {
        base: cam.z,
        length: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        anchor: image({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }),
      };
      return;
    }
    const el = (e.target as HTMLElement).closest(
      "[data-id]",
    ) as HTMLElement | null;
    const id = el?.dataset.id,
      tok = s.tokens.find((t) => t.id === id);
    if (!tok && tool === "Select" && !asset) {
      const open = () => {
        S("");
        drag.current = null;
        menuAt({
          x: Math.min(a.x, area.current!.clientWidth - 155),
          y: Math.min(a.y, area.current!.clientHeight - 160),
        });
      };
      if (e.button === 2) {
        open();
        return;
      }
      if (e.pointerType === "touch") hold.current = setTimeout(open, 550);
    }
    const pan = tool === "Pan" || e.button === 1 || (e.button === 2 && !tok);
    if (!pan) {
      if (asset) {
        drag.current = { asset };
        return;
      }
      if (tool === "Align") {
        L(ps.length === 1 ? [...ps, image(a)] : [image(a)]);
        return;
      }
      if (tool === "Ping") {
        drag.current = { ping: true };
        return;
      }
      if (tool === "Erase") {
        if (id) send("erase", { id });
        return;
      }
      if (tool === "Fog" && shape === "Polygon") {
        L([...ps, p]);
        return;
      }
      if (tool === "Draw" || tool === "Fog" || tool === "Measure") {
        const start = tool === "Measure" ? pos(p) : p;
        const initial =
          tool === "Measure" && way && ps.length ? [...ps] : [start];
        drag.current = { initial, points: initial };
        L(initial);
        return;
      }
      S(id || "");
      if (tok) {
        if (!dm && tok.locked) return;
        drag.current = { tok, p, last: 0 };
        return;
      }
    }
    drag.current = { a, cam };
  }
  function move(e: React.PointerEvent) {
    const a = local(e),
      p = world(a),
      d = drag.current;
    if (touch.current.has(e.pointerId)) touch.current.set(e.pointerId, a);
    if (touch.current.size === 2) {
      const [a, b] = [...touch.current.values()],
        len = Math.hypot(a.x - b.x, a.y - b.y);
      const start = pinch.current;
      if (start) {
        const z = Math.max(
          0.025,
          Math.min(16, (start.base * len) / start.length),
        );
        C({
          z,
          x: (a.x + b.x) / 2 - start.anchor.x * z,
          y: (a.y + b.y) / 2 - start.anchor.y * z,
        });
      }
      return;
    }
    if (!d || d.asset || d.ping) return;
    if (d.cam && Math.hypot(a.x - d.a.x, a.y - d.a.y) > 6)
      clearTimeout(hold.current);
    if (d.cam)
      return C({ ...cam, x: d.cam.x + a.x - d.a.x, y: d.cam.y + a.y - d.a.y });
    if (d.tok) {
      if (!d.next && feet(p, d.p) * scale < 15) return;
      const m = {
        ...d.tok,
        ...pos(
          { x: d.tok.x + p.x - d.p.x, y: d.tok.y + p.y - d.p.y },
          d.tok.size,
        ),
      };
      d.next = m;
      D(m);
      if (Date.now() - d.last > 55) {
        send("drag", m);
        d.last = Date.now();
      }
    } else {
      d.points =
        shape === "Brush" && tool !== "Measure"
          ? [...d.points.slice(0, 2046), p]
          : [...d.initial, tool === "Measure" ? pos(p) : p];
      L(d.points);
    }
  }
  function up(e: React.PointerEvent) {
    clearTimeout(hold.current);
    touch.current.delete(e.pointerId);
    pinch.current = null;
    const d = drag.current;
    drag.current = null;
    D(null);
    if (!d || e.type === "pointercancel") return;
    if (d.asset) return place(d.asset, world(local(e)));
    if (d.ping) return send("ping", world(local(e)));
    if (d.next) send("drop", d.next);
    if (d.points && tool === "Draw") {
      send("draw", { points: d.points, color, width, shape });
      L([]);
    }
    if (d.points && tool === "Fog") fog(d.points);
  }
  async function upload(file?: File) {
    if (!file) return;
    const body = new FormData();
    body.append("file", file);
    J(true);
    try {
      const a = await api(
        "upload/" + room + "/" + (tab === "Maps" ? "map" : "token"),
        body,
      );
      if (a.map) send("new", { asset: a.id, dark: covered });
      else {
        mode("Select");
        A(a.id);
        if (compact()) P(false);
      }
    } catch (e: any) {
      notify(e.message);
    } finally {
      J(false);
    }
  }
  const scale = cam.z * g.size,
    img = (id: string) => "/api/image/" + room + "/" + id;
  const live = v.active === s.id,
    edit = (change: Partial<Token>) => send("edit", { ...t, ...change });
  const distance =
    temp && t
      ? feet(temp, t)
      : ps.reduce((n, p, i) => (i ? n + feet(p, ps[i - 1]) : 0), 0);
  const fogPath = React.useMemo(
    () =>
      s.cells
        .map((c) => {
          const [x, y] = c.split(",").map(Number);
          return "M" + x + " " + y + "h1v1h-1Z";
        })
        .join(""),
    [s.cells],
  );
  return (
    <main className={dm ? "table" : "table player"}>
      <header>
        <div className="row">
          {dm && (
            <a href="/" title="Rooms">
              <ChevronLeft />
            </a>
          )}
          <strong>{v.name}</strong>
          <span className="sceneName">/ &nbsp; {s.name}</span>
        </div>
        <div className="row">
          <button
            onClick={() => {
              P(true);
              B("Party");
            }}
          >
            <Users />
            {v.people.length}
          </button>
          {dm && (
            <button className="primary" onClick={() => invite(v.invite)}>
              <Link2 />
              Invite
            </button>
          )}
          {!dm && (
            <button
              onClick={async () => {
                await api("logout", {});
                location.href = "/";
              }}
            >
              Leave
            </button>
          )}
          <button
            title="Library"
            aria-label="Token library"
            aria-expanded={panel}
            onClick={() => {
              if (!panel) B("Tokens");
              P(!panel);
            }}
          >
            <PanelRight />
          </button>
        </div>
      </header>
      <div className="workspace">
        <div
          ref={area}
          className={"area " + (tool === "Select" && !asset ? "" : "aim")}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onWheel={(e) => zoom(Math.exp(-e.deltaY * 0.0015), local(e))}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const id = e.dataTransfer.getData("token");
            if (id) place(id, world(local(e)));
          }}
        >
          <div
            className="board"
            style={{
              width: s.w,
              height: s.h,
              transform:
                "translate(" +
                cam.x +
                "px," +
                cam.y +
                "px) scale(" +
                cam.z +
                ")",
            }}
          >
            {s.map && (
              <Tiles
                key={s.revision}
                src={"/api/tile/" + room + "/" + s.id + "/" + s.revision}
                w={s.w}
                h={s.h}
              />
            )}
            <svg className="absolute inset-0" width={s.w} height={s.h}>
              <defs>
                <pattern
                  id="grid"
                  patternUnits="userSpaceOnUse"
                  x={g.x}
                  y={g.y}
                  width={g.size}
                  height={g.size}
                >
                  <path
                    d={"M0 " + g.size + "V0H" + g.size}
                    stroke={g.color}
                    opacity={g.opacity}
                    strokeWidth={2 / cam.z}
                    fill="none"
                  />
                </pattern>
              </defs>
              {grid && <rect width="100%" height="100%" fill="url(#grid)" />}
              <g
                transform={
                  "translate(" + g.x + " " + g.y + ") scale(" + g.size + ")"
                }
              >
                {(dm || !s.map) && tool !== "Align" && (
                  <path
                    fill="#030610"
                    opacity={dm ? 0.64 : 1}
                    fillRule="evenodd"
                    d={(s.dark ? "M-2 -2H300V300H-2Z" : "") + fogPath}
                  />
                )}
                {s.ink.map((i) => (
                  <g
                    key={i.id}
                    data-id={i.id}
                    stroke={i.color}
                    fill="none"
                    strokeWidth={i.width / 50}
                    strokeLinecap="round"
                    style={{
                      pointerEvents: tool === "Erase" ? "stroke" : "none",
                    }}
                  >
                    {line(i.shape, i.points)}
                  </g>
                ))}
                {ps.length > 0 && tool !== "Align" && (
                  <g
                    fill="none"
                    stroke={tool === "Measure" ? "#ffde82" : color}
                    strokeWidth={width / scale}
                  >
                    {line(tool === "Measure" ? "Brush" : shape, ps)}
                  </g>
                )}
              </g>
              {tool === "Align" &&
                ps.map((p, i) => (
                  <circle
                    key={i}
                    cx={p.x}
                    cy={p.y}
                    r={6 / cam.z}
                    fill="#ffb534"
                  />
                ))}
            </svg>
            {s.tokens.map((token) => {
              const a =
                  temp?.id === token.id
                    ? temp
                    : { ...token, ...motion[token.id] },
                p = pixel(a);
              return (
                <div
                  key={a.id}
                  className={"piece " + (a.id === sel ? "chosen" : "")}
                  data-id={a.id}
                  style={{
                    left: p.x,
                    top: p.y,
                    width: a.size * g.size,
                    height: a.size * g.size,
                  }}
                  title={a.name}
                >
                  <img
                    draggable={false}
                    src={img(a.asset)}
                    style={{ transform: "rotate(" + a.angle + "deg)" }}
                  />
                  {a.locked && <Lock />}
                </div>
              );
            })}
            {ping && (
              <div
                key={ping.key}
                className="ping"
                style={{
                  left: pixel(ping).x,
                  top: pixel(ping).y,
                  width: g.size,
                  height: g.size,
                }}
              />
            )}
          </div>
        </div>
        <nav className="float">
          {Object.entries(tools).map(([k, I]) =>
            !dm && ["Align", "Fog"].includes(k) ? null : (
              <button
                key={k}
                className={tool === k ? "on" : ""}
                title={k}
                aria-label={k}
                aria-pressed={tool === k}
                onClick={() => mode(k)}
              >
                <I />
              </button>
            ),
          )}
        </nav>
        {menu && (
          <div
            className="float"
            style={{ left: menu.x, top: menu.y, zIndex: 3 }}
          >
            <button
              onClick={() => {
                fit();
                menuAt(null);
              }}
            >
              Fit map
            </button>
            <button
              onClick={() => {
                G(!grid);
                menuAt(null);
              }}
            >
              Toggle grid
            </button>
            {dm && <button onClick={() => mode("Align")}>Align grid</button>}
          </div>
        )}
        <div className="float bottom row">
          <button title="Zoom out" onClick={() => zoom(0.8)}>
            <Minus />
          </button>
          {Math.round(cam.z * 100)}%
          <button title="Zoom in" onClick={() => zoom(1.25)}>
            <Plus />
          </button>
          <button title="Fit map" onClick={fit}>
            <Scan />
          </button>
          <button
            title="Show grid"
            className={grid ? "on" : ""}
            onClick={() => G(!grid)}
          >
            <Grid3X3 />
          </button>
          <button
            title="Snap"
            className={mag ? "on" : ""}
            onClick={() => M(!mag)}
          >
            <Magnet />
          </button>
        </div>
        {(!live || tool !== "Select" || t || asset) && (
          <div className="float options">
            {!live && (
              <div className="row">
                Private preview{" "}
                <button className="primary" onClick={() => send("live")}>
                  Show to party
                </button>
              </div>
            )}
            {asset && (
              <button onClick={() => A("")}>Place token · Cancel</button>
            )}
            {t && (
              <div className="row">
                <button
                  disabled={!dm && (t.owner !== v.me || t.locked)}
                  onClick={() => {
                    const name = prompt("Token name", t.name);
                    if (name) edit({ name });
                  }}
                >
                  {t.name}
                </button>
                {(dm || (t.owner === v.me && !t.locked)) && (
                  <>
                    <select
                      value={t.size}
                      onChange={(e) => edit({ size: +e.target.value })}
                    >
                      {[0.5, 1, 2, 3, 4].map((a) => (
                        <option key={a}>{a}</option>
                      ))}
                    </select>
                    <button
                      title="Rotate"
                      onClick={() => edit({ angle: (t.angle + 45) % 360 })}
                    >
                      <RotateCw />
                    </button>
                    {dm && (
                      <button
                        title="Lock or unlock"
                        onClick={() => edit({ locked: !t.locked })}
                      >
                        {t.locked ? <Lock /> : <LockOpen />}
                      </button>
                    )}
                    <button title="Duplicate" onClick={() => send("copy", t)}>
                      <Copy />
                    </button>
                    <button title="Remove" onClick={() => send("remove", t)}>
                      <Trash2 />
                    </button>
                  </>
                )}
                {temp && distance.toFixed(1) + " ft"}
              </div>
            )}
            {tool === "Align" && (
              <>
                <p>
                  Mark two intersections along one row or column. Drag with
                  right click to pan.
                </p>
                <div className="row">
                  Squares
                  <input
                    type="number"
                    min="1"
                    value={n}
                    onChange={(e) => N(+e.target.value)}
                  />
                  <button
                    disabled={ps.length !== 2 || n < 1}
                    onClick={() => {
                      Q({ ...g, ...calibrate(ps[0], ps[1], n) });
                      L([]);
                    }}
                  >
                    Calculate
                  </button>
                </div>
                <div className="row">
                  {(["size", "x", "y"] as const).map((k) => (
                    <label key={k}>
                      {k}{" "}
                      <input
                        type="number"
                        step=".1"
                        value={+g[k].toFixed(3)}
                        onChange={(e) =>
                          Q({
                            ...g,
                            [k]:
                              k === "size"
                                ? Math.max(1, +e.target.value)
                                : +e.target.value,
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
                <div className="row">
                  <input
                    type="color"
                    value={g.color}
                    onChange={(e) => Q({ ...g, color: e.target.value })}
                  />
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step=".01"
                    value={g.opacity}
                    onChange={(e) => Q({ ...g, opacity: +e.target.value })}
                  />
                  <button
                    className="primary"
                    onClick={() => {
                      if (
                        !s.cells.length ||
                        confirm(
                          "Changing alignment will reset fog to fully covered. Continue?",
                        )
                      ) {
                        send("grid", { grid: g });
                        mode("Select");
                      }
                    }}
                  >
                    Save grid
                  </button>
                </div>
              </>
            )}
            {(tool === "Draw" || tool === "Fog") && (
              <div className="row">
                <select
                  value={shape}
                  onChange={(e) => {
                    H(e.target.value);
                    L([]);
                  }}
                >
                  {[
                    "Brush",
                    "Rectangle",
                    ...(tool === "Draw" ? ["Circle", "Line"] : ["Polygon"]),
                  ].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
                {tool === "Draw" ? (
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => K(e.target.value)}
                  />
                ) : (
                  <>
                    <button className="on" onClick={() => F(!hide)}>
                      {hide ? "Conceal" : "Reveal"}
                    </button>
                    <button
                      onClick={() => send("fog", { all: true, hide: true })}
                    >
                      Cover all
                    </button>
                    <button
                      onClick={() => {
                        if (confirm("Reveal the whole map?"))
                          send("fog", { all: true, hide: false });
                      }}
                    >
                      Reveal all
                    </button>
                  </>
                )}
                {shape === "Polygon" ? (
                  <button disabled={ps.length < 3} onClick={() => fog(ps)}>
                    Finish
                  </button>
                ) : (
                  <input
                    type="range"
                    min="1"
                    max="8"
                    value={width}
                    onChange={(e) => W(+e.target.value)}
                  />
                )}
              </div>
            )}
            {tool === "Measure" && (
              <div className="row">
                {+distance.toFixed(1)} ft{" "}
                <button className={way ? "on" : ""} onClick={() => Y(!way)}>
                  Waypoints
                </button>
                <button onClick={() => L([])}>Clear</button>
              </div>
            )}
            {tool === "Erase" && (
              <button onClick={() => send("erase", { id: "all" })}>
                {dm ? "Clear all drawings" : "Clear my drawings"}
              </button>
            )}
            {["Ping", "Pan"].includes(tool) && tool}
            {tool !== "Select" && (
              <button className="close" onClick={() => mode("Select")}>
                <X />
              </button>
            )}
          </div>
        )}
      </div>
      {panel && (
        <aside>
          <div className="row">
            {(dm ? ["Tokens", "Maps", "Scenes"] : ["Tokens", "Party"]).map(
              (k) => (
                <button
                  key={k}
                  onClick={() => B(k)}
                  className={tab === k ? "on" : ""}
                >
                  {k}
                </button>
              ),
            )}
            <button aria-label="Close library" onClick={() => P(false)}>
              <X />
            </button>
          </div>
          {tab === "Party" ? (
            v.people.map((p, i) => (
              <div className="row" key={i}>
                {p.name}
                {dm && p.id !== "dm" && (
                  <button onClick={() => send("kick", { id: p.id })}>
                    Remove
                  </button>
                )}
              </div>
            ))
          ) : tab === "Scenes" ? (
            <>
              <button onClick={() => send("new")}>
                <Plus /> Blank scene
              </button>
              {v.scenes.map((a) => (
                <button
                  key={a.id}
                  onClick={() => send("preview", { id: a.id })}
                  className={a.id === s.id ? "on" : ""}
                >
                  {a.name} {a.id === v.active ? "• Live" : ""}
                </button>
              ))}
              <button
                onClick={() => {
                  const name = prompt("Scene name", s.name);
                  if (name) send("title", { name });
                }}
              >
                Rename scene
              </button>
              {!live && (
                <button
                  onClick={() => {
                    if (confirm("Delete scene?")) send("delete");
                  }}
                >
                  Delete scene
                </button>
              )}
            </>
          ) : (
            <>
              {tab === "Maps" && (
                <label>
                  <input
                    type="checkbox"
                    checked={covered}
                    onChange={(e) => U(e.target.checked)}
                  />{" "}
                  Start with fog
                </label>
              )}
              <label className="upload primary">
                <Upload />
                {busy
                  ? "Uploading…"
                  : "Upload " + (tab === "Maps" ? "map" : "token")}
                <input
                  hidden
                  disabled={busy}
                  type="file"
                  accept="image/png,image/webp,image/jpeg"
                  onChange={(e) => {
                    upload(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              <p>
                {tab === "Maps"
                  ? "Select a map to prepare a new scene privately."
                  : "Drag a token onto the board or select it and tap a square."}
              </p>
              <div className="assets">
                {v.assets
                  .filter(
                    (a) =>
                      a.map === (tab === "Maps") && (dm || a.owner === v.me),
                  )
                  .map((a) => (
                    <button
                      key={a.id}
                      draggable={!a.map}
                      onDragStart={(e) => e.dataTransfer.setData("token", a.id)}
                      onClick={() => {
                        if (a.map) send("new", { asset: a.id, dark: covered });
                        else {
                          mode("Select");
                          A(a.id);
                        }
                        if (compact()) P(false);
                      }}
                    >
                      <img draggable={false} src={img(a.id)} />
                      {a.name}
                    </button>
                  ))}
              </div>
            </>
          )}
        </aside>
      )}
    </main>
  );
}
export default function Table({ room }: { room: string }) {
  const [v, V] = useState<View>(),
    [msg, M] = useState("Connecting…"),
    [ping, P] = useState<any>(),
    [motion, D] = useState<any>({}),
    socket = useRef<any>(null),
    timer = useRef<any>(null);
  function notify(m: string) {
    M(m);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => M(""), 3200);
  }
  useEffect(() => {
    const sock = (socket.current = io({
      auth: { room },
      transports: ["polling", "websocket"],
    }));
    sock.on("connect_error", () => M("Connection failed. Retrying…"));
    sock.on("view", (v) => {
      V(v);
      D({});
      M("");
    });
    sock.on("motion", (p) => {
      D((m: any) => ({ ...m, [p.id]: p }));
      setTimeout(
        () => D((m: any) => (m[p.id] === p ? { ...m, [p.id]: undefined } : m)),
        2600,
      );
    });
    sock.on("problem", notify);
    sock.on("ping", (p) => P({ ...p, key: Date.now() }));
    sock.on("disconnect", (why) =>
      M(
        why === "io server disconnect"
          ? "Access ended. Return home"
          : "Reconnecting…",
      ),
    );
    return () => {
      sock.disconnect();
    };
  }, []);
  return (
    <>
      {v && (
        <Board
          key={v.scene.id}
          room={room}
          v={v}
          motion={motion}
          notify={notify}
          ping={ping}
          send={(type, data) => {
            if (socket.current.connected)
              socket.current.emit("act", { ...data, type, scene: v.scene.id });
          }}
        />
      )}
      {msg && (
        <a href="/" className="float toast">
          {msg}
        </a>
      )}
    </>
  );
}

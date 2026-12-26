import { NamePicker } from "./NamePicker";
import { lightingPath, Ranges } from "./Vision";
import { GameLog } from "./GameLog";
import { explored } from "./explored";
import { Stage, Scenery, type Draft } from "./Stage";
import { Ribbon, Badges, Permissions } from "./Live";
import { Tools } from "./Tools";
import { shapes, geometry, Overlay, AimDice, type Aim } from "./Aim";
import { Creatures } from "./Creatures";
import { CombatPanel } from "./CombatPanel";
import { BeyondPanel } from "./Beyond";
import { feedbackUrl } from "./feedback";
import React, { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import {
  Bell,
  MousePointer2,
  Hand,
  Ruler,
  Pencil,
  Eraser,
  CloudFog,
  Radio,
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
  Undo2,
  Redo2,
  Eye,
  Focus,
  FolderInput,
  Layers,
  ClipboardPaste,
} from "lucide-react";
import {
  dueReminders,
  playerToken,
  imageUrl,
  conditionChoices,
  type Point,
  type View,
  type Grid,
  type Stroke,
  type Token,
  calibrate,
  visible,
  cursorColor,
  snap,
  feet,
  terrain,
} from "./shared";
import { api } from "./api";
import { InviteButton } from "./Invite";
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
  watch,
  toggleWatch,
  cursors,
  focus,
}: {
  watch: boolean;
  toggleWatch: () => void;
  cursors: any[];
  focus?: Point;
  room: string;
  v: View;
  send: (type: string, data?: any) => void;
  motion: any;
  ping: any;
  notify: (s: string) => void;
}) {
  const s = v.scene,
    dm = v.dm;
  const [groupCondition, chooseCondition] = useState<string>(
    conditionChoices[1],
  );
  const [vision, setVision] = useState("");
  const eye = s.tokens.find((t) => t.id === vision);
  const senses = v.tracker.entries.find((e) => e.id === vision)?.stats;
  const shade = React.useMemo(
    () => lightingPath(s),
    [s.shade, s.lighting, s.w, s.h, s.grid],
  );
  const [details, expand] = useState(false);
  const [placing, stageAt] = useState<Draft>(),
    [anchor, mark] = useState<Point>();
  const [aim, aimAt] = useState<Aim>(),
    [panAim, panMode] = useState(false);
  const previousCamera = useRef<{ x: number; y: number; z: number } | null>(
    null,
  );
  const area = useRef<HTMLDivElement>(null),
    drag = useRef<any>(null),
    touch = useRef(new Map<number, Point>()),
    pinch = useRef<any>(null);
  const [menu, menuAt] = useState<
      (Point & { target: Point; token?: boolean }) | null
    >(null),
    hold = useRef<any>(null);
  const [cam, C] = useState({ ...zero, z: 1 }),
    [panel, P] = useState(!compact()),
    [tab, B] = useState(!dm && v.characters?.length ? "Character" : "Tokens"),
    [tool, T] = useState("Select"),
    [grid, G] = useState(true),
    [mag, M] = useState(true),
    [group, selectGroup] = useState<string[]>([]),
    [multi, setMulti] = useState(false),
    [clip, copyIds] = useState<string[]>([]),
    [query, search] = useState(""),
    [folder, setFolder] = useState("*"),
    [sel, S] = useState(""),
    [renaming, rename] = useState(""),
    [deploy, setDeploy] = useState<{
      key: string;
      names?: string[];
      count: number;
      hidden: boolean;
    }>(),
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
  const selected = group.filter((id) => s.tokens.some((t) => t.id === id));
  const lastCursor = useRef(0);
  const folders = Array.from(
    new Set(
      v.assets
        .filter((a) => a.map === (tab === "Maps") && (dm || a.owner === v.me))
        .map((a) => a.folder)
        .filter(Boolean),
    ),
  ).sort();
  const matching = v.assets.filter(
    (a) =>
      a.map === (tab === "Maps") &&
      (dm || a.owner === v.me) &&
      a.name.toLowerCase().includes(query.trim().toLowerCase()) &&
      (folder === "*" || (a.folder || "") === folder),
  );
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
  function frame(a: Aim) {
    const c = center(),
      p = pixel(a.origin),
      q = pixel(a.target);
    const padding = g.size * (a.size / 5 + 1.6);
    const z = Math.min(
      2,
      (c.x * 2) / (Math.abs(p.x - q.x) + padding * 2),
      (c.y * 2) / (Math.abs(p.y - q.y) + padding * 2),
    );
    C({ x: c.x - ((p.x + q.x) / 2) * z, y: c.y - ((p.y + q.y) / 2) * z, z });
  }
  const [recent, remember] = useState<Aim[]>([]);
  function preview(a: Aim) {
    remember((old) =>
      [
        a,
        ...old.filter((item) => item.id !== a.id || item.name !== a.name),
      ].slice(0, 40),
    );
    previousCamera.current = cam;
    panMode(false);
    expand(false);
    aimAt(a);
    menuAt(null);
    D(null);
    L([]);
  }
  const aiming = useRef(aim);
  aiming.current = aim;
  React.useLayoutEffect(() => {
    if (aim) frame(aim);
  }, [aim?.id, aim?.size, aim?.shape]);
  useEffect(() => {
    if (!aim) return;
    const actor = s.tokens.find((t) => t.id === aim.id);
    if (!actor || !v.tracker.entries.some((e) => e.id === aim.id && e.stats))
      return aimAt(undefined);
    const origin = { x: actor.x + actor.size / 2, y: actor.y + actor.size / 2 };
    if (origin.x !== aim.origin.x || origin.y !== aim.origin.y)
      aimAt({ ...aim, origin });
  }, [aim, s.tokens, v.tracker.entries]);
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (aiming.current) frame(aiming.current);
      else if (previousCamera.current) {
        C(previousCamera.current);
        previousCamera.current = null;
      } else if (!following.current) fit();
    });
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
  useEffect(() => {
    if (!focus || aim) return;
    const a = pixel(focus),
      c = center();
    C((old) => ({ ...old, x: c.x - a.x * old.z, y: c.y - a.y * old.z }));
  }, [focus]);
  useEffect(() => {
    setFolder("*");
    search("");
  }, [tab]);
  function mode(k: string) {
    stageAt(undefined);
    mark(undefined);
    selectGroup([]);
    setMulti(false);
    menuAt(null);
    S("");
    A("");
    setDeploy(undefined);
    T(k);
    L([]);
    D(null);
    H("Brush");
    Q(s.grid);
    if (k === "Align") G(true);
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        (e.target as HTMLElement)?.closest(
          "dialog,input,textarea,select,[contenteditable]",
        )
      )
        return;
      const k = e.key.toLowerCase();
      if (aim) {
        if (k === "escape") aimAt(undefined);
        return;
      }
      if (watch && k === "escape") return toggleWatch();
      if (e.altKey || watch) return;
      if (e.ctrlKey || e.metaKey) {
        if (!dm || !["z", "y", "c", "v"].includes(k)) return;
        if (k === "c" && !selected.length) return;
        if (k === "v" && !clip.length) return;
        e.preventDefault();
        if (k === "z" || k === "y")
          send(k === "y" || e.shiftKey ? "redo" : "undo");
        if (k === "c") {
          copyIds(selected);
          notify("Selection copied");
        }
        if (k === "v") paste();
        return;
      }
      if (k === "delete" && dm && selected.length) remove();
      if (k === "g") G(!grid);
      if (k === "f") fit();
      const shortcuts: Record<string, string> = {
        escape: "Select",
        v: "Select",
        h: "Pan",
        r: "Measure",
        d: "Draw",
        e: "Erase",
        p: "Ping",
      };
      if (shortcuts[k]) mode(shortcuts[k]);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function paste(at?: Point) {
    if (!clip.length) return;
    const first = s.tokens.find((t) => t.id === clip[0]);
    if (!first) return notify("Copy the selection again");
    const where = at
      ? pos({ x: at.x - first.size / 2, y: at.y - first.size / 2 }, first.size)
      : { x: first.x + 1, y: first.y + 1 };
    send("batch", {
      action: "copy",
      ids: clip,
      x: where.x - first.x,
      y: where.y - first.y,
    });
  }
  function remove() {
    if (selected.length > 1 && !confirm("Remove selected tokens?")) return;
    send("batch", { action: "remove", ids: selected });
    mode("Select");
  }
  const pos = (p: Point, size = 1) => (mag ? snap(p, size) : p);
  function place(id: string, p: Point) {
    if (deploy?.key === id) {
      send("deploy", {
        asset: id,
        ...deploy,
        ...pos(
          { x: p.x - 0.5, y: p.y - 0.5 },
          v.collection?.find((u) => u.asset === id)?.size,
        ),
      });
      setDeploy(undefined);
    } else send("place", { asset: id, ...pos({ x: p.x - 0.5, y: p.y - 0.5 }) });
    A("");
    setDeploy(undefined);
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
    if (watch && touch.current.size === 1) {
      drag.current = { a, cam };
      return;
    }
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
    if (aim) {
      if (panAim || e.button !== 0) drag.current = { a, cam };
      else {
        drag.current = { aim: true };
        aimAt({ ...aim, target: p });
      }
      return;
    }
    if (placing) {
      const xy = pos(p);
      const span = ["Wall", "Door", "Window"].includes(placing.kind);
      if (span && !anchor) {
        mark(xy);
        return;
      }
      send("stage", {
        key: placing.key,
        update: { ...placing, ...(anchor || xy), end: span ? xy : undefined },
      });
      mode("Select");
      P(true);
      return;
    }
    const el = (e.target as HTMLElement).closest(
      "[data-id]",
    ) as HTMLElement | null;
    const id = el?.dataset.id,
      tok = s.tokens.find((t) => t.id === id);
    if (tool === "Select" && !asset && (!tok || dm)) {
      const open = () => {
        S(tok?.id || "");
        selectGroup(tok ? [tok.id] : []);
        drag.current = null;
        menuAt({
          target: p,
          token: !!tok,
          x: Math.max(0, Math.min(a.x, area.current!.clientWidth - 155)),
          y: Math.max(0, Math.min(a.y, area.current!.clientHeight - 232)),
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
      if (tool === "Fog" && shape === "Room") {
        send("fog", { room: p, hide });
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
      if (dm && tok && (e.shiftKey || multi)) {
        const ids = selected.includes(tok.id)
          ? selected.filter((x) => x !== tok.id)
          : [...selected, tok.id];
        selectGroup(ids);
        S(ids.at(-1) || "");
        return;
      }
      if (!tok || !selected.includes(tok.id)) selectGroup(tok ? [tok.id] : []);
      S(id || "");
      if (tok) {
        if (
          !dm &&
          (tok.locked || (tok.controller && tok.controller !== v.me))
        ) {
          notify(tok.locked ? "Token locked" : "Assigned to another player");
          return;
        }
        if (e.button === 2) return;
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
    if (
      !watch &&
      !aim &&
      Date.now() - lastCursor.current > 100 &&
      p.x >= 0 &&
      p.y >= 0 &&
      p.x < s.w / g.size &&
      p.y < s.h / g.size
    ) {
      lastCursor.current = Date.now();
      send("cursor", p);
    }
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
    if (aim && d?.aim) {
      aimAt({ ...aim, target: p });
      return;
    }
    if (!d || d.asset || d.ping) return;
    if (d.cam && Math.hypot(a.x - d.a.x, a.y - d.a.y) > 6)
      clearTimeout(hold.current);
    if (d.cam)
      return C({ ...cam, x: d.cam.x + a.x - d.a.x, y: d.cam.y + a.y - d.a.y });
    if (d.tok) {
      if (!d.next && feet(p, d.p) * scale < 15) return;
      clearTimeout(hold.current);
      const m = {
        ...d.tok,
        ...pos(
          { x: d.tok.x + p.x - d.p.x, y: d.tok.y + p.y - d.p.y },
          d.tok.size,
        ),
      };
      d.next = m;
      D(m);
      if (selected.length < 2 && Date.now() - d.last > 55) {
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
    if (d.next && selected.length > 1)
      send("batch", {
        action: "move",
        ids: selected,
        x: d.next.x - d.tok.x,
        y: d.next.y - d.tok.y,
      });
    else if (d.next) send("drop", d.next);
    if (d.points && tool === "Draw") {
      send("draw", { points: d.points, color, width, shape });
      L([]);
    }
    if (d.points && tool === "Fog") fog(d.points);
  }
  async function upload(file?: File) {
    if (!file || watch) return;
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
  async function uploadPlayerMap(file?: File) {
    if (!file || busy) return;
    const body = new FormData();
    body.append("file", file);
    J(true);
    try {
      const a = await api("upload/" + room + "/map", body);
      send("playerMap", { asset: a.id });
    } catch (e: any) {
      notify(e.message);
    } finally {
      J(false);
    }
  }
  const scale = cam.z * g.size,
    img = (id: string) => imageUrl(room, id);
  const live = v.active === s.id,
    edit = (change: Partial<Token>) =>
      send("edit", {
        ...t,
        ...change,
        name: change.name,
        rename: change.name !== undefined,
      });
  const distance =
    temp && t
      ? feet(temp, t)
      : ps.reduce((n, p, i) => (i ? n + feet(p, ps[i - 1]) : 0), 0);
  function centerToken(id: string) {
    const tok = s.tokens.find((t) => t.id === id);
    if (!tok) return;
    const p = pixel({ x: tok.x + tok.size / 2, y: tok.y + tok.size / 2 }),
      mid = center();
    C((old) => ({ ...old, x: mid.x - p.x * old.z, y: mid.y - p.y * old.z }));
    return true;
  }
  function locate(id: string) {
    if (!centerToken(id)) return;
    S(id);
    selectGroup([id]);
    menuAt(null);
    if (compact()) P(false);
  }
  function actions(id: string) {
    S(id);
    selectGroup([id]);
    B("Combat");
    P(true);
    menuAt(null);
  }
  const [reviewOpen, setReviewOpen] = useState(false);
  const due = v.tracker.entries.flatMap((e) =>
    dueReminders(e, v.tracker.round).map((r) => ({
      name: e.name,
      id: r.key,
      label: r.label,
    })),
  );
  const pending = (v.tracker.reviews?.length || 0) + due.length;
  const latest = v.tracker.reviews?.[0];
  const dueIds = due.map((e) => e.id).join(",");
  const previousReview = useRef(new Set<string>());
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (watch || aim) return;
    const freshDue = due.find((e) => !previousReview.current.has(e.id));
    const freshRoll = latest && !previousReview.current.has(latest.key);
    previousReview.current = new Set([
      ...due.map((e) => e.id),
      ...(v.tracker.reviews ?? []).map((r) => r.key),
    ]);
    if (!pending) setNotice("");
    else if (freshDue)
      setNotice("Review " + freshDue.label + " · " + freshDue.name);
    else if (freshRoll)
      setNotice(
        (latest.direct ? "Update · " : "Check roll · ") +
          (v.tracker.entries.find((e) => e.id === latest.token)?.name ??
            "Table") +
          " · " +
          latest.message,
      );
    else setNotice("");
  }, [latest?.key, dueIds, !!aim, watch, pending]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  function openReviews() {
    B("Combat");
    P(true);
    setReviewOpen(true);
    setNotice("");
    requestAnimationFrame(() =>
      document
        .querySelector("aside .reviewPanel")
        ?.scrollIntoView({ block: "start" }),
    );
  }
  const [follow, setFollow] = useState(false);
  const following = useRef(false);
  following.current = follow;
  const ribbon = !!v.tracker.round && !watch && !aim;
  const turn = v.tracker.entries.find((e) => e.id === v.tracker.active);
  useEffect(() => {
    if (turn && !watch)
      notify(turn.name + "’s turn · Round " + v.tracker.round);
  }, [turn?.id, v.tracker.round]);
  useEffect(() => {
    if (
      follow &&
      turn &&
      ribbon &&
      area.current &&
      !drag.current &&
      !pinch.current &&
      !placing &&
      !menu
    )
      centerToken(turn.id);
  }, [follow, turn?.id, v.tracker.round]);
  const [memory, enableMemory] = useState(false),
    [outline, setOutline] = useState("");
  const exploredCells = useRef(new Set<string>());
  useEffect(() => {
    exploredCells.current.clear();
  }, [memory, s.id, g.x, g.y, g.size, v.me]);
  useEffect(() => {
    setOutline(
      memory && !dm && !watch ? explored(s, exploredCells.current) : "",
    );
  }, [memory, s.id, s.revision, g.x, g.y, g.size, v.me, dm, watch]);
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
    <main className={(dm ? "table" : "table player") + (aim ? " aiming" : "")}>
      {t && renaming === t.id && (dm || (t.owner === v.me && !t.locked)) && (
        <NamePicker
          current={t.name}
          plain={
            !!v.characters?.some((c) => c.asset === t.asset) ||
            !!v.tracker.entries.find((e) => e.id === t.id)?.characterId
          }
          existing={s.tokens.map((t) => t.name)}
          targets={[
            v.collection?.find((c) => c.asset === t.asset) ?? {
              name: v.assets.find((a) => a.id === t.asset)?.name || t.name,
            },
          ]}
          cancel={() => rename("")}
          apply={([name]) => {
            if (name !== t.name) edit({ name });
            rename("");
          }}
          button="Save"
        />
      )}
      {aim && (
        <div className="aimTitle">
          <strong>{aim.name}</strong>
          <span className={geometry(aim).beyond ? "tooFar" : ""}>
            {geometry(aim).distance} ft{" "}
            {aim.shape === "Range"
              ? "/ " +
                aim.size +
                (aim.longRange && aim.longRange > aim.size
                  ? "/" + aim.longRange
                  : "") +
                " ft"
              : aim.range > 0
                ? "/ " + aim.range + " ft"
                : ""}{" "}
            ·{" "}
            {geometry(aim).beyond
              ? "Out of range"
              : geometry(aim).long
                ? "Long range · disadvantage"
                : s.tokens.filter(geometry(aim).hit).length + " in area"}
          </span>
          <button onClick={() => aimAt(undefined)}>Back</button>
        </div>
      )}
      {notice &&
        !watch &&
        !aim &&
        !(reviewOpen && panel && tab === "Combat") && (
          <button
            className="reviewNotice"
            aria-live="polite"
            onClick={openReviews}
          >
            {notice}
          </button>
        )}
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
          <a
            className="feedbackLink"
            href={feedbackUrl}
            target="_blank"
            rel="noreferrer"
          >
            Feedback
          </a>
          {!watch && pending > 0 && (
            <button
              className="reviewBell"
              title="Pending status updates"
              aria-label={"Pending status updates · " + pending}
              onClick={openReviews}
            >
              <Bell />
              <span aria-live="polite">{pending}</span>
            </button>
          )}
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
            <div className="row dm-actions">
              <button
                title="Undo token change"
                disabled={!v.undo}
                onClick={() => send("undo")}
              >
                <Undo2 />
              </button>
              <button
                title="Redo token change"
                disabled={!v.redo}
                onClick={() => send("redo")}
              >
                <Redo2 />
              </button>
              <button title="Player view" onClick={toggleWatch}>
                <Eye />
              </button>
              <button
                title="Center party on my view"
                disabled={!live}
                onClick={() => {
                  send("focus", world(center()));
                  notify("Party centered");
                }}
              >
                <Focus />
              </button>
            </div>
          )}
          {watch && (
            <button className="primary" onClick={toggleWatch}>
              Exit player view
            </button>
          )}
          {dm && <InviteButton invite={v.invite} />}
          {!dm && !watch && (
            <button
              onClick={async () => {
                await api("logout", {});
                location.href = "/";
              }}
            >
              Leave
            </button>
          )}
          {!watch && (
            <button
              title="Library"
              aria-label="Token library"
              aria-expanded={panel}
              onClick={() => {
                if (!panel)
                  B(!dm && v.characters?.length ? "Character" : "Tokens");
                P(!panel);
              }}
            >
              <PanelRight />
            </button>
          )}
        </div>
      </header>
      <div className="playSurface">
        {ribbon && (
          <Ribbon
            recent={recent}
            repeat={(a) => {
              const t = s.tokens.find((t) => t.id === a.id);
              if (!t) return;
              const origin = { x: t.x + t.size / 2, y: t.y + t.size / 2 };
              preview({
                ...a,
                origin,
                target: {
                  x: origin.x + a.target.x - a.origin.x,
                  y: origin.y + a.target.y - a.origin.y,
                },
              });
            }}
            v={v}
            send={send}
            locate={locate}
            actions={actions}
          />
        )}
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
              {(s.map || s.stage?.some((i) => i.asset)) && (
                <Tiles
                  key={s.revision}
                  masked={watch}
                  viewer={watch ? v.lens?.id : undefined}
                  playerVersion={!dm || watch}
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
                {!aim && shade && (
                  <path
                    className="dimCells"
                    pointerEvents="none"
                    d={shade}
                    fill="#101b38"
                    fillOpacity=".42"
                    fillRule="evenodd"
                  />
                )}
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
                  {memory && outline && (
                    <path
                      d={outline}
                      pointerEvents="none"
                      fill="none"
                      stroke="#90a6c1"
                      opacity=".8"
                      strokeWidth={0.045}
                      strokeDasharray=".16 .12"
                    />
                  )}
                  {!aim && !watch && eye && senses && (
                    <Ranges token={eye} stats={senses} scale={scale} />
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

              <Scenery
                s={
                  watch
                    ? {
                        ...s,
                        stage: s.stage?.filter(
                          (i) =>
                            i.kind === "Note" &&
                            !i.hidden &&
                            visible(s, { ...i, size: 0.01 }),
                        ),
                      }
                    : s
                }
                g={g}
                dm={dm}
                draft={anchor}
              />
              {s.tokens.map((token) => {
                const a =
                    temp?.id === token.id
                      ? temp
                      : temp && t && selected.includes(token.id)
                        ? {
                            ...token,
                            x: token.x + temp.x - t.x,
                            y: token.y + temp.y - t.y,
                          }
                        : { ...token, ...motion[token.id] },
                  p = pixel(a);
                return (
                  <div
                    key={a.id}
                    className={
                      "piece " +
                      (turn?.id === a.id ? "turn " : "") +
                      (v.tracker.entries.some((e) => e.id === a.id && e.hidden)
                        ? "secret "
                        : "") +
                      (selected.includes(a.id) ? "chosen" : "")
                    }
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
                    {!watch && !aim && <Badges t={a} v={v} />}
                    {a.locked && <Lock />}
                    {a.showLabel && (
                      <span
                        className="tokenLabel"
                        style={{
                          transform:
                            "translateX(-50%) scale(" + 1 / cam.z + ")",
                        }}
                      >
                        {a.name}
                      </span>
                    )}
                  </div>
                );
              })}
              {!watch && !aim && !!s.effects?.length && (
                <svg className="aimOverlay" width={s.w} height={s.h}>
                  <g transform={`translate(${g.x} ${g.y}) scale(${g.size})`}>
                    {s.effects.map((e) => (
                      <Overlay
                        key={e.key}
                        a={{ ...e, range: 0, formulas: [] }}
                        tokens={s.tokens}
                        pinned
                      />
                    ))}
                  </g>
                </svg>
              )}
              {aim && (
                <svg
                  aria-hidden
                  className="aimOverlay"
                  width={s.w}
                  height={s.h}
                >
                  <g transform={`translate(${g.x} ${g.y}) scale(${g.size})`}>
                    <Overlay a={aim} tokens={s.tokens} />
                  </g>
                </svg>
              )}
              {cursors.map((c) => (
                <div
                  key={c.id}
                  className="remoteCursor"
                  style={{
                    color: cursorColor(c.id),
                    left: pixel(c).x,
                    top: pixel(c).y,
                    transform: "scale(" + 1 / cam.z + ")",
                  }}
                >
                  <MousePointer2 size={17} fill="currentColor" />
                  <span>{c.name}</span>
                </div>
              ))}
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
          {dm && tool === "Align" && s.map && ps.length > 0 && (
            <div
              className="loupe"
              style={{
                backgroundImage: "url(" + img(s.map) + ")",
                backgroundSize: s.w * 3 + "px " + s.h * 3 + "px",
                backgroundPosition:
                  60 -
                  ps.at(-1)!.x * 3 +
                  "px " +
                  (60 - ps.at(-1)!.y * 3) +
                  "px",
              }}
            />
          )}
          {!watch && (
            <nav className="float">
              {dm && (
                <button
                  title="Multi-select"
                  className={multi ? "on" : ""}
                  onClick={() => {
                    T("Select");
                    A("");
                    setDeploy(undefined);
                    setMulti(!multi);
                  }}
                >
                  <Layers />
                </button>
              )}
              {dm && clip.length > 0 && (
                <button title="Paste" onClick={() => paste()}>
                  <ClipboardPaste />
                </button>
              )}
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
          )}
          {menu && (
            <div
              className="float"
              style={{
                left: menu.x,
                top: menu.y,
                zIndex: 3,
                maxHeight: "85%",
                overflow: "auto",
              }}
            >
              {menu.token &&
                t &&
                v.tracker.entries.find((e) => e.id === t.id)?.stats && (
                  <button onClick={() => actions(t.id)}>Actions</button>
                )}
              {menu.token && t && dm && (
                <button
                  onClick={() => {
                    send("combat", { op: "hide", id: t.id });
                    menuAt(null);
                  }}
                >
                  {v.tracker.entries.find((e) => e.id === t.id)?.hidden
                    ? "Reveal token"
                    : "Hide token"}
                </button>
              )}
              {menu.token && t && dm ? (
                <>
                  <button
                    onClick={() => {
                      copyIds([t.id]);
                      menuAt(null);
                    }}
                  >
                    Copy token
                  </button>
                  <button
                    onClick={() => {
                      edit({ locked: !t.locked });
                      menuAt(null);
                    }}
                  >
                    {t.locked ? "Unlock" : "Lock"}
                  </button>
                  <button
                    onClick={() => {
                      edit({ showLabel: !t.showLabel });
                      menuAt(null);
                    }}
                  >
                    {t.showLabel ? "Hide label" : "Show label"}
                  </button>
                  <button
                    onClick={() => {
                      remove();
                      menuAt(null);
                    }}
                  >
                    Remove token
                  </button>
                </>
              ) : (
                <>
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
                  {dm && live && (
                    <button
                      onClick={() => {
                        send("focus", menu.target);
                        menuAt(null);
                      }}
                    >
                      Gather here
                    </button>
                  )}
                  {dm && clip.length > 0 && (
                    <button
                      onClick={() => {
                        paste(menu.target);
                        menuAt(null);
                      }}
                    >
                      Paste here
                    </button>
                  )}
                  {dm && (
                    <button onClick={() => mode("Align")}>Align grid</button>
                  )}
                </>
              )}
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
          {(!live || tool !== "Select" || t || asset || multi) && (
            <div className="float options">
              {placing && (
                <button onClick={() => mode("Select")}>
                  Tap {anchor ? "end" : "position"} · Cancel
                </button>
              )}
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
              {multi && (
                <button className="on" onClick={() => setMulti(false)}>
                  Tap tokens to select · Done
                </button>
              )}
              {dm && selected.length > 1 && (
                <div className="row">
                  {selected.length} selected
                  <button
                    onClick={() =>
                      send("combat", {
                        op: "initiative",
                        group: "selection",
                        ids: selected,
                      })
                    }
                  >
                    Roll selected initiative
                  </button>
                  <select
                    aria-label="Selected condition"
                    value={groupCondition}
                    onChange={(e) => chooseCondition(e.target.value)}
                  >
                    {conditionChoices.slice(1).map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                  {[false, true].map((remove) => (
                    <button
                      key={String(remove)}
                      onClick={() =>
                        send("combat", {
                          op: "groupCondition",
                          condition: groupCondition,
                          ids: selected,
                          remove,
                        })
                      }
                    >
                      {remove ? "Remove condition" : "Add condition"}
                    </button>
                  ))}
                  <button onClick={() => copyIds(selected)}>Copy</button>
                  <button
                    onClick={() =>
                      send("batch", {
                        action: "copy",
                        ids: selected,
                        x: 1,
                        y: 1,
                      })
                    }
                  >
                    Duplicate
                  </button>
                  <button onClick={remove}>Remove</button>
                </div>
              )}
              {t && selected.length <= 1 && (
                <div className="row">
                  {!watch &&
                    v.tracker.entries.find((e) => e.id === t.id)?.stats && (
                      <button
                        onClick={() => {
                          B("Combat");
                          P(true);
                        }}
                      >
                        Actions
                      </button>
                    )}
                  <button
                    disabled={!dm && (t.owner !== v.me || t.locked)}
                    onClick={() => rename(t.id)}
                  >
                    {t.name}
                  </button>
                  {dm && (
                    <select
                      aria-label="Who can move"
                      value={t.controller || ""}
                      onChange={(e) => edit({ controller: e.target.value })}
                    >
                      <option value="">All players</option>
                      {v.people
                        .filter((p) => p.id !== "dm")
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      {t.controller &&
                        !v.people.some((p) => p.id === t.controller) && (
                          <option value={t.controller}>Offline player</option>
                        )}
                    </select>
                  )}
                  {(dm ||
                    (t.owner === v.me &&
                      !t.locked &&
                      (!t.controller || t.controller === v.me))) && (
                    <>
                      <button
                        className={t.showLabel ? "on" : ""}
                        onClick={() => edit({ showLabel: !t.showLabel })}
                      >
                        Label
                      </button>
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
                      ...(tool === "Draw"
                        ? ["Circle", "Line"]
                        : ["Polygon", "Room"]),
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
                  {shape === "Room" ? (
                    <small>Tap inside closed walls</small>
                  ) : shape === "Polygon" ? (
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
      </div>
      {aim && (
        <div className="aimDock">
          {details ? (
            <div className="aimSize extraAim">
              <button onClick={() => expand(false)}>Aim</button>
              {aim.shape === "Line" && (
                <select
                  aria-label="Line width"
                  value={aim.width || 5}
                  onChange={(e) => aimAt({ ...aim, width: +e.target.value })}
                >
                  {[5, 10, 15, 20, 30, 60].map((n) => (
                    <option key={n} value={n}>
                      {n} ft wide
                    </option>
                  ))}
                </select>
              )}
              {(dm || v.permissions?.share !== false) &&
                ["Pin", "Attach"].map((k) => (
                  <button
                    key={k}
                    onClick={() =>
                      send("pin", { ...aim, attached: k === "Attach" })
                    }
                  >
                    {k}
                  </button>
                ))}
              <span>
                {s.tokens
                  .filter(geometry(aim).hit)
                  .map((t) => t.name)
                  .join(", ") || "No targets"}
              </span>
            </div>
          ) : (
            <div className="aimSize">
              <select
                aria-label="Template shape"
                value={aim.shape}
                onChange={(e) => aimAt({ ...aim, shape: e.target.value })}
              >
                {shapes.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <button
                aria-label="Smaller"
                onClick={() =>
                  aimAt({ ...aim, size: Math.max(5, aim.size - 5) })
                }
              >
                −
              </button>
              <span>{aim.size} ft</span>
              <button
                aria-label="Larger"
                onClick={() =>
                  aimAt({ ...aim, size: Math.min(600, aim.size + 5) })
                }
              >
                +
              </button>
              <button
                className={panAim ? "on" : ""}
                onClick={() => panMode(!panAim)}
              >
                {panAim ? "Aim" : "Pan"}
              </button>
              <button onClick={() => frame(aim)}>Fit</button>
              <button
                aria-label="Targets and sharing"
                onClick={() => expand(true)}
              >
                •••
              </button>
            </div>
          )}
          {aim.formulas.length > 0 && <AimDice aim={aim} v={v} send={send} />}
        </div>
      )}
      {panel && !watch && (
        <aside
          className={
            ["Combat", "Creatures", "Tools", "Game Log"].includes(tab)
              ? "fighting"
              : ""
          }
        >
          <div className="row">
            {(dm
              ? [
                  "Tokens",
                  "Maps",
                  "Scenes",
                  "Party",
                  "Combat",
                  ...(v.campaign ? ["Game Log"] : []),
                  "Creatures",
                  "Layers",
                  "Tools",
                ]
              : v.characters?.length
                ? ["Character", "Tokens", "Party", "Combat", "Game Log"]
                : ["Tokens", "Party", "Combat"]
            ).map((k) => (
              <button
                key={k}
                onClick={() => B(k)}
                className={tab === k ? "on" : ""}
              >
                {k}
              </button>
            ))}
            <button aria-label="Close library" onClick={() => P(false)}>
              <X />
            </button>
          </div>
          {tab === "Game Log" ? (
            <GameLog v={v} send={send} />
          ) : tab === "Layers" ? (
            <Stage
              v={v}
              send={send}
              locate={locate}
              start={(item) => {
                mode("Place layer");
                stageAt(item);
                P(false);
              }}
            />
          ) : tab === "Tools" ? (
            <Tools v={v} send={send} />
          ) : tab === "Creatures" ? (
            <Creatures
              v={v}
              room={room}
              send={send}
              place={(key, count, hidden, names) => {
                mode("Select");
                A(key);
                setDeploy({ key, count, hidden, names });
                P(false);
              }}
            />
          ) : tab === "Combat" ? (
            <CombatPanel
              room={room}
              vision={vision}
              setVision={setVision}
              reviewOpen={reviewOpen}
              setReviewOpen={setReviewOpen}
              follow={follow}
              setFollow={setFollow}
              preview={preview}
              v={v}
              send={send}
              selected={sel}
            />
          ) : tab === "Character" ? (
            <BeyondPanel
              room={room}
              v={v}
              place={(asset) => {
                mode("Select");
                A(asset);
                if (compact()) P(false);
              }}
            />
          ) : tab === "Party" ? (
            <>
              {!dm && (
                <label>
                  <input
                    type="checkbox"
                    checked={memory}
                    onChange={(e) => enableMemory(e.target.checked)}
                  />{" "}
                  Outline previously seen squares until leaving this scene
                </label>
              )}
              {dm && <Permissions v={v} send={send} />}
              {v.people.map((p, i) => (
                <div className="row" key={i}>
                  <span style={{ color: cursorColor(p.id) }}>●</span>
                  {p.name}
                  {dm && p.id !== "dm" && (
                    <>
                      <button onClick={() => send("lens", { id: p.id })}>
                        See as
                      </button>
                      <button onClick={() => send("kick", { id: p.id })}>
                        Remove
                      </button>
                    </>
                  )}
                </div>
              ))}
              {dm && (
                <BeyondPanel
                  room={room}
                  v={v}
                  place={(asset) => {
                    mode("Select");
                    A(asset);
                    if (compact()) P(false);
                  }}
                />
              )}
            </>
          ) : tab === "Scenes" ? (
            <>
              <h3>Player map version</h3>
              <p>
                Guests see this map instead of the DM map. Both versions share
                the same grid and scene coordinates.
              </p>
              <select
                aria-label="Player map"
                value={s.playerMap || ""}
                onChange={(e) => send("playerMap", { asset: e.target.value })}
              >
                <option value="">Use DM map for everyone</option>
                {v.assets
                  .filter((a) => a.map)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
              <label className="upload">
                <Upload />
                {busy ? "Uploading…" : "Upload player map version"}
                <input
                  hidden
                  disabled={busy}
                  type="file"
                  accept="image/png,image/webp,image/jpeg"
                  onChange={(e) => {
                    uploadPlayerMap(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              <button onClick={() => send("new")}>
                <Plus /> Blank scene
              </button>
              {v.scenes.map((a) => (
                <button
                  key={a.id}
                  onClick={() => send("preview", { id: a.id })}
                  className={a.id === s.id ? "on" : ""}
                >
                  <img
                    width={72}
                    height={48}
                    style={{ objectFit: "contain" }}
                    loading="lazy"
                    alt=""
                    src={
                      "/api/scene/" +
                      room +
                      "/" +
                      a.id +
                      "/thumb?v=" +
                      a.revision
                    }
                  />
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
              <a download href={"/api/scene/" + room + "/" + s.id + "/export"}>
                Export private scene (.tar)
              </a>
              <small>
                Includes hidden artwork and units. Extract into a fresh Windows
                build and use Start transferred.cmd.
              </small>
              <button onClick={() => send("duplicateScene")}>
                Duplicate scene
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
              <input
                aria-label="Search assets"
                type="search"
                placeholder={"Search " + tab.toLowerCase()}
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {folders.length > 0 && (
                <select
                  aria-label="Folder"
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                >
                  <option value="*">All folders</option>
                  <option value="">Unfiled</option>
                  {folders.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              )}
              <div className="assets">
                {matching.map((a) => (
                  <div className="assetCard" key={a.id}>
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
                    {dm && (
                      <button
                        title="Move to folder"
                        className="fileAsset"
                        onClick={() => {
                          const folder = prompt(
                            "Folder name (clear to unfile)",
                            a.folder || "",
                          );
                          if (folder !== null)
                            send("folder", { asset: a.id, map: a.map, folder });
                        }}
                      >
                        <FolderInput />
                      </button>
                    )}
                  </div>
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
  const [watch, toggle] = useState(false),
    [cursors, showCursors] = useState<any[]>([]),
    [focus, focusAt] = useState<Point>();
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
    let previous = "";
    sock.on("view", (v) => {
      if (previous !== v.scene.id) {
        showCursors([]);
        P(null);
        focusAt(undefined);
        previous = v.scene.id;
      }
      V(v);
      if (v.lens) toggle(true);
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
    sock.on("cursor", (p) => {
      showCursors((old) => [...old.filter((c) => c.id !== p.id), p]);
      setTimeout(
        () =>
          showCursors((old) =>
            old.includes(p) ? old.filter((c) => c !== p) : old,
          ),
        1800,
      );
    });
    sock.on("focus", (p) => {
      focusAt(p);
      P({ ...p, key: Date.now() });
    });
    sock.on("problem", notify);
    sock.on("ping", (p) => P({ ...p, key: Date.now() }));
    sock.on("disconnect", (why) => {
      if (why === "io server disconnect") V(undefined);
      M(
        why === "io server disconnect"
          ? "Access ended. Return home"
          : "Reconnecting…",
      );
    });
    return () => {
      sock.disconnect();
    };
  }, []);
  const mask = v?.lens ?? v?.publicVision;
  return (
    <>
      {v && (
        <Board
          key={v.scene.id + watch}
          watch={watch}
          toggleWatch={() => {
            if (watch && v.lens)
              socket.current.emit("act", { type: "lens", scene: v.scene.id });
            toggle(!watch);
          }}
          focus={focus}
          cursors={cursors}
          room={room}
          v={
            watch
              ? {
                  ...v,
                  dm: false,
                  active: v.scene.id,
                  assets: [],
                  tracker: {
                    ...v.tracker,
                    entries: v.tracker.entries.map((e) => {
                      const alias = v.scene.tokens.find(
                        (t) => t.id === e.id,
                      )?.alias;
                      return alias ? { ...e, name: alias } : e;
                    }),
                  },
                  scene: {
                    ...v.scene,
                    shade: mask?.shade,
                    dark: mask?.dark ?? v.scene.dark,
                    cells: mask?.cells ?? v.scene.cells,
                    tokens: (mask
                      ? v.scene.tokens.filter((t) => mask.tokens.includes(t.id))
                      : v.scene.tokens.filter(
                          (t) =>
                            visible(v.scene, t) &&
                            !v.tracker.entries.some(
                              (e) => e.id === t.id && e.hidden,
                            ),
                        )
                    ).map(playerToken),
                  },
                }
              : v
          }
          motion={watch ? {} : motion}
          notify={notify}
          ping={ping}
          send={(type, data) => {
            if (watch) {
              notify("Read-only player view");
              return;
            }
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

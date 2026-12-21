import { diskArea, polygonArea } from "./coverage";
import React from "react";
import type { Token, Point, View } from "./shared";
export type Aim = {
  name: string;
  width?: number;
  shape: string;
  size: number;
  range: number;
  longRange?: number;
  origin: Point;
  target: Point;
  id: string;
  formulas: string[];
  mode?: string;
  scope?: string;
};
export const shapes = [
  "Circle",
  "Cone",
  "Line",
  "Cube",
  "Cylinder",
  "Emanation",
  "Range",
];
// Keep the original line breaks for display. Only an explicit hit or damage
// continuation can extend the preceding attack, never a new action or save.
export function actionRows(notes: string) {
  const rows: string[] = [];
  let attack = false;
  for (const line of notes.split(/\r?\n/)) {
    const d20 = /\[\s*1?d20\b/i.test(line);
    if (
      attack &&
      !d20 &&
      /^\s*(?:(?:hit|damage)\s*[:.]|(?:hit|damage)\s+(?=\[|\d)|\{@h\})/i.test(
        line,
      )
    ) {
      rows[rows.length - 1] += "\n" + line;
    } else {
      rows.push(line);
      attack = d20;
    }
  }
  return rows;
}

// Only offer dice printed on the action. Never turn ranges or save DCs into rolls.
export function formulas(line: string) {
  const matches = line
    .replaceAll("−", "-")
    .matchAll(/\b\d+d\d+(?:\s*[+-]\s*\d+(?:d\d+)?)*|(?:^|\s)[+-]\d+\b/gi);
  const explicitAttack = /[+-]\d+\s+to hit\b/i.test(line);
  return [
    ...new Set(
      Array.from(matches)
        .filter((m) => {
          if (/d/i.test(m[0])) return true;
          const suffix = line.slice(m.index! + m[0].length);
          if (/^\s+(?:weapon|armor|shield|bonus|ft|feet)\b/i.test(suffix))
            return false;
          return !explicitAttack || /^\s+to hit\b/i.test(suffix);
        })
        .map(([s]) =>
          /d/i.test(s) ? s.replace(/\s/g, "").toLowerCase() : "1d20" + s.trim(),
        ),
    ),
  ];
}
// Only offer dice between the chosen attack and the next attack in this row.
export function followUps(attack: string, options: string[]) {
  const clean = (x: string) => x.replace(/\s/g, "").toLowerCase();
  const dice = options.map(clean),
    index = dice.indexOf(clean(attack));
  if (index < 0 || !/^1?d20\b/.test(dice[index])) return [];
  const next: string[] = [];
  for (const f of dice.slice(index + 1)) {
    if (/d20\b/.test(f)) break;
    if (
      /^\d+d\d+(?:[+-]\d+(?:d\d+)?)*$/.test(f) &&
      f.length <= 100 &&
      !next.includes(f)
    )
      next.push(f);
  }
  return next.slice(0, 8);
}
export function action(
  id: string,
  t: Token,
  line: string,
  shape?: string,
): Aim {
  const origin = { x: t.x + t.size / 2, y: t.y + t.size / 2 };
  const preset = /fireball/i.test(line)
    ? [20, 150]
    : /burning hands/i.test(line)
      ? [15, 0]
      : /lightning bolt/i.test(line)
        ? [100, 0]
        : undefined;
  shape =
    shape ||
    (/\bemanation\b/i.test(line)
      ? "Emanation"
      : /\bcylinder\b/i.test(line)
        ? "Cylinder"
        : /cone|burning hands/i.test(line)
          ? "Cone"
          : /\bline\b|lightning bolt/i.test(line)
            ? "Line"
            : /cube|square/i.test(line)
              ? "Cube"
              : /sphere|radius|fireball/i.test(line)
                ? "Circle"
                : "Range");
  const dim = line.match(
    /(\d+)\s*[- ]?(?:ft\.?|feet|foot)\s*[- ]?(?:radius|cone|line|cube|sphere|square|cylinder|emanation)/i,
  );
  const pair = line.match(/\b(\d+)\s*\/\s*(\d+)\s*(?:ft\b|feet\b|foot\b)/i);
  const range =
    pair ||
    line.match(/\brange\s*:?\s*(\d+)\s*(?:ft\b|feet\b|foot\b)/i) ||
    line.match(/(\d+)\s*(?:ft\b|feet\b|foot\b)/i);
  const size = Math.max(
    5,
    Math.min(
      600,
      Number(
        dim?.[1] ||
          preset?.[0] ||
          (shape === "Range" ? range?.[1] : 0) ||
          (shape === "Line" ? 60 : shape === "Cone" ? 15 : 20),
      ),
    ),
  );
  return {
    id,
    name:
      line
        .split(/\[| · |\d+\s*ft/)[0]
        .trim()
        .slice(0, 40) || shape,
    shape,
    size,
    longRange:
      pair && Number(pair[2]) > size && shape === "Range"
        ? Number(pair[2])
        : undefined,
    range:
      shape === "Emanation"
        ? 0
        : (preset?.[1] ??
          (shape === "Range"
            ? size
            : range && range.index !== dim?.index
              ? Number(range[1])
              : 0)),
    origin,
    target: { x: origin.x + Math.min(size / 5, 4), y: origin.y },
    formulas: formulas(line),
  };
}
export function geometry(a: Aim) {
  const { origin: o, target: t, shape } = a,
    r = a.size / 5,
    ang = Math.atan2(t.y - o.y, t.x - o.x),
    dir = shape === "Line" || shape === "Cone",
    center = dir || shape === "Range" || shape === "Emanation" ? o : t;
  const w = (a.width || 5) / 10;
  const rotate = ([x, y]: number[]) => ({
    x: center.x + x * Math.cos(ang) - y * Math.sin(ang),
    y: center.y + x * Math.sin(ang) + y * Math.cos(ang),
  });
  const polygon = dir
    ? (shape === "Cone"
        ? [
            [0, 0],
            [r, -r / 2],
            [r, r / 2],
          ]
        : [
            [0, -w],
            [r, -w],
            [r, w],
            [0, w],
          ]
      ).map(rotate)
    : null;
  const covered = (x: number, y: number) => {
    const dx = x - center.x,
      dy = y - center.y;
    if (polygon) return polygonArea(polygon, x, y) >= 0.5 - 1e-8;
    if (shape === "Cube")
      return (
        Math.max(0, Math.min(dx + 1, r / 2) - Math.max(dx, -r / 2)) *
          Math.max(0, Math.min(dy + 1, r / 2) - Math.max(dy, -r / 2)) >=
        0.5
      );
    return diskArea(dx, dy, r) >= 0.5 - 1e-8;
  };
  const hit = (t: Token) => {
    const n = Math.max(1, Math.ceil(t.size));
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        if (covered(Math.floor(t.x) + i, Math.floor(t.y) + j)) return true;
    return false;
  };
  function shading() {
    if (r > 35 || shape === "Range") return "";
    const d = Math.ceil(r * 1.2 + w + 1);
    let path = "";
    for (let x = Math.floor(center.x) - d; x <= center.x + d; x++)
      for (let y = Math.floor(center.y) - d; y <= center.y + d; y++)
        if (covered(x, y)) path += "M" + x + " " + y + "h1v1h-1Z";
    return path;
  }
  const distance = Math.hypot(t.x - o.x, t.y - o.y) * 5;
  const far =
    shape === "Range" && a.longRange && a.longRange > a.size
      ? a.longRange
      : undefined;
  return {
    covered,
    shading,
    center,
    ang,
    r,
    dir,
    hit,
    distance: Math.round(distance),
    long: !!far && distance > a.size && distance <= far,
    beyond:
      shape === "Range"
        ? distance > (far ?? a.size)
        : !dir && a.range > 0 && distance > a.range,
  };
}
export function Overlay({
  a,
  tokens,
  pinned,
}: {
  a: Aim;
  tokens: Token[];
  pinned?: boolean;
}) {
  const { center, ang, r, hit, beyond, shading } = geometry(a),
    o = a.origin,
    t = a.target;
  return (
    <g
      className="template"
      stroke={beyond ? "#ff907c" : "#ffd484"}
      strokeWidth=".055"
      fill="#ffb35644"
      pointerEvents="none"
    >
      {!pinned && <path d={shading()} fill="#ffcc6740" strokeWidth=".019" />}
      {!pinned &&
        a.shape === "Range" &&
        a.longRange &&
        a.longRange > a.size && (
          <circle
            cx={o.x}
            cy={o.y}
            r={a.longRange / 5}
            fill="none"
            stroke="#ff9966"
            strokeDasharray=".22 .13"
          />
        )}
      {!pinned && a.range > 0 && a.shape !== "Range" && (
        <circle
          cx={o.x}
          cy={o.y}
          r={a.range / 5}
          fill="none"
          strokeDasharray=".22 .13"
        />
      )}
      {!pinned && (
        <line x1={o.x} y1={o.y} x2={t.x} y2={t.y} strokeDasharray=".14 .13" />
      )}
      <g transform={`translate(${center.x} ${center.y})`}>
        {a.shape === "Cube" ? (
          <rect x={-r / 2} y={-r / 2} width={r} height={r} />
        ) : a.shape === "Cone" ? (
          <path
            transform={`rotate(${(ang * 180) / Math.PI})`}
            d={`M0 0 L${r} ${-r / 2} V${r / 2} Z`}
          />
        ) : a.shape === "Line" ? (
          <rect
            transform={`rotate(${(ang * 180) / Math.PI})`}
            y={-(a.width || 5) / 10}
            width={r}
            height={(a.width || 5) / 5}
          />
        ) : (
          <circle r={r} />
        )}
      </g>
      {tokens.filter(hit).map((t) => (
        <rect
          key={t.id}
          x={t.x}
          y={t.y}
          width={t.size}
          height={t.size}
          stroke="#5af6d1"
          strokeWidth=".1"
          fill="none"
        />
      ))}
      {!pinned && (
        <>
          <circle cx={o.x} cy={o.y} r=".2" fill="#ffe5ab" />
          <circle cx={t.x} cy={t.y} r=".24" stroke="white" fill="#1c2531" />
        </>
      )}
    </g>
  );
}

export function AimDice({
  aim,
  v,
  send,
}: {
  aim: Aim;
  v: View;
  send: (type: string, data: unknown) => void;
}) {
  const [formula, choose] = React.useState(aim.formulas[0]);
  const [original, selectOriginal] = React.useState(aim.formulas[0]);
  const [scope, share] = React.useState(aim.scope || "public");
  const [mode, setMode] = React.useState(aim.mode || "normal");
  const [request, setRequest] = React.useState("");
  const [timeout, expired] = React.useState(false);
  const result = request
    ? v.tracker.log.find((r) => r.author === v.me && r.request === request)
    : undefined;
  React.useEffect(() => {
    if (!request || result) return;
    const timer = setTimeout(() => expired(true), 6000);
    return () => clearTimeout(timer);
  }, [request, result]);
  const normalized = formula.replace(/\s/g, "").toLowerCase();
  const test = /^1d20\b/.test(normalized);
  const terms = [...normalized.matchAll(/(\d{0,3})d(\d{1,4})/g)];
  const valid =
    /^[+-]?(?:\d{0,3}d\d{1,4}|\d{1,5})(?:[+-](?:\d{0,3}d\d{1,4}|\d{1,5})){0,11}$/.test(
      normalized,
    ) &&
    terms.every((t) => Number(t[1] || 1) > 0 && Number(t[2]) >= 2) &&
    terms.reduce((sum, t) => sum + Number(t[1] || 1), 0) <= 150;
  function roll() {
    const request = crypto.randomUUID();
    expired(false);
    setRequest(request);
    send("combat", {
      op: "roll",
      id: aim.id,
      formula,
      scope,
      mode: test ? mode : "normal",
      label: aim.name,
      choices: test ? followUps(original, aim.formulas) : [],
      request,
    });
  }
  return (
    <div
      className="aimDice"
      onChange={() => {
        setRequest("");
        expired(false);
      }}
    >
      {aim.formulas.length > 1 && (
        <select
          aria-label="Action dice"
          value={original}
          onChange={(e) => {
            selectOriginal(e.target.value);
            choose(e.target.value);
          }}
        >
          {aim.formulas.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      )}
      <input
        aria-label="Roll formula"
        maxLength={100}
        value={formula}
        onChange={(e) => choose(e.target.value)}
        aria-invalid={!valid}
        title={valid ? "Edit roll formula" : "Enter valid dice, up to 150 dice"}
      />
      {test && (
        <select
          aria-label="D20 roll mode"
          value={mode}
          onChange={(e) => setMode(e.target.value)}
        >
          <option value="normal">D20</option>
          <option value="advantage">Adv</option>
          <option value="disadvantage">Dis</option>
        </select>
      )}
      <select
        aria-label="Share action roll"
        value={scope}
        onChange={(e) => share(e.target.value)}
      >
        <option value="public">Everyone</option>
        <option value="dm">DM + me</option>
        <option value="private">Only me</option>
      </select>
      <button
        className="primary"
        onClick={roll}
        disabled={!valid || (!!request && !result && !timeout)}
      >
        Roll
      </button>
      <output
        aria-label="Action result"
        title={result ? result.formula + " " + result.detail : ""}
      >
        {result ? result.total : timeout ? "Check log" : request ? "…" : "—"}
      </output>
    </div>
  );
}

import { admit, newFeed, playerRows, batch } from "./game-log.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { combat, tracker, roll, available } from "./combat.ts";
import {
  nameNewTokens,
  type Character,
  type Scene,
  type Token,
} from "./shared.ts";
const dm = { id: "dm", name: "DM", dm: true },
  pc = { id: "pc", name: "Mage", dm: false };
function scene() {
  return {
    cells: [],
    dark: false,
    tokens: [dm, pc].map((u, i) => ({
      ...u,
      owner: u.id,
      asset: u.id,
      x: i,
      y: 0,
      size: 1,
    })),
  } as unknown as Scene;
}
test("rolls have no side effects on unit state", () => {
  const s = scene();
  combat(s, [], pc, { op: "field", key: "hp", value: 20, id: "pc" });
  const before = structuredClone(s.battle!.units);
  combat(s, [], pc, {
    op: "roll",
    formula: "2d6+4",
    critical: true,
    mode: "normal",
    scope: "private",
  });
  assert.deepEqual(s.battle!.units, before);
  assert.equal(tracker(s, [], s.tokens, dm).log.length, 0);
  assert.equal(roll("1d20+5", "advantage", false, () => 12).total, 17);
  assert.equal(roll("2d6-1", "normal", true, () => 3).total, 11);
  assert.throws(() => roll("999d8"));
});
test("temporary transformations switch optional form stats and restore prior state", () => {
  const s = scene();
  const bear = {
    name: "Bear",
    asset: "bear-art",
    size: 2,
    base: { hp: 30 },
  };
  s.battle = {
    units: {
      pc: {
        manual: {},
        form: bear,
        transformation: {
          appearance: { asset: "wolf-art", name: "Wolf art" },
          form: {
            name: "Wolf",
            asset: "wolf-art",
            size: 1,
            base: { hp: 11 },
          },
          original: { form: bear },
          playerForm: false,
        },
      },
    },
    round: 0,
    active: "",
    log: [],
  };
  const transformed = tracker(s, [], s.tokens, dm).entries.find(
    (e) => e.id === "pc",
  );
  assert.deepEqual(transformed?.appearance, {
    asset: "wolf-art",
    name: "Wolf art",
  });
  assert.equal(transformed?.form, "Wolf");
  assert.equal(transformed?.stats?.hp, 11);
  assert.equal(transformed?.transformed, true);

  delete s.battle!.units.pc.transformation;
  const restored = tracker(s, [], s.tokens, dm).entries.find(
    (e) => e.id === "pc",
  );
  assert.equal(restored?.form, "Bear");
  assert.equal(restored?.stats?.hp, 30);
  assert.equal(restored?.appearance, undefined);
  assert.equal(restored?.transformed, false);

  s.battle!.units.pc.transformation = {
    appearance: { asset: "wolf-art", name: "Wolf art" },
    form: bear,
    original: { form: bear },
    playerForm: false,
  };
  const sameStats = tracker(s, [], s.tokens, dm).entries.find(
    (e) => e.id === "pc",
  );
  assert.equal(sameStats?.form, "Bear");
  assert.equal(sameStats?.stats?.hp, 30);
  s.tokens[1].alias = "Hooded figure";
  const disguised = tracker(s, [], s.tokens, pc).entries.find(
    (e) => e.id === "pc",
  );
  assert.equal(disguised?.name, "Hooded figure");
  assert.equal(disguised?.appearance, undefined);
  assert.equal(disguised?.form, undefined);
});
test("initiative, ownership, ties, turn order and hidden combatants", () => {
  const s = scene();
  const run = (op: string, data = {}) => combat(s, [], dm, { op, ...data });
  const view = () =>
    tracker(
      s,
      [],
      s.tokens.filter((t) => available(s, t)),
      pc,
    );
  assert.throws(() => combat(s, [], pc, { op: "initiative", group: "all" }));
  assert.throws(() =>
    combat(s, [], pc, { op: "field", id: "dm", key: "hp", value: 0 }),
  );
  run("initiative", { group: "creatures" });
  assert.equal(view().log.length, 1);
  combat(s, [], pc, { op: "initiative", group: "one", id: "pc" });
  run("initiative", { group: "missing" });
  assert.equal(view().log.length, 2);
  for (const id of ["dm", "pc"]) run("set", { id, value: 12 });
  run("field", { id: "dm", key: "tie", value: 3 });
  run("start");
  assert.equal(view().active, "dm");
  run("hide", { id: "dm" });
  assert.equal(view().active, "");
  assert.equal(view().log.length, 1);
  assert.ok(!view().entries.some((e) => e.id === "dm"));
  run("next");
  assert.equal(view().active, "pc");
  run("next");
  assert.equal(view().round, 2);
  run("prev");
  assert.equal(view().round, 1);
  run("reset");
  assert.ok(view().entries.every((e) => e.initiative === undefined));
});
import { creature, difficulty } from "./bestiary.ts";
test("bestiary preserves rolls, CR and starting statistics", () => {
  const wolf = creature({
    name: "Test",
    source: "TEST",
    ac: [12],
    size: ["M"],
    dex: 14,
    hp: { average: 9 },
    cr: "1/4",
    action: [{ name: "Bite", entries: ["{@hit 4} {@damage 2d6 + 2}"] }],
  });
  assert.equal(wolf.base.hp, 9);
  assert.match(wolf.base.notes!, /\[1d20\+4\]/);
  assert.match(difficulty([1], ["1/4"]), /^50 XP/);
});
import { illuminated } from "./combat.ts";
import { action, geometry } from "./Aim.tsx";
test("darkvision is personal and cannot reveal manual fog", () => {
  const s = scene();
  s.lighting = "Dark";
  combat(s, [], dm, { op: "field", id: "pc", key: "sight", value: 60 });
  assert.ok(available(illuminated(s, "pc"), s.tokens[0]));
  assert.ok(!available(illuminated(s, "other"), s.tokens[0]));
  s.cells = ["0,0"];
  assert.ok(!available(illuminated(s, "pc"), s.tokens[0]));
});
test("area controls measure radius, direction and visible targets", () => {
  const [caster, target] = scene().tokens;
  const a = action(caster.id, caster, "Fireball 150 ft 20 ft radius 8d6");
  assert.equal(a.size, 20);
  assert.equal(a.range, 150);
  assert.ok(geometry(a).hit(target));
  assert.ok(
    !geometry({ ...a, shape: "Cone", target: { x: -2, y: 0 } }).hit(target),
  );
});
test("DM tool notes and mob results remain private and never change stats", () => {
  const s = scene();
  for (const [key, value] of [
    ["Attackers", 3],
    ["Attack bonus", 5],
  ])
    combat(s, [], dm, { op: "track", id: "pc", key, value });
  combat(s, [], dm, { op: "journal", id: "pc", key: "Naval", value: "secret" });
  const before = structuredClone(s.battle!.units);
  combat(s, [], dm, { op: "mob", id: "pc" });
  assert.deepEqual(s.battle!.units, before);
  assert.equal(tracker(s, [], s.tokens, dm).log.length, 3);
  const player = tracker(s, [], s.tokens, pc);
  assert.equal(player.log.length, 0);
  assert.ok(!JSON.stringify(player).includes("secret"));
});
test("published initiative includes proficiency and expertise", () => {
  const spec = {
    name: "Test",
    source: "TEST",
    str: 12,
    dex: 14,
    cr: "5",
  };
  assert.equal(
    creature({ ...spec, initiative: { proficiency: 2 } }).base.bonus,
    8,
  );
  assert.equal(
    creature({ ...spec, initiative: { proficiency: 1 } }).base.bonus,
    5,
  );
  assert.equal(creature(spec).base.saves?.STR, 1);
  assert.equal(creature({ ...spec, save: { str: "+5" } }).base.saves?.STR, 5);
});
import { actionRows, formulas, followUps } from "./Aim.tsx";
test("action roll choices distinguish modifiers, combined dice and distances", () => {
  assert.deepEqual(formulas("Bolt +7 range 120 ft. 2d8 + 4 + 1d6"), [
    "1d20+7",
    "2d8+4+1d6",
  ]);
  assert.deepEqual(formulas("Save DC 15 · 20 ft radius"), []);
  assert.deepEqual(
    formulas("Damage effects -5 ft. speed per 25 damage taken"),
    [],
  );
  assert.deepEqual(formulas("Cone [1d20-1] [2d6 + 4]"), ["1d20-1", "2d6+4"]);
  const a = action(
    "pc",
    scene().tokens[1],
    "Blast 30 ft range 10 ft radius 2d6",
  );
  assert.equal(geometry({ ...a, target: { x: 6.5, y: 5.5 } }).beyond, true);
});
import { recordMove, reconcile } from "./combat.ts";
test("movement is advisory, rewindable and end turn is authorized once", () => {
  const s = scene(),
    t = s.tokens[1];
  for (const id of ["dm", "pc"])
    combat(s, [], dm, { op: "set", id, value: id === "pc" ? 20 : 1 });
  combat(s, [], dm, { op: "start" });
  for (const x of [3, 9]) {
    recordMove(s, t, { x, y: 0 });
    t.x = x;
  }
  const view = () => tracker(s, [], s.tokens, pc);
  assert.equal(view().movement?.spent, 40);
  const run = (op: string) => combat(s, [], pc, { op, id: "pc", round: 1 });
  run("dash");
  run("rewind");
  assert.equal(t.x, 3);
  assert.equal(view().movement?.spent, 10);
  run("endTurn");
  reconcile(s, []);
  assert.equal(view().active, "dm");
  assert.throws(() => run("endTurn"));
});
import { diskArea, polygonArea } from "./coverage.ts";
import { spellAim } from "./Library.tsx";
test("templates use half-square overlap and scalable dice", () => {
  assert.ok(Math.abs(diskArea(0, 0, 1) - Math.PI / 4) < 1e-8);
  assert.equal(
    polygonArea(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
      ],
      0,
      0,
    ),
    0.5,
  );
  const a = spellAim(
    scene().tokens[0],
    {
      name: "Arc",
      level: 1,
      range: { type: "cone", distance: { type: "feet", amount: 15 } },
      entries: ["{@damage 3d6}"],
      entriesHigherLevel: ["{@scaledamage 3d6|1-9|1d6}"],
    },
    3,
  );
  assert.equal(a.shape, "Cone");
  assert.deepEqual(a.formulas, ["5d6"]);
});
import { renderTile } from "./scenery.ts";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
test("darkvision stops at walls and closed doors but crosses open doors", () => {
  const s = scene();
  s.lighting = "Dark";
  combat(s, [], dm, { op: "field", id: "pc", key: "sight", value: 20 });
  s.stage = [
    {
      kind: "Door",
      key: "door",
      angle: 0,
      width: 1,
      opacity: 1,
      x: 1,
      y: 0,
      end: { x: 1, y: 2 },
    },
  ];
  assert.equal(available(illuminated(s, "pc"), s.tokens[0]), false);
  s.stage[0].open = true;
  assert.ok(available(illuminated(s, "pc"), s.tokens[0]));
});
test("layers composite before masking and private art stays off player tiles", async () => {
  const s = scene(),
    dir = "data/layer-" + randomUUID();
  mkdirSync(dir, { recursive: true });
  s.grid = { size: 10, x: 0, y: 0, opacity: 1, color: "#ffffff" };
  await sharp({
    create: { width: 10, height: 10, channels: 4, background: "#ff0000" },
  })
    .png()
    .toFile(dir + "/art");
  s.stage = [
    {
      key: "one",
      kind: "Map",
      asset: "art",
      width: 1,
      angle: 90,
      opacity: 1,
      x: 1,
      y: 1,
      hidden: true,
    },
  ];
  const pixel = async (dm: boolean) =>
    (await (await renderTile(s, dir, 10, 10, 10, 10, dm)).raw().toBuffer())[0];
  assert.equal(await pixel(false), 40);
  assert.equal(await pixel(true), 255);
  s.stage[0].hidden = false;
  assert.equal(await pixel(false), 255);
});
test("player map artwork replaces the DM map at scene dimensions", async () => {
  const s = scene(),
    dir = "data/map-version-" + randomUUID();
  mkdirSync(dir, { recursive: true });
  try {
    s.map = "dm";
    s.w = s.h = 2;
    await sharp({
      create: { width: 2, height: 2, channels: 4, background: "#ff0000" },
    })
      .png()
      .toFile(dir + "/dm");
    await sharp({
      create: { width: 1, height: 1, channels: 4, background: "#0000ff" },
    })
      .png()
      .toFile(dir + "/player");
    const image = await renderTile(s, dir, 0, 0, 2, 2, false, false, "player");
    assert.deepEqual(
      [...(await image.raw().toBuffer()).subarray(0, 3)],
      [0, 0, 255],
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
import { enclosed } from "./scenery.ts";
test("room fill stops at windows and fails closed at gaps", () => {
  const s = scene();
  s.w = s.h = 60;
  s.grid = { size: 10, x: 0, y: 0, opacity: 1, color: "#fff" };
  const corners = [
    { x: 1, y: 1 },
    { x: 3, y: 1 },
    { x: 3, y: 3 },
    { x: 1, y: 3 },
  ];
  s.stage = corners.map((a, i) => ({
    ...a,
    key: String(i),
    end: corners[(i + 1) % 4],
    angle: 0,
    width: 1,
    opacity: 1,
    kind: i ? "Window" : "Door",
  }));
  assert.equal(enclosed(s, corners[0]).length, 4);
  s.stage[0].open = true;
  assert.throws(() => enclosed(s, corners[0]));
});
import { catalog, matchesEdition } from "./bestiary.ts";
test("bestiary resolves plain copies and skips variants needing modifications", () => {
  const base = {
    name: "Seer",
    dex: 12,
    source: "Book",
    spellcasting: [{ will: ["{@spell light}"] }],
  };
  const copy = { source: "Book", name: "Seer" };
  const rows = catalog([
    base,
    { name: "Oracle", source: "Other", _copy: copy },
    { name: "Variant", _copy: { ...copy, _mod: {} } },
  ]);
  assert.deepEqual(
    rows.map((r) => r.name),
    ["Oracle", "Seer"],
  );
  assert.match(rows[0].base.notes!, /light/);
  assert.equal(rows[0].base.dex, 12);
});
test("mixed sources keep original attacks intact and apply variant overrides in order", () => {
  const base = {
    name: "Guard",
    source: "Core",
    dex: 14,
    hp: { average: 17 },
    action: [{ name: "Pike", entries: ["The guard lunges."] }, { name: "Bow" }],
  };
  const variant = {
    name: "Captain",
    source: "Adventure",
    hp: { average: 33 },
    _copy: {
      name: "Guard",
      source: "Core",
      _mod: {
        "*": {
          mode: "replaceTxt",
          replace: "the guard",
          with: "Tess",
          flags: "i",
        },
        action: [
          { mode: "removeArr", names: "Bow" },
          { mode: "appendArr", items: { name: "Cutlass" } },
          {
            mode: "replaceArr",
            replace: "Cutlass",
            items: { name: "Sabre", entries: ["{@damage 2d6}"] },
          },
        ],
        trait: { mode: "prependArr", items: { name: "Command" } },
      },
    },
  };
  const [cap, guard] = catalog([variant, base]);
  assert.equal(cap.base.hp, 33);
  assert.equal(guard.base.hp, 17);
  assert.match(cap.base.notes!, /Tess lunges/);
  assert.match(cap.base.notes!, /Sabre · \[2d6\]/);
  assert.match(cap.base.notes!, /Command/);
  assert.doesNotMatch(cap.base.notes!, /Bow|Cutlass/);
  assert.match(guard.base.notes!, /The guard lunges/);
  assert.match(guard.base.notes!, /Bow/);
});
test("template senses and proficiencies retain stronger source values", () => {
  const base = {
    name: "Guard",
    source: "Core",
    dex: 14,
    cr: "2",
    wis: 14,
    senses: ["darkvision 90 ft."],
  };
  const ref = { name: "Watcher", source: "Book" };
  const variant = {
    name: "Scout",
    source: "Extra",
    _copy: { name: "Guard", source: "Core", _templates: [ref] },
  };
  const rows = catalog(
    [base, variant],
    [
      {
        ...ref,
        apply: {
          _mod: {
            _: [
              { mode: "addSenses", senses: { type: "darkvision", range: 60 } },
              { mode: "addSkills", skills: { perception: 1 } },
            ],
          },
        },
      },
    ],
  );
  assert.match(rows[1].base.notes!, /darkvision 90 ft/);
  assert.match(rows[1].base.notes!, /perception \[1d20\+4\]/);
  assert.equal(catalog([base, variant]).length, 1);
});
test("Beyond only applies fresh public initiative, preserving manual results and HP", () => {
  const s = scene(),
    feed = { ...newFeed(), enabledAt: 100, autoAt: 101 };
  s.tokens[1].controller = "pc:r:801";
  const room = {
    id: "r",
    characters: [
      { id: "801", name: "Mage", asset: "pc", scores: {}, updated: 1 },
    ],
  };
  const row = {
    at: 120,
    event: "one",
    who: "Mage",
    label: "Initiative",
    total: 17,
    formula: "1d20+3",
    detail: "14+3",
    audience: "everyone" as const,
    character: "801",
  };
  const add = (extra: object, baseline = false) =>
    admit(room, s, feed, batch.parse([{ ...row, ...extra }]), 150, baseline);
  add({ event: "snapshot" }, true);
  add({ event: "secret", audience: "private" });
  add({ event: "unknown", audience: "unknown" });
  add({ event: "old", at: 90 });
  assert.equal(playerRows(feed).length, 0);
  assert.ok(!Object.hasOwn(s, "battle"));
  add({});
  assert.equal(add({}), false);
  assert.equal(s.battle?.units.pc.initiative, 17);
  add({ at: 123, event: "reroll", total: 9 });
  assert.equal(s.battle?.units.pc.initiative, 9);
  combat(s, [], dm, { op: "set", id: "pc", value: 12 });
  const before = structuredClone(s.battle);
  add({ at: 124, event: "later", total: 22 });
  add({ at: 125, event: "damage", label: "Damage", total: 40 });
  assert.equal(s.battle?.reviews?.length, 1);
  assert.match(s.battle!.reviews![0].message, /Damage · 40/);
  assert.deepEqual(s.battle, { ...before, reviews: s.battle!.reviews });
  add({ at: 126, event: "secret-hit", label: "Damage", audience: "private" });
  assert.equal(s.battle?.reviews?.length, 1);
  assert.equal(playerRows(feed).length, 4);
  combat(s, [], dm, { op: "set", id: "pc", value: null });
  for (const op of ["hide", "exclude"]) {
    combat(s, [], dm, { op, id: "pc" });
    add({ event: op, at: 127 });
    assert.equal(s.battle?.units.pc.initiative, undefined);
    combat(s, [], dm, { op, id: "pc" });
  }
  s.cells = ["1,0"];
  add({ event: "fog", at: 128 });
  assert.equal(s.battle?.units.pc.initiative, undefined);
  s.cells = [];
  // A roll seen while covered must stay consumed after the reveal.
  assert.equal(add({ event: "fog", at: 128 }), false);
  assert.equal(s.battle?.units.pc.initiative, undefined);
  add({ event: "visible", at: 129, total: 16 });
  assert.equal(s.battle?.units.pc.initiative, 16);
  combat(s, [], dm, { op: "set", id: "pc", value: null });
  s.tokens.push({ ...s.tokens[1], id: "copy" });
  add({ at: 130, event: "ambiguous" });
  assert.equal(s.battle?.units.pc.initiative, undefined);
});

test("Beyond collapse preserves a timestamped roll's breakdown and distinct equal rolls", () => {
  const s = scene(),
    feed = { ...newFeed(), enabledAt: 100 };
  const room = { id: "r" };
  const row = {
    event: "",
    at: 120,
    who: "Mage",
    label: "Damage",
    total: 12,
    formula: "2d6",
    detail: "6+6",
    audience: "everyone",
  };
  const add = (extra: object) =>
    admit(room, s, feed, batch.parse([{ ...row, ...extra }]), 150, false);
  add({});
  add({ formula: "", detail: "" });
  assert.equal(feed.rows.length, 1);
  assert.equal(feed.rows[0].detail, "6+6");
  assert.equal(playerRows(feed).length, 1);
  assert.equal(s.battle?.reviews?.length, 1);
  add({ at: 121 });
  add({ event: "distinct-1" });
  add({ event: "distinct-2" });
  assert.equal(feed.rows.length, 4);
  add({ at: 122, formula: "", detail: "" });
  add({ at: 122 });
  assert.equal(feed.rows.length, 5);
  assert.equal(feed.rows[0].detail, "6+6");
  add({ at: 123, formula: "", detail: "" });
  add({ at: 123, audience: "private" });
  assert.equal(playerRows(feed)[0].detail, "");
  add({ at: 124, label: "roll", total: 0, occurrence: 0 });
  add({
    at: 124,
    label: "Initiative",
    total: 0,
    occurrence: 0,
    formula: "",
    detail: "",
  });
  add({ at: 124, label: "Initiative", total: 0, occurrence: 1 });
  add({
    at: 124,
    label: "Initiative",
    total: 0,
    occurrence: 1,
    formula: "",
    detail: "",
  });
  assert.equal(feed.rows.filter((r) => r.at === 124).length, 2);
  assert.ok(
    feed.rows
      .filter((r) => r.at === 124)
      .every((r) => r.label === "Initiative" && r.detail === "6+6"),
  );
  add({ at: 0, occurrence: 0 });
  add({ at: 0, occurrence: 0, formula: "", detail: "" });
  assert.equal(feed.rows.filter((r) => r.at === 0).length, 1);
  add({ at: 125, label: "Longsword · to hit", occurrence: 0 });
  add({ at: 125, label: "TO HIT", formula: "", detail: "" });
  assert.equal(feed.rows.filter((r) => r.at === 125).length, 1);
  assert.equal(
    feed.rows.find((r) => r.at === 125)?.label,
    "Longsword · to hit",
  );
  add({ at: 126, event: "explicit-expanded", formula: "", detail: "" });
  add({ at: 126, event: "explicit-expanded" });
  assert.equal(
    feed.rows.filter((r) => r.event === "explicit-expanded").length,
    1,
  );
  assert.equal(
    feed.rows.find((r) => r.event === "explicit-expanded")?.detail,
    "6+6",
  );
});

test("Butler dice choices keep the right d20 and double only damage dice", () => {
  for (const [mode, expected] of [
    ["advantage", 21],
    ["disadvantage", 6],
  ] as const) {
    const sequence = [3, 18];
    const result = roll("1d20+3", mode, false, () => sequence.shift()!);
    assert.equal(result.total, expected);
    assert.equal(sequence.length, 0);
  }
  assert.equal(roll("2d6+1d4+3", "normal", true, () => 2).total, 15);
});
test("public, DM plus roller and private logs respect the selected audience", () => {
  const s = scene(),
    guest = { ...pc, id: "guest" };
  for (const scope of ["public", "dm", "private"]) {
    combat(s, [], pc, {
      id: "pc",
      op: "roll",
      scope,
      mode: "normal",
      formula: "1d20",
    });
  }
  const scopes = (u: typeof pc) =>
    tracker(s, [], s.tokens, u).log.map((l) => l.scope);
  assert.deepEqual(scopes(guest), ["public"]);
  assert.deepEqual(scopes(dm), ["dm", "public"]);
  assert.deepEqual(scopes(pc), ["private", "dm", "public"]);
  assert.deepEqual(tracker(s, [], [s.tokens[0]], guest).log, []);
});
test("manual resources, conditions and death saves survive rolls and a turn cycle", () => {
  const s = scene();
  const fields = {
    hp: 0,
    maxHp: 20,
    temp: 4,
    success: 1,
    failure: 2,
    concentration: true,
    conditions: "Prone",
    life: "Stable",
    reviewRound: 2,
    inventory: "Rope",
    gold: 13,
  };
  for (const [key, value] of Object.entries(fields)) {
    combat(s, [], pc, { op: "field", id: "pc", key, value });
  }
  for (const key of ["sight", "light", "tie", "tools", "journal", "party"])
    assert.throws(() =>
      combat(s, [], pc, { op: "field", id: "pc", key, value: null }),
    );
  assert.throws(() =>
    combat(s, [], pc, { op: "field", id: "pc", key: "failure", value: 4 }),
  );
  combat(s, [], pc, { op: "set", id: "pc", value: 15 });
  combat(s, [], dm, { op: "start" });
  for (const label of ["Death save", "Healing", "Damage", "Concentration"])
    combat(s, [], pc, {
      op: "roll",
      label,
      id: "pc",
      scope: "public",
      formula: "1d20",
      mode: "normal",
    });
  combat(s, [], dm, { op: "next" });
  assert.deepEqual(s.battle!.units.pc.manual, fields);
  for (const [key, value] of [
    ["life", "Unknown"],
    ["reviewRound", 0],
    ["reviewRound", 1.5],
  ])
    assert.throws(() =>
      combat(s, [], pc, { op: "field", id: "pc", key, value }),
    );
  for (const life of ["Dead", "Active", "Stable"]) {
    combat(s, [], pc, { op: "field", id: "pc", key: "life", value: life });
    assert.deepEqual(s.battle!.units.pc.manual, { ...fields, life });
  }
  assert.equal(
    tracker(s, [], s.tokens, { ...pc, id: "guest" }).entries.find(
      (e) => e.id === "pc",
    )?.stats,
    undefined,
  );
});
test("2014 group-size multiplier and 2024 unadjusted XP for the same encounter", () => {
  const monsters = ["1", "1/2", "1/2", "1/2"];
  assert.equal(
    difficulty([3, 3, 3, 3], monsters, true),
    "1000 adjusted XP · Hard · Easy 300 / Medium 600 / Hard 900 / Deadly 1600",
  );
  assert.match(difficulty([3, 3], monsters, true), /^1250 adjusted XP/);
  assert.match(
    difficulty([3, 3, 3, 3, 3, 3], monsters, true),
    /^750 adjusted XP/,
  );
  assert.equal(
    difficulty([3, 3, 3, 3], monsters),
    "500 XP · Low 600 / Moderate 900 / High 1600",
  );
});
test("saved forms, manual overrides and reversion keep the original stat block intact", () => {
  const s = scene();
  combat(s, [], dm, { op: "field", key: "hp", value: 8, id: "pc" });
  const unit = s.battle!.units.pc;
  unit.base = { hp: 20, ac: 13, speed: 30 };
  unit.form = { name: "Hound", size: 1, base: { hp: 15, ac: 14, speed: 40 } };
  const stats = () =>
    tracker(s, [], s.tokens, pc).entries.find((e) => e.id === "pc")!.stats!;
  assert.equal(stats().hp, 8);
  assert.equal(stats().speed, 40);
  combat(s, [], pc, { op: "field", key: "hp", value: null, id: "pc" });
  assert.equal(stats().hp, 15);
  delete unit.form;
  assert.equal(stats().hp, 20);
  assert.equal(stats().ac, 13);
  assert.equal(stats().speed, 30);
});

const token = {
  id: "hero",
  x: 0,
  y: 0,
  size: 1,
  angle: 0,
  locked: false,
  owner: "dm",
  asset: "hero",
  name: "A".repeat(64),
};
for (const [shape, size] of [
  ["Emanation", 15],
  ["Cylinder", 10],
] as const) {
  test("Recognize " + size + "-foot " + shape + " from the action text", () => {
    const a = action(token.id, token, size + "-foot " + shape);
    assert.deepEqual([a.shape, a.size], [shape, size]);
  });
}
test("Preserve normal weapon range as the first range threshold", () => {
  const a = action(token.id, token, "Crossbow range 80/320 ft");
  assert.equal(a.range, 80);
  assert.equal(a.longRange, 320);
  const at = (feet: number) =>
    geometry({ ...a, target: { x: a.origin.x + feet / 5, y: a.origin.y } });
  assert.equal(at(80).long, false);
  assert.equal(at(85).long, true);
  assert.equal(at(320).beyond, false);
  assert.equal(at(325).beyond, true);
});
test("A magic weapon name is not an extra attack roll", () => {
  assert.deepEqual(formulas("Sword +1 weapon, +7 to hit 1d8+4"), [
    "1d20+7",
    "1d8+4",
  ]);
});
test("A valid 64-character participant can roll wind direction", () => {
  const s = { tokens: [token], cells: [], dark: false } as unknown as Scene;
  combat(
    s,
    [],
    { id: "dm", dm: true, name: "DM" },
    {
      id: token.id,
      op: "roll",
      scope: "dm",
      mode: "normal",
      formula: "1d8",
      label: "Wind direction · " + token.name,
    },
  );
  assert.equal(s.battle!.log[0].formula, "1d8");
});

test("Only the DM and affected controller can review a manual update", () => {
  const s = scene(),
    other = { ...pc, id: "guest" };
  const list = (u: typeof pc) => tracker(s, [], s.tokens, u).reviews ?? [];
  const request = { op: "requestReview", id: "pc", kind: "Damage", amount: 6 };
  combat(s, [], dm, request);
  const key = list(dm)[0].key;
  assert.equal(list(pc)[0].key, key);
  assert.equal(list(other).length, 0);
  const done = { op: "reviewed", id: "pc", key };
  assert.throws(() => combat(s, [], other, done));
  assert.throws(() => combat(s, [], pc, { ...done, id: "dm" }));
  assert.deepEqual(s.battle!.units, {});
  combat(s, [], pc, done);
  assert.deepEqual(list(dm), []);
  assert.deepEqual(s.battle!.units, {});
  combat(s, [], dm, { op: "hide", id: "dm" });
  assert.throws(() => combat(s, [], pc, { ...request, id: "dm" }));
  combat(s, [], dm, { ...request, id: "dm" });
  assert.equal(list(pc).length, 0);
});
test("Status review keeps private rolls private and leaves concentration manual", () => {
  const s = scene();
  const roll = {
    id: "pc",
    op: "roll",
    label: "Death save",
    mode: "normal",
    formula: "1d20",
  };
  combat(s, [], pc, { ...roll, scope: "private" });
  assert.equal(s.battle!.reviews, undefined);
  combat(s, [], pc, { ...roll, scope: "dm" });
  assert.equal(tracker(s, [], s.tokens, pc).reviews?.length, 1);
  for (const [key, value] of [
    ["concentration", true],
    ["hp", 14],
    ["hp", 10],
  ])
    combat(s, [], pc, { op: "field", id: "pc", key, value });
  assert.match(
    tracker(s, [], s.tokens, dm).reviews![0].message,
    /concentrating/,
  );
  assert.deepEqual(s.battle!.units.pc.manual, { concentration: true, hp: 10 });
});
test("Zero HP, recovery and three saves flag decisions without assigning status", () => {
  const s = scene();
  const update = (key: string, value: number) =>
    combat(s, [], pc, { op: "field", id: "pc", key, value });
  update("hp", 12);
  update("hp", 0);
  update("failure", 3);
  update("hp", 4);
  const reviews = tracker(s, [], s.tokens, pc).reviews!;
  assert.equal(reviews.length, 3);
  assert.match(reviews[0].message, /recovery/);
  assert.match(reviews[1].message, /failures/);
  assert.match(reviews[2].message, /unconsciousness/);
  assert.deepEqual(s.battle!.units.pc.manual, { hp: 4, failure: 3 });
});

test("Selection initiative and manual condition edits respect ownership and excluded pieces", () => {
  const s = scene(),
    ids = ["dm", "pc"];
  const apply = (d: object) => combat(s, [], dm, d);
  const selected = { op: "initiative", group: "selection", ids };
  const add = {
    op: "groupCondition",
    condition: "Poisoned",
    ids,
    remove: false,
  };
  for (const d of [selected, add]) {
    assert.throws(() => combat(s, [], pc, d));
    assert.throws(() => apply({ ...d, ids: ["pc", "gone"] }));
  }
  apply({ op: "exclude", id: "dm" });
  apply(selected);
  assert.equal(s.battle!.units.dm.initiative, undefined);
  assert.ok(s.battle!.units.pc.initiative);
  apply({ op: "field", id: "pc", key: "conditions", value: "Prone" });
  apply(add);
  apply(add);
  assert.equal(s.battle!.units.pc.manual.conditions, "Prone, Poisoned");
  assert.equal(s.battle!.units.dm.manual.conditions, "Poisoned");
  apply({ ...add, remove: true });
  assert.equal(s.battle!.units.pc.manual.conditions, "Prone");
  assert.equal(s.battle!.units.dm.manual.conditions, undefined);
});
test("Follow-up rolls are choices for the roller only and never apply damage", () => {
  const s = scene(),
    dice = followUps("1d20+5", ["1d20+5", "1d6 + 3", "1d4", "1d20+3", "2d10"]);
  assert.deepEqual(dice, ["1d6+3", "1d4"]);
  assert.deepEqual(followUps("1d6", ["1d6", "2d6"]), []);
  combat(s, [], pc, {
    op: "roll",
    id: "pc",
    mode: "normal",
    scope: "public",
    formula: "1d20+5",
    choices: dice,
  });
  assert.deepEqual(tracker(s, [], s.tokens, pc).log[0].choices, dice);
  assert.equal(tracker(s, [], s.tokens, dm).log[0].choices, undefined);
  assert.deepEqual(s.battle!.units, {});
});
test("Core editions, imported initiative and reasons for skipped records", () => {
  for (const src of ["MM", "PHB", "DMG"]) {
    assert.ok(matchesEdition(src, true) && !matchesEdition(src, false));
    assert.ok(
      !matchesEdition("X" + src, true) && matchesEdition("X" + src, false),
    );
  }
  assert.ok(matchesEdition("VGM", true) && matchesEdition("VGM", false));
  const reasons: string[] = [];
  const rows = catalog(
    [
      { name: "Missing", _copy: { name: "Ghost", source: "MM" } },
      { name: "No Dex" },
      {
        name: "Wolf",
        dex: 14,
        source: "XMM",
        initiative: { proficiency: 1 },
        cr: "1/4",
      },
      {
        name: "Variant",
        _copy: {
          name: "Wolf",
          source: "XMM",
          _mod: { badKey: [{ mode: "unknown" }] },
        },
      },
    ],
    [],
    reasons,
  );
  assert.equal(rows.length, 1);
  assert.match(reasons[0], /Missing base MM\/Ghost/);
  assert.match(reasons[1], /Dexterity/);
  assert.match(reasons[2], /Unsupported changes/);
  const s = scene();
  combat(s, [], dm, { op: "field", id: "dm", key: "hp", value: 8 });
  s.battle!.units.dm.base = rows[0].base;
  const bonus = (legacy: boolean) =>
    tracker(s, [], s.tokens, dm, legacy).entries.find((e) => e.id === "dm")!
      .stats!.bonus;
  assert.equal(bonus(false), 4);
  assert.equal(bonus(true), 2);
  combat(s, [], dm, { op: "field", id: "dm", key: "bonus", value: 9 });
  assert.equal(bonus(true), 9);
});
test("NPC alias masks controller notes, form and old roll labels until DM reveal", () => {
  const s = scene(),
    t = s.tokens[0];
  t.name = "Ancient Wyrm";
  t.controller = pc.id;
  const alias = { op: "alias", id: t.id, value: "Visitor" };
  assert.throws(() => combat(s, [], pc, alias));
  assert.throws(() => combat(s, [], dm, { ...alias, id: "pc" }));
  combat(s, [], dm, { op: "field", id: t.id, key: "notes", value: t.name });
  combat(s, [], dm, { op: "initiative", group: "one", id: t.id });
  s.battle!.units.dm.form = { name: t.name, size: 1, base: { hp: 30 } };
  combat(s, [], dm, alias);
  const player = tracker(s, [], s.tokens, pc);
  assert.equal(player.entries.find((e) => e.id === t.id)?.stats?.hp, 30);
  assert.equal(player.log[0].label, "Visitor · Initiative");
  assert.ok(!JSON.stringify(player).includes(t.name));
  assert.match(JSON.stringify(tracker(s, [], s.tokens, dm)), /Ancient Wyrm/);
  combat(s, [], dm, { ...alias, value: "" });
  assert.equal(
    tracker(s, [], s.tokens, pc).entries.find((e) => e.id === t.id)?.name,
    t.name,
  );
});
import { guide, skillDice } from "./ActionGuide.tsx";
test("Action reference follows the edition and distinguishes missing skill data", () => {
  const find = (legacy: boolean, name: string) =>
    guide(legacy, 30).find((row) => row[0] === name)!;
  assert.match(find(true, "Grapple")[2], /Athletics/);
  assert.match(find(false, "Grapple")[2], /Dexterity save/);
  assert.equal(
    find(false, "Drink or administer a healing potion")[1],
    "Bonus action",
  );
  assert.match(find(false, "Stand up")[2], /15 ft/);
  const sheet = {
    id: "1",
    name: "Mage",
    scores: {},
    updated: 1,
    asset: "test",
    sections: { Skills: ["Arcana +4", "Stealth −1"] },
  };
  assert.equal(skillDice("Stealth", sheet), "1d20-1");
  assert.equal(skillDice("Medicine", sheet), undefined);
  assert.equal(skillDice("Arcana", sheet), "1d20+4");
  assert.equal(
    skillDice("Athletics", undefined, "perception [1d20+2] athletics [1d20+6]"),
    "1d20+6",
  );
});
test("Bright and dim radii combine with personal senses without granting tremorsense vision", () => {
  const s = scene();
  s.lighting = "Dark";
  const set = (key: string, value: number, id = "pc") =>
    combat(s, [], dm, { op: "field", id, key, value });
  const view = (id = "pc") => illuminated(s, id);
  set("light", 5);
  set("dimLight", 10);
  set("tremor", 60);
  assert.ok(view().cells.includes("2,0") && !view().shade!.includes("2,0"));
  assert.ok(view().shade!.includes("3,0"));
  assert.ok(!view().cells.includes("4,0"));
  set("sight", 15);
  assert.ok(!view().shade!.includes("3,0") && view().shade!.includes("4,0"));
  assert.ok(
    view("guest").shade!.includes("3,0") &&
      !view("guest").cells.includes("4,0"),
  );
  for (const key of ["trueSight", "blindSight", "devilSight"]) {
    set(key, 20);
    assert.ok(view().cells.includes("5,0") && !view().shade!.includes("5,0"));
    assert.ok(!view("guest").cells.includes("5,0"));
    assert.throws(() =>
      combat(s, [], pc, { op: "field", id: "pc", key, value: 300 }),
    );
    set(key, 0);
  }
  s.lighting = "Dim";
  assert.equal(view().dark, false);
  assert.ok(
    view().shade!.includes("4,0") && !view("guest").shade!.includes("4,0"),
  );
  s.cells = ["4,0"];
  assert.ok(!view().shade!.includes("4,0"));
});
test("A lit room behind a wall stays dark even to a viewer with truesight", () => {
  const s = scene();
  s.lighting = "Dark";
  s.stage = [
    {
      kind: "Wall",
      key: "stone",
      x: 1,
      y: -30,
      end: { x: 1, y: 30 },
      angle: 0,
      width: 1,
      opacity: 1,
    },
  ];
  combat(s, [], dm, { op: "field", id: "dm", key: "light", value: 20 });
  combat(s, [], dm, { op: "field", id: "pc", key: "trueSight", value: 20 });
  for (const id of ["guest", "pc"])
    assert.ok(!available(illuminated(s, id), s.tokens[0]));
  s.stage[0].kind = "Window";
  assert.ok(available(illuminated(s, "pc"), s.tokens[0]));
  s.cells = ["0,0"];
  assert.ok(!available(illuminated(s, "pc"), s.tokens[0]));
});
test("Imported senses follow the controlled token and zero is a manual override", () => {
  const s = scene();
  s.lighting = "Dark";
  const base = catalog([
    {
      name: "Owl",
      source: "TEST",
      dex: 14,
      senses: ["darkvision 60 ft.", "blindsight 5 ft.", "tremorsense 30 ft."],
    },
  ])[0].base;
  combat(s, [], dm, { op: "field", id: "pc", key: "sight", value: 0 });
  s.battle!.units.pc.base = base;
  assert.equal(base.tremor, 30);
  assert.equal(base.blindSight, 5);
  assert.ok(!illuminated(s, "pc").cells.includes("4,0"));
  combat(s, [], dm, { op: "field", id: "pc", key: "sight", value: null });
  assert.ok(illuminated(s, "pc").shade!.includes("4,0"));
  s.tokens[1].controller = "other";
  assert.equal(illuminated(s, "pc").cells.length, 0);
  assert.ok(illuminated(s, "other").shade!.includes("4,0"));
});

import { shapeGuide, druidLevel } from "./shared.ts";
test("Wild Shape checks class level, edition, movement and fractional CR", () => {
  const wolf = {
    name: "Wolf",
    size: 1,
    kind: "beast",
    fly: 0,
    swim: 30,
    base: { cr: "1/2" },
  };
  assert.equal(druidLevel("Ranger 1 / Druid 4"), 4);
  assert.equal(shapeGuide(2, true, true, wolf).limit, 1);
  assert.equal(shapeGuide(2, true, false, wolf).limit, 0.25);
  assert.equal(shapeGuide(3, true, true, wolf).warnings.length, 1);
  assert.deepEqual(shapeGuide(3, true, false, wolf).warnings, []);
  assert.deepEqual(shapeGuide(4, false, true, wolf).warnings, []);
  assert.match(
    shapeGuide(7, true, false, { ...wolf, fly: 30 }).warnings.join(" "),
    /Flight/,
  );
  assert.deepEqual(
    shapeGuide(8, false, false, { ...wolf, fly: 30 }).warnings,
    [],
  );
});
test("linked druid keeps 2024 HP, sheet identity and manual overrides while transformed", () => {
  const s = scene(),
    sheet = {
      id: "sheet",
      asset: "pc",
      name: "Mage",
      classes: "Druid 4",
      hp: 7,
      maxHp: 21,
      scores: {},
      updated: 1,
    };
  combat(s, [], dm, { op: "field", id: "pc", key: "ac", value: 15 });
  const unit = s.battle!.units.pc;
  unit.form = { name: "Wolf", size: 1, base: { hp: 11, maxHp: 11, speed: 40 } };
  const entry = (legacy = false) =>
    tracker(
      s,
      [sheet],
      s.tokens.map((t) => ({ ...t, asset: "wolf" })),
      pc,
      legacy,
    ).entries.find((e) => e.id === "pc")!;
  assert.equal(entry().characterId, "sheet");
  assert.equal(entry().stats?.hp, 7);
  assert.equal(entry().stats?.maxHp, 21);
  assert.equal(entry(true).stats?.hp, 11);
  assert.equal(entry().stats?.temp, undefined);
  unit.manual.hp = 2;
  assert.equal(entry().stats?.hp, 2);
});
import {
  references,
  referenceKit,
  sourceChasePreset,
  sourceMobPreset,
} from "./References";
import {
  starterKits,
  kitTemplate,
  kitActionValues,
  makeKit,
  massCombatAdvice,
  battleRating,
  kitRollTable,
  mobEstimate,
} from "./dm-kits";
import { scenePreset } from "./Kits";
import {
  individualTreasure,
  hoardTreasure,
  coinTotalCp,
  lootDice,
  type TreasureAward,
} from "./treasure";

test("encounter treasure derives CR bands, preserves coin denominations and never awards token inventory", () => {
  const s = scene();
  s.tokens.push({ ...s.tokens[0], id: "ogre", name: "Ogre" });
  s.tokens.push({ ...s.tokens[0], id: "unknown", name: "Scenery" });
  for (const [id, cr] of [
    ["dm", "1/4"],
    ["ogre", "5"],
    ["pc", "20"],
  ]) {
    combat(s, [], dm, { op: "field", id, key: "cr", value: cr });
  }
  const before = structuredClone(s.battle!.units);
  const source = {
    individual: [
      {
        source: "XDMG",
        page: 120,
        crMin: 0,
        crMax: 4,
        table: [{ min: 1, max: 100, coins: { gp: "10" } }],
      },
      {
        source: "XDMG",
        page: 120,
        crMin: 5,
        crMax: 10,
        table: [{ min: 1, max: 100, coins: { gp: "90" } }],
      },
    ],
  };
  assert.throws(() =>
    combat(s, [], pc, { op: "treasureGenerate" }, false, source),
  );
  combat(s, [], dm, { op: "treasureGenerate" }, false, source);
  const first = structuredClone(s.battle!.treasure!.awards);
  assert.deepEqual(first.map((a) => [a.token, a.coins]).sort(), [
    ["dm", { gp: 10 }],
    ["ogre", { gp: 90 }],
  ]);
  combat(s, [], dm, { op: "treasureGenerate" }, false, source);
  assert.deepEqual(s.battle!.treasure!.awards, first);
  assert.deepEqual(s.battle!.units, before);
  assert.equal(tracker(s, [], s.tokens, pc).treasure, undefined);
  combat(s, [], dm, { op: "treasureCollect", award: first[0].id, value: true });
  assert.equal(s.battle!.treasure!.awards[0].collected, true);
  assert.deepEqual(s.battle!.units, before);
  const fixture = { id: "test", name: "Creature", stats: { cr: "11" } };
  assert.deepEqual(
    individualTreasure(fixture, false, undefined, () => 10, "id").coins,
    { pp: 200 },
  );
  const sequence = [100, 6];
  assert.deepEqual(
    individualTreasure(
      { ...fixture, stats: { cr: "1/8" } },
      true,
      undefined,
      () => sequence.shift()!,
      "id",
    ).coins,
    { pp: 6 },
  );
  assert.equal(coinTotalCp({ cp: 1, sp: 1, ep: 1, gp: 1, pp: 1 }), 1161);
  assert.equal(
    lootDice("2d6*100", () => 3),
    600,
  );
});

test("hoard generation uses the creature theme and the 5etools rarity and item tables", () => {
  const source = {
    hoard: [
      {
        source: "XDMG",
        page: 120,
        crMin: 0,
        crMax: 4,
        coins: { gp: "2d4*100" },
        table: [
          {
            min: 1,
            max: 100,
            magicItems: [{ type: "randomByLevel", amount: "1d4-1" }],
          },
        ],
      },
    ],
    magicItems: [
      {
        source: "XDMG",
        type: "byLevel.1-4",
        table: [
          { min: 1, max: 100, choose: { fromMatching: { rarity: "common" } } },
        ],
      },
      {
        source: "XDMG",
        type: "arcana.common",
        table: [{ min: 1, max: 100, item: "{@item Fixture talisman|TEST}" }],
      },
    ],
  };
  const entry = {
    id: "goblin",
    name: "Goblin",
    stats: { cr: "1/2", treasureThemes: ["arcana"] as const },
  };
  const award = hoardTreasure(
    {
      ...entry,
      stats: {
        ...entry.stats,
        treasureThemes: [...entry.stats.treasureThemes],
      },
    },
    false,
    source,
    (sides) => (sides === 4 ? 2 : 1),
    "fixture",
  );
  assert.deepEqual(award.coins, { gp: 400 });
  assert.deepEqual(award.items, [
    { name: "Fixture talisman", quantity: 1, gp: undefined },
  ]);
});
test("treasure resolves magic item groups and eligible concrete equipment from saved catalogs", () => {
  const data = {
    hoard: [
      {
        source: "DMG",
        page: 100,
        crMin: 0,
        crMax: 4,
        coins: { gp: "10" },
        table: [
          {
            min: 1,
            max: 100,
            magicItems: [
              { type: "B", amount: "1" },
              { type: "F", amount: "1" },
            ],
          },
        ],
      },
    ],
    magicItems: [
      {
        source: "DMG",
        type: "B",
        table: [
          { min: 1, max: 100, choose: { fromGroup: ["Resistance elixir"] } },
        ],
      },
      {
        source: "DMG",
        type: "F",
        table: [
          { min: 1, max: 100, choose: { fromGeneric: ["Magic weapon"] } },
        ],
      },
    ],
    itemGroup: [
      { name: "Resistance elixir", source: "DMG", items: ["Fire elixir|DMG"] },
    ],
    magicvariant: [
      {
        name: "Magic weapon",
        inherits: { source: "DMG", namePrefix: "+1 " },
        requires: [{ weapon: true }],
        excludes: { net: true },
      },
    ],
    baseitem: [
      { name: "Net", source: "PHB", weapon: true, net: true },
      { name: "New sword", source: "XPHB", weapon: true },
      { name: "Longsword", source: "PHB", weapon: true },
    ],
  };
  const award = hoardTreasure(
    { id: "test", name: "Creature", stats: { cr: "1" } },
    true,
    data,
    () => 1,
    "fixture",
  );
  assert.deepEqual(
    award.items.map((item) => item.name),
    ["Fire elixir", "+1 Longsword"],
  );
});

test("prepared naval and mob controls enforce crew and compare rolls without altering tokens", () => {
  const s = scene(),
    before = structuredClone(s.tokens);
  const presets = starterKits(false, 0);
  for (const category of ["Naval", "Mob"] as const)
    combat(s, [], dm, {
      op: "kitAdd",
      spec: presets.find((k) => k.category === category),
    });
  const [ship, mob] = s.battle!.kits!;
  combat(s, [], dm, { op: "kitField", kit: ship.id, key: "crew", value: 3 });
  combat(s, [], dm, { op: "kitAction", kit: ship.id, action: 0 });
  assert.throws(() =>
    combat(s, [], dm, { op: "kitAction", kit: ship.id, action: 0 }),
  );
  combat(s, [], dm, {
    op: "kitField",
    kit: mob.id,
    key: "attackers",
    value: 8,
  });
  combat(s, [], dm, { op: "kitAction", kit: mob.id, action: 0 });
  assert.equal(mob.last!.rolls.length, 8);
  assert.match(mob.last!.summary!, /^\d+ of 8 successful$/);
  assert.deepEqual(s.tokens, before);
  assert.equal(tracker(s, [], s.tokens, pc).log.length, 0);
});

test("ready kits work in a scene without tokens and keep card state private", () => {
  const s = scene();
  s.tokens = [];
  for (const legacy of [false, true]) {
    for (let tier = 0; tier < 4; tier++) {
      for (const raw of starterKits(legacy, tier)) {
        const spec = kitTemplate.parse(raw);
        for (const action of spec.actions)
          for (const die of action.rolls)
            roll(die.formula, "normal", false, () => 1);
      }
    }
  }
  const spec = starterKits(false, 0).find((k) => k.title === "Ballista")!;
  const run = (op: string, extra: object = {}, actor = dm) =>
    combat(s, [], actor, { op, ...extra });
  assert.throws(() => run("kitAdd", { spec }, pc));
  run("kitAdd", { spec });
  const kit = s.battle!.kits![0];
  const perform = (label: string, actor = dm) =>
    run(
      "kitAction",
      {
        kit: kit.id,
        action: kit.spec.actions.findIndex((a) => a.label === label),
      },
      actor,
    );
  assert.throws(() => perform("Fire"));
  perform("Load");
  assert.equal(kit.values.ammo, 9);
  assert.throws(() => perform("Load"));
  assert.throws(() => perform("Aim", pc));
  perform("Aim");
  perform("Fire");
  assert.equal(kit.values.stage, 0);
  assert.equal(kit.last!.rolls[0].formula, "1d20+6");
  perform("Roll damage on confirmed hit");
  assert.equal(kit.last!.rolls[0].formula, "3d10");
  assert.deepEqual(s.battle!.units, {});
  assert.equal(tracker(s, [], [], pc).kits, undefined);
  assert.equal(tracker(s, [], [], pc).log.length, 0);
  run("kitNotes", { kit: kit.id, value: "Secret firing position" });
  run("kitAdd", { spec });
  assert.equal(s.battle!.kits![1].values.ammo, 10);
  run("kitReset", { kit: kit.id });
  assert.equal(kit.values.ammo, 10);
  assert.equal(kit.notes, "Secret firing position");
  assert.equal(kit.last, undefined);
  const restored = JSON.parse(JSON.stringify(s)) as Scene;
  assert.deepEqual(restored.battle!.kits![0].values, kit.values);
  assert.equal(restored.battle!.kits![0].notes, "Secret firing position");
});

test("chase actions track distance, extra Dashes and opposed formations independently", () => {
  const s = scene();
  const before = structuredClone(s.tokens);
  const run = (op: string, extra: object = {}) =>
    combat(s, [], dm, { op, ...extra });
  const presets = starterKits(false, 0);
  for (const category of ["Chase", "Mass combat"] as const)
    run("kitAdd", { spec: presets.find((k) => k.category === category) });
  const [chase, battle] = s.battle!.kits!;
  const action = (kit: typeof chase, label: string) =>
    run("kitAction", {
      kit: kit.id,
      action: kit.spec.actions.findIndex((a) => a.label === label),
    });
  action(chase, "Quarry move");
  action(chase, "Quarry Dash");
  action(chase, "Pursuer move");
  assert.equal(chase.values.lead, 60);
  assert.equal(chase.values.quarryDashes, 1);
  action(battle, "Allies attack");
  assert.equal(battle.last!.rolls.length, 2);
  assert.equal(battle.values.aBr, 10);
  assert.equal(battle.values.bBr, 10);
  action(battle, "Review opposition heavy losses −5 BR");
  assert.equal(battle.values.bBr, 5);
  assert.match(massCombatAdvice(20, 9), /DC 10 morale/);
  assert.match(massCombatAdvice(20, 10), /BR loss: 2/);
  assert.deepEqual(s.tokens, before);
});

test("complex trap actions advance published damage, resolve tables and stop at countermeasures", () => {
  const [sphereRef, tempestRef] = references({
    trap: [
      {
        name: "Sphere of Crushing Doom",
        source: "XGE",
        trapHazType: "CMPX",
        trigger: ["Open the door"],
        eActive: [
          {
            type: "list",
            items: [
              {
                name: "Sphere of Crushing Doom (Initiative 10)",
                entry: "{@damage 4d10}",
              },
            ],
          },
        ],
      },
      {
        name: "Poisoned Tempest",
        source: "XGE",
        trapHazType: "CMPX",
        trigger: ["Remove gem"],
        eActive: [
          {
            type: "list",
            items: [
              {
                name: "Tempest (Initiative 10)",
                entries: [
                  {
                    type: "table",
                    caption: "Tempest Effects",
                    colLabels: ["d6", "Effect"],
                    rows: [["1–6", "Fixture result"]],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  }).sort((a, b) => b.name.localeCompare(a.name));
  const s = scene(),
    before = structuredClone(s.tokens);
  const run = (op: string, extra: object = {}) =>
    combat(s, [], dm, { op, ...extra });
  for (const ref of [sphereRef, tempestRef])
    run("kitAdd", { spec: referenceKit(ref) });
  const [sphere, tempest] = s.battle!.kits!;
  const act = (kit: typeof sphere, label: string) =>
    run("kitAction", {
      kit: kit.id,
      action: kit.spec.actions.findIndex((a) => a.label === label),
    });
  assert.throws(() => act(sphere, "Initiative 10 · Sphere impact"));
  act(sphere, "Trigger trap");
  for (const count of [4, 6, 8]) {
    act(sphere, "Initiative 10 · Sphere impact");
    assert.equal(sphere.last!.rolls[0].formula, `${count}d10`);
    assert.throws(() => act(sphere, "Initiative 10 · Sphere impact"));
    act(sphere, "Next trap round");
  }
  act(sphere, "Initiative 20 · Sphere impact");
  assert.equal(sphere.last!.rolls[0].formula, "10d10");
  for (let i = 0; i < 3; i++)
    act(sphere, "Northern portal · Confirm Arcana success");
  assert.throws(() => act(sphere, "Initiative 10 · Sphere impact"));
  act(tempest, "Trigger trap");
  act(tempest, "Next round · Gas intensifies");
  act(tempest, "Next round · Gas intensifies");
  act(tempest, "Next trap round");
  assert.equal(tempest.values.gasDice, 10);
  act(tempest, "Initiative 10 · Roll Tempest effect");
  assert.match(tempest.last!.summary!, /Fixture result/);
  for (let i = 0; i < 4; i++) act(tempest, "Confirm statue blocked");
  assert.equal(tempest.values.gasDice, 6);
  assert.throws(() => act(tempest, "Initiative 20 · Poison gas damage"));
  assert.deepEqual(s.tokens, before);
  assert.equal(tracker(s, [], [], pc).kits, undefined);
});

test("blade acceleration and emitter countermeasures keep independent private state", () => {
  const refs = references({
    trap: [
      { name: "Path of Blades", source: "XGE", trapHazType: "CMPX" },
      {
        name: "Malfunctioning Phase Transference Emitter",
        source: "AZfyT",
        trapHazType: "CMPX",
      },
    ],
  });
  const s = scene(),
    before = structuredClone(s.tokens);
  const run = (op: string, extra: object = {}) =>
    combat(s, [], dm, { op, ...extra });
  for (const name of [
    "Path of Blades",
    "Malfunctioning Phase Transference Emitter",
  ])
    run("kitAdd", { spec: referenceKit(refs.find((r) => r.name === name)!) });
  const [blades, emitter] = s.battle!.kits!;
  const act = (kit: typeof blades, label: string) =>
    run("kitAction", {
      kit: kit.id,
      action: kit.spec.actions.findIndex((a) => a.label === label),
    });
  act(blades, "Trigger trap");
  act(blades, "Confirm blade miss · Accelerate");
  act(blades, "Confirm rune countermeasure success");
  act(blades, "Initiative 20 · Blade attack");
  assert.equal(blades.last!.rolls[0].formula, "1d20+7");
  act(blades, "Initiative 20 · Confirm blade hit and roll damage");
  assert.equal(blades.last!.rolls[0].formula, "3d10+1d6");
  assert.equal(blades.values.bladeAttack, 5);
  assert.equal(blades.values.missDice, 0);
  for (let i = 0; i < 7; i++)
    act(blades, "Confirm blade sabotage or destruction");
  assert.throws(() => act(blades, "Initiative 20 · Blade attack"));
  act(blades, "Confirm rune countermeasure success");
  act(blades, "Confirm rune countermeasure success");
  assert.throws(() => act(blades, "Initiative 10 / end of turn · Fear rune"));
  act(emitter, "Trigger trap");
  assert.throws(() => act(emitter, "Initiative 10 · Phase beam from round 4"));
  for (let i = 0; i < 3; i++) act(emitter, "Next trap round");
  act(emitter, "Sever cable · First of pair");
  act(emitter, "Sever cable · Complete pair");
  act(emitter, "Initiative 10 · Phase beam from round 4");
  assert.equal(emitter.last!.rolls[0].formula, "1d20+4");
  act(emitter, "Confirm coils dispelled");
  assert.throws(() => act(emitter, "Initiative 10 · Coil discharge"));
  act(emitter, "Confirm accessible breaker switched off");
  assert.equal(emitter.values.trapState, 2);
  assert.deepEqual(s.tokens, before);
  assert.equal(tracker(s, [], [], pc).kits, undefined);
});

test("siege preparations count each published crew action and gate firing", () => {
  const refs = references({
    object: [
      {
        name: "Mangonel",
        source: "XDMG",
        objectType: "SW",
        ac: 15,
        hp: 100,
        actionEntries: [
          {
            name: "Mangonel Stone (Requires Load and Aim)",
            entries: ["{@hit 5} to hit, {@damage 5d10}"],
          },
        ],
      },
      {
        name: "Automatic Ballista",
        source: "HBTD",
        objectType: "SW",
        hp: 50,
        actionEntries: [
          {
            name: "Bolt (Requires Aim)",
            entries: ["{@hit 6} to hit, {@damage 4d10}"],
          },
        ],
      },
      {
        name: "Boilerdrak",
        source: "DSotDQ",
        objectType: "SW",
        hp: 100,
        actionEntries: [{ name: "Flames", entries: ["{@damage 5d10}"] }],
      },
    ],
  });
  const s = scene(),
    before = structuredClone(s.tokens);
  const run = (op: string, extra: object = {}) =>
    combat(s, [], dm, { op, ...extra });
  run("kitAdd", {
    spec: starterKits(false, 0).find((k) => k.title === "Mangonel"),
  });
  for (const name of ["Mangonel", "Automatic Ballista", "Boilerdrak"])
    run("kitAdd", { spec: referenceKit(refs.find((r) => r.name === name)!) });
  const [starter, mangonel, automatic, boiler] = s.battle!.kits!;
  const act = (kit: typeof starter, label: string) =>
    run("kitAction", {
      kit: kit.id,
      action: kit.spec.actions.findIndex((a) => a.label === label),
    });
  act(starter, "Load");
  assert.throws(() => act(starter, "Aim"));
  act(starter, "Continue loading");
  act(starter, "Aim");
  assert.throws(() => act(starter, "Fire"));
  act(starter, "Aim");
  act(starter, "Fire");
  assert.equal(starter.values.ammo, 9);
  act(mangonel, "Load");
  assert.throws(() => act(mangonel, "Aim"));
  act(mangonel, "Load");
  act(mangonel, "Aim");
  assert.throws(() => act(mangonel, "Fire · 1d20+5"));
  act(mangonel, "Aim");
  act(mangonel, "Fire · 1d20+5");
  assert.equal(mangonel.values.stage, 0);
  act(automatic, "Aim");
  act(automatic, "Fire · 1d20+6");
  assert.equal(automatic.last!.rolls[0].formula, "1d20+6");
  act(boiler, "Light");
  act(boiler, "Aim");
  act(boiler, "Fire · Roll misfire check");
  assert.equal(boiler.last!.rolls[0].formula, "1d20");
  assert.deepEqual(s.tokens, before);
});

test("a referenced vessel becomes a card with independent hull, weapon and station counters", () => {
  const [reference] = references({
    vehicle: [
      {
        name: "Fixture ship",
        source: "TEST",
        hull: { ac: 15, hp: 300, dt: 15 },
        control: [{ name: "Helm", ac: 14, hp: 50 }],
        weapon: [
          {
            name: "Bolt engine",
            ac: 15,
            hp: 50,
            entries: ["{@hit 6} to hit, {@damage 3d10}"],
          },
          {
            name: "Stone engine",
            ac: 15,
            hp: 100,
            entries: ["{@hit 5} to hit, {@damage 5d10}"],
          },
        ],
      },
    ],
  });
  const spec = kitTemplate.parse(referenceKit(reference));
  assert.equal(spec.category, "Vehicle");
  assert.deepEqual(
    spec.fields.map((f) => f.initial),
    [300, 50, 50, 100],
  );
  assert.ok(
    spec.actions.some(
      (a) => a.label.includes("Bolt engine") && a.rolls[0].formula === "3d10",
    ),
  );
  assert.ok(
    spec.actions.some(
      (a) => a.label.includes("Stone engine") && a.rolls[0].formula === "5d10",
    ),
  );
  const kit = makeKit(spec, "fixture");
  assert.deepEqual(kitActionValues(kit, 0), kit.values);
});
test("source ships retain repeated batteries, movement choices and crew-limited actions", () => {
  const [reference] = references({
    vehicle: [
      {
        name: "Fixture warship",
        source: "TEST",
        capCrew: 40,
        actionThresholds: { 0: 0, 1: 3, 2: 10, 3: 20 },
        hull: { ac: 15, hp: 500 },
        control: [{ name: "Helm", hp: 50 }],
        movement: [
          {
            name: "Oars",
            hp: 100,
            speed: [
              {
                mode: "water",
                entries: ["20 ft. (requires at least 20 crew)"],
              },
            ],
          },
          {
            name: "Sails",
            hp: 100,
            hpNote: "-10 ft. speed per 25 damage taken",
            speed: [
              {
                mode: "water",
                entries: [
                  "35 ft.; 15 ft. while sailing into the wind; 50 ft. while sailing with the wind.",
                ],
              },
            ],
          },
        ],
        weapon: [
          {
            name: "Ballistas",
            count: 2,
            hp: 50,
            ac: 15,
            entries: ["{@hit 6} to hit, {@damage 3d10}"],
          },
        ],
        action: [
          "Three actions",
          {
            type: "list",
            items: [
              { name: "Fire Ballistas", entry: "Fire both weapons" },
              { name: "Move", entry: "Use the helm" },
            ],
          },
        ],
      },
    ],
  });
  const kit = makeKit(
    kitTemplate.parse(referenceKit(reference, "Naval")),
    "warship",
  );
  const key = (label: string) =>
    kit.spec.fields.find((f) => f.label.startsWith(label))!.key;
  const button = (label: string) =>
    kit.spec.actions.findIndex((a) => a.label === label);
  const act = (label: string) => kitActionValues(kit, button(label));
  assert.notEqual(key("Ballistas 1 HP"), key("Ballistas 2 HP"));
  kit.values[key("Ballistas 1 HP")] = 0;
  assert.equal(act("Ballistas 1 · 1d20+6"), undefined);
  assert.ok(act("Ballistas 2 · 1d20+6"));
  kit.values.crew = 3;
  assert.equal(act("Oars 20 ft"), undefined);
  const moved = act("Sails 15 ft upwind");
  assert.ok(moved);
  kit.values = moved;
  assert.equal(kit.values.distance, 15);
  assert.equal(act("Fire Ballistas · spend ship action"), undefined);
  kit.values = act("Next ship turn")!;
  assert.equal(act("Fire Ballistas · spend ship action")!.actions, 1);
  kit.values[key("Helm HP")] = 0;
  kit.values[key("Sails HP")] = 75;
  assert.equal(act("Sails 50 ft downwind")!.distance, 55);
  kit.values[key("Sails HP")] = 50;
  assert.equal(act("Sails 15 ft upwind"), undefined);
});
test("scene-driven chase, mob and mass battle presets use the selected creature statistics", () => {
  const s = scene();
  s.tokens.push({ ...s.tokens[0], id: "second", x: 4 });
  s.tokens[1].x = 7;
  const entries = [
    {
      id: "dm",
      name: "Ogre A",
      stats: {
        cr: "2",
        speed: 40,
        con: 16,
        notes: "Club [1d20+6] [2d8+4]",
        party: false,
      },
    },
    {
      id: "second",
      name: "Ogre B",
      stats: {
        cr: "2",
        speed: 40,
        con: 16,
        notes: "Club [1d20+6] [2d8+4]",
        party: false,
      },
    },
    {
      id: "pc",
      name: "Scout",
      stats: { ac: 17, cr: "3", speed: 35, con: 8, party: true },
    },
  ];
  const v = { scene: s, tracker: { entries, round: 0, active: "", log: [] } };
  const prepared = (category: string) =>
    makeKit(
      kitTemplate.parse(
        scenePreset(
          starterKits(false, 0).find((k) => k.category === category)!,
          v,
          entries[0],
          entries[2],
        ),
      ),
      category,
    ).values;
  assert.equal(prepared("Chase").lead, 35);
  assert.equal(prepared("Chase").quarrySpeed, 40);
  assert.equal(prepared("Chase").pursuerCon, -1);
  assert.equal(prepared("Mob").attackers, 2);
  assert.equal(prepared("Mob").attackBonus, 6);
  assert.equal(prepared("Mob").ac, 17);
  assert.equal(prepared("Mass combat").aBr, 2);
  assert.equal(prepared("Mass combat").bBr, 2);
  assert.equal(battleRating("1/4", 19), 1);
  assert.equal(battleRating("1/4", 20), 2);
});
test("published chase complication cards use the correct edition die and resolve the selected table row", () => {
  const data = {
    bookData: [
      {
        entries: [
          ...["Urban", "Wilderness"].map((name) => ({
            type: "table",
            caption: name + " Chase Complications",
            colLabels: ["d12", "Complication"],
            rows: [
              ["1", "First incident"],
              ["2–12", "Clear route"],
            ],
          })),
        ],
      },
    ],
  };
  const spec = kitTemplate.parse(sourceChasePreset(data, false)!);
  const kit = makeKit(spec, "chase");
  const index = spec.actions.findIndex(
    (a) => a.label === "Roll urban chase complications",
  );
  assert.equal(spec.actions[index].rolls[0].formula, "1d12");
  assert.equal(
    kitRollTable(kit, spec.actions[index].rolls[0], 12),
    "Urban Chase Complications · Clear route",
  );
  const legacy = kitTemplate.parse(sourceChasePreset(data, true)!);
  assert.equal(legacy.actions[index].rolls[0].formula, "1d20");
  const s = scene();
  combat(s, [], dm, { op: "kitAdd", spec });
  combat(s, [], dm, {
    op: "kitAction",
    kit: s.battle!.kits![0].id,
    action: index,
  });
  assert.match(
    s.battle!.kits![0].last!.summary!,
    /Urban Chase Complications · (First incident|Clear route)/,
  );
});
test("published mob table uses group size and advantage without requiring each roll", () => {
  const data = {
    bookData: [
      {
        entries: [
          {
            type: "table",
            caption: "Mob Results",
            colLabelRows: [
              ["Roll needed", "Successes"],
              [
                "Normal",
                "Advantage",
                "Disadvantage",
                "Out of 4",
                "Out of 5",
                "Out of 6",
                "Out of 8",
                "Out of 10",
              ],
            ],
            rows: [
              ["15", "18", "10", "1/4", "2/5", "2/6", "2/8", "3/10"],
              ["18", "—", "13", "1/4", "1/5", "1/6", "1/8", "2/10"],
            ],
          },
        ],
      },
    ],
  };
  const spec = kitTemplate.parse(sourceMobPreset(data, false)!);
  const table = spec.tables[0];
  assert.equal(table.headers.length, 8);
  assert.equal(mobEstimate(table, 8, 15)?.successes, 2);
  assert.equal(mobEstimate(table, 12, 18)?.successes, 2);
  assert.equal(mobEstimate(table, 10, 18, 1)?.successes, 3);
  assert.equal(mobEstimate(table, 8, 21, 0, false)?.successes, 0);
  const legacy = kitTemplate.parse(
    sourceMobPreset(
      {
        table: {
          type: "table",
          caption: "Mob Attacks",
          colLabels: ["Roll needed", "Attackers"],
          rows: [["15-16", "4"]],
        },
      },
      true,
    )!,
  );
  assert.equal(mobEstimate(legacy.tables[0], 8, 15)?.successes, 2);
});
test("mob saves are capped and private with one manual review and no changes to units", () => {
  const s = scene();
  for (const [key, value] of [
    ["Saving creatures", 32],
    ["Mob save bonus", -2],
    ["Mob save DC", 14],
  ])
    combat(s, [], dm, { op: "track", id: "pc", key, value });
  const before = structuredClone(s.battle!.units);
  assert.throws(() => combat(s, [], pc, { op: "mob", id: "pc", save: true }));
  combat(s, [], dm, { op: "mob", id: "pc", save: true });
  assert.deepEqual(s.battle!.units, before);
  const log = tracker(s, [], s.tokens, dm).log;
  assert.equal(log.length, 30);
  assert.ok(log.every((e) => e.formula === "1d20-2" && e.scope === "dm"));
  assert.equal(s.battle!.reviews?.length, 1);
  assert.equal(tracker(s, [], s.tokens, pc).reviews?.length, 0);
  assert.equal(tracker(s, [], s.tokens, pc).log.length, 0);
});
test("book references preserve source, hazard effects and ship station rolls", () => {
  const rows = references({
    trap: [
      {
        name: "Spikes",
        source: "TEST",
        trigger: ["Pressure"],
        effect: ["{@damage 3d6}"],
      },
    ],
    hazard: [{ name: "Cold", source: "TEST", entries: ["Ice"] }],
    object: [{ name: "Gate", source: "TEST", ac: 14, hp: 30 }],
    vehicle: [
      {
        name: "Ship",
        source: "TEST",
        hull: { ac: 15, hp: 100, dt: 5 },
        weapon: [
          { name: "Ballista", entries: ["{@hit 6} to hit, {@damage 3d10}"] },
        ],
      },
    ],
  });
  assert.equal(rows.length, 4);
  assert.match(rows[1].text, /HP 30/);
  assert.match(rows[2].text, /Damage threshold 5/);
  assert.deepEqual(rows[2].dice, ["1d20+6", "3d10"]);
  assert.deepEqual(rows[3].dice, ["3d6"]);
  assert.match(rows[3].text, /Trigger Pressure/);
  assert.equal(references({ trap: [null] }).length, 0);
});
import { dueReminders, playerToken } from "./shared.ts";
test("independent effect reminders are private, persistent and never change stats", () => {
  const s = scene();
  const other = { ...pc, id: "guest" };
  const add = (label: string, round: number) => ({
    op: "effectReminder",
    id: "pc",
    label,
    round,
  });
  combat(s, [], dm, {
    op: "field",
    id: "pc",
    key: "conditions",
    value: "Poisoned, Prone",
  });
  const original = structuredClone(s.battle!.units.pc.manual);
  combat(s, [], pc, add("Poison save", 4));
  combat(s, [], dm, add("Stand up", 2));
  const state = (user = pc) =>
    tracker(s, [], s.tokens, user).entries.find((e) => e.id === "pc")!;
  const due = (round: number) =>
    dueReminders(state(), round).map((r) => r.label);
  assert.deepEqual(due(1), []);
  assert.deepEqual(due(2), ["Stand up"]);
  assert.deepEqual(due(4), ["Stand up", "Poison save"]);
  assert.equal(state(other).reminders, undefined);
  assert.throws(() => combat(s, [], other, add("secret", 1)));
  assert.throws(() => combat(s, [], pc, add("Stand up", 2)));
  assert.throws(() => combat(s, [], pc, add("Bad", -1)));
  const clear = {
    op: "effectReminder",
    key: state(dm).reminders![0].key,
    id: "pc",
  };
  assert.throws(() => combat(s, [], other, clear));
  combat(s, [], pc, clear);
  assert.deepEqual(due(4), ["Poison save"]);
  assert.deepEqual(s.battle!.units.pc.manual, original);
});
test("disguises never include private artwork in player tokens and reveal restores the active form", () => {
  const s = scene(),
    t = s.tokens[0];
  combat(s, [], dm, {
    op: "alias",
    id: t.id,
    value: "Visitor",
    portrait: "unknown",
  });
  const active = { ...t, asset: "private-art", name: "Dragon" };
  const view = playerToken(active);
  assert.equal(view.name, "Visitor");
  assert.equal(view.asset, "unknown");
  assert.equal(view.publicAsset, undefined);
  assert.ok(!JSON.stringify(view).includes("private-art"));
  combat(s, [], dm, { op: "alias", id: t.id, value: "" });
  assert.equal(t.publicAsset, undefined);
  assert.equal(playerToken({ ...t, asset: active.asset }).asset, "private-art");
});
test("variable AC and HP remain manual and inherited spell changes are isolated", () => {
  const parent = {
    name: "Spirit",
    source: "DEMO",
    dex: 14,
    ac: [{ special: "11 + spell level" }],
    hp: { special: "Five per level" },
    spellcasting: [
      {
        name: "Spells",
        daily: { "1e": ["{@spell sleep}"] },
        spells: { "2": { spells: ["{@spell darkness}"] } },
      },
    ],
  };
  const variant = (name: string, mode: string, op: any) => ({
    name,
    source: "DEMO",
    _copy: {
      name: parent.name,
      source: parent.source,
      _mod: { _: { mode, ...op } },
    },
  });
  const errors: string[] = [];
  const rows = catalog(
    [
      parent,
      variant("New", "replaceSpells", {
        spells: {
          2: [{ replace: "{@spell darkness}", with: "{@spell blur}" }],
        },
      }),
      variant("Extra", "addSpells", { will: ["{@spell light}"] }),
      variant("Removed", "removeSpells", {
        daily: { "1e": ["{@spell sleep}"] },
      }),
      variant("Malformed", "replaceSpells", {
        daily: { "1e": [{ replace: "missing", with: "other" }] },
      }),
    ],
    [],
    errors,
  );
  assert.equal(rows.length, 4);
  assert.equal(errors.length, 1);
  const byName = (name: string) =>
    rows.find((r) => r.name === name)!.base.notes!;
  assert.match(byName("Spirit"), /AC · 11 \+ spell level/);
  assert.match(byName("Spirit"), /HP · Five per level/);
  assert.equal(rows[0].base.ac, undefined);
  assert.equal(rows[0].base.hp, undefined);
  assert.match(byName("New"), /blur/);
  assert.doesNotMatch(byName("New"), /darkness/);
  assert.match(byName("Extra"), /light/);
  assert.match(byName("Extra"), /darkness/);
  assert.doesNotMatch(byName("Removed"), /sleep/);
  assert.match(byName("Spirit"), /sleep/);
  assert.deepEqual(parent.spellcasting[0].spells[2].spells, [
    "{@spell darkness}",
  ]);
});
test("variant imports preserve the source while scaling saved combat values and XP", () => {
  const base = {
    name: "Hound",
    source: "DEMO",
    dex: 14,
    size: ["H"],
    cr: "1/2",
    hp: { average: 21 },
    skill: { perception: "+3" },
    action: [
      {
        name: "Bite",
        entries: ["The hound bites. {@hit 5} to hit, {@dc 13} save."],
      },
    ],
  };
  const rules = {
    name: "Reduced",
    source: "DEMO",
    apply: {
      _mod: {
        _: [
          { mode: "maxSize", max: "L" },
          { mode: "scalarMultXp", scalar: 0.5, floor: true },
        ],
        hp: {
          mode: "scalarMultProp",
          scalar: 0.5,
          prop: "average",
          floor: true,
        },
        skill: { mode: "scalarAddProp", prop: "*", scalar: -2 },
        action: [
          { mode: "scalarAddHit", scalar: -2 },
          { mode: "scalarAddDc", scalar: -2 },
        ],
      },
    },
  };
  const child = {
    name: "Pup",
    source: "DEMO",
    _copy: {
      name: "hound",
      source: "DEMO",
      _templates: [{ name: "Reduced", source: "DEMO" }],
      _mod: {
        "*": { mode: "replaceTxt", replace: "\\bhound\\b", with: "pup" },
      },
    },
  };
  const rows = catalog([base, child], [rules]);
  const pup = rows.find((r) => r.name === "Pup")!;
  assert.equal(pup.base.hp, 10);
  assert.equal(pup.size, 2);
  assert.equal(pup.base.xp, 50);
  assert.match(difficulty([1], [pup.base]), /^50 XP/);
  assert.match(pup.base.notes!, /The pup bites. \[1d20\+3\] to hit, 11 save/);
  assert.match(pup.base.notes!, /perception \[1d20\+1\]/);
  assert.equal(base.hp.average, 21);
  assert.equal(base.skill.perception, "+3");
  assert.ok(base.action[0].entries[0].includes("{@hit 5}"));
});
test("references preserve table rows and expose attack and hit dice for siege equipment", () => {
  const [ref] = references({
    object: [
      {
        name: "Ballista",
        source: "DEMO",
        entries: [
          {
            type: "table",
            caption: "Bolt",
            colLabels: ["Range", "Damage"],
            rows: [
              ["Short", "{@damage 3d8}"],
              ["Long", "{@damage 2d8}"],
            ],
          },
        ],
        actionEntries: [
          {
            type: "attack",
            attackEntries: ["{@hit +5} to hit"],
            hitEntries: ["{@damage 4d10} piercing"],
          },
        ],
      },
    ],
  });
  assert.deepEqual(ref.dice, ["1d20+5", "4d10"]);
  assert.deepEqual(ref.tables[0].rows, [
    ["Short", "[3d8]"],
    ["Long", "[2d8]"],
  ]);
  assert.deepEqual(ref.tables[0].headers, ["Range", "Damage"]);
});

test("automatic letters are per creature, independent of placement order and manual names", () => {
  const tokens: Token[] = [];
  const place = (...assets: string[]) => {
    const start = tokens.length;
    for (const asset of assets) tokens.push({ asset, name: asset } as Token);
    nameNewTokens(tokens, start, (a) => (a === "Hero" ? undefined : a));
    return tokens.map((t) => t.name);
  };
  assert.deepEqual(place("Wolf"), ["Wolf"]);
  assert.deepEqual(place("Orc", "Wolf", "Orc", "Hero", "Hero"), [
    "Wolf A",
    "Orc A",
    "Wolf B",
    "Orc B",
    "Hero",
    "Hero",
  ]);
  Object.assign(tokens[0], { manualName: true, name: "Wolf" });
  Object.assign(tokens[2], { manualName: true, name: "Wolf C" });
  assert.deepEqual(place("Wolf", "Orc").slice(-2), ["Wolf D", "Orc C"]);
  assert.equal(tokens[0].name, "Wolf");
  assert.equal(tokens[2].name, "Wolf C");
  const long = "X".repeat(64);
  const names = place(long, long).slice(-2);
  assert.ok(names.every((n) => n.length === 64));
  assert.notEqual(names[0], names[1]);
});
test("conditional defenses and spell usage notes survive bestiary import", () => {
  const imported = creature({
    name: "Guard",
    source: "Sample",
    resist: [
      "cold",
      { name: "fire", note: "from magical sources" },
      { resist: ["piercing", "slashing"], note: "from nonmagical attacks" },
    ],
    immune: [{ special: "See ward" }],
    conditionImmune: [
      { conditionImmune: ["charmed"], note: "with {@spell Mind Blank|XPHB}" },
    ],
    legendaryHeader: ["Three actions"],
    spellcasting: [
      {
        recharge: { 5: ["{@spell Web|XPHB}"] },
        legendary: { 1: ["Fear"] },
        restLong: { 1: ["Identify"] },
      },
    ],
  });
  const notes = imported.base.notes!;
  for (const phrase of [
    "cold",
    "piercing, slashing from nonmagical attacks",
    "fire from magical sources",
    "immune See ward",
    "charmed with Mind Blank",
    "Three actions",
    "recharge 5 · Web",
    "legendary 1 · Fear",
    "long rest 1 · Identify",
  ])
    assert.ok(notes.includes(phrase), phrase);
  assert.deepEqual(imported.base.defenses, [
    { kind: "resistance", types: ["cold"], source: "Sample" },
    {
      kind: "resistance",
      types: ["fire"],
      condition: "from magical sources",
      source: "Sample",
    },
    {
      kind: "resistance",
      types: ["piercing", "slashing"],
      condition: "from nonmagical attacks",
      source: "Sample",
    },
    {
      kind: "immunity",
      types: ["*"],
      condition: "See ward",
      source: "Sample",
    },
  ]);
});

test("damage preview rejects status changes before application", () => {
  const s = scene();
  combat(s, [], dm, { op: "field", id: "pc", key: "hp", value: 20 });
  combat(s, [], dm, { op: "field", id: "pc", key: "maxHp", value: 20 });
  const request = randomUUID();
  combat(s, [], dm, {
    op: "prepareDamage",
    request,
    label: "Stale check",
    critical: false,
    rolls: [{ formula: "5", type: "fire" }],
    targets: [{ id: "pc", check: "no check", conditions: [] }],
  });

  combat(s, [], dm, {
    op: "field",
    id: "pc",
    key: "concentration",
    value: true,
  });
  assert.throws(() =>
    combat(s, [], dm, { op: "damageApply", resolution: request }),
  );
  combat(s, [], dm, {
    op: "field",
    id: "pc",
    key: "concentration",
    value: false,
  });
  combat(s, [], dm, {
    op: "field",
    id: "pc",
    key: "conditions",
    value: "Prone",
  });
  assert.throws(() =>
    combat(s, [], dm, { op: "damageApply", resolution: request }),
  );
  combat(s, [], dm, {
    op: "field",
    id: "pc",
    key: "conditions",
    value: "",
  });
  combat(s, [], dm, { op: "field", id: "pc", key: "life", value: "Stable" });
  assert.throws(() =>
    combat(s, [], dm, { op: "damageApply", resolution: request }),
  );
});

test("reviewed damage applies typed defenses and conditions only after confirmation", () => {
  const s = scene();
  for (const [id, hp, defenses, temp] of [
    [
      "pc",
      20,
      [
        { kind: "resistance", types: ["fire"] },
        { kind: "resistance", types: ["fire"] },
        { kind: "vulnerability", types: ["lightning"] },
        { kind: "resistance", types: ["force"] },
        { kind: "vulnerability", types: ["force"] },
      ],
      2,
    ],
    ["dm", 30, [{ kind: "immunity", types: ["fire"] }], 0],
  ] as const) {
    combat(s, [], dm, { op: "field", id, key: "hp", value: hp });
    combat(s, [], dm, { op: "field", id, key: "maxHp", value: hp });
    combat(s, [], dm, { op: "field", id, key: "temp", value: temp });
    combat(s, [], dm, { op: "field", id, key: "defenses", value: defenses });
  }
  const request = randomUUID();
  combat(s, [], dm, {
    op: "prepareDamage",
    request,
    label: "Mixed blast",
    critical: false,
    rolls: [
      { formula: "5", type: "fire" },
      { formula: "3", type: "lightning" },
      { formula: "3", type: "force" },
    ],
    targets: [
      { id: "pc", check: "save half", conditions: ["Prone"] },
      { id: "dm", check: "attack hit", conditions: [] },
    ],
  });
  let resolution = tracker(s, [], s.tokens, dm).resolutions![0];
  assert.equal(resolution.targets[0].damage, 4);
  assert.deepEqual(
    resolution.targets[0].components.map((component) => component.total),
    [1, 2, 1],
  );
  assert.equal(resolution.targets[1].damage, 6);
  assert.equal(resolution.targets[1].components[0].total, 0);
  assert.equal(s.battle!.units.pc.manual.hp, 20);
  assert.equal(s.battle!.units.pc.manual.temp, 2);
  assert.equal(s.battle!.units.pc.manual.conditions, undefined);
  combat(s, [], dm, { op: "damageApply", resolution: request });
  resolution = tracker(s, [], s.tokens, dm).resolutions![0];
  assert.equal(resolution.status, "applied");
  assert.equal(s.battle!.units.pc.manual.hp, 18);
  assert.equal(s.battle!.units.pc.manual.temp, 0);
  assert.equal(s.battle!.units.pc.manual.conditions, "Prone");
  assert.equal(s.battle!.units.dm.manual.hp, 24);
  assert.throws(() =>
    combat(s, [], dm, { op: "damageApply", resolution: request }),
  );
});

test("damage resolution rolls attacks against AC and saving throws against DC", () => {
  const attackScene = scene();
  for (const [key, value] of [
    ["hp", 20],
    ["maxHp", 20],
    ["ac", 30],
  ] as const)
    combat(attackScene, [], dm, { op: "field", id: "pc", key, value });
  const attackId = randomUUID();
  combat(
    attackScene,
    [],
    dm,
    {
      op: "prepareDamage",
      request: attackId,
      label: "Critical strike",
      critical: false,
      test: { kind: "attack", formula: "1d20+5", mode: "normal" },
      rolls: [{ formula: "1d6+2", type: "piercing" }],
      targets: [{ id: "pc", check: "no check", conditions: [] }],
    },
    false,
    undefined,
    (sides) => sides,
  );
  const attack = tracker(attackScene, [], attackScene.tokens, dm)
    .resolutions![0].targets[0];
  assert.equal(attack.test?.total, 25);
  assert.equal(attack.test?.targetNumber, 30);
  assert.equal(attack.test?.critical, true);
  assert.equal(attack.check, "attack hit");
  assert.equal(attack.damage, 14);

  const missScene = scene();
  for (const [key, value] of [
    ["hp", 20],
    ["maxHp", 20],
    ["ac", 10],
  ] as const)
    combat(missScene, [], dm, { op: "field", id: "pc", key, value });
  combat(
    missScene,
    [],
    dm,
    {
      op: "prepareDamage",
      request: randomUUID(),
      label: "Natural one",
      critical: false,
      test: { kind: "attack", formula: "1d20+100", mode: "normal" },
      rolls: [{ formula: "1d6", type: "piercing" }],
      targets: [{ id: "pc", check: "no check", conditions: [] }],
    },
    false,
    undefined,
    () => 1,
  );
  const miss = tracker(missScene, [], missScene.tokens, dm).resolutions![0]
    .targets[0];
  assert.equal(miss.check, "attack miss");
  assert.equal(miss.damage, 0);

  const saveScene = scene();
  for (const [key, value] of [
    ["hp", 20],
    ["maxHp", 20],
  ] as const)
    combat(saveScene, [], dm, { op: "field", id: "pc", key, value });
  const mage: Character = {
    id: "mage",
    name: "Mage",
    asset: "pc",
    hp: 20,
    maxHp: 20,
    scores: { DEX: 14 },
    sections: { Saves: ["DEX +3"] },
    updated: 0,
  };
  assert.equal(
    tracker(saveScene, [mage], saveScene.tokens, dm).entries.find(
      (entry) => entry.id === "pc",
    )?.stats?.saves?.DEX,
    3,
  );
  const saveId = randomUUID();
  combat(
    saveScene,
    [mage],
    dm,
    {
      op: "prepareDamage",
      request: saveId,
      label: "Dexterity blast",
      critical: false,
      test: {
        kind: "save",
        ability: "DEX",
        dc: 23,
        mode: "normal",
        success: "half",
      },
      rolls: [{ formula: "10", type: "fire" }],
      targets: [{ id: "pc", check: "no check", conditions: [] }],
    },
    false,
    undefined,
    (sides) => sides,
  );
  const save = tracker(saveScene, [], saveScene.tokens, dm).resolutions![0]
    .targets[0];
  assert.equal(save.test?.total, 23);
  assert.equal(save.check, "save half");
  assert.equal(save.damage, 5);

  const failedSaveId = randomUUID();
  combat(
    saveScene,
    [mage],
    dm,
    {
      op: "prepareDamage",
      request: failedSaveId,
      label: "Failed saving throw",
      critical: false,
      test: {
        kind: "save",
        ability: "DEX",
        dc: 24,
        mode: "normal",
        success: "negates",
      },
      rolls: [{ formula: "10", type: "fire" }],
      targets: [{ id: "pc", check: "no check", conditions: [] }],
    },
    false,
    undefined,
    (sides) => sides,
  );
  const failedSave = tracker(
    saveScene,
    [],
    saveScene.tokens,
    dm,
  ).resolutions!.find((resolution) => resolution.key === failedSaveId)!
    .targets[0];
  assert.equal(failedSave.test?.total, 23);
  assert.equal(failedSave.check, "save failed");
  assert.equal(failedSave.damage, 10);

  const negatedSaveId = randomUUID();
  combat(
    saveScene,
    [mage],
    dm,
    {
      op: "prepareDamage",
      request: negatedSaveId,
      label: "Negated on success",
      critical: false,
      test: {
        kind: "save",
        ability: "DEX",
        dc: 23,
        mode: "normal",
        success: "negates",
      },
      rolls: [{ formula: "10", type: "fire" }],
      targets: [{ id: "pc", check: "no check", conditions: [] }],
    },
    false,
    undefined,
    (sides) => sides,
  );
  const negated = tracker(
    saveScene,
    [],
    saveScene.tokens,
    dm,
  ).resolutions!.find((resolution) => resolution.key === negatedSaveId)!
    .targets[0];
  assert.equal(negated.check, "save negates");
  assert.equal(negated.damage, 0);
});

test("conditional defenses pause the preview and cancellation leaves state unchanged", () => {
  const s = scene();
  for (const [key, value] of [
    ["hp", 10],
    ["maxHp", 10],
    ["temp", 3],
    ["concentration", true],
    [
      "defenses",
      [
        {
          kind: "resistance",
          types: ["piercing"],
          condition: "from nonmagical attacks",
        },
      ],
    ],
  ] as const)
    combat(s, [], dm, { op: "field", id: "pc", key, value });
  const request = randomUUID();
  const prepare = (id: string) =>
    combat(s, [], dm, {
      op: "prepareDamage",
      request: id,
      label: "Piercing hit",
      critical: false,
      rolls: [{ formula: "7", type: "piercing" }],
      targets: [{ id: "pc", check: "no check", conditions: [] }],
    });
  prepare(request);
  let target = tracker(s, [], s.tokens, dm).resolutions![0].targets[0];
  assert.equal(target.damage, null);
  assert.ok(target.unresolved.includes("0"));
  assert.throws(() =>
    combat(s, [], dm, { op: "damageApply", resolution: request }),
  );
  combat(s, [], dm, {
    op: "damageDefense",
    resolution: request,
    target: "pc",
    defense: "0",
    applies: false,
  });
  assert.equal(
    tracker(s, [], s.tokens, dm).resolutions![0].targets[0].damage,
    7,
  );
  combat(s, [], dm, {
    op: "damageDefense",
    resolution: request,
    target: "pc",
    defense: "0",
    applies: true,
  });
  target = tracker(s, [], s.tokens, dm).resolutions![0].targets[0];
  assert.equal(target.damage, 3);
  combat(s, [], dm, { op: "damageApply", resolution: request });
  assert.equal(s.battle!.units.pc.manual.hp, 10);
  assert.equal(s.battle!.units.pc.manual.temp, 0);
  assert.match(
    s.battle!.reviews![0].message,
    /Damage taken while concentrating/,
  );

  const cancelled = randomUUID();
  prepare(cancelled);
  combat(s, [], dm, { op: "damageCancel", resolution: cancelled });
  assert.equal(s.battle!.units.pc.manual.hp, 10);
  assert.equal(s.battle!.units.pc.manual.temp, 0);
  assert.equal(
    tracker(s, [], s.tokens, dm).resolutions!.find((r) => r.key === cancelled)
      ?.status,
    "cancelled",
  );
  assert.throws(() =>
    combat(s, [], dm, { op: "damageApply", resolution: cancelled }),
  );
});

test("explicit multiline damage stays with its attack, stopping at blanks, saves or new rolls", () => {
  const rows = actionRows(
    "Blade [1d20+5] reach 5 ft\r\n Hit: [1d6+3]\nDamage: [1d4]\nBow [1d20+5]\n{@h}7 [1d8+3]\n\nDamage: [3d6]\nSave [1d20+2]\nHit: [1d20+7]\nDamage immunity [2d6]",
  );
  assert.equal(rows.length, 7);
  assert.deepEqual(followUps("1d20+5", formulas(rows[0])), ["1d6+3", "1d4"]);
  assert.deepEqual(followUps("1d20+5", formulas(rows[1])), ["1d8+3"]);
  assert.equal(rows[2], "");
  assert.equal(rows[4], "Save [1d20+2]");
  assert.equal(rows[5], "Hit: [1d20+7]");
});

test("spell charges, source items and ritual options are readable notes only", () => {
  const text = creature({
    name: "Warden",
    source: "Sample",
    spellcasting: [
      {
        ritual: ["{@spell Knock}"],
        chargesItem: "Silver Staff|sample",
        charges: { "1e": ["{@spell Light}"], "2e": ["{@spell Fly}"] },
      },
    ],
  }).base.notes!;
  for (const label of [
    "Ritual · Knock",
    "Charges · Silver Staff",
    "1 charge each · Light",
    "2 charges each · Fly",
  ])
    assert.ok(text.includes(label), label);
});

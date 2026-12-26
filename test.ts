import { test } from "node:test";
import assert from "node:assert/strict";
import { calibrate, feet, snap, visible, terrain, type Scene } from "./shared";
const p = (x: number, y: number) => ({ x, y });
test("grids retain border offsets across multiple squares", () => {
  assert.deepEqual(calibrate(p(85, 132), p(385, 132), 5), {
    x: 25,
    y: 12,
    size: 60,
  });
  assert.deepEqual(calibrate(p(85, 132), p(85, 432), 5), {
    x: 25,
    y: 12,
    size: 60,
  });
});
test("movement uses diagonal squares and half-size snaps", () => {
  assert.equal(feet(p(0, 0), p(6, 5)), 30);
  assert.deepEqual(snap(p(1.7, 3.8)), p(2, 4));
  assert.deepEqual(snap(p(1.7, 3.8), 0.5), p(1.5, 4));
});
const s = {
  w: 300,
  h: 300,
  grid: { x: 0, y: 0, size: 30 },
  cells: ["1,1"],
  dark: true,
} as Scene;
test("fully covered, partially covered and visible footprints", () => {
  assert.ok(visible(s, { ...p(1, 1), size: 1 }));
  assert.ok(!visible(s, { ...p(1, 1), size: 2 }));
  assert.ok(!visible({ ...s, dark: false }, { ...p(0, 0), size: 2 }));
  assert.ok(visible({ ...s, dark: false }, { ...p(3, 3), size: 2 }));
});
test("brush, polygon and rectangle select bounded cells", () => {
  assert.deepEqual(terrain(s, [p(1, 1), p(3, 1)], "Brush", 1), [
    "1,1",
    "2,1",
    "3,1",
  ]);
  assert.equal(terrain(s, [p(-2, -2), p(2, 2)], "Rectangle", 1).length, 4);
  assert.equal(
    terrain(s, [p(0, 0), p(3, 0), p(3, 3), p(0, 3)], "Polygon", 1).length,
    9,
  );
});
import { backup } from "./backups";
import Database from "better-sqlite3";
import { Compendium, indexBook, validBookPath } from "./compendium";

test("host compendium indexes imported sources and replaces a file atomically", () => {
  const db = new Database(":memory:");
  try {
    const library = new Compendium(db);
    assert.equal(validBookPath("../etc.json"), false);
    assert.equal(validBookPath("book/book-test.json"), true);
    const data = {
      data: [
        {
          name: "First chapter",
          entries: [{ name: "Trap machinery", entries: ["Fixture"] }],
        },
      ],
    };
    const index = indexBook("book/book-test.json", data);
    assert.equal(index.length, 2);
    library.save("book/book-test.json", data);
    assert.equal(library.search("trap TEST")[0].name, "Trap machinery");
    assert.deepEqual(JSON.parse(library.book("book/book-test.json")!), data);
    library.save("book/book-test.json", { data: [{ name: "New chapter" }] });
    assert.equal(library.search("trap").length, 0);
    assert.equal(library.search("New chapter").length, 1);
    assert.equal(library.list().length, 1);
    library.save("changelog.json", [{ version: "1" }]);
    assert.deepEqual(JSON.parse(library.book("changelog.json")!), [
      { version: "1" },
    ]);
  } finally {
    db.close();
  }
});
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { renameRetryDelay } from "./file-move.ts";
test("Windows backup and transfer moves retry transient locks within a bounded interval", () => {
  assert.deepEqual(
    Array.from({ length: 6 }, (_, attempt) =>
      renameRetryDelay({ code: "EPERM" }, attempt, "win32"),
    ),
    [50, 100, 200, 400, 800, undefined],
  );
  assert.equal(renameRetryDelay({ code: "ENOENT" }, 0, "win32"), undefined);
  assert.equal(renameRetryDelay({ code: "EPERM" }, 0, "linux"), undefined);
});
test("daily snapshot restores artwork and excludes login sessions", async () => {
  const dir = "data/backup-" + randomUUID();
  await mkdir(dir, { recursive: true });
  const db = new Database(dir + "/table.db");
  db.exec(
    "create table rooms(body text);create table sessions(id text);insert into sessions values ('private')",
  );
  db.prepare("insert into rooms values (?)").run(
    JSON.stringify({ assets: [{ id: "map" }] }),
  );
  await writeFile(dir + "/map", "original");
  await backup(db, dir, dir + "/archive");
  await backup(db, dir, dir + "/archive");
  db.close();
  const path = dir + "/archive/" + new Date().toISOString().slice(0, 10);
  const restored = new Database(path + "/table.db", { readonly: true });
  assert.equal(restored.prepare("select * from sessions").all().length, 0);
  assert.equal(restored.prepare("select * from rooms").all().length, 1);
  assert.equal(await readFile(path + "/map", "utf8"), "original");
  restored.close();
});
import { campaigns } from "./transfer";
test("campaign transfer rotates invites, skips sessions and protects existing games", async () => {
  const root = "data/transfer-" + randomUUID(),
    dir = root + "/host",
    dest = root + "/Transferred",
    id = randomUUID(),
    orphan = randomUUID();
  await mkdir(dir, { recursive: true });
  const db = new Database(dir + "/table.db");
  db.exec(
    "create table rooms(body text);create table sessions(id text);insert into sessions values ('private')",
  );
  db.prepare("insert into rooms values (?)").run(
    JSON.stringify({ id: "room", invite: "old", assets: [{ id }] }),
  );
  const sourceLibrary = new Compendium(db);
  sourceLibrary.save("fixture.json", {
    object: [{ name: "Private source gate", source: "TEST", hp: 30 }],
  });
  db.close();
  const art = await sampleArt();
  await writeFile(dir + "/" + id, art);
  await writeFile(dir + "/" + orphan, "unused");
  campaigns(dir, dest);
  assert.throws(() => campaigns(dir, dest));
  const snapshot = new Database(dest + "/table.db", { readonly: true });
  assert.equal(snapshot.prepare("select * from sessions").all().length, 0);
  assert.notEqual(
    snapshot
      .prepare("select json_extract(body,'$.invite') from rooms")
      .pluck()
      .get(),
    "old",
  );
  assert.equal(
    snapshot
      .prepare("SELECT name FROM compendium_index WHERE path=?")
      .pluck()
      .get("fixture.json"),
    "Private source gate",
  );
  assert.match(
    String(
      snapshot
        .prepare("SELECT body FROM compendium_books WHERE path=?")
        .pluck()
        .get("fixture.json"),
    ),
    /Private source gate/,
  );
  snapshot.close();
  assert.deepEqual(await readFile(dest + "/" + id), art);
  await assert.rejects(readFile(dest + "/" + orphan));
  campaigns(dir, root, "archive");
  await assert.rejects(readFile(dir + "/" + orphan));
  assert.deepEqual(await readFile(dir + "/" + id), art);
});
import { explored } from "./explored";
import { archiveScene } from "./scene-export";
import { execFileSync } from "node:child_process";
test("outlines only previously seen cells, never unrevealed cells", () => {
  const seen = new Set<string>();
  const scene = { ...s, dark: true, cells: ["2,3", "2,4"] };
  assert.equal(explored(scene, seen), "");
  const path = explored({ ...scene, cells: ["2,4"] }, seen);
  assert.equal(path, "M2 3h1M2 4h1M2 3v1M3 3v1");
  assert.equal(explored({ ...scene, cells: [], dark: false }, seen), "");
});
test("standalone scene opens as a single fresh room with only its artwork", async () => {
  const root = "data/archive-" + randomUUID(),
    id = randomUUID(),
    other = randomUUID(),
    playerMap = randomUUID(),
    form = randomUUID();
  await mkdir(root, { recursive: true });
  const art = await sampleArt();
  await writeFile(root + "/" + id, art);
  const real = randomUUID(),
    decoy = randomUUID();
  for (const key of [real, decoy, playerMap, form])
    await writeFile(root + "/" + key, art);
  const scene = {
    ...s,
    name: "Gate",
    id: "gate",
    map: id,
    playerMap,
    tokens: [
      {
        id: "guard",
        name: "Guard",
        asset: real,
        publicAsset: decoy,
        alias: "Visitor",
        owner: "dm",
        size: 1,
        x: 0,
        y: 0,
        locked: false,
        angle: 0,
      },
    ],
    battle: {
      units: {
        guard: { manual: {}, appearance: { asset: form, name: "Wolf" } },
      },
      round: 0,
      active: "",
      log: [],
    },
    ink: [],
  } as Scene;
  const assets = [id, other, real, decoy, playerMap, form].map((id) => ({
    id,
    name: "Map",
    owner: "dm",
    map: id !== real && id !== decoy,
    w: 100,
    h: 100,
  }));
  const archive = archiveScene(root, scene, assets);
  const parts = [];
  for await (const part of archive) parts.push(part);
  execFileSync("tar", ["-xf", "-", "-C", root], {
    input: Buffer.concat(parts),
  });
  const db = new Database(root + "/Transferred/table.db", { readonly: true });
  const rows = db.prepare("select body from rooms").pluck().all() as string[];
  assert.equal(rows.length, 1);
  const room = JSON.parse(rows[0]);
  assert.equal(room.active, "gate");
  assert.equal(room.assets.length, 5);
  assert.equal(room.scenes[0].tokens[0].publicAsset, decoy);
  for (const key of [real, decoy])
    assert.deepEqual(await readFile(root + "/Transferred/" + key), art);
  assert.equal(room.scenes[0].map, id);
  assert.equal(room.scenes[0].playerMap, playerMap);
  assert.equal(room.scenes[0].battle.units.guard.appearance.asset, form);
  assert.deepEqual(await readFile(root + "/Transferred/" + id), art);
  for (const key of [playerMap, form])
    assert.deepEqual(await readFile(root + "/Transferred/" + key), art);
  campaigns(root + "/Transferred", ".", "check");
  assert.ok(!room.characters);
  db.close();
});
import sharp from "sharp";
async function sampleArt() {
  return sharp({
    create: { width: 10, height: 10, channels: 3, background: "#abc" },
  })
    .webp()
    .toBuffer();
}
test("a fresh install skips interrupted or damaged backups and leaves both sources untouched", async () => {
  const root = "data/recovery-" + randomUUID(),
    dest = root + "/Transferred",
    id = randomUUID(),
    art = await sampleArt();
  for (const day of ["2026-01-01", "2026-01-02", "2026-01-03", ".pending"]) {
    const dir = root + "/" + day;
    await mkdir(dir, { recursive: true });
    const db = new Database(dir + "/table.db");
    db.exec("create table rooms(body text)");
    db.prepare("insert into rooms values (?)").run(
      JSON.stringify({ id: "room", name: day, assets: [{ id }] }),
    );
    db.close();
    if (day !== "2026-01-03")
      await writeFile(
        dir + "/" + id,
        day === "2026-01-02" ? art.subarray(0, 15) : art,
      );
  }
  assert.throws(() => campaigns(root + "/2026-01-03", dest), /Missing artwork/);
  assert.throws(
    () => campaigns(root + "/2026-01-02", dest),
    /Incomplete artwork/,
  );
  campaigns(root, dest, "recover");
  campaigns(dest, ".", "check");
  assert.throws(() => campaigns(root, dest, "recover"), /existing/);
  assert.deepEqual(await readFile(dest + "/" + id), art);
  assert.equal((await readFile(root + "/2026-01-02/" + id)).length, 15);
  const db = new Database(dest + "/table.db", { readonly: true });
  assert.equal(
    db.prepare("select json_extract(body,'$.name') from rooms").pluck().get(),
    "2026-01-01",
  );
  db.close();
});
import {
  encounterConflicts,
  nearbySpace,
  overlaps,
  formation,
  fitOffset,
  onMap,
} from "./shared";
test("encounters respect calibrated edges, fractional pieces and whole formations", () => {
  const scene = {
    w: 300,
    h: 400,
    grid: { size: 50, x: 10, y: -10, color: "#fff", opacity: 0.5 },
  };
  assert.ok(!onMap(scene, { x: 4, y: 2, size: 2 }));
  assert.ok(!onMap(scene, { x: 0, y: 0, size: 1 }));
  assert.ok(onMap(scene, { x: 5, y: 7.5, size: 0.5 }));
  const group = formation(scene, { x: 5, y: 8 }, 30, 1)!;
  assert.equal(group.length, 30);
  assert.ok(group.every((p) => onMap(scene, p)));
  assert.equal(new Set(group.map((p) => p.x + "," + p.y)).size, 30);
  assert.equal(formation(scene, { x: 0, y: 0 }, 30, 2), undefined);
  const narrow = formation({ ...scene, w: 160 }, { x: 2, y: 7 }, 12, 1)!;
  assert.equal(narrow.length, 12);
  assert.ok(narrow.every((p) => onMap({ ...scene, w: 160 }, p)));
  assert.deepEqual(
    fitOffset(scene, [
      { x: -3, y: 0, size: 2 },
      { x: 0, y: 5, size: 2 },
    ]),
    { x: 3, y: 1 },
  );
  assert.equal(
    fitOffset(scene, [
      { x: 1, y: 0, size: 2 },
      { x: 5, y: 0, size: 2 },
    ]),
    undefined,
  );
});

test("encounter preview distinguishes shared edges, internal stacking and occupied map space", () => {
  const scene = {
    grid: { x: 0, y: 0, size: 50, color: "#ffffff", opacity: 1 },
    w: 300,
    h: 200,
  };
  const small = { x: 0, y: 0, size: 0.5 };
  const large = { x: 0, y: 0, size: 2 };
  assert.ok(!overlaps(small, { ...small, x: 0.5 }));
  assert.ok(overlaps(large, { ...small, x: 1.75, y: 1.5 }));
  const stacked = [small, { ...small, x: 0.25 }, { ...small, x: 1 }];
  const conflicts = encounterConflicts(stacked, [{ ...small, x: 1 }]);
  assert.deepEqual([...conflicts.internal].sort(), [0, 1]);
  assert.deepEqual([...conflicts.occupied], [2]);
  assert.equal(nearbySpace(scene, stacked, []), undefined);
  assert.deepEqual(nearbySpace(scene, [small], [small]), { x: 0.5, y: 0 });
  assert.deepEqual(nearbySpace(scene, [large, { ...large, x: 3 }], [large]), {
    x: 0,
    y: 2,
  });
  assert.equal(nearbySpace(scene, [large], [{ ...large, size: 6 }]), undefined);
  assert.equal(
    nearbySpace({ ...scene, w: 2000 }, [small], [{ ...large, size: 11 }]),
    undefined,
  );
});

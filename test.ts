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
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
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
  db.close();
  await writeFile(dir + "/" + id, "art");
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
  snapshot.close();
  assert.equal(await readFile(dest + "/" + id, "utf8"), "art");
  await assert.rejects(readFile(dest + "/" + orphan));
  campaigns(dir, root, "archive");
  await assert.rejects(readFile(dir + "/" + orphan));
  assert.equal(await readFile(dir + "/" + id, "utf8"), "art");
});

import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { createReadStream, statSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import type { Asset, Scene } from "./shared.ts";

// A minimal ustar stream. Names are fixed or generated UUIDs, never user labels.
// Stream the artwork so the host need not buffer every image at once.
function header(name: string, size: number) {
  const h = Buffer.alloc(512);
  h.write("Transferred/" + name);
  const oct = (v: number, n: number) => v.toString(8).padStart(n, "0");
  h.write("0000600", 100);
  h.write("0000000", 108);
  h.write("0000000", 116);
  h.write(oct(size, 11), 124);
  h.write(oct(Math.floor(Date.now() / 1000), 11), 136);
  h.fill(32, 148, 156);
  h.write("0", 156);
  h.write("ustar", 257);
  h.write("00", 263);
  h.write(
    oct(
      h.reduce((a, b) => a + b, 0),
      6,
    ) + "\0 ",
    148,
  );
  return h;
}
export function archiveScene(
  dir: string,
  source: Scene,
  library: Asset[],
  legacy = false,
) {
  const scene = structuredClone(source);
  const used = new Set(
    [
      scene.map,
      scene.playerMap,
      ...scene.tokens.flatMap((t) => [
        t.asset,
        t.publicAsset === "unknown" ? undefined : t.publicAsset,
      ]),
      ...(scene.stage?.map((i) => i.asset) || []),
      ...Object.values(scene.battle?.units || {}).flatMap((u) => [
        u.form?.asset,
        u.appearance?.asset,
        u.transformation?.appearance.asset,
        u.transformation?.form?.asset,
      ]),
    ].filter(Boolean),
  );
  const assets = library
    .filter((a) => used.has(a.id))
    .map((a) => ({ ...a, owner: "dm" }));
  if (assets.length !== used.size) throw Error("Missing scene artwork");
  const files = assets.map(({ id }) => {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw Error("Invalid artwork");
    const file = join(dir, id);
    return { id, file, size: statSync(file).size };
  });
  for (const t of scene.tokens) {
    t.owner = "dm";
    delete t.controller;
  }
  for (const i of [...scene.ink, ...(scene.effects || [])]) i.owner = "dm";
  if (scene.battle) scene.battle.log = [];
  const id = randomUUID(),
    db = new Database(":memory:");
  let data: Buffer;
  try {
    db.exec("CREATE TABLE rooms(id TEXT PRIMARY KEY, body TEXT NOT NULL)");
    db.prepare("INSERT INTO rooms VALUES(?,?)").run(
      id,
      JSON.stringify({
        id,
        legacy,
        name: scene.name,
        active: scene.id,
        invite: randomUUID(),
        scenes: [scene],
        assets,
      }),
    );
    data = db.serialize();
  } finally {
    db.close();
  }
  async function* bytes() {
    yield header("table.db", data.length);
    yield data;
    yield Buffer.alloc((512 - (data.length % 512)) % 512);
    for (const { id, file, size } of files) {
      yield header(id, size);
      yield* createReadStream(file);
      yield Buffer.alloc((512 - (size % 512)) % 512);
    }
    yield Buffer.alloc(1024);
  }
  return Readable.from(bytes(), { objectMode: false });
}

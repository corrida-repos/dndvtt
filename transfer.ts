import Database from "better-sqlite3";
import {
  copyFileSync,
  openSync,
  readSync,
  closeSync,
  mkdirSync,
  rmSync,
  readdirSync,
  lstatSync,
  existsSync,
} from "node:fs";
import { moveFileSync } from "./file-move.ts";
import { Compendium } from "./compendium.ts";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
const image = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function campaigns(dir: string, destination: string, mode = "export") {
  if (mode === "recover") {
    if (existsSync(destination))
      throw Error(
        "Keep the existing Transferred folder safe. Use a fresh release folder.",
      );
    for (const day of readdirSync(dir)
      .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x))
      .sort()
      .reverse()) {
      const path = join(dir, day);
      if (!lstatSync(path).isDirectory()) continue;
      try {
        campaigns(path, destination, "check");
      } catch (e) {
        console.warn("Skipping incomplete backup", day, (e as Error).message);
        continue;
      }
      campaigns(path, destination, "export");
      console.log(
        "Recovered backup from " + day + ". Verify your copy before playing.",
      );
      return;
    }
    throw Error("No complete daily backup found.");
  }
  const db = new Database(join(dir, "table.db"), { fileMustExist: true });
  try {
    db.exec("BEGIN IMMEDIATE");
    if (db.pragma("quick_check", { simple: true }) !== "ok")
      throw Error("Database integrity check failed");
    const rooms = (
      db.prepare("SELECT body FROM rooms").all() as { body: string }[]
    ).map((row) => JSON.parse(row.body));
    const ids = new Set<string>();
    for (const room of rooms)
      for (const a of room.assets) {
        if (ids.has(a.id)) continue;
        if (!image.test(a.id)) throw Error("Invalid artwork reference");
        const path = join(dir, a.id);
        if (!existsSync(path) || !lstatSync(path).isFile())
          throw Error("Missing artwork " + a.id + " in " + room.name);
        const file = openSync(path, "r");
        try {
          const header = Buffer.alloc(12);
          if (
            readSync(file, header) !== 12 ||
            header.toString("ascii", 0, 4) !== "RIFF" ||
            header.toString("ascii", 8, 12) !== "WEBP" ||
            header.readUInt32LE(4) + 8 !== lstatSync(path).size
          )
            throw Error("Incomplete artwork " + a.id + " in " + room.name);
        } finally {
          closeSync(file);
        }

        ids.add(a.id);
      }
    if (mode === "check") {
      console.log(
        rooms.length + " rooms and " + ids.size + " artwork headers verified",
      );
      return;
    }
    if (mode === "inspect" || mode === "archive") {
      const unused = readdirSync(dir).filter(
        (id) =>
          image.test(id) && !ids.has(id) && lstatSync(join(dir, id)).isFile(),
      );
      const bytes = unused.reduce(
        (n, id) => n + lstatSync(join(dir, id)).size,
        0,
      );
      console.log(
        rooms.length +
          " rooms, " +
          ids.size +
          " library files, " +
          unused.length +
          " unreferenced files (" +
          (bytes / 1048576).toFixed(2) +
          " MB)",
      );
      if (mode === "archive" && unused.length) {
        const dest = join(destination, "Unused-" + Date.now());
        mkdirSync(dest);
        for (const id of unused) moveFileSync(join(dir, id), join(dest, id));
        console.log("Archived in " + dest);
      }
      return;
    }
    if (mode !== "export" || existsSync(destination))
      throw Error(
        "Choose a fresh destination. Move any existing Transferred folder first.",
      );
    const temp = destination + "-" + randomUUID();
    mkdirSync(temp);
    try {
      const out = new Database(join(temp, "table.db"));
      try {
        out.exec(
          "CREATE TABLE rooms(id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE sessions(id TEXT PRIMARY KEY, body TEXT, expires INTEGER)",
        );
        const put = out.prepare("INSERT INTO rooms VALUES(?,?)");
        for (const room of rooms)
          put.run(room.id, JSON.stringify({ ...room, invite: randomUUID() }));
        if (
          db
            .prepare(
              "SELECT 1 FROM sqlite_master WHERE type='table' AND name='compendium_books'",
            )
            .get()
        ) {
          const library = new Compendium(db),
            target = new Compendium(out);
          out.transaction(() => {
            for (const { path } of library.list())
              target.save(path, JSON.parse(library.book(path)!));
          })();
        }
      } finally {
        out.close();
      }
      for (const id of ids) copyFileSync(join(dir, id), join(temp, id));
      moveFileSync(temp, destination);
      console.log(
        rooms.length +
          " rooms and " +
          ids.size +
          " artwork files copied to " +
          destination,
      );
    } catch (e) {
      rmSync(temp, { recursive: true, force: true });
      throw e;
    }
  } finally {
    db.close();
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  try {
    campaigns(process.argv[2], process.argv[3], process.argv[4]);
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  }

import Database from "better-sqlite3";
import {
  copyFileSync,
  mkdirSync,
  renameSync,
  rmSync,
  readdirSync,
  lstatSync,
  existsSync,
} from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
const image = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function campaigns(dir: string, destination: string, mode = "export") {
  const db = new Database(join(dir, "table.db"), { fileMustExist: true });
  try {
    db.exec("BEGIN IMMEDIATE");
    const rooms = (
      db.prepare("SELECT body FROM rooms").all() as { body: string }[]
    ).map((row) => JSON.parse(row.body));
    const ids = new Set<string>();
    for (const room of rooms)
      for (const a of room.assets) {
        if (!image.test(a.id) || !lstatSync(join(dir, a.id)).isFile())
          throw Error("Invalid or missing artwork");
        ids.add(a.id);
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
        for (const id of unused) renameSync(join(dir, id), join(dest, id));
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
      } finally {
        out.close();
      }
      for (const id of ids) copyFileSync(join(dir, id), join(temp, id));
      renameSync(temp, destination);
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
  campaigns(process.argv[2], process.argv[3], process.argv[4]);

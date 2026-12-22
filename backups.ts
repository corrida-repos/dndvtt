import { mkdir, readdir, copyFile, rm } from "node:fs/promises";
import { moveFile } from "./file-move.ts";
import Database from "better-sqlite3";
import { resolve } from "node:path";
export async function backup(
  db: Database.Database,
  dir: string,
  root = resolve("backups"),
) {
  const day = new Date().toISOString().slice(0, 10);
  await mkdir(root, { recursive: true });
  const dates = (await readdir(root))
    .filter((name) => /^\d{4}-\d{2}-\d{2}$/.test(name))
    .sort();
  if (dates.includes(day)) return;
  const temp = root + "/.pending";
  await mkdir(temp, { recursive: true });
  await db.backup(temp + "/table.db");
  const snapshot = new Database(temp + "/table.db");
  try {
    snapshot.exec("DELETE FROM sessions; VACUUM");
    const ids = new Set<string>();
    for (const row of snapshot.prepare("select body from rooms").all() as {
      body: string;
    }[])
      for (const a of JSON.parse(row.body).assets) ids.add(a.id);
    for (const id of ids) await copyFile(dir + "/" + id, temp + "/" + id);
  } finally {
    snapshot.close();
  }
  await moveFile(temp, root + "/" + day);
  for (const old of dates.slice(0, -6))
    await rm(root + "/" + old, { recursive: true });
}

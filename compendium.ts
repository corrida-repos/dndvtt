import type Database from "better-sqlite3";

export function validBookPath(path: unknown): path is string {
  return (
    typeof path === "string" &&
    path.length <= 240 &&
    path.endsWith(".json") &&
    path
      .split("/")
      .every((part) => /^[\w.-]+$/.test(part) && part !== "." && part !== "..")
  );
}

type IndexEntry = {
  name: string;
  source: string;
  kind: string;
  location: string;
};
export function indexBook(path: string, data: unknown): IndexEntry[] {
  if (!data || typeof data !== "object" || Array.isArray(data)) return [];
  const entries: IndexEntry[] = [];
  const chapterBook = /^(book|adventure)\//.test(path);
  const defaultSource = path
    .split("/")
    .at(-1)!
    .replace(/^(book|adventure)-|\.json$/g, "")
    .toUpperCase();
  function collect(
    value: unknown,
    segments: (string | number)[],
    kind: string,
    source: string,
    depth: number,
  ) {
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      entries.length >= 50000
    )
      return;
    const record = value as Record<string, unknown>;
    const named =
      typeof record.name === "string"
        ? record.name
        : typeof record.caption === "string"
          ? record.caption
          : undefined;
    source = typeof record.source === "string" ? record.source : source;
    if (named && named.trim() && named.length <= 500)
      entries.push({
        name: named,
        source: source.slice(0, 100),
        kind: kind.slice(0, 100),
        location: JSON.stringify(segments),
      });
    if (chapterBook && depth < 8)
      for (const [field, children] of Object.entries(record)) {
        if (field !== "entries" && field !== "items" && field !== "data")
          continue;
        if (Array.isArray(children))
          children.forEach((child, i) =>
            collect(child, [...segments, field, i], kind, source, depth + 1),
          );
      }
  }
  for (const [kind, records] of Object.entries(data)) {
    if (Array.isArray(records))
      records.forEach((record, i) =>
        collect(record, [kind, i], kind, defaultSource, 0),
      );
  }
  return entries;
}

export class Compendium {
  private db: Database.Database;
  constructor(db: Database.Database) {
    this.db = db;
    db.exec(`CREATE TABLE IF NOT EXISTS compendium_books (path TEXT PRIMARY KEY, body TEXT NOT NULL, bytes INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS compendium_index (path TEXT NOT NULL, location TEXT NOT NULL, name TEXT NOT NULL, source TEXT NOT NULL, kind TEXT NOT NULL, PRIMARY KEY(path,location));`);
  }
  list() {
    return this.db
      .prepare("SELECT path, bytes FROM compendium_books ORDER BY path")
      .all() as { path: string; bytes: number }[];
  }
  book(path: string) {
    return (
      this.db
        .prepare("SELECT body FROM compendium_books WHERE path=?")
        .get(path) as { body: string } | undefined
    )?.body;
  }
  save(path: string, data: unknown) {
    if (
      !validBookPath(path) ||
      !data ||
      typeof data !== "object"
    )
      throw Error("Choose a supported source JSON file.");
    const body = JSON.stringify(data),
      bytes = Buffer.byteLength(body);
    if (bytes > 12000000) throw Error("Source JSON exceeds 12 MB.");
    const current = this.db
      .prepare(
        "SELECT COALESCE(SUM(bytes),0) AS bytes FROM compendium_books WHERE path!=?",
      )
      .get(path) as { bytes: number };
    if (current.bytes + bytes > 512 * 1024 * 1024)
      throw Error("The source library exceeds 512 MB.");
    const index = indexBook(path, data);
    this.db.transaction(() => {
      this.db
        .prepare(
          "INSERT INTO compendium_books(path,body,bytes) VALUES(?,?,?) ON CONFLICT(path) DO UPDATE SET body=excluded.body,bytes=excluded.bytes",
        )
        .run(path, body, bytes);
      this.db.prepare("DELETE FROM compendium_index WHERE path=?").run(path);
      const insert = this.db.prepare(
        "INSERT INTO compendium_index(path,location,name,source,kind) VALUES(?,?,?,?,?)",
      );
      for (const row of index)
        insert.run(path, row.location, row.name, row.source, row.kind);
    })();
    return { path, bytes, entries: index.length };
  }
  search(query: string) {
    const terms = query
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 8);
    const conditions = terms.map(
      () => "instr(lower(name || ' ' || source || ' ' || kind), ?) > 0",
    );
    const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
    return this.db
      .prepare(
        "SELECT path,location,name,source,kind FROM compendium_index" +
          where +
          " ORDER BY name COLLATE NOCASE, source, path LIMIT 100",
      )
      .all(...terms) as (IndexEntry & { path: string })[];
  }
}

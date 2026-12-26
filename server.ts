import {
  admit,
  batch,
  matchToken,
  newFeed,
  playerRows,
  type Feed,
} from "./game-log.ts";
import { archiveScene } from "./scene-export.ts";
import { renderTile, enclosed } from "./scenery.ts";
import {
  reviewHealth,
  recordMove,
  illuminated,
  template,
  fresh,
  combat,
  tracker,
  reconcile,
  available,
} from "./combat.ts";
import { testPlayers, probeBoard } from "./probe.ts";
import { HomeHost } from "./host.ts";
import { createReadStream } from "node:fs";
import { backup } from "./backups.ts";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import files from "@fastify/static";
import multipart from "@fastify/multipart";
import rate from "@fastify/rate-limit";
import { Server, Socket } from "socket.io";
import { randomUUID as uid } from "node:crypto";
import {
  mkdirSync,
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
  readdirSync,
  statSync,
} from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";
import argon from "argon2";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { Compendium, validBookPath } from "./compendium.ts";
import {
  formation,
  nameNewTokens,
  onMap,
  playerToken,
  unknownPortrait,
  druidLevel,
  abilities,
  type Character,
  visible,
  type Scene,
  rangeKeys,
  type Asset,
  type Token,
} from "./shared.ts";
const env = process.env,
  dir = resolve(env.DATA_DIR || "data");
mkdirSync(dir, { recursive: true });
const raw = new Database(dir + "/table.db");
raw.pragma("journal_mode = WAL");
raw.exec(
  "CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, body TEXT, expires INTEGER)",
);
const db = drizzle(raw);
const compendium = new Compendium(raw);
type Room = {
  feed?: Feed;
  permissions?: import("./shared.ts").Permissions;
  collection?: import("./combat.ts").Template[];
  legacy?: boolean;
  campaign?: string;
  characters?: Character[];
  id: string;
  name: string;
  active: string;
  invite: string;
  scenes: Scene[];
  assets: Asset[];
};
type User = {
  id: string;
  name: string;
  room: string;
  invite: string;
  dm: boolean;
};
const table = sqliteTable("rooms", {
  id: text().primaryKey(),
  body: text({ mode: "json" }).$type<Room>().notNull(),
});
const rooms = new Map(
  db
    .select()
    .from(table)
    .all()
    .map((row) => [row.id, row.body]),
);
function save(body: Room) {
  if (body.id === probeId) return;
  db.insert(table)
    .values({ id: body.id, body })
    .onConflictDoUpdate({ target: table.id, set: { body } })
    .run();
  rooms.set(body.id, body);
}
const home = env.WAYSTONE_HOME === "1" ? new HomeHost() : null;
const password = env.DM_PASSWORD || (home ? uid() : undefined);
if (!password || password.length < 12)
  throw Error("Set DM_PASSWORD to at least 12 characters");
const hash = await argon.hash(password);
const app = Fastify({
  logger: true,
  logController: new Fastify.LogController({ disableRequestLogging: true }),
  trustProxy: env.PUBLIC_URL ? true : false,
});
await app.register(cookie);
await app.register(multipart, {
  limits: { files: 1, fileSize: 25 * 1024 * 1024 },
});
await app.register(rate, { max: 1200, timeWindow: 60000 });
function session(sid = ""): User | undefined {
  const row = raw
    .prepare("SELECT body FROM sessions WHERE id=? AND expires>?")
    .get(sid, Date.now()) as any;
  if (!row) return;
  const u: User = JSON.parse(row.body);
  const campaign = rooms.get(u.room);
  if (
    !u.dm &&
    campaign?.campaign &&
    !campaign.characters?.some((c) => pcId(campaign, c.id) === u.id)
  )
    return;
  if (u.dm || rooms.get(u.room)?.invite === u.invite) return u;
}
function issue(reply: any, u: User) {
  const key = uid(),
    ttl = 86400 * 7;
  raw.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
  raw
    .prepare("INSERT INTO sessions VALUES(?,?,?)")
    .run(key, JSON.stringify(u), Date.now() + ttl * 1000);
  reply.setCookie("sid", key, {
    httpOnly: true,
    sameSite: "lax",
    secure: home ? !u.dm : !!env.PUBLIC_URL,
    path: "/",
    maxAge: ttl,
  });
  return { name: u.name, dm: u.dm, room: u.room };
}
function check(ok: unknown, message = "Access denied"): asserts ok {
  if (!ok) throw Object.assign(Error(message), { statusCode: 403 });
}
const label = z.string().trim().min(1).max(64),
  color = z.string().regex(/^#[0-9a-f]{6}$/i),
  num = z.number().min(-10000).max(10000),
  point = z.object({ x: num, y: num });
app.setErrorHandler((e: any, _, reply) => {
  const code = e instanceof z.ZodError ? 400 : e.statusCode || 500;
  if (code >= 500) app.log.error(e);
  reply.code(code).send({
    error:
      code === 403
        ? e.message
        : code === 413
          ? "Image exceeds 25 MB"
          : "Request failed. Check your input.",
  });
});
function origin(headers: any) {
  return (
    !headers.origin ||
    (!env.PUBLIC_URL &&
      !!env.CODEX_PREVIEW_HOST &&
      headers.origin === "https://" + env.CODEX_PREVIEW_HOST) ||
    headers.origin ===
      (env.PUBLIC_URL ||
        (headers.origin.startsWith("https://") ? "https://" : "http://") +
          headers.host)
  );
}
app.addHook("onRequest", async (req, reply) => {
  if (req.url === "/api/bridge" && req.method === "POST") {
    check(
      !home?.player(req.raw) &&
        ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
          req.raw.socket.remoteAddress || "",
        ),
    );
    check(
      !req.headers.origin ||
        /^chrome-extension:\/\/[a-p]{32}$/.test(req.headers.origin),
    );
    return;
  }
  if (home) {
    check(home.allowed(req.raw));
    if (home.player(req.raw)) {
      check(!session(req.cookies.sid)?.dm);
      if (req.url === "/")
        return reply
          .type("text/plain")
          .send("Open the full room invitation from your DM.");
    }
  } else check(origin(req.headers));
  reply
    .header("X-Content-Type-Options", "nosniff")
    .header("Referrer-Policy", "no-referrer")
    .header("Cache-Control", "private, no-store");
});
app.get("/health", () => ({ ok: true }));
app.get("/api/me", (req) => {
  const u = session(req.cookies.sid);
  return u ? { name: u.name, dm: u.dm, room: u.room } : null;
});
app.get("/api/compendium", (req) => {
  check(session(req.cookies.sid)?.dm);
  return compendium.list();
});
app.get("/api/compendium/book", (req, reply) => {
  check(session(req.cookies.sid)?.dm);
  const path = (req.query as any).path;
  check(validBookPath(path));
  const body = compendium.book(path);
  if (!body) return reply.code(404).send({ error: "Source not cached" });
  return reply.type("application/json").send(body);
});
app.get("/api/compendium/search", (req) => {
  check(session(req.cookies.sid)?.dm);
  return compendium.search(
    z
      .string()
      .max(200)
      .parse((req.query as any).q ?? ""),
  );
});
app.post("/api/compendium/book", { bodyLimit: 16000000 }, (req) => {
  check(session(req.cookies.sid)?.dm);
  const { path, data } = z
    .object({ path: z.string(), data: z.unknown() })
    .parse(req.body);
  check(validBookPath(path));
  return compendium.save(path, data);
});
const restricted = { config: { rateLimit: { max: 10, timeWindow: 60000 } } };
const dmUser: User = {
  dm: true,
  id: "dm",
  name: "Dungeon Master",
  room: "",
  invite: "",
};
if (home)
  app.get("/host/:token", async (req, reply) => {
    check(
      !home.player(req.raw) && home.redeem((req.params as any).token),
      "This private link expired. Press Enter in the Waystone window.",
    );
    issue(reply, dmUser);
    return reply.redirect("/");
  });
app.get("/api/hosting", (req) => {
  check(session(req.cookies.sid)?.dm);
  return { home: !!home, origin: home?.inviteOrigin || "" };
});
let probing = false;
let probeId = "";
app.post("/api/check", async (req) => {
  check(
    session(req.cookies.sid)?.dm && home?.inviteOrigin,
    "Wait for the tunnel to come online.",
  );
  check(!probing, "A test is already running.");
  probing = true;
  const id = uid(),
    invite = uid(),
    board = probeBoard();
  probeId = id;
  rooms.set(id, {
    id,
    name: "Connection check",
    invite,
    active: board.id,
    assets: [],
    scenes: [board],
  });
  try {
    return await testPlayers(home.inviteOrigin, invite, id, board);
  } catch (error) {
    const cause = (error as Error & { cause?: NodeJS.ErrnoException })?.cause;
    req.log.warn({ err: error }, "Public player connection test failed");
    check(
      false,
      ["ENOTFOUND", "EAI_AGAIN"].includes(cause?.code ?? "")
        ? "The public tunnel address has not resolved yet. Wait a minute and test again."
        : "Could not verify the guest connection, move, visibility or reconnect. Check the launcher and try again in a minute.",
    );
  } finally {
    rooms.delete(id);
    probeId = "";
    for (const client of members(id)) client.disconnect();
    raw
      .prepare("DELETE FROM sessions WHERE json_extract(body,'$.room')=?")
      .run(id);
    probing = false;
  }
});
app.post("/api/login", restricted, async (req, reply) => {
  check(!home?.player(req.raw), "Use your DM's room invitation");
  check(
    !home || env.DM_PASSWORD,
    "Press Enter in the Waystone window to sign in",
  );
  check(
    await argon.verify(
      hash,
      z
        .string()
        .max(512)
        .parse((req.body as any).password),
    ),
    "Incorrect password",
  );
  return issue(reply, dmUser);
});
const links = new WeakMap<Room, string>();
const monitoring = new WeakMap<
  Room,
  { last: number; open: boolean; recognized: number; readerVersion?: string }
>();
const pendingSync = new WeakSet<Character>();
const offline = new WeakSet<Room>();
const refreshed = new WeakMap<Room, number>();
const claiming = new Map<string, number>();
function claimed(r: Room, id: string) {
  const key = pcId(r, id);
  return (
    members(r.id).some((m) => m.data.user.id === key) ||
    (claiming.get(key) || 0) > Date.now()
  );
}
function resetGuests(r: Room) {
  raw
    .prepare("DELETE FROM sessions WHERE json_extract(body,'$.room')=?")
    .run(r.id);
  for (const client of members(r.id))
    if (!client.data.user.dm) client.disconnect();
}

const pcId = (r: Room, id: string) => "pc:" + r.id + ":" + id;
const sheetId = z.string().regex(/^[1-9]\d{0,14}$/);
const stat = z.number().int().min(-100).max(100000).optional();
const sheet = z.object({
  id: sheetId,
  name: label,
  sections: z
    .partialRecord(
      z.enum([
        "Skills",
        "Saves",
        "Attacks",
        "Bonus actions",
        "Reactions",
        "Spells",
        "Slots",
        "Inventory",
        "Features",
        "Resources",
        "Defenses",
        "Senses",
        "Forms",
      ]),
      z.array(z.string().max(320)).max(100),
    )
    .optional(),
  classes: z.string().max(120).optional(),
  level: stat,
  hp: stat,
  maxHp: stat,
  ac: stat,
  initiativeMode: z.enum(["normal", "advantage", "disadvantage"]).optional(),
  initiative: stat,
  speed: stat,
  passive: stat,
  scores: z.partialRecord(z.enum(abilities), stat).default({}),
  portrait: z.string().max(700000).optional(),
});
function invited(invite: unknown) {
  const r = [...rooms.values()].find((r) => r.invite === invite);
  check(r, "Invitation expired or invalid");
  return r;
}
app.get("/api/roster/:invite", (req) => {
  const r = invited((req.params as any).invite);
  return {
    campaign: !!r.campaign,
    ready: !!refreshed.get(r),
    characters: (r.characters || []).map(({ id, name, asset }) => ({
      id,
      name,
      asset,
      taken: claimed(r, id),
    })),
  };
});
app.get("/api/portrait/:invite/:character", async (req, reply) => {
  const p = req.params as any;
  const c = invited(p.invite).characters?.find((c) => c.id === p.character);
  check(c?.asset);
  return reply.type("image/webp").send(appReplyImage(c.asset));
});
app.post("/api/characters/:id", async (req) => {
  const { r, u } = access(req);
  const { action, campaign } = req.body as any;
  if (action === "refresh") {
    const c = r.characters?.find((x) => x.id === (req.body as any).character);
    check(c && (u.dm || pcId(r, c.id) === u.id));
    check(links.has(r), "DM must reconnect the campaign first");
    pendingSync.add(c);
    return {};
  }
  check(u.dm);
  if (action === "snapshot") {
    check(r.campaign && r.characters?.length);
    links.delete(r);
    offline.add(r);
    refreshed.set(r, Date.now());
    broadcast(r.id);
    return {};
  }
  offline.delete(r);
  if (action === "pair") {
    const next = sheetId.parse(campaign);
    check(
      !r.campaign || r.campaign === next,
      "Disconnect the old campaign first.",
    );
    if (!r.campaign) resetGuests(r);
    r.campaign = next;
    const code = uid();
    monitoring.delete(r);
    if (r.feed?.enabledAt) {
      r.feed.enabledAt = Date.now();
      r.feed.autoAt = 0;
    }
    links.set(r, code);
    refreshed.delete(r);
    for (const c of r.characters || []) pendingSync.add(c);
    save(r);
    broadcast(r.id);
    return { code };
  }
  check(action === "stop");
  resetGuests(r);
  links.delete(r);
  refreshed.delete(r);
  delete r.feed;
  monitoring.delete(r);
  delete r.campaign;
  delete r.characters;
  save(r);
  broadcast(r.id);
  return {};
});
app.post("/api/bridge", async (req) => {
  const { code, character, campaign, roster } = req.body as any;
  const r = [...rooms.values()].find((x) => code && links.get(x) === code);
  check(r && r.campaign === campaign, "Reconnect the campaign in Waystone.");
  if ((req.body as any).log) {
    const log = (req.body as any).log;
    const f = r.feed;
    if (!f?.enabledAt || !refreshed.has(r)) return { enabled: 0 };
    if (log.epoch !== f.enabledAt) return { enabled: f.enabledAt };
    const rows = batch.parse(log.rows);
    const now = Date.now(),
      prev = monitoring.get(r);
    const open = log.open === true;
    const changed = admit(
      r,
      current(r),
      f,
      rows,
      now,
      !prev?.open || !open || now - prev.last > 90000,
    );
    const readerVersion =
      typeof log.readerVersion === "string" &&
      /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(log.readerVersion)
        ? log.readerVersion
        : undefined;
    monitoring.set(r, {
      last: now,
      open,
      recognized: rows.length,
      readerVersion,
    });
    if (changed) save(r);
    broadcast(r.id);
    return { enabled: f.enabledAt };
  }
  if ((req.body as any).poll) {
    const c = r.characters?.find((x) => x.id === (req.body as any).poll);
    return { refresh: !!c && pendingSync.has(c) };
  }
  if (roster) {
    const records = z
      .array(z.object({ id: sheetId, name: label }))
      .max(100)
      .parse(roster);
    check(new Set(records.map((c) => c.id)).size === records.length);
    const rosterNameChanged = (record: { id: string; name: string }) => {
      const previous = r.characters?.find((c) => c.id === record.id);
      return (
        !!previous &&
        !previous.updated &&
        record.name !== previous.name &&
        record.name !== "Character " + record.id
      );
    };
    const changed =
      !refreshed.get(r) ||
      records.some(rosterNameChanged) ||
      JSON.stringify(records.map((c) => c.id)) !==
        JSON.stringify(r.characters?.map((c) => c.id));
    refreshed.set(r, Date.now());
    if (changed) {
      for (const old of r.characters || [])
        if (!records.some((c) => c.id === old.id)) {
          raw
            .prepare("DELETE FROM sessions WHERE json_extract(body,'$.id')=?")
            .run(pcId(r, old.id));
        }
      r.characters = records.map((c) => {
        const previous = r.characters?.find((x) => x.id === c.id);
        if (previous) {
          if (rosterNameChanged(c)) previous.name = c.name;
          return previous;
        }
        return {
          ...c,
          scores: {},
          asset: "",
          updated: 0,
        };
      });
      save(r);
      broadcast(r.id);
    }
    return {
      waiting:
        r.characters
          ?.filter((c) => !c.updated || pendingSync.has(c))
          .map((c) => c.id) ?? [],
    };
  }
  check(
    character && r.characters?.some((c) => c.id === character.id),
    "Character is outside this campaign",
  );
  const { portrait, ...stats } = sheet.parse(character);
  let art: Buffer | undefined;
  if (portrait) {
    const source = sharp(Buffer.from(portrait, "base64"), {
      limitInputPixels: 5000000,
    });
    check(
      ["png", "webp", "jpeg", "avif", "heif"].includes(
        (await source.metadata()).format,
      ),
    );
    art = await source.resize(384, 384, { fit: "cover" }).webp().toBuffer();
  }
  check(links.get(r) === code && rooms.has(r.id));
  const list = r.characters!;
  const previous = list.find((c) => c.id === stats.id);
  check(previous, "Character left the campaign");
  let asset = previous?.asset || "";
  if (
    art &&
    asset &&
    existsSync(dir + "/" + asset) &&
    readFileSync(dir + "/" + asset).equals(art)
  )
    art = undefined;
  if (art) {
    check(
      readdirSync(dir).reduce((n, f) => n + statSync(dir + "/" + f).size, 0) +
        art.length <
        Number(env.STORAGE_MB || 2048) * 1048576,
      "Storage full",
    );
    const old = asset;
    asset = uid();
    writeFileSync(dir + "/" + asset, art);
    r.assets = r.assets.filter((a) => a.id !== old);
    r.assets.push({
      id: asset,
      name: stats.name,
      w: 384,
      h: 384,
      map: false,
      owner: pcId(r, stats.id),
      folder: "D&D Beyond",
    });
    if (old)
      for (const s of r.scenes) {
        for (const tokens of [
          s.tokens,
          ...[...changes(s).undo, ...changes(s).redo].map((h) => h.tokens),
        ])
          for (const t of tokens) if (t.asset === old) t.asset = asset;
      }
  }
  const portraitAsset = r.assets.find((a) => a.id === asset);
  if (portraitAsset) portraitAsset.name = stats.name;
  const c = {
    ...previous,
    ...stats,
    sections: { ...previous.sections, ...stats.sections },
    captured: {
      ...previous.captured,
      ...Object.fromEntries(
        Object.keys(stats.sections || {}).map((k) => [k, Date.now()]),
      ),
    },
    scores: { ...previous?.scores, ...stats.scores },
    asset,
    updated: Date.now(),
  };
  c.favorites = c.favorites?.filter((row) =>
    Object.values(c.sections).some((rows) => rows?.includes(row)),
  );
  if (asset && previous.hp !== c.hp) {
    for (const scene of r.scenes) {
      for (const token of scene.tokens) {
        if (token.asset !== asset) continue;
        const unit = scene.battle?.units[token.id];
        if (
          unit?.manual.hp != null ||
          unit?.base?.hp != null ||
          (unit?.form?.base.hp != null && (r.legacy || !druidLevel(c.classes)))
        )
          continue;
        const concentration =
          unit?.manual.concentration ??
          unit?.form?.base.concentration ??
          unit?.base?.concentration;
        if (previous.hp != null && c.hp != null)
          reviewHealth(
            (scene.battle ??= fresh()),
            token.id,
            previous.hp,
            c.hp,
            !!concentration,
          );
      }
    }
  }
  Object.assign(previous, c);
  pendingSync.delete(previous);
  save(r);
  broadcast(r.id);
  return { portrait: !!asset };
});
app.post("/api/join", restricted, async (req, reply) => {
  const { invite, name } = req.body as any,
    r = [...rooms.values()].find((r) => r.invite === invite);
  check(r, "Invitation expired or invalid");
  const selected = (req.body as any).character;
  if (r.campaign) {
    check(refreshed.get(r), "The DM needs to open the campaign in Waystone.");
    check(selected, "Select your campaign character.");
    const c = r.characters?.find((c) => c.id === selected);
    check(c, "The DM hasn't synced this character yet.");
    const id = pcId(r, c.id);
    check(!claimed(r, c.id), "This character is already in play.");
    claiming.set(id, Date.now() + 15000);
    raw
      .prepare("DELETE FROM sessions WHERE json_extract(body,'$.id')=?")
      .run(id);
    return issue(reply, { dm: false, id, name: c.name, room: r.id, invite });
  }
  return issue(reply, {
    dm: false,
    id: uid(),
    name: label.parse(name),
    room: r.id,
    invite,
  });
});
app.post("/api/logout", async (req, reply) => {
  raw.prepare("DELETE FROM sessions WHERE id=?").run(req.cookies.sid || "");
  for (const s of io.sockets.sockets.values())
    if (s.data.sid === req.cookies.sid) s.disconnect();
  reply.clearCookie("sid", { path: "/" });
  return {};
});
app.get("/api/rooms", (req) => {
  check(session(req.cookies.sid)?.dm);
  return [...rooms.values()]
    .filter((r) => r.id !== probeId)
    .map(({ name, id, invite, scenes, active }) => ({
      active,
      name,
      id,
      invite,
      count: scenes.length,
    }));
});
function scene(map?: Asset, dark = false): Scene {
  return {
    id: uid(),
    name: map?.name || "Blank tabletop",
    map: map?.id || "",
    w: map?.w || 1800,
    h: map?.h || 1200,
    grid: {
      size: (map?.w || 1800) / 30,
      x: 0,
      y: 0,
      color: "#ffffff",
      opacity: 0.25,
    },
    tokens: [],
    ink: [],
    dark,
    cells: [],
    revision: uid(),
  };
}
app.post("/api/rooms", async (req) => {
  check(session(req.cookies.sid)?.dm);
  const { action, id, name } = req.body as any;
  let r = rooms.get(id);
  if (action === "create") {
    const first = scene();
    r = {
      name: label.parse(name),
      id: uid(),
      active: first.id,
      invite: uid(),
      scenes: [first],
      assets: [],
    };
  } else {
    check(r);
    if (action === "delete") {
      db.delete(table).where(eq(table.id, id)).run();
      rooms.delete(id);
      broadcast(id);
      return {};
    }
    if (action === "duplicate") {
      const source = r;
      r = {
        ...structuredClone(r),
        feed: undefined,
        id: uid(),
        invite: uid(),
        name: r.name + " copy",
      };
      for (const c of r.characters || []) {
        const owner = pcId(r, c.id);
        for (const a of r.assets) if (a.id === c.asset) a.owner = owner;
        for (const scene of r.scenes)
          for (const t of scene.tokens) {
            if (t.controller === pcId(source, c.id)) t.controller = owner;
            if (t.owner === pcId(source, c.id)) t.owner = owner;
          }
      }
    }
    if (action === "rename") r.name = label.parse(name);
    if (action === "rotate") r.invite = uid();
  }
  save(r);
  broadcast(r.id);
  return { id: r.id, invite: r.invite };
});
function access(req: any) {
  const u = session(req.cookies.sid),
    r = rooms.get(req.params.id);
  check(u && r && (u.dm || u.room === r.id));
  return { r, u };
}
const archiveLimit = 64 * 1024 * 1024;
app.get("/api/collection/:id", async (req, reply) => {
  const { r, u } = access(req);
  check(u.dm);
  const units = (r.collection ?? []).map((unit) => {
    const { asset, ...spec } = unit;
    check(
      asset &&
        r.assets.some((a) => a.id === asset && !a.map && a.owner === "dm"),
      "Missing collection artwork",
    );
    return { ...spec, webp: readFileSync(dir + "/" + asset, "base64") };
  });
  const body = JSON.stringify({ format: "waystone-collection-1", units });
  check(Buffer.byteLength(body) <= archiveLimit, "Collection exceeds 64 MB");
  return reply
    .type("application/json")
    .header("Cache-Control", "no-store")
    .header(
      "Content-Disposition",
      'attachment; filename="Waystone collection.json"',
    )
    .send(body);
});
app.post(
  "/api/collection/:id",
  {
    ...restricted,
    bodyLimit: archiveLimit,
    onRequest: async (req) => {
      check(access(req).u.dm);
    },
  },
  async (req) => {
    const { r, u } = access(req);
    check(u.dm);
    const { units } = z
      .object({
        format: z.literal("waystone-collection-1"),
        units: z
          .array(
            template
              .omit({ asset: true })
              .extend({ webp: z.string().max(2 * 1024 * 1024) }),
          )
          .min(1)
          .max(200),
      })
      .parse(req.body);
    const valid = () => {
      check(rooms.get(r.id) === r && session(req.cookies.sid)?.dm);
      check(
        (r.collection?.length ?? 0) + units.length <= 200,
        "Collection limit is 200 units",
      );
      const names = new Set(r.collection?.map((c) => c.name));
      for (const unit of units) {
        check(!names.has(unit.name), "Duplicate name · " + unit.name);
        names.add(unit.name);
      }
    };
    valid();
    const staged = [];
    for (const { webp, ...spec } of units) {
      const image = sharp(Buffer.from(webp, "base64"), {
        limitInputPixels: 512 * 512,
      });
      const meta = await image.metadata().catch(() => null);
      check(
        meta?.format === "webp" && meta.width <= 512 && meta.height <= 512,
        "Invalid token artwork",
      );
      const { data, info } = await image
        .webp({ lossless: true })
        .toBuffer({ resolveWithObject: true });
      const id = uid();
      staged.push({
        unit: { ...spec, asset: id },
        art: {
          id,
          w: info.width,
          h: info.height,
          map: false,
          owner: u.id,
          name: spec.name,
        },
        data,
      });
    }
    valid();
    check(
      readdirSync(dir).reduce((n, f) => n + statSync(dir + "/" + f).size, 0) +
        staged.reduce((n, x) => n + x.data.length, 0) <
        Number(env.STORAGE_MB || 2048) * 1048576,
      "Storage full",
    );
    const count = r.assets.length;
    const list = (r.collection ??= []);
    const before = list.length;
    try {
      for (const { unit, art, data } of staged) {
        writeFileSync(dir + "/" + art.id, data, { flag: "wx" });
        r.assets.push(art);
        list.push(unit);
      }
      save(r);
    } catch (e) {
      for (const a of r.assets.splice(count))
        rmSync(dir + "/" + a.id, { force: true });
      list.length = before;
      throw e;
    }
    broadcast(r.id);
    return { count: units.length };
  },
);
app.post("/api/upload/:id/:kind", restricted, async (req) => {
  const { u, r } = access(req),
    map = (req.params as any).kind === "map";
  check(u.dm || (!map && r.permissions?.upload !== false));
  const file = await req.file();
  check(file);
  const input = sharp(await file.toBuffer(), { limitInputPixels: 50000000 });
  const info = await input.metadata();
  check(
    ["jpeg", "webp", "png"].includes(info.format),
    "Choose PNG, JPEG or WebP",
  );
  const max = map ? 6400 : 512,
    id = uid();
  const { data, info: out } = await input
    .rotate()
    .resize(max, max, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 92 })
    .toBuffer({ resolveWithObject: true });
  check(rooms.has(r.id) && session(req.cookies.sid));
  check(
    readdirSync(dir).reduce((n, f) => n + statSync(dir + "/" + f).size, 0) +
      data.length <
      Number(env.STORAGE_MB || 2048) * 1048576,
    "Storage full",
  );
  writeFileSync(dir + "/" + id, data);
  const a = {
    id,
    name: file.filename.replace(/\.[^.]*$/, "").slice(0, 60) || "Upload",
    w: out.width,
    h: out.height,
    map,
    owner: u.id,
  };
  r.assets.push(a);
  save(r);
  broadcast(r.id);
  return a;
});
function current(r: Room, id?: string) {
  return (
    r.scenes.find((s) => s.id === id) ||
    r.scenes.find((s) => s.id === r.active)!
  );
}
// Only call with a token already visible to this viewer.
function canShape(r: Room, s: Scene, t: Token, id: string) {
  const unit = s.battle?.units[t.id];
  return (
    r.permissions?.stats !== false &&
    !t.alias &&
    !unit?.excluded &&
    !unit?.hidden &&
    (t.controller || t.owner) === id
  );
}
function sharedForms(r: Room, s: Scene, t: Token, id: string) {
  const ids = s.battle?.units[t.id]?.permittedForms;
  if (!ids?.length || !canShape(r, s, t, id)) return [];
  return (r.collection ?? [])
    .filter((f) => f.asset && ids.includes(f.asset))
    .map(({ asset, name, base, size, kind, fly, swim }) => {
      const {
        tools,
        journal,
        inventory,
        gold,
        notes,
        treasureThemes,
        ...stats
      } = base;
      return { asset, name, base: stats, size, kind, fly, swim };
    });
}
function displayToken(s: Scene, t: Token, dm: boolean) {
  const unit = s.battle?.units[t.id],
    form = unit?.transformation ? unit.transformation.form : unit?.form,
    appearance = unit?.transformation
      ? unit.transformation.appearance
      : unit?.appearance,
    active =
      appearance || form?.asset
        ? {
            ...t,
            asset: appearance?.asset || form!.asset!,
            name:
              t.name +
              " · " +
              [form?.name, appearance?.name].filter(Boolean).join(" · "),
          }
        : t;
  return dm ? active : playerToken(active);
}
app.get("/api/image/:id/:asset", async (req, reply) => {
  reply.type("image/webp");
  const { u, r } = access(req),
    a = (u.dm ? [...rooms.values()].flatMap((r) => r.assets) : r.assets).find(
      (a) => a.id === (req.params as any).asset,
    ),
    s = current(r);
  check(
    a &&
      (u.dm ||
        (!a.map &&
          (a.owner === u.id ||
            s.tokens.some(
              (t) =>
                (displayToken(s, t, false).asset === a.id ||
                  sharedForms(r, s, t, u.id).some((f) => f.asset === a.id)) &&
                available(illuminated(s, u.id), t),
            )))),
  );
  return appReplyImage(a.id);
});
function appReplyImage(id: string) {
  return createReadStream(dir + "/" + id);
}
app.get("/api/scene/:id/:scene/:kind", async (req, reply) => {
  const { u, r } = access(req);
  check(u.dm);
  const { scene, kind } = req.params as any;
  const s = r.scenes.find((s) => s.id === scene);
  check(s);
  if (kind === "export") {
    const archive = archiveScene(dir, s, r.assets, r.legacy);
    return reply
      .header(
        "Content-Disposition",
        'attachment; filename="Waystone-' + s.id + '.tar"',
      )
      .type("application/x-tar")
      .send(archive);
  }
  check(kind === "thumb");
  const scale = 200 / Math.max(s.w, s.h);
  const grid = {
    ...s.grid,
    x: s.grid.x * scale,
    y: s.grid.y * scale,
    size: s.grid.size * scale,
  };
  const img = await renderTile(
    { ...s, grid },
    dir,
    0,
    0,
    Math.max(1, Math.round(s.w * scale)),
    Math.max(1, Math.round(s.h * scale)),
    true,
    true,
  );
  return reply.type("image/webp").send(await img.webp().toBuffer());
});
app.get("/api/tile/:id/:scene/:rev/:x/:y", async (req, reply) => {
  const { u, r } = access(req),
    p = req.params as any,
    source = current(r, p.scene),
    viewer = (req.query as any).viewer,
    playerView =
      !u.dm ||
      !!viewer ||
      (req.query as any).player === "1" ||
      (req.query as any).version === "player",
    s = u.dm
      ? viewer
        ? illuminated(source, String(viewer))
        : (req.query as any).player === "1"
          ? illuminated(source, "")
          : source
      : illuminated(source, u.id);
  check(
    s.id === p.scene &&
      s.revision === p.rev &&
      (s.map || s.stage?.some((i) => i.asset)) &&
      (u.dm || s.id === r.active),
  );
  const left = Number(p.x) * 1024,
    top = Number(p.y) * 1024,
    width = Math.min(1024, s.w - left),
    height = Math.min(1024, s.h - top);
  check(
    [top, left].every((k) => Number.isSafeInteger(k) && k >= 0) &&
      width > 0 &&
      height > 0,
  );
  const img = await renderTile(
    s,
    dir,
    left,
    top,
    width,
    height,
    u.dm && !playerView,
    false,
    playerView ? source.playerMap || source.map : source.map,
  );
  reply.type("image/webp");
  if ((u.dm && !playerView) || (!s.dark && !s.cells.length))
    return img.webp({ quality: 92 }).toBuffer();
  const g = s.grid,
    cells = new Set(s.cells),
    buf = await img.raw().toBuffer();
  const xs = Array.from({ length: width }, (_, i) =>
    Math.floor((i + left - g.x) / g.size),
  );
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y + top - g.y) / g.size);
    let prev = NaN,
      hide = false;
    for (let x = 0; x < width; x++) {
      if (xs[x] !== prev) {
        prev = xs[x];
        hide = s.dark !== cells.has(prev + "," + row);
      }
      if (hide) buf.writeUInt32BE(0x10181fff, 4 * (y * width + x));
    }
  }
  return sharp(buf, { raw: { width, height, channels: 4 } })
    .webp({ quality: 92 })
    .toBuffer();
});
const io = new Server(app.server, {
  maxHttpBufferSize: 500000,
  allowRequest: (req, done) =>
    done(null, home ? home.allowed(req) : origin(req.headers)),
});
function members(id: string) {
  return [...io.sockets.sockets.values()].filter((s) => s.data.room === id);
}
function snapshot(s: Scene) {
  return structuredClone({
    tokens: s.tokens,
    ink: s.ink,
    dark: s.dark,
    cells: s.cells,
    grid: s.grid,
    travel: s.battle?.travel,
    stage: s.stage,
  });
}
type Pieces = ReturnType<typeof snapshot>;
const history = new WeakMap<Scene, { undo: Pieces[]; redo: Pieces[] }>();
function changes(s: Scene) {
  let stack = history.get(s);
  if (!stack) {
    stack = { undo: [], redo: [] };
    history.set(s, stack);
  }
  return stack;
}
function broadcast(id: string) {
  const r = rooms.get(id),
    all = members(id);
  const people = all
    .map((s) => s.data.user)
    .map(({ name, id }) => ({ name, id }));
  for (const sock of all) {
    const u = session(sock.data.sid);
    if (!u || !r) {
      sock.disconnect();
      continue;
    }
    const source = current(r, u.dm ? sock.data.preview : undefined),
      s = u.dm ? source : illuminated(source, u.id),
      cells = new Set(s.cells);
    const tokens = (
      u.dm ? s.tokens : s.tokens.filter((t) => available(s, t, cells))
    ).map((t) => displayToken(s, t, u.dm));
    const assets = u.dm
      ? [
          ...new Map(
            [...rooms.values()].flatMap((r) => r.assets).map((a) => [a.id, a]),
          ).values(),
        ]
      : r.assets
          .filter(
            (a) =>
              !a.map &&
              (a.owner === u.id || tokens.some((t) => t.asset === a.id)),
          )
          .map((a) => {
            const masked = tokens.find((t) => t.asset === a.id && t.alias);
            return masked ? { ...a, name: masked.name, folder: undefined } : a;
          });
    const lens = u.dm && sock.data.lens ? illuminated(s, sock.data.lens) : null;
    const neutral =
      u.dm && !lens && s.lighting && s.lighting !== "Bright"
        ? illuminated(s, "")
        : undefined;
    const visibleIds = (scene: Scene) => {
      const revealed = new Set(scene.cells);
      return scene.tokens
        .filter((t) => available(scene, t, revealed))
        .map((t) => t.id);
    };
    sock.emit("view", {
      publicVision: neutral
        ? {
            tokens: visibleIds(neutral),
            dark: neutral.dark,
            cells: neutral.cells,
            shade: neutral.shade,
          }
        : undefined,
      lens: lens
        ? {
            id: sock.data.lens,
            tokens: visibleIds(lens),
            shade: lens.shade,
            dark: lens.dark,
            cells: lens.cells,
          }
        : undefined,
      name: r.name,
      permissions: r.permissions,
      undo: u.dm && !!changes(s).undo.length,
      redo: u.dm && !!changes(s).redo.length,
      characters: (r.characters || []).filter(
        (c) => u.dm || pcId(r, c.id) === u.id,
      ),
      gameLog: r.campaign
        ? u.dm
          ? r.feed?.rows || []
          : playerRows(r.feed)
        : undefined,
      logStatus:
        u.dm && r.campaign
          ? {
              enabled: !!r.feed?.enabledAt,
              automatic: !!r.feed?.autoAt,
              ...monitoring.get(r),
            }
          : undefined,
      campaign: u.dm ? r.campaign : undefined,
      synced: u.dm ? refreshed.get(r) : undefined,
      offline: offline.has(r),
      linked: u.dm && links.has(r),
      me: u.id,
      dm: u.dm,
      people,
      active: r.active,
      invite: u.dm ? r.invite : "",
      assets,
      scenes: u.dm
        ? r.scenes.map(({ name, id, revision }) => ({ name, id, revision }))
        : [],
      collection: u.dm ? r.collection : undefined,
      formOptions: u.dm
        ? undefined
        : Object.fromEntries(
            tokens.flatMap((t) => {
              const list = sharedForms(r, s, t, u.id);
              return list.length ? [[t.id, list]] : [];
            }),
          ),
      legacy: r.legacy,
      tracker: tracker(s, r.characters || [], tokens, u, r.legacy),
      scene: {
        ...s,
        playerMap: u.dm ? s.playerMap : undefined,
        effects: s.effects?.flatMap((e) => {
          const t = tokens.find((x) => x.id === e.id);
          if (!t) return [];
          const origin = e.attached
            ? { x: t.x + t.size / 2, y: t.y + t.size / 2 }
            : e.origin;
          const target = e.attached
            ? {
                x: e.target.x + origin.x - e.origin.x,
                y: e.target.y + origin.y - e.origin.y,
              }
            : e.target;
          if (
            !u.dm &&
            (!visible(s, { ...origin, size: 0.01 }, cells) ||
              !visible(s, { ...target, size: 0.01 }, cells))
          )
            return [];
          return [
            {
              ...e,
              name: !u.dm && t.alias ? t.alias + " · Area" : e.name,
              origin,
              target,
            },
          ];
        }),
        stage: u.dm
          ? s.stage
          : s.stage?.filter(
              (i) =>
                i.kind === "Note" &&
                !i.hidden &&
                visible(s, { ...i, size: 0.01 }, cells),
            ),
        battle: undefined,
        tokens,
        map: u.dm
          ? s.map
          : s.map || s.stage?.some((i) => i.asset && !i.hidden)
            ? "masked"
            : "",
      },
    });
  }
}
const holds = new Map<string, { socket: string; until: number }>();
io.on("connection", (sock) => {
  const sid = app.parseCookie(sock.handshake.headers.cookie || "").sid;
  const u = session(sid),
    room = sock.handshake.auth.room,
    r = rooms.get(room);
  if (
    !u ||
    !r ||
    (u.dm && home?.player(sock.request)) ||
    (!u.dm && u.room !== room)
  ) {
    sock.disconnect();
    return;
  }
  claiming.delete(u.id);
  Object.assign(sock.data, { sid, room, user: u });
  broadcast(room);
  sock.on("disconnect", () => {
    for (const [key, h] of holds) if (h.socket === sock.id) holds.delete(key);
    broadcast(room);
  });
  let count = 0,
    time = 0;
  sock.on("act", (d: any) => {
    try {
      if (Date.now() - time > 1000) {
        count = 0;
        time = Date.now();
      }
      check(++count < 90 && session(sid) && rooms.has(room));
      const s = current(r, u.dm ? sock.data.preview : undefined),
        dm = u.dm;
      const playerScene = () => (dm ? s : illuminated(s, u.id));
      check(s.id === d.scene, "Scene changed");
      const get = (id: string, map: boolean) => {
        const a = (
          dm
            ? [...r.assets, ...[...rooms.values()].flatMap((r) => r.assets)]
            : r.assets
        ).find((a) => a.id === id && a.map === map);
        check(a && (dm || a.owner === u.id));
        if (!r.assets.includes(a)) r.assets.push(a);
        return a;
      };
      const inside = (p: { x: number; y: number }) =>
        p.x >= -1 &&
        p.y >= -1 &&
        p.x <= s.w / s.grid.size + 1 &&
        p.y <= s.h / s.grid.size + 1;
      if (d.type === "cursor" || d.type === "focus") {
        const p = point.parse(d);
        if (d.type === "focus") check(dm && s.id === r.active);
        if (!inside(p)) return;
        for (const m of members(room))
          if (m !== sock && current(r, m.data.preview).id === s.id) {
            if (d.type === "focus") m.emit("focus", p);
            else if (
              m.data.user.dm ||
              visible(illuminated(s, m.data.user.id), { ...p, size: 0.01 })
            )
              m.volatile.emit("cursor", { ...p, id: u.id, name: u.name });
          }
        return;
      }
      if (d.type === "lens") {
        check(dm);
        sock.data.lens = d.id ? z.string().max(120).parse(d.id) : undefined;
        broadcast(room);
        return;
      }
      const stack = changes(s);
      if (!dm) {
        const rules = r.permissions || {};
        if (["draw", "erase"].includes(d.type)) check(rules.draw !== false);
        if (["drag", "drop"].includes(d.type) || d.op === "rewind")
          check(rules.move !== false);
        if (
          d.op === "field" ||
          d.op === "reviewed" ||
          d.op === "effectReminder"
        )
          check(rules.stats !== false);
        if (d.op === "endTurn") check(rules.endTurn !== false);
      }
      const historyBefore =
        [
          "stage",
          "draw",
          "erase",
          "grid",
          "fog",
          "prepare",
          "deploy",
          "place",
          "drop",
          "edit",
          "remove",
          "copy",
          "batch",
        ].includes(d.type) ||
        (d.type === "combat" && d.op === "rewind")
          ? snapshot(s)
          : null;
      const before = historyBefore?.tokens;
      if (d.type === "favorite") {
        const c = r.characters?.find((c) => c.id === d.character);
        check(c && (dm || pcId(r, c.id) === u.id));
        const row = z.string().min(1).max(320).parse(d.row);
        check(
          Object.values(c.sections || {}).some((rows) => rows.includes(row)),
          "Refresh the action list",
        );
        const selected = new Set(c.favorites);
        if (z.boolean().parse(d.enabled)) selected.add(row);
        else selected.delete(row);
        check(selected.size <= 12, "Unpin an action first (12 maximum)");
        c.favorites = [...selected];
        save(r);
        broadcast(room);
        return;
      }
      if (d.type === "form") {
        const t = s.tokens.find((t) => t.id === d.id);
        check(
          t && (dm || (canShape(r, s, t, u.id) && available(playerScene(), t))),
        );
        const form = (dm ? r.collection : sharedForms(r, s, t, u.id))?.find(
          (f) => f.asset && f.asset === d.asset,
        );
        check(d.asset ? form : dm || s.battle?.units[t.id]?.playerForm);
        const b = (s.battle ??= fresh()),
          unit = (b.units[t.id] ??= { manual: {} });
        unit.form = form;
        unit.playerForm = !!form && !dm;
      } else if (d.type === "transform") {
        const t = s.tokens.find((t) => t.id === d.id);
        const unit = t ? s.battle?.units[t.id] : undefined;
        check(
          t &&
            (dm ||
              (!t.alias &&
                !unit?.excluded &&
                !unit?.hidden &&
                (t.controller || t.owner) === u.id &&
                available(playerScene(), t) &&
                (!d.asset || r.permissions?.stats !== false))),
        );
        const b = (s.battle ??= fresh()),
          active = (b.units[t.id] ??= { manual: {} });
        const asset = z
          .string()
          .max(64)
          .parse(d.asset || "");
        if (!asset) {
          const transformation = active.transformation;
          if (transformation) {
            active.form = transformation.original.form;
            active.appearance = transformation.original.appearance;
            active.playerForm = transformation.original.playerForm;
            delete active.transformation;
          } else delete active.appearance;
        } else {
          check(t);
          const a = get(asset, false);
          const formAsset = z.string().max(64).optional().parse(d.formAsset),
            selectedForm = formAsset
              ? (dm ? (r.collection ?? []) : sharedForms(r, s, t, u.id)).find(
                  (f) => f.asset === formAsset,
                )
              : undefined;
          check(
            !formAsset || selectedForm,
            "Choose an available saved creature form.",
          );
          const original = active.transformation?.original ?? {
              appearance: active.appearance,
              form: active.form,
              playerForm: active.playerForm,
            },
            form = selectedForm
              ? selectedForm
              : active.transformation
                ? active.transformation.form
                : active.form;
          active.transformation = {
            appearance: { asset: a.id, name: a.name },
            form,
            original,
            playerForm: !!form && !dm,
          };
        }
      } else if (d.type === "pin") {
        check(dm || r.permissions?.share !== false);
        const t = s.tokens.find((t) => t.id === d.id);
        check(
          t &&
            (dm ||
              ((t.controller || t.owner) === u.id &&
                available(playerScene(), t))),
        );
        const target = point.parse(d.target);
        check(
          inside(target) &&
            (dm || visible(playerScene(), { ...target, size: 0.01 })),
          "Choose a revealed point",
        );
        const list = (s.effects ??= []);
        check(list.length < 30, "Remove an old area first");
        const shape = z
          .enum([
            "Circle",
            "Cone",
            "Cube",
            "Line",
            "Range",
            "Cylinder",
            "Emanation",
          ])
          .parse(d.shape);
        const origin = { x: t.x + t.size / 2, y: t.y + t.size / 2 };
        list.push({
          key: uid(),
          id: t.id,
          name: label.parse(d.name),
          shape,
          origin,
          target: ["Emanation", "Range"].includes(shape) ? origin : target,
          owner: u.id,
          size: z.number().min(1).max(600).parse(d.size),
          width: z.number().min(1).max(60).optional().parse(d.width),
          attached: d.attached === true,
        });
      } else if (d.type === "unpin") {
        s.effects = s.effects?.filter(
          (e) => e.key !== d.key || (!dm && e.owner !== u.id),
        );
      } else if (d.type === "combat") {
        if (d.op === "alias" && d.portrait !== undefined) {
          check(dm);
          if (d.portrait !== "" && d.portrait !== unknownPortrait) {
            const art = get(d.portrait, false);
            check(art.owner === "dm", "Choose a DM portrait");
          }
        }
        const usesTreasure =
          d.op === "treasureGenerate" || d.op === "treasureHoard";
        if (usesTreasure) check(dm);
        const loot = usesTreasure ? compendium.book("loot.json") : undefined;
        const lootData = loot ? JSON.parse(loot) : undefined;
        if (lootData && d.op === "treasureHoard") {
          for (const [file, field] of [
            ["items.json", "itemGroup"],
            ["items-base.json", "baseitem"],
            ["magicvariants.json", "magicvariant"],
          ]) {
            const catalog = compendium.book(file);
            if (catalog) lootData[field] = JSON.parse(catalog)[field];
          }
        }
        combat(s, r.characters || [], u, d, r.legacy, lootData);
        if (d.op === "alias") {
          // Map undo must never revert an identity change or disclose hidden art.
          const token = s.tokens.find((t) => t.id === d.id)!;
          for (const snapshot of [...stack.undo, ...stack.redo]) {
            const previous = snapshot.tokens.find((t) => t.id === token.id);
            if (previous) {
              previous.alias = token.alias;
              previous.publicAsset = token.publicAsset;
            }
          }
        }
      } else if (d.type === "undo" || d.type === "redo") {
        check(dm);
        const undo = d.type === "undo";
        const prev = (undo ? stack.undo : stack.redo).pop();
        check(prev, "No token change to restore");
        (undo ? stack.redo : stack.undo).push(snapshot(s));
        const { travel, ...state } = prev;
        if (
          s.battle &&
          (!travel || travel.key === s.battle.active + "/" + s.battle.round)
        )
          s.battle.travel = travel;
        if (
          JSON.stringify(prev.stage) !== JSON.stringify(s.stage) ||
          s.dark !== prev.dark ||
          s.cells.join(";") !== prev.cells.join(";") ||
          JSON.stringify(s.grid) !== JSON.stringify(prev.grid)
        )
          s.revision = uid();
        Object.assign(s, state);
      } else if (d.type === "batch") {
        check(dm);
        const ids = new Set(z.array(z.string()).min(1).parse(d.ids));
        const pieces = s.tokens.filter((t) => ids.has(t.id));
        check(pieces.length === ids.size, "Selection changed");
        for (const t of pieces) {
          const h = holds.get(room + s.id + t.id);
          check(
            !h || h.socket === sock.id || Date.now() > h.until,
            "Another player is moving this token",
          );
        }
        if (d.action === "remove")
          s.tokens = s.tokens.filter((t) => !ids.has(t.id));
        else {
          check(d.action === "move" || d.action === "copy");
          const delta = point.parse(d);
          const next = pieces.map((t) => ({
            ...t,
            x: t.x + delta.x,
            y: t.y + delta.y,
            id: d.action === "copy" ? uid() : t.id,
          }));
          check(next.every(inside), "Keep the group on the map");
          if (d.action === "copy") s.tokens.push(...next);
          else
            next.forEach((v, i) => {
              recordMove(s, pieces[i], v);
              Object.assign(pieces[i], v);
            });
        }
      } else if (d.type === "ping") {
        const p = point.parse(d);
        check(inside(p));
        for (const m of members(room))
          if (current(r, m.data.preview).id === s.id) m.emit("ping", p);
        return;
      } else if (d.type === "place") {
        const a = get(d.asset, false),
          p = point.parse(d);
        check(
          inside(p) && (dm || visible(playerScene(), { ...p, size: 1 })),
          "Choose a revealed square",
        );
        s.tokens.push({
          ...p,
          id: uid(),
          angle: 0,
          asset: a.id,
          name: a.name,
          owner: u.id,
          ...(r.characters?.some((c) => c.asset === a.id)
            ? { controller: a.owner, showLabel: true }
            : {}),
          size: 1,
          locked: false,
        });
      } else if (d.type === "draw") {
        const ink = z
          .object({
            points: z.array(point).min(1).max(2048),
            width: z.number().min(1).max(20),
            color,
            shape: z.enum(["Brush", "Rectangle", "Line", "Circle"]),
          })
          .parse(d);
        s.ink.push({ ...ink, owner: u.id, id: uid() });
      } else if (d.type === "erase") {
        s.ink = s.ink.filter(
          (i) =>
            !(dm || i.owner === u.id) || !(d.id === i.id || d.id === "all"),
        );
      } else if (["drag", "drop", "edit", "remove", "copy"].includes(d.type)) {
        const t = s.tokens.find((t) => t.id === d.id);
        check(
          t &&
            (dm ||
              (!t.locked &&
                (!t.controller || t.controller === u.id) &&
                available(playerScene(), t))),
          "Token unavailable",
        );
        const key = room + s.id + t.id,
          h = holds.get(key);
        check(
          !h ||
            h.socket === sock.id ||
            Date.now() > h.until ||
            (dm && d.type === "edit"),
          "Another player is moving this token",
        );
        if (d.type === "drag" || d.type === "drop") {
          const p = point.parse(d);
          check(
            inside(p) && (dm || visible(playerScene(), { ...p, size: t.size })),
            "Choose a revealed square",
          );
          if (d.type === "drag") {
            holds.set(key, { socket: sock.id, until: Date.now() + 2500 });
            for (const m of members(room))
              if (
                m !== sock &&
                current(r, m.data.preview).id === s.id &&
                (m.data.user.dm ||
                  (available(illuminated(s, m.data.user.id), t) &&
                    visible(illuminated(s, m.data.user.id), {
                      ...p,
                      size: t.size,
                    })))
              )
                m.emit("motion", { ...p, id: t.id });
            return;
          }
          recordMove(s, t, p);
          Object.assign(t, p);
        } else {
          check(dm || t.owner === u.id);
          if (d.type === "remove") s.tokens = s.tokens.filter((x) => x !== t);
          if (d.type === "copy") s.tokens.push({ ...t, id: uid(), x: t.x + 1 });
          if (d.type === "edit") {
            const change = z
              .object({
                name: label.optional(),
                showLabel: z.boolean().optional(),
                ...(dm ? { controller: z.string().max(64).optional() } : {}),
                size: z.union([
                  z.literal(0.5),
                  z.literal(1),
                  z.literal(2),
                  z.literal(3),
                  z.literal(4),
                ]),
                angle: num,
                locked: dm ? z.boolean() : z.literal(false),
              })
              .parse(d);
            if (
              change.name !== undefined &&
              (change.name !== t.name || d.rename === true)
            )
              t.manualName = true;
            Object.assign(t, change);
          }
        }
        holds.delete(key);
      } else {
        check(dm);
        switch (d.type) {
          case "gameLog": {
            check(r.campaign);
            const f = (r.feed ??= newFeed());
            if (d.op === "sync") {
              f.enabledAt = z.boolean().parse(d.enabled) ? Date.now() : 0;
              f.autoAt = 0;
              monitoring.delete(r);
            } else if (d.op === "auto") {
              check(f.enabledAt && links.has(r));
              f.autoAt = z.boolean().parse(d.enabled) ? Date.now() : 0;
            } else if (d.op === "clear") {
              f.rows = [];
            } else {
              const row = f.rows.find((x) => x.key === d.key);
              check(row && row.audience !== "private");
              if (d.op === "share") row.shared = z.boolean().parse(d.enabled);
              else {
                check(
                  d.op === "apply" &&
                    s.id === r.active &&
                    /^initiative(?: check)?$/i.test(row.label) &&
                    row.total >= -100 &&
                    row.total <= 100,
                );
                const t = matchToken(r, s, row);
                check(
                  t,
                  "Place exactly one visible character token in the live scene first.",
                );
                const b = (s.battle ??= fresh()),
                  unit = (b.units[t.id] ??= { manual: {} });
                unit.initiative = row.total;
                delete unit.beyondAt;
                row.applied = true;
              }
            }
            break;
          }
          case "playerMap": {
            if (!d.asset) delete s.playerMap;
            else {
              check(s.map, "Set a DM map before adding a player version.");
              const id = z.string().max(64).parse(d.asset),
                a = [
                  ...r.assets,
                  ...[...rooms.values()].flatMap((room) => room.assets),
                ].find((asset) => asset.id === id && asset.map);
              check(a);
              check(
                Math.abs(a.w / a.h - s.w / s.h) < 0.002,
                "Choose a player map with the same proportions.",
              );
              if (!r.assets.includes(a)) r.assets.push(a);
              s.playerMap = a.id;
            }
            s.revision = uid();
            break;
          }
          case "stage": {
            const list = (s.stage ??= []);
            const old = list.find((i) => i.key === d.key);
            if (d.key) check(old);
            if (old && (d.op === "remove" || d.op === "front")) {
              list.splice(list.indexOf(old), 1);
              if (d.op === "front") list.push(old);
            } else {
              check(old || list.length < 300);
              const item = point
                .extend({
                  kind: z.enum(["Wall", "Door", "Window", "Map", "Note"]),
                  end: point.optional(),
                  asset: z.string().optional(),
                  text: z.string().max(500).optional(),
                  width: z.number().min(0.1).max(250).default(1),
                  angle: z.number().min(-360).max(360).default(0),
                  opacity: z.number().min(0).max(1).default(1),
                  hidden: z.boolean().optional(),
                  open: z.boolean().optional(),
                })
                .parse({ ...old, ...d.update });
              check(inside(item) && (!item.end || inside(item.end)));
              if (item.kind === "Map") {
                check(item.asset);
                get(item.asset, true);
                check(
                  old || list.filter((a) => a.asset).length < 20,
                  "Up to 20 art layers",
                );
              } else check(!item.asset);
              if (["Wall", "Door", "Window"].includes(item.kind))
                check(item.end);
              if (old) Object.assign(old, item);
              else list.push({ ...item, key: uid() });
            }
            s.revision = uid();
            break;
          }
          case "permission": {
            const key = z
              .enum(["draw", "upload", "move", "stats", "endTurn", "share"])
              .parse(d.key);
            (r.permissions ??= {})[key] = z.boolean().parse(d.value);
            break;
          }
          case "duplicateScene": {
            const copy = structuredClone(s);
            copy.id = uid();
            copy.revision = uid();
            copy.name = (s.name + " copy").slice(0, 64);
            if (copy.battle) {
              copy.battle.log = [];
              copy.battle.round = 0;
              copy.battle.active = "";
              delete copy.battle.travel;
            }
            r.scenes.push(copy);
            sock.data.preview = copy.id;
            break;
          }
          case "lighting":
            s.lighting = z.enum(["Bright", "Dim", "Dark"]).parse(d.value);
            s.revision = uid();
            break;
          case "allowForm": {
            const t = s.tokens.find((t) => t.id === d.id);
            check(t);
            const b = (s.battle ??= fresh()),
              unit = (b.units[t.id] ??= { manual: {} });
            const form = r.collection?.find((a) => a.asset === d.asset);
            check(form?.asset && !t.alias);
            const ids = new Set(unit.permittedForms);
            if (z.boolean().parse(d.enabled)) ids.add(form.asset);
            else ids.delete(form.asset);
            unit.permittedForms = [...ids];
            break;
          }
          case "edition":
            r.legacy = !!d.legacy;
            break;
          case "saveUnit": {
            const spec = template.parse(d.unit);
            check(
              spec.asset &&
                r.assets.some(
                  (a) => a.id === spec.asset && !a.map && a.owner === "dm",
                ),
            );
            const list = (r.collection ??= []);
            check(list.length < 200);
            list.push(spec);
            break;
          }
          case "forget":
            r.collection = r.collection?.filter((a) => a.asset !== d.asset);
            break;
          case "prepare":
          case "deploy": {
            const rows =
              d.type === "prepare"
                ? z
                    .array(
                      z.object({
                        name: label,
                        x: num,
                        y: num,
                        customName: label.optional(),
                      }),
                    )
                    .min(1)
                    .max(100)
                    .parse(d.rows)
                    .map((row) => {
                      const choices =
                        r.collection?.filter((a) => a.name === row.name) ?? [];
                      check(
                        choices.length === 1,
                        "Each encounter name must match exactly one saved unit",
                      );
                      return { ...row, spec: choices[0] };
                    })
                : (() => {
                    const spec = r.collection?.find((a) => a.asset === d.asset);
                    check(spec?.asset, "Choose a saved creature");
                    const count = z
                      .number()
                      .int()
                      .min(1)
                      .max(30)
                      .parse(d.count);
                    const names = z
                      .array(label)
                      .length(count)
                      .optional()
                      .parse(d.names);
                    if (names)
                      check(
                        new Set(names.map((n) => n.toLowerCase())).size ===
                          count,
                        "Choose unique group names",
                      );
                    const positions = formation(
                      s,
                      point.parse(d),
                      count,
                      spec.size,
                    );
                    check(
                      positions,
                      "Group does not fit on this map. Reduce the quantity or adjust the grid.",
                    );
                    return positions.map((pos, i) => ({
                      ...pos,
                      spec,
                      customName: names?.[i],
                    }));
                  })();
            check(
              rows.every(
                (row) =>
                  row.spec.asset && onMap(s, { ...row, size: row.spec.size }),
              ),
              "Keep every creature fully on the map",
            );
            const b = (s.battle ??= fresh());
            for (const row of rows) {
              const spec = row.spec!,
                id = uid();
              s.tokens.push({
                id,
                x: row.x,
                y: row.y,
                name:
                  "customName" in row && row.customName
                    ? row.customName
                    : spec.name,
                manualName: "customName" in row && !!row.customName,
                asset: spec.asset!,
                angle: 0,
                locked: false,
                owner: u.id,
                size: spec.size,
                showLabel: true,
              });
              b.units[id] = {
                manual: {},
                base: spec.base,
                hidden: d.type === "prepare" || !!d.hidden,
                excluded: spec.source === "Hazard",
              };
            }
            break;
          }
          case "folder": {
            const a = get(d.asset, !!d.map);
            a.folder = z.string().trim().max(48).parse(d.folder);
            for (const other of rooms.values()) {
              const match = other.assets.find((x) => x.id === a.id);
              if (match && other !== r) {
                match.folder = a.folder;
                save(other);
              }
            }
            break;
          }
          case "kick":
            for (const m of members(room))
              if (!m.data.user.dm && m.data.user.id === d.id) {
                raw.prepare("DELETE FROM sessions WHERE id=?").run(m.data.sid);
                m.disconnect();
              }
            break;
          case "new": {
            const fresh = scene(
              d.asset ? get(d.asset, true) : undefined,
              !!d.dark,
            );
            r.scenes.push(fresh);
            sock.data.preview = fresh.id;
            break;
          }
          case "preview":
            check(r.scenes.some((x) => x.id === d.id));
            sock.data.preview = d.id;
            break;
          case "live":
            r.active = s.id;
            sock.data.preview = undefined;
            break;
          case "title":
            s.name = label.parse(d.name);
            break;
          case "delete":
            check(s.id !== r.active);
            r.scenes = r.scenes.filter((x) => x !== s);
            sock.data.preview = undefined;
            break;
          case "grid": {
            const g = z
              .object({
                x: num,
                y: num,
                size: z
                  .number()
                  .min(Math.max(2, s.w / 250, s.h / 250))
                  .max(6400),
                opacity: z.number().min(0).max(1),
                color,
              })
              .parse(d.grid);
            check(
              Math.abs(g.x) <= g.size && Math.abs(g.y) <= g.size,
              "Offsets must be within one square",
            );
            if (
              s.cells.length &&
              (g.x !== s.grid.x || g.y !== s.grid.y || g.size !== s.grid.size)
            ) {
              s.cells = [];
              s.dark = true;
            }
            s.grid = g;
            s.revision = uid();
            break;
          }
          case "fog": {
            if (d.all) {
              s.dark = !!d.hide;
              s.cells = [];
            } else {
              const cells = new Set(s.cells);
              for (const key of z
                .array(z.string().regex(/^-?\d{1,3},-?\d{1,3}$/))
                .parse(d.room ? enclosed(s, point.parse(d.room)) : d.keys))
                if (!!d.hide === s.dark) cells.delete(key);
                else cells.add(key);
              s.cells = [...cells];
            }
            s.revision = uid();
            break;
          }
          default:
            return;
        }
      }
      if (before && s.tokens.length > before.length) {
        nameNewTokens(
          s.tokens,
          before.length,
          (asset) => {
            if (r.characters?.some((c) => c.asset === asset)) return;
            return (
              r.collection?.find((c) => c.asset === asset)?.name ??
              r.assets.find((a) => a.id === asset)?.name
            );
          },
          d.type === "prepare" || d.type === "deploy",
        );
      }
      if (before && s.battle) {
        const battle = s.battle;
        const src =
          d.type === "copy"
            ? before.filter((t) => t.id === d.id)
            : d.type === "batch" && d.action === "copy"
              ? before.filter((t) => d.ids.includes(t.id))
              : [];
        src.forEach((t, i) => {
          const a = battle.units[t.id];
          if (a)
            battle.units[s.tokens[before.length + i].id] = {
              ...structuredClone(a),
              reminders: a.reminders?.map((reminder) => ({
                ...reminder,
                key: uid(),
              })),
              initiative: undefined,
            };
        });
      }
      if (before) {
        stack.undo.push(historyBefore!);
        if (stack.undo.length > 25) stack.undo.shift();
        stack.redo = [];
        // Retain removed unit stats only while a map undo can restore the piece.
        if (s.battle && Object.keys(s.battle.units).length > s.tokens.length) {
          const retained = new Set(s.tokens.map((t) => t.id));
          for (const snapshot of stack.undo)
            for (const t of snapshot.tokens) retained.add(t.id);
          for (const id of Object.keys(s.battle.units))
            if (!retained.has(id)) delete s.battle.units[id];
        }
      }
      if (
        s.lighting === "Dark" &&
        (before ||
          ["undo", "redo", "form"].includes(d.type) ||
          (d.type === "combat" &&
            (d.op === "hide" || rangeKeys.includes(d.key))))
      )
        s.revision = uid();
      if (before)
        s.effects = s.effects?.filter((e) =>
          s.tokens.some((t) => t.id === e.id),
        );
      reconcile(s, r.characters || [], r.legacy);
      save(r);
      broadcast(room);
    } catch (e: any) {
      sock.emit("problem", e.statusCode ? e.message : "Invalid change");
    }
  });
});
await app.register(files, { root: resolve(env.CLIENT_DIR || "dist") });
app.setNotFoundHandler((req, reply) =>
  req.url.startsWith("/api/")
    ? reply.code(404).send({})
    : reply.sendFile("index.html"),
);
try {
  await app.listen({
    port: Number(env.PORT || 3000),
    host: home || env.LOOPBACK_ONLY === "1" ? "127.0.0.1" : "0.0.0.0",
  });
} catch (error) {
  if (!home || (error as NodeJS.ErrnoException).code !== "EADDRINUSE")
    throw error;
  console.error(
    "Port " +
      env.PORT +
      " is already in use. If Waystone is running, return to its original window. Press Enter to reopen the dashboard, or type P then Enter for a private link to paste into another profile.",
  );
  raw.close();
  process.exit(1);
}
if (home) await home.start(app.server);
if (home || env.PUBLIC_URL || env.BACKUP_DIR) {
  let running = false;
  const daily = async () => {
    if (running) return;
    running = true;
    try {
      await backup(raw, dir, env.BACKUP_DIR || undefined);
    } catch (err) {
      app.log.error(err);
    } finally {
      running = false;
    }
  };
  void daily();
  setInterval(daily, 3600000).unref();
}

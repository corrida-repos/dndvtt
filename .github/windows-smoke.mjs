// Exercise both shipped Windows runtimes in a disposable, loopback-only library.
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { existsSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

const root = mkdtempSync(resolve(tmpdir(), "Waystone upgrade "));
const library = resolve(root, "original"),
  backup = resolve(root, "backups"),
  restored = resolve(root, "recovered");
const old = resolve("old"),
  current = resolve("current");
const password = randomUUID();
async function run(folder, data, check) {
  const child = spawn(resolve(folder, "node.exe"), ["server.ts"], {
    cwd: folder,
    env: {
      ...process.env,
      PORT: "3377",
      WAYSTONE_HOME: "0",
      LOOPBACK_ONLY: "1",
      DATA_DIR: data,
      BACKUP_DIR: folder === current && data === library ? backup : "",
      DM_PASSWORD: password,
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const stopped = once(child, "exit");
  try {
    await new Promise((ok, fail) => {
      child.stdout.on("data", (b) => {
        if (String(b).includes("Server listening")) ok();
      });
      child.once("error", fail);
      child.once("exit", () =>
        fail(Error("Windows host stopped during startup")),
      );
    });
    const base = "http://127.0.0.1:3377";
    const login = await fetch(base + "/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    await check(async (path, body) => {
      const json = body && !(body instanceof FormData);
      const res = await fetch(base + path, {
        method: body ? "POST" : "GET",
        headers: {
          cookie,
          ...(json ? { "Content-Type": "application/json" } : {}),
        },
        body: json ? JSON.stringify(body) : body,
      });
      assert.ok(res.ok, path + " " + res.status);
      return res;
    });
  } finally {
    child.kill();
    await stopped;
  }
}
let room, art, bytes;
await run(old, library, async (api) => {
  room = await (
    await api("/api/rooms", { action: "create", name: "Upgrade fixture" })
  ).json();
  const form = new FormData();
  form.append(
    "file",
    new Blob(
      [
        Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
          "base64",
        ),
      ],
      { type: "image/png" },
    ),
    "Token.png",
  );
  art = await (await api("/api/upload/" + room.id + "/token", form)).json();
  bytes = await (
    await api("/api/image/" + room.id + "/" + art.id)
  ).arrayBuffer();
});
async function checkLibrary(api) {
  const rooms = await (await api("/api/rooms")).json();
  assert.equal(rooms.length, 1);
  assert.equal(rooms[0].name, "Upgrade fixture");
  assert.deepEqual(
    await (await api("/api/image/" + rooms[0].id + "/" + art.id)).arrayBuffer(),
    bytes,
  );
  return rooms[0];
}
await run(current, library, async (api) => {
  const r = await checkLibrary(api);
  const archive = await api("/api/scene/" + r.id + "/" + r.active + "/export");
  writeFileSync(
    resolve(root, "scene.tar"),
    Buffer.from(await archive.arrayBuffer()),
  );
  execFileSync("tar", ["-xf", "scene.tar"], { cwd: root });
  const day = new Date().toISOString().slice(0, 10);
  for (let i = 0; i < 100 && !existsSync(resolve(backup, day, "table.db")); i++)
    await delay(100);
});
execFileSync(
  resolve(current, "node.exe"),
  ["transfer.ts", backup, restored, "recover"],
  { cwd: current, stdio: "inherit" },
);
await run(current, restored, checkLibrary);
await run(current, resolve(root, "Transferred"), async (api) => {
  assert.equal((await (await api("/api/rooms")).json()).length, 1);
});
await run(current, library, checkLibrary);
console.log(
  "Windows upgrade, artwork, scene export, recovery and original library verified.",
);

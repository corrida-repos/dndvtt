import Database from "better-sqlite3";
import { testPlayers, probeBoard } from "./probe.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { io } from "socket.io-client";

test(
  "home mode isolates DM and player traffic and shares the current room",
  { timeout: 18000, skip: process.platform === "win32" },
  async (t) => {
    const dir = resolve("data/test-host-" + randomUUID());
    mkdirSync(dir, { recursive: true });
    const board = probeBoard(),
      probe = {
        id: randomUUID(),
        name: "Test",
        invite: randomUUID(),
        active: board.id,
        scenes: [board],
        assets: [],
      };
    const db = new Database(dir + "/table.db");
    db.exec("CREATE TABLE rooms(id TEXT PRIMARY KEY,body TEXT NOT NULL)");
    db.prepare("INSERT INTO rooms VALUES(?,?)").run(
      probe.id,
      JSON.stringify(probe),
    );
    db.close();
    const fake = dir + "/connector";
    writeFileSync(
      fake,
      `#!/bin/sh
echo "$4" > "$DATA_DIR/gateway"
echo "| https://waystone-test.trycloudflare.com |" >&2
echo "INF Registered tunnel connection" >&2
exec sleep 25
`,
      { mode: 0o700 },
    );
    const child = spawn(process.execPath, ["server.ts"], {
      env: {
        ...process.env,
        PORT: "0",
        DATA_DIR: dir,
        BACKUP_DIR: dir + "/backups",
        WAYSTONE_HOME: "1",
        CLOUDFLARED: fake,
        DM_PASSWORD: randomUUID(),
      },
      stdio: ["pipe", "pipe", "inherit"],
    });
    t.after(() => child.kill());
    let log = "";
    child.stdout.on("data", (d) => (log += d));
    for (let i = 0; i < 100 && !log.includes("Player tunnel online"); i++)
      await new Promise((r) => setTimeout(r, 80));
    const ticket = log.match(/http:\/\/127\.0\.0\.1:\d+\/host\/[\w-]+/)?.[0];
    const gateway = readFileSync(dir + "/gateway", "utf8").trim();
    assert.ok(ticket && gateway);
    const host = new URL(ticket).origin;
    const duplicate = spawn(process.execPath, ["server.ts"], {
      env: {
        ...process.env,
        PORT: new URL(ticket).port,
        DATA_DIR: dir,
        WAYSTONE_HOME: "1",
        CLOUDFLARED: fake,
      },
      stdio: ["ignore", "ignore", "pipe"],
    });
    t.after(() => duplicate.kill());
    let warning = "";
    duplicate.stderr.on("data", (b) => (warning += b));
    assert.equal((await once(duplicate, "exit"))[0], 1);
    assert.match(warning, /already in use.*type P/);
    assert.doesNotMatch(warning, /at Server\./);
    const path = new URL(ticket).pathname;
    const origin = "https://waystone-test.trycloudflare.com";
    const denied = await fetch(gateway + path, { redirect: "manual" });
    assert.equal(denied.status, 403);
    const grant = await fetch(ticket, { redirect: "manual" });
    assert.equal(grant.status, 302);
    const cookie = grant.headers.get("set-cookie")!.split(";")[0];
    assert.equal((await fetch(ticket)).status, 403);
    assert.equal(
      (await fetch(gateway + "/api/rooms", { headers: { cookie, origin } }))
        .status,
      403,
    );
    assert.equal(
      (
        await fetch(gateway + "/api/login", {
          method: "POST",
          headers: { origin, "content-type": "application/json" },
          body: "{}",
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(host + "/api/hosting", { headers: { cookie } }).then((r) =>
          r.json(),
        )
      ).origin,
      origin,
    );
    const room = await fetch(host + "/api/rooms", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ name: "Test", action: "create" }),
    }).then((r) => r.json());
    const result = await testPlayers(
      gateway,
      probe.invite,
      probe.id,
      board,
      origin,
    );
    assert.ok(result.reconnected);
    assert.equal(result.players, 3);
    assert.ok(result.elapsed >= result.relay);
    const joined = await fetch(gateway + "/api/join", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ name: "Visitor", invite: room.invite }),
    });
    assert.equal(joined.status, 200);
    const player = joined.headers.get("set-cookie")!;
    assert.match(player, /Secure/);
    for (const transport of ["polling", "websocket"]) {
      const client = io(gateway, {
        forceNew: true,
        transports: [transport],
        auth: { room: room.id },
        extraHeaders: { Cookie: player.split(";")[0], Origin: origin },
      });
      t.after(() => client.disconnect());
      const view = await new Promise<any>((resolve) =>
        client.once("view", resolve),
      );
      assert.equal(view.dm, false);
      assert.equal(view.name, "Test");
      client.close();
    }
    const dm = io(gateway, {
      forceNew: true,
      transports: ["websocket"],
      auth: { room: room.id },
      extraHeaders: { Cookie: cookie, Origin: origin },
    });
    t.after(() => dm.disconnect());
    const why = await new Promise<string>((resolve) =>
      dm.once("disconnect", resolve),
    );
    assert.equal(why, "io server disconnect");
    child.stdin.write("P\n");
    for (let i = 0; i < 50 && log.split("Private one-use").length < 3; i++)
      await new Promise((r) => setTimeout(r, 50));
    const retry = log.match(/http:\/\/127\.0\.0\.1:\d+\/host\/[\w-]+/g)?.at(-1);
    assert.ok(retry && retry !== ticket);
    assert.equal((await fetch(retry, { redirect: "manual" })).status, 302);
    assert.equal((await fetch(retry)).status, 403);
    child.stdin.write("q\n");
    assert.equal((await once(child, "exit"))[0], 0);
  },
);

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { chromium, type BrowserContext } from "playwright";
import { io } from "socket.io-client";
import sharp from "sharp";
import { startTestServer, executablePath } from "./test-browser.ts";
import type { View } from "./shared.ts";

test(
  "map variants and temporary forms in independent room sessions",
  { timeout: 30000 },
  async (t) => {
    const password = randomUUID();
    const root = "data/variants-" + randomUUID();
    const url = await startTestServer(t, root, password);
    const browser = await chromium.launch({
      executablePath,
      args: ["--no-sandbox"],
    });
    t.after(() => browser.close());
    const dm = await browser.newContext();
    const guest = await browser.newContext();
    assert.ok(
      (await dm.request.post(url + "/api/login", { data: { password } })).ok(),
    );
    const room = await (
      await dm.request.post(url + "/api/rooms", {
        data: { action: "create", name: "Variant fixture" },
      })
    ).json();
    assert.ok(
      (
        await guest.request.post(url + "/api/join", {
          data: { invite: room.invite, name: "Controller" },
        })
      ).ok(),
    );

    async function connect(
      context: BrowserContext,
      origin = url,
      id = room.id,
    ) {
      const sid = (await context.cookies(origin)).find(
        (c) => c.name === "sid",
      )!;
      const socket = io(origin, {
        autoConnect: false,
        extraHeaders: { Cookie: "sid=" + sid.value },
        transports: ["websocket"],
        auth: { room: id },
        forceNew: true,
      });
      t.after(() => {
        socket.close();
      });
      let current: View = await new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(Error("No initial room view")),
          5000,
        );
        socket.once("view", (view) => {
          clearTimeout(timer);
          resolve(view);
        });
        socket.connect();
      });
      socket.on("view", (view) => {
        current = view;
      });
      return {
        view: () => current,
        async act(command: Record<string, unknown>) {
          return new Promise<View | string>((resolve, reject) => {
            const timer = setTimeout(() => finish(undefined), 3500);
            function finish(result?: View | string) {
              clearTimeout(timer);
              socket.off("view", finish);
              socket.off("problem", finish);
              if (result) resolve(result);
              else reject(Error("No response for " + JSON.stringify(command)));
            }
            socket.once("view", finish);
            socket.once("problem", finish);
            socket.emit("act", { scene: current.scene.id, ...command });
          });
        },
      };
    }
    const host = await connect(dm);
    async function act(actor: typeof host, command: Record<string, unknown>) {
      const result = await actor.act(command);
      if (typeof result === "string")
        throw Error(result + " " + JSON.stringify(command));
      return result;
    }
    async function upload(
      context: BrowserContext,
      kind: string,
      name: string,
      width: number,
      color: string,
    ) {
      const mark = Math.round(width / 10);
      const marker = await sharp({
        create: {
          width: mark,
          height: mark,
          channels: 3,
          background: "#22ee22",
        },
      })
        .png()
        .toBuffer();
      const buffer = await sharp({
        create: { width, height: width, channels: 3, background: color },
      })
        .composite([{ input: marker, left: width / 2, top: width / 2 }])
        .png()
        .toBuffer();
      const response = await context.request.post(
        url + "/api/upload/" + room.id + "/" + kind,
        {
          multipart: {
            file: { name: name + ".png", mimeType: "image/png", buffer },
          },
        },
      );
      assert.ok(
        response.ok(),
        `${response.status()} ${response.url()} :: ${response.ok() ? "" : await response.text()}`,
      );
      return (await response.json()).id as string;
    }
    const annotated = await upload(dm, "map", "DM", 800, "#ee2222");
    const clean = await upload(dm, "map", "Player", 400, "#2222ee");
    await act(host, { type: "new", asset: annotated, dark: false });
    await act(host, {
      type: "grid",
      grid: { x: 0, y: 0, size: 80, color: "#dddddd", opacity: 1 },
    });
    await act(host, { type: "playerMap", asset: clean });
    await act(host, { type: "live" });
    const refreshed = await connect(guest);
    assert.equal(refreshed.view().scene.playerMap, undefined);
    assert.deepEqual(refreshed.view().scene.grid, host.view().scene.grid);
    async function pixels(
      context: BrowserContext,
      origin: string,
      id: string,
      view: View,
    ) {
      const response = await context.request.get(
        origin +
          "/api/tile/" +
          id +
          "/" +
          view.scene.id +
          "/" +
          view.scene.revision +
          "/0/0",
      );
      assert.ok(
        response.ok(),
        `${response.status()} ${response.url()} :: ${response.ok() ? "" : await response.text()}`,
      );
      const bytes = await response.body();
      const colorAt = (left: number, top: number) =>
        sharp(bytes)
          .extract({ left, top, width: 1, height: 1 })
          .raw()
          .toBuffer();
      return [await colorAt(100, 100), await colorAt(440, 440)];
    }
    const [dmColor, dmMark] = await pixels(dm, url, room.id, host.view());
    const [guestColor, guestMark] = await pixels(
      guest,
      url,
      room.id,
      refreshed.view(),
    );
    assert.ok(dmColor[0] > 200 && dmColor[2] < 70);
    assert.ok(guestColor[2] > 200 && guestColor[0] < 70);
    for (const mark of [dmMark, guestMark])
      assert.ok(mark[1] > 200 && mark[0] < 70);
    for (const id of [annotated, clean])
      assert.equal(
        (
          await guest.request.get(url + "/api/image/" + room.id + "/" + id)
        ).status(),
        403,
      );

    const original = await upload(dm, "token", "Original", 40, "#888888");
    const alternate = await upload(guest, "token", "Alternate", 40, "#bb0000");
    const form = await upload(dm, "token", "Form", 40, "#0000bb");
    await act(host, {
      type: "saveUnit",
      unit: { name: "Form", asset: form, size: 1, base: { hp: 73, ac: 19 } },
    });
    await act(host, {
      type: "saveUnit",
      unit: {
        name: "Original",
        asset: original,
        size: 1,
        base: { hp: 25, ac: 12 },
      },
    });
    const placed = await act(host, {
      type: "deploy",
      asset: original,
      count: 1,
      x: 2,
      y: 2,
    });
    const id = placed.scene.tokens[0].id;
    await act(host, {
      type: "edit",
      id,
      size: 1,
      angle: 0,
      locked: false,
      controller: refreshed.view().me,
    });
    const player = await connect(guest);
    const transform = { type: "transform", id, asset: alternate };
    const statForm = { ...transform, formAsset: form };
    assert.equal(
      await player.act(statForm),
      "Choose an available saved creature form.",
    );
    await act(host, { type: "allowForm", id, asset: form, enabled: true });
    await act(host, { type: "permission", key: "stats", value: false });
    const barred = await connect(guest);
    assert.equal(await barred.act(transform), "Access denied");
    assert.equal(await barred.act(statForm), "Access denied");
    await act(host, { type: "permission", key: "stats", value: true });
    const enabled = await connect(guest);
    const stats = (view: View) => {
      const entry = view.tracker.entries.find((e) => e.id === id)!;
      return [entry.stats?.hp, entry.stats?.ac];
    };
    const base = stats(enabled.view());
    assert.deepEqual(base, [25, 12]);
    const artOnly = await act(enabled, transform);
    assert.equal(artOnly.scene.tokens[0].asset, alternate);
    assert.deepEqual(stats(artOnly), base);
    assert.deepEqual(stats(await act(enabled, statForm)), [73, 19]);

    const archive = await dm.request.get(
      url + "/api/scene/" + room.id + "/" + host.view().scene.id + "/export",
    );
    assert.ok(archive.ok());
    await writeFile(root + "/scene.tar", await archive.body());
    await mkdir(root + "/unpacked");
    execFileSync("tar", ["-xf", root + "/scene.tar", "-C", root + "/unpacked"]);
    const imported = await startTestServer(
      t,
      root + "/unpacked/Transferred",
      password,
    );
    assert.ok(
      (
        await dm.request.post(imported + "/api/login", { data: { password } })
      ).ok(),
    );
    const [transferred] = await (
      await dm.request.get(imported + "/api/rooms")
    ).json();
    const importedHost = await connect(dm, imported, transferred.id);
    assert.deepEqual(stats(importedHost.view()), [73, 19]);
    assert.equal(importedHost.view().scene.playerMap, clean);
    assert.equal(importedHost.view().scene.tokens[0].asset, alternate);
    assert.equal(importedHost.view().scene.tokens[0].controller, undefined);
    const [importedColor] = await pixels(
      dm,
      imported,
      transferred.id,
      importedHost.view(),
    );
    assert.ok(importedColor[0] > 200 && importedColor[2] < 70);
    const transferredGuest = await browser.newContext();
    assert.ok(
      (
        await transferredGuest.request.post(imported + "/api/join", {
          data: { invite: transferred.invite, name: "Transferred guest" },
        })
      ).ok(),
    );
    const importedGuest = await connect(
      transferredGuest,
      imported,
      transferred.id,
    );
    const [transferredColor, transferredMark] = await pixels(
      transferredGuest,
      imported,
      transferred.id,
      importedGuest.view(),
    );
    assert.ok(transferredColor[2] > 200 && transferredColor[0] < 70);
    assert.ok(transferredMark[1] > 200 && transferredMark[0] < 70);

    await act(host, { type: "permission", key: "stats", value: false });
    const restoreActor = await connect(guest);
    const restored = await act(restoreActor, { type: "transform", id });
    assert.deepEqual(stats(restored), base);
    assert.equal(restored.scene.tokens[0].asset, original);
  },
);

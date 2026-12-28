import type { View } from "./shared.ts";
import { readFile } from "node:fs/promises";
import { executablePath, launchTestServer } from "./test-browser.ts";
import { chromium } from "playwright";
import sharp from "sharp";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { io } from "socket.io-client";
import { once } from "node:events";
const password = randomUUID(),
  dir = "data/test-" + randomUUID();
async function start(port = "0") {
  return launchTestServer({
    CODEX_PREVIEW_HOST: "table.example.test",
    PORT: port,
    DATA_DIR: dir,
    DM_PASSWORD: password,
  });
}
const started = await start();
const url = started.url;
let child = started.server;
const b = await chromium.launch({
  executablePath,
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const narrow = await b.newPage({ viewport: { width: 412, height: 553 } });
  await narrow.route("**/api/me", (route) => route.abort());
  await narrow.goto(url);
  await narrow.getByRole("button", { name: "Sign in" }).waitFor();
  await narrow.screenshot({ path: dir + "/narrow.png" });
  const script = await narrow
    .locator("script[type=module]")
    .getAttribute("src");
  for (const [origin, expected] of [
    ["https://table.example.test", 200],
    ["https://unrelated.example.test", 403],
  ] as const) {
    const response = await narrow.request.get(url + script, {
      headers: { origin },
    });
    assert.equal(response.status(), expected);
  }
  await narrow.unroute("**/api/me");
  await narrow.route("**/api/login", async (route) => {
    const response = await route.fetch();
    const headers = response.headers();
    delete headers["set-cookie"];
    await narrow.context().clearCookies();
    await route.fulfill({ status: 200, headers, body: await response.body() });
  });
  await narrow.locator("#value").fill(password);
  await narrow.getByRole("button", { name: "Sign in" }).click();
  await narrow.getByText(/retain the session/).waitFor({ timeout: 4000 });
  assert.ok(await narrow.getByRole("button", { name: "Sign in" }).isEnabled());
  await narrow.close();
  const dm = await b.newPage(),
    pl = await b.newPage({
      viewport: { width: 1024, height: 768 },
      hasTouch: true,
    });
  const browserErrors: string[] = [];
  for (const p of [dm, pl]) {
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => browserErrors.push(e.message));
    p.on("response", (r) => {
      if (r.status() >= 400) console.log(r.status(), r.url());
    });
    p.on("dialog", (d) => d.accept());
  }
  await dm.goto(url);
  let navigations = 0;
  dm.on("request", (request) => {
    if (request.isNavigationRequest()) navigations++;
  });
  await dm.locator("#value").fill(password);
  await dm.route("**/api/hosting", (route) =>
    route.fulfill({
      json: { home: true, origin: "https://table.example.test" },
    }),
  );
  let connectionAttempts = 0;
  await dm.route("**/api/check", (route) => {
    connectionAttempts++;
    return connectionAttempts === 1
      ? route.fulfill({
          status: 400,
          json: {
            error:
              "The public tunnel address has not resolved yet. Wait a minute and test again.",
          },
        })
      : route.fulfill({ json: { relay: 46, players: 3, reconnected: true } });
  });
  await dm.getByText("Sign in", { exact: true }).click();
  await dm.getByText(/Player tunnel registered/).waitFor();
  await dm.getByRole("button", { name: "Test connection" }).click();
  await dm.getByText(/address has not resolved yet/).waitFor();
  await dm.getByRole("button", { name: "Test connection" }).click();
  await dm.getByText(/Player connection verified/).waitFor();
  await dm.getByText(/Three guests verified movement/).waitFor();
  await dm.unroute("**/api/hosting");
  await dm.unroute("**/api/check");
  await dm.getByPlaceholder("New room name").fill("Lost valley");
  assert.equal(navigations, 0);
  await dm.getByText("Create room").click();
  await dm.waitForSelector(".board");
  const r = (await (await dm.request.get(url + "/api/rooms")).json())[0];
  const inviteDialog = dm.getByRole("dialog", { name: "Invite players" });
  let nativeInviteDialogs = 0;
  const countDialog = () => nativeInviteDialogs++;
  dm.on("dialog", countDialog);
  await dm.evaluate(`Object.defineProperty(navigator.clipboard, "writeText", {
    configurable: true,
    value: () => Promise.reject(new Error("Clipboard denied")),
  })`);
  await dm.getByRole("button", { name: "Invite", exact: true }).click();
  await inviteDialog.getByText(/select and copy/i).waitFor();
  assert.equal(
    await inviteDialog.getByLabel("Invite link").inputValue(),
    url + "/join/" + r.invite,
  );
  await inviteDialog.getByRole("button", { name: "Close" }).click();
  assert.equal(nativeInviteDialogs, 0);
  await dm.route("**/api/hosting", (route) =>
    route.fulfill({ json: { home: true, origin: null } }),
  );
  await dm.getByRole("button", { name: "Invite", exact: true }).click();
  await inviteDialog.getByText(/tunnel is offline/).waitFor();
  assert.equal(await inviteDialog.getByLabel("Invite link").count(), 0);
  await dm.keyboard.press("Escape");
  await inviteDialog.waitFor({ state: "hidden" });
  await dm.unroute("**/api/hosting");
  await dm.evaluate(() => {
    delete (navigator.clipboard as any).writeText;
  });
  dm.off("dialog", countDialog);
  await pl.goto(url + "/join/" + r.invite);
  await pl.locator("#value").fill("Wizard");
  await pl.getByText("Join room").click();
  await pl.waitForSelector(".board");
  const buffer = await sharp({
    create: { width: 900, height: 600, channels: 3, background: "#ff2222" },
  })
    .png()
    .toBuffer();
  async function upload(p: typeof pl, name: string) {
    const response = p.waitForResponse((r) => r.url().includes("api/upload"));
    await p
      .locator("input[type=file]")
      .setInputFiles({ name: name + ".png", mimeType: "image/png", buffer });
    return (await response).json();
  }
  await dm.getByText("Maps", { exact: true }).click();
  const map = await upload(dm, "Cavern");
  await dm.getByText("Show to party").waitFor();
  assert.match(await pl.locator(".sceneName").innerText(), /Blank tabletop/);
  const denied = async (id: string) =>
    assert.equal(
      (await pl.request.get(url + "/api/image/" + r.id + "/" + id)).status(),
      403,
    );
  await denied(map.id);
  const masked = pl.waitForResponse((r) => r.url().includes("/api/tile/"));
  await dm.getByText("Show to party").click();
  const tile = await masked;
  assert.ok((await sharp(await tile.body()).stats()).channels[0].max < 50);
  await dm.getByText("Tokens", { exact: true }).click();
  const tok = await upload(dm, "Dragon");
  await dm.getByText("Place token · Cancel").waitFor();
  await dm.locator(".board").click({ position: { x: 300, y: 300 } });
  await dm.waitForSelector(".piece");
  await denied(tok.id);
  assert.equal(await pl.locator(".piece").count(), 0);
  const previewResponse = dm.waitForResponse((r) =>
    new URL(r.url()).searchParams.get("player") === "1",
  );
  await dm.getByTitle("Player view").click();
  assert.ok(
    (await sharp(await (await previewResponse).body()).stats()).channels[0]
      .max < 50,
  );
  assert.equal(await dm.locator(".piece").count(), 0);
  await dm.getByText("Exit player view").click();
  await dm.getByLabel("Search assets").fill("missing");
  assert.equal(await dm.locator(".assetCard").count(), 0);
  await dm.getByLabel("Search assets").fill("dragon");
  await dm.locator(".assetCard").waitFor();
  await dm.locator('[title="Fog"]').click();
  const partial = pl.waitForResponse(
    (r) => r.url().includes("/api/tile/") && r.url() !== tile.url(),
  );
  await dm.locator(".board").click({ position: { x: 175, y: 250 } });
  const red = (await sharp(await (await partial).body()).stats()).channels[0];
  assert.ok(red.min < 50 && red.max > 200);
  await denied(tok.id);
  await dm.getByText("Reveal all").click();
  await pl.waitForSelector(".piece");
  assert.equal((await pl.request.get(tile.url())).status(), 403);
  const piece = pl.locator(".piece").first();
  const box = await piece.boundingBox();
  assert.ok(box);
  await pl.mouse.move(box.x + 10, box.y + 10);
  await pl.mouse.down();
  await pl.mouse.move(box.x + 10 + box.width * 6, box.y + 10, { steps: 10 });
  await pl.mouse.up();
  await pl.waitForTimeout(300);
  assert.ok(
    Math.abs((await piece.boundingBox())!.x - box.x - 6 * box.width) < 2,
  );
  // Exercise server permissions independently of disabled UI controls.
  const connect = async (page: typeof dm) => {
    const sid = (await page.context().cookies()).find(
      (c) => c.name === "sid",
    )!.value;
    const sock = io(url, {
      extraHeaders: { Cookie: "sid=" + sid },
      transports: ["websocket"],
      auth: { room: r.id },
      forceNew: true,
      reconnection: false,
    });
    const view = await new Promise<any>((ok) => sock.once("view", ok));
    return { sock, view };
  };
  const host = await connect(dm),
    guest = await connect(pl);
  const scene = guest.view.scene.id,
    target = guest.view.scene.tokens[0];
  const privateScene = url + "/api/scene/" + r.id + "/" + scene + "/";
  for (const kind of ["export", "thumb"])
    assert.equal((await pl.request.get(privateScene + kind)).status(), 403);
  const thumb = await dm.request.get(privateScene + "thumb");
  assert.equal(thumb.status(), 200);
  assert.equal((await sharp(await thumb.body()).metadata()).format, "webp");
  const download = await dm.request.get(privateScene + "export");
  assert.equal(download.status(), 200);
  assert.equal(
    (await download.body()).subarray(0, 20).toString(),
    "Transferred/table.db",
  );
  const reject = async (data: any, reason: RegExp) => {
    const error = new Promise<string>((ok) => guest.sock.once("problem", ok));
    guest.sock.emit("act", { scene, ...data });
    assert.match(await error, reason);
  };
  await reject({ type: "batch", action: "remove", ids: [target.id] }, /denied/);
  await reject({ type: "undo" }, /denied/);
  for (const type of [
    "permission",
    "lighting",
    "duplicateScene",
    "saveUnit",
    "prepare",
    "deploy",
    "edition",
    "form",
    "gameLog",
    "forget",
  ]) {
    await reject({ type, op: "clear", id: target.id }, /denied/);
  }
  await reject({ type: "focus", x: 2, y: 3 }, /denied/);
  await reject({ type: "fog", all: true, hide: true }, /denied/);
  await reject(
    {
      type: "stage",
      update: { kind: "Map", asset: host.view.scene.map, x: 1, y: 1 },
    },
    /denied/,
  );
  const editLayer = async (data: object) => {
    const seen = Promise.all(
      [host, guest].map(
        ({ sock }) =>
          new Promise<any>((ok, fail) => {
            const timer = setTimeout(
              () => fail(Error("Layer refresh timeout")),
              5000,
            );
            sock.once("view", (v) => {
              clearTimeout(timer);
              ok(v);
            });
          }),
      ),
    );
    host.sock.emit("act", { scene, type: "stage", ...data });
    return seen;
  };
  const [privateView, filtered] = await editLayer({
    update: {
      kind: "Map",
      asset: host.view.scene.map,
      x: 2,
      y: 2,
      width: 2,
      hidden: true,
    },
  });
  const layer = privateView.scene.stage.at(-1);
  assert.equal(layer.kind, "Map");
  assert.equal(filtered.scene.stage.length, 0);
  assert.equal(filtered.scene.map, "masked");
  assert.ok(!JSON.stringify(filtered).includes(layer.asset));
  await editLayer({ key: layer.key, op: "remove" });
  const preview = new Promise((ok) => guest.sock.once("motion", ok));
  host.sock.emit("act", { scene, type: "drag", id: target.id, x: 2, y: 2 });
  await preview;
  await reject({ type: "drop", id: target.id, x: 1, y: 3 }, /Another player/);
  host.sock.disconnect();
  await dm.locator("[title=Select]").click();
  await dm.locator(".piece").click();
  await dm.getByText("Label", { exact: true }).click();
  await pl.locator(".tokenLabel").waitFor();
  await dm.getByLabel("Who can move").selectOption(guest.view.me);
  await dm.locator('[title="Lock or unlock"]').click();
  await pl.waitForSelector(".piece svg");
  await reject({ type: "drop", id: target.id, x: 1, y: 3 }, /unavailable/);
  guest.sock.disconnect();
  await pl.locator(".piece").tap();
  assert.equal(await pl.locator("[title=Remove]").count(), 0);
  await upload(pl, "Fighter");
  await pl.getByText("Place token · Cancel").waitFor();
  await pl.locator(".board").tap({ position: { x: 130, y: 125 } });
  await dm.locator(".piece").nth(1).waitFor();
  await pl.locator("[title=Draw]").click();
  const mapBox = (await pl.locator(".board").boundingBox())!;
  await pl.mouse.move(mapBox.x + 170, mapBox.y + 230);
  await pl.mouse.down();
  await pl.mouse.move(mapBox.x + 280, mapBox.y + 250, { steps: 10 });
  await pl.mouse.up();
  await dm.locator("g[data-id]").waitFor();
  await pl.locator("[title=Ping]").click();
  await pl.locator(".board").tap({ position: { x: 175, y: 250 } });
  await dm.locator(".ping").waitFor();
  await pl.waitForTimeout(700);
  await pl.screenshot({ path: dir + "/board.png" });
  // Verify a group edit as observed by a separate player.
  await dm.locator(".piece[title=Fighter]").click({ modifiers: ["Shift"] });
  await dm.getByText("2 selected", { exact: false }).first().waitFor();
  await dm.getByLabel("Selected condition").selectOption("Prone");
  await dm.getByText("Add condition", { exact: true }).click();
  await pl
    .locator(".conditionBadge")
    .filter({ hasText: "Prone" })
    .nth(1)
    .waitFor();
  await dm.getByText("Remove condition", { exact: true }).click();
  await pl
    .locator(".conditionBadge")
    .filter({ hasText: "Prone" })
    .first()
    .waitFor({ state: "detached" });
  await dm.getByText("Roll selected initiative").click();
  const groupView = await connect(dm);
  assert.ok(
    groupView.view.tracker.entries.every((e: any) => e.initiative != null),
  );
  groupView.sock.close();
  await dm.keyboard.press("Control+c");
  await dm.keyboard.press("Control+v");
  await pl.locator(".piece").nth(3).waitFor();
  await dm.keyboard.press("Control+z");
  await pl.locator(".piece").nth(2).waitFor({ state: "detached" });
  await dm.getByTitle("Redo token change").click();
  await pl.locator(".piece").nth(3).waitFor();
  await dm.getByTitle("Undo token change").click();
  await pl.locator(".piece").nth(2).waitFor({ state: "detached" });
  await dm.locator(".piece").nth(2).waitFor({ state: "detached" });
  const startBox = (await dm.locator(".piece[title=Dragon]").boundingBox())!;
  const fighter = (await pl.locator(".piece[title=Fighter]").boundingBox())!;
  const cx = startBox.x + startBox.width / 2,
    cy = startBox.y + startBox.height / 2;
  await dm.mouse.move(cx, cy);
  await dm.mouse.down();
  await dm.mouse.move(cx + startBox.width * 2, cy, { steps: 5 });
  await dm.mouse.up();
  await pl.waitForFunction(
    (left) =>
      document.querySelector(".piece[title=Fighter]")!.getBoundingClientRect()
        .x > left,
    fighter.x + fighter.width,
  );
  await dm.getByTitle("Undo token change").click();
  await pl.waitForFunction(
    (left) =>
      Math.abs(
        document.querySelector(".piece[title=Fighter]")!.getBoundingClientRect()
          .x - left,
      ) < 1,
    fighter.x,
  );
  await dm.getByTitle("Center party on my view").click();
  await pl.locator(".ping").waitFor();
  await dm.keyboard.press("Escape");
  await dm.locator(".piece[title=Dragon]").click();
  await dm.getByTitle("Lock or unlock").click();
  await pl.locator(".piece svg").waitFor({ state: "detached" });
  const other = await b.newPage();
  const joined = await other.request.post(url + "/api/join", {
    data: { invite: r.invite, name: "Scout" },
  });
  assert.ok(joined.ok());
  const outsider = await connect(other);
  const deniedMove = new Promise((ok) => outsider.sock.once("problem", ok));
  outsider.sock.emit("act", { scene, type: "drop", id: target.id, x: 2, y: 3 });
  assert.equal(await deniedMove, "Token unavailable");
  outsider.sock.close();
  await other.close();
  await dm.getByTitle("Lock or unlock").click();
  await pl.waitForSelector(".piece svg");
  const observers: (typeof dm)[] = [];
  // All device classes follow the same player link, without DM credentials.
  for (const [width, height] of [
    [1366, 768],
    [768, 1024],
    [390, 844],
    [844, 390],
    [320, 568],
  ]) {
    const mobile = width < 1000;
    const device = await b.newPage({
      viewport: { width, height },
      hasTouch: mobile,
      isMobile: mobile,
    });
    device.on("pageerror", (e) => browserErrors.push(e.message));
    device.setDefaultTimeout(6000);
    await device.goto(url + "/join/" + r.invite);
    await device.locator("#value").fill("Guest " + width);
    const join = device.getByText("Join room");
    if (mobile) await join.tap();
    else await join.click();
    await device.locator(".piece").nth(1).waitFor();
    if (mobile)
      await device.locator('.board img[src*="/api/tile/"]').first().waitFor();
    await device.screenshot({ path: dir + "/player-" + width + ".png" });
    for (const button of await device
      .locator("nav button,.bottom button,header button")
      .all()) {
      const box = (await button.boundingBox())!;
      assert.ok(
        box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= width &&
          box.y + box.height <= height,
        "clipped " + width + " " + (await button.getAttribute("title")),
      );
    }
    if (width === 390) {
      await device.locator("[title=Library]").tap();
      await upload(device, "Ranger");
      await device.getByText("Place token · Cancel").waitFor();
      await device.locator("aside").waitFor({ state: "hidden" });
      const input = await device.context().newCDPSession(device);
      const gesture = async (
        type: "touchStart" | "touchMove" | "touchEnd",
        xs: number[],
        y: number,
      ) =>
        input.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: xs.map((x, id) => ({ x, y, id })),
        });
      await gesture("touchStart", [155, 235], 450);
      await gesture("touchMove", [105, 285], 450);
      await gesture("touchEnd", [], 450);
      await device.waitForFunction(
        () =>
          document.querySelector(".board")!.getBoundingClientRect().width > 500,
      );
      assert.equal(await device.locator(".piece").count(), 2);
      await device.touchscreen.tap(140, 480);
      const ranger = device.locator(".piece[title=Ranger]");
      await ranger.waitFor();
      const box = (await ranger.boundingBox())!;
      const start = box.x + box.width / 2;
      await gesture("touchStart", [start], box.y + box.height / 2);
      await gesture(
        "touchMove",
        [start + box.width * 3],
        box.y + box.height / 2,
      );
      await gesture("touchEnd", [], 0);
      await device.waitForFunction(
        (x) =>
          document
            .querySelector(".piece[title=Ranger]")!
            .getBoundingClientRect().x > x,
        box.x + 2 * box.width,
      );
      await dm.locator(".piece[title=Ranger]").waitFor();
      const position = await ranger.evaluate((el) => el.style.left);
      assert.equal(observers.length, 2);
      for (const watcher of observers) {
        await watcher.waitForFunction(
          (x) =>
            document.querySelector<HTMLElement>(".piece[title=Ranger]")?.style
              .left === x,
          position,
        );
        await watcher.reload();
        await watcher.waitForFunction(
          (x) =>
            document.querySelector<HTMLElement>(".piece[title=Ranger]")?.style
              .left === x,
          position,
        );
      }
      // Compare scene coordinates, independent of each device's zoom and camera.
      const clients = [dm, device, ...observers];
      const strokes = await Promise.all(
        clients.map((page) =>
          page
            .locator("g[data-id]")
            .first()
            .evaluate((el) => el.outerHTML),
        ),
      );
      for (const stroke of strokes) assert.equal(stroke, strokes[0]);
      await pl.locator(".board").tap({ position: { x: 175, y: 250 } });
      const pings = await Promise.all(
        clients.map((page) =>
          page.locator(".ping").evaluate((el) => [el.style.left, el.style.top]),
        ),
      );
      for (const ping of pings) assert.deepEqual(ping, pings[0]);
      await device.setViewportSize({ width: 844, height: 390 });
      await device.waitForFunction(
        () =>
          document.querySelector(".board")!.getBoundingClientRect().width < 500,
      );
      await ranger.waitFor();
    }
    if (width === 1366 || width === 768) observers.push(device);
    else await device.close();
  }
  // A named condition request belongs to the controller and DM, even across a host restart.
  const beforeRestart = await connect(pl);
  const controlled = beforeRestart.view.scene.tokens.find(
    (t: { owner: string }) => t.owner === beforeRestart.view.me,
  );
  assert.ok(controlled);
  beforeRestart.sock.emit("act", {
    scene: beforeRestart.view.scene.id,
    type: "combat",
    op: "requestReview",
    id: controlled.id,
    kind: "Condition",
    change: "Add",
    condition: "Poisoned",
  });
  await dm.locator(".reviewBell").waitFor();
  await pl.locator(".reviewBell").waitFor();
  for (const watcher of observers)
    assert.equal(await watcher.locator(".reviewBell").count(), 0);
  // A manually named original keeps its identity when copied, even across a restart.
  const source = beforeRestart.view.scene.tokens.find(
    (t: { name: string }) => t.name === "Ranger",
  );
  assert.ok(source);
  const renameHost = await connect(dm);
  async function changeToken(command: Record<string, unknown>) {
    const changed = nextView(renameHost);
    renameHost.sock.emit("act", {
      scene: beforeRestart.view.scene.id,
      ...command,
    });
    return (await changed).scene.tokens.filter((t) => t.asset === source.asset);
  }
  const pair = await changeToken({ type: "copy", id: source.id });
  assert.deepEqual(
    pair.map((t) => t.name),
    ["Ranger A", "Ranger B"],
  );
  await changeToken({ ...pair[0], type: "edit", name: "Captain Lark" });
  const trio = await changeToken({ type: "copy", id: source.id });
  assert.deepEqual(
    trio.map((t) => t.name),
    ["Captain Lark", "Ranger B", "Ranger C"],
  );
  await changeToken({ type: "remove", id: pair[1].id });
  renameHost.sock.close();
  beforeRestart.sock.close();
  for (const watcher of observers) await watcher.close();
  child.kill();
  await once(child, "exit");
  child = (await start(new URL(url).port)).server;
  await pl.waitForFunction(() => !document.querySelector(".toast"), undefined, {
    timeout: 15000,
  });
  await dm.reload();
  await dm.locator(".piece").nth(1).waitFor();
  await dm.waitForSelector(".piece svg");
  // Keep the same two live sessions while the DM changes every permission.
  const owner = await connect(dm);
  await dm.locator('.piece[title="Captain Lark"]').waitFor();
  await dm.locator('.piece[title="Ranger C"]').waitFor();
  const afterRestart = nextView(owner);
  owner.sock.emit("act", {
    scene: owner.view.scene.id,
    type: "copy",
    id: source.id,
  });
  assert.deepEqual(
    (await afterRestart).scene.tokens
      .filter((t) => t.asset === source.asset)
      .map((t) => t.name),
    ["Captain Lark", "Ranger C", "Ranger D"],
  );
  const wizard = await connect(pl);
  const unit = wizard.view.scene.tokens.find(
    (t: { owner: string }) => t.owner === wizard.view.me,
  );
  assert.ok(unit);
  const sendAndCheck = async (
    actor: typeof owner,
    command: Record<string, unknown>,
    denied = false,
  ) => {
    const socket = actor.sock;
    const reply = await new Promise<any>((ok, fail) => {
      const timer = setTimeout(() => {
        clear();
        fail(Error("No result for " + JSON.stringify(command)));
      }, 5000);
      function clear() {
        clearTimeout(timer);
        socket.off("problem", error);
        wizard.sock.off("view", view);
      }
      function error(reason: string) {
        clear();
        if (denied && reason === "Access denied") ok(undefined);
        else fail(Error(reason));
      }
      function view(v: any) {
        clear();
        if (denied)
          fail(Error("Accepted disabled action " + JSON.stringify(command)));
        else ok(v);
      }
      socket.once("problem", error);
      wizard.sock.once("view", view);
      socket.emit("act", { scene: wizard.view.scene.id, ...command });
    });
    return reply;
  };
  const permit = async (key: string, value: boolean) => {
    const seen = await sendAndCheck(owner, { type: "permission", key, value });
    assert.equal(seen.permissions[key], value);
  };
  function nextView(
    { sock }: typeof owner,
    matches: (view: View) => boolean = () => true,
  ) {
    return new Promise<View>((resolve, reject) => {
      function received(view: View) {
        if (!matches(view)) return;
        clearTimeout(timer);
        sock.off("view", received);
        resolve(view);
      }
      const timer = setTimeout(() => {
        sock.off("view", received);
        reject(Error("Timed out waiting for room view"));
      }, 5000);
      sock.on("view", received);
    });
  }
  const requestUpload = () =>
    pl.request.post(url + "/api/upload/" + r.id + "/token", {
      multipart: { file: { name: "Test.png", mimeType: "image/png", buffer } },
    });
  await permit("upload", false);
  assert.equal((await requestUpload()).status(), 403);
  await permit("upload", true);
  const pendingRequest = wizard.view.tracker.reviews[0];
  assert.match(pendingRequest.message, /Add · Poisoned/);
  assert.equal(owner.view.tracker.reviews[0].key, pendingRequest.key);
  assert.equal(
    wizard.view.tracker.entries.find((e: { id: string }) => e.id === unit.id)
      .stats.conditions,
    undefined,
  );
  await permit("stats", false);
  const dismiss = {
    type: "combat",
    op: "reviewed",
    id: unit.id,
    key: pendingRequest.key,
  };
  await sendAndCheck(wizard, dismiss, true);
  await permit("stats", true);
  const dismissed = await sendAndCheck(wizard, dismiss);
  assert.deepEqual(dismissed.tracker.reviews, []);
  assert.equal(
    dismissed.tracker.entries.find((e: { id: string }) => e.id === unit.id)
      .stats.conditions,
    undefined,
  );
  await dm.locator(".reviewBell").waitFor({ state: "detached" });
  console.log("Condition request privacy, restart and manual dismissal passed");
  const uploaded = nextView(wizard);
  assert.equal((await requestUpload()).status(), 200);
  assert.ok((await uploaded).assets.some((a) => a.name === "Test"));
  const point = { x: unit.x, y: unit.y };
  const checkAction = async (key: string, command: Record<string, unknown>) => {
    await permit(key, false);
    await sendAndCheck(wizard, command, true);
    await permit(key, true);
    return sendAndCheck(wizard, command);
  };
  const drag = { type: "drop", id: unit.id, x: unit.x + 1, y: unit.y };
  const afterMove = await checkAction("move", drag);
  assert.ok(
    afterMove.scene.tokens.some(
      (t: { id: string; x: number }) => t.id === unit.id && t.x === unit.x + 1,
    ),
  );
  const drawing = await checkAction("draw", {
    type: "draw",
    points: [point, { x: point.x + 1, y: point.y }],
    width: 3,
    color: "#123456",
    shape: "Line",
  });
  assert.equal(drawing.scene.ink.at(-1).color, "#123456");
  const shared = await checkAction("share", {
    type: "pin",
    shape: "Circle",
    target: point,
    size: 5,
    id: unit.id,
    name: "Visibility test",
  });
  assert.equal(shared.scene.effects.at(-1).name, "Visibility test");
  await sendAndCheck(owner, { type: "combat", op: "reset" });
  const stats = await checkAction("stats", {
    type: "combat",
    op: "field",
    id: unit.id,
    key: "temp",
    value: 7,
  });
  assert.equal(
    stats.tracker.entries.find((e: { id: string }) => e.id === unit.id).stats
      .temp,
    7,
  );
  await sendAndCheck(owner, {
    type: "combat",
    op: "set",
    id: unit.id,
    value: 20,
  });
  const started = await sendAndCheck(owner, { type: "combat", op: "start" });
  assert.equal(started.tracker.active, unit.id);
  const ended = await checkAction("endTurn", {
    type: "combat",
    op: "endTurn",
    id: unit.id,
    round: started.tracker.round,
  });
  assert.equal(ended.tracker.round, started.tracker.round + 1);
  const reviewBeforePreview = await sendAndCheck(owner, {
    type: "combat",
    op: "requestReview",
    id: unit.id,
    kind: "Damage",
    amount: 6,
  });
  const liveRequest = reviewBeforePreview.tracker.reviews[0];
  assert.match(liveRequest.message, /Damage · 6/);
  // Changing the DM's preview must not switch players or reset the encounter.
  const sceneSwitch = async (type: string, scene: string, id?: string) => {
    const update = Promise.all([nextView(owner), nextView(wizard)]);
    owner.sock.emit("act", { scene, type, id });
    const [hostState, playerState] = await update;
    return { hostState, playerState };
  };
  const blank = await sceneSwitch("new", scene);
  const blankScene = blank.hostState.scene.id;
  assert.notEqual(blankScene, scene);
  assert.equal(blank.playerState.scene.id, scene);
  assert.equal(blank.playerState.tracker.round, ended.tracker.round);
  assert.equal(blank.playerState.tracker.reviews?.[0].key, liveRequest.key);
  assert.ok(!JSON.stringify(blank.hostState).includes(liveRequest.key));
  const published = await sceneSwitch("live", blankScene);
  assert.equal(published.playerState.scene.id, blankScene);
  assert.equal(published.playerState.tracker.round, 0);
  assert.equal(published.playerState.scene.tokens.length, 0);
  const restored = await sceneSwitch("preview", blankScene, scene);
  assert.equal(restored.playerState.scene.id, blankScene);
  assert.ok(!JSON.stringify(restored.playerState).includes(liveRequest.key));
  assert.ok(
    restored.hostState.tracker.reviews?.some((r) => r.key === liveRequest.key),
  );
  const back = await sceneSwitch("live", scene);
  assert.equal(back.playerState.tracker.active, unit.id);
  assert.equal(back.playerState.tracker.round, ended.tracker.round);
  const completed = nextView(owner);
  const afterReview = await sendAndCheck(wizard, {
    type: "combat",
    op: "reviewed",
    id: unit.id,
    key: liveRequest.key,
  });
  assert.ok(!JSON.stringify(await completed).includes(liveRequest.key));
  assert.ok(!JSON.stringify(afterReview).includes(liveRequest.key));
  assert.equal(
    afterReview.tracker.entries.find((e: any) => e.id === unit.id).stats.hp,
    reviewBeforePreview.tracker.entries.find((e: any) => e.id === unit.id).stats
      .hp,
  );
  await sendAndCheck(owner, { type: "combat", op: "end" });
  console.log("Private preview and live combat scene switching passed");

  await dm.getByText("Creatures", { exact: true }).click();
  const base = {
    name: "Marsh caller",
    dex: 14,
    type: "fey",
    size: ["M"],
    environment: ["swamp"],
    cr: "2",
    source: "TEST",
    spellcasting: [{ name: "Magic" }],
  };
  const monster = [
    base,
    ...Object.entries({
      type: "beast",
      size: ["L"],
      environment: ["forest"],
      cr: "1/2",
      source: "ALT",
      spellcasting: [],
    }).map(([key, value]) => ({ ...base, name: "Other " + key, [key]: value })),
  ];
  const file = (data: unknown) => ({
    name: "fixture.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await dm.getByLabel("Or load bestiary JSON").setInputFiles(file({ monster }));
  const results = dm.locator("aside .order button");
  await results.nth(6).waitFor();
  for (const [key, value] of Object.entries({
    kind: "fey",
    source: "TEST",
    cr: "2",
    environment: "swamp",
  })) {
    await dm.locator('select[aria-label="' + key + '"]').selectOption(value);
  }
  await dm.getByLabel("Filter creatures").fill("size1");
  await dm.getByRole("button", { name: "Spellcasters" }).click();
  assert.equal(await results.count(), 1);
  assert.match(await results.first().innerText(), /Marsh caller/);
  await dm.getByLabel("Minimum CR").selectOption("1/2");
  await dm.getByLabel("Maximum CR").selectOption("2");
  assert.equal(await results.count(), 2);
  await dm.getByLabel("Maximum CR").selectOption("1");
  assert.match(await results.first().innerText(), /Other cr/);
  await dm.getByText("Combat", { exact: true }).click();
  await dm.getByText("Creatures", { exact: true }).click();
  await dm.getByLabel("Or load bestiary JSON").setInputFiles(file({ monster }));
  await results.first().waitFor();
  assert.equal(await results.count(), 1);
  assert.equal(await dm.getByLabel("Filter creatures").inputValue(), "size1");
  assert.equal(await dm.getByLabel("Minimum CR").inputValue(), "1/2");
  await dm.getByText("Clear filters").click();
  assert.equal(await results.count(), 7);
  const editionSample = {
    monster: [
      { ...base, name: "Wolf 2014", source: "MM" },
      { ...base, name: "Wolf 2024", source: "XMM" },
      {
        name: "Lost wolf",
        source: "Test",
        _copy: { name: "Ghost", source: "MM" },
      },
    ],
  };
  await dm
    .getByLabel("Or load bestiary JSON")
    .setInputFiles(file(editionSample));
  await dm.getByText("Skipped records · 1").click();
  await dm.getByText(/Missing base MM\/Ghost/).waitFor();
  assert.equal(await results.count(), 1);
  assert.match(await results.first().innerText(), /Wolf 2024/);
  await sendAndCheck(owner, { type: "edition", legacy: true });
  await results.filter({ hasText: "Wolf 2014" }).waitFor();
  assert.equal(await results.count(), 1);
  await sendAndCheck(owner, { type: "edition", legacy: false });
  await results.filter({ hasText: "Wolf 2024" }).waitFor();
  const prepared = dm
    .locator("details")
    .filter({ hasText: "Prepared encounter" });
  await prepared.locator("summary").click();
  const importFile = prepared.locator('input[type="file"]');
  const placeGroup = prepared.getByText("Place hidden group");
  await importFile.setInputFiles(file([{ name: "Missing", x: 2, y: 3 }]));
  await placeGroup.waitFor();
  assert.ok(await placeGroup.isDisabled());
  await dm.getByLabel("Unit name").fill("Watchman");
  await dm.getByLabel("Tags", { exact: true }).fill("Town, Guard");
  await dm
    .getByPlaceholder(/Bite/)
    .fill(
      "Strike [1d20+5] reach 5 ft\nHit: [1d6+3]\nBlade [1d20+4] [1d4] or Bow [1d20+4] [1d8]",
    );
  await dm.getByText("Save creature", { exact: true }).click();
  await dm.getByText("Place Watchman", { exact: true }).waitFor();
  await dm.getByRole("button", { name: "#Town" }).click();
  assert.equal(
    await dm.getByPlaceholder("Search collection").inputValue(),
    "Town",
  );
  await dm.getByPlaceholder("Search collection").fill("");
  await dm.getByText("Transfer collection").click();
  const archiveURL = url + "/api/collection/" + r.id;
  assert.equal((await pl.request.get(archiveURL)).status(), 403);
  const downloading = dm.waitForEvent("download");
  await dm.getByText("Export collection").click();
  const archive = JSON.parse(
    await readFile(await (await downloading).path(), "utf8"),
  );
  assert.equal(archive.units.length, 1);
  assert.equal(archive.units[0].tags, "Town, Guard");
  assert.match(archive.units[0].base.notes, /Strike/);
  assert.ok(archive.units[0].webp);
  const destination = await (
    await dm.request.post(url + "/api/rooms", {
      data: { action: "create", name: "Second room" },
    })
  ).json();
  const destinationUrl = url + "/api/collection/" + destination.id;
  assert.ok((await dm.request.post(destinationUrl, { data: archive })).ok());
  const reserve = { ...archive.units[0], name: "Reserve" };
  const repeated = await dm.request.post(destinationUrl, {
    data: { ...archive, units: [reserve, reserve] },
  });
  assert.equal(repeated.status(), 403);
  assert.match(await repeated.text(), /Duplicate name/);
  const reserves = Array.from({ length: 199 }, (_, i) => ({
    ...reserve,
    name: "Reserve " + (i + 1),
  }));
  assert.ok(
    (
      await dm.request.post(destinationUrl, {
        data: { ...archive, units: reserves },
      })
    ).ok(),
  );
  const full = await dm.request.post(destinationUrl, {
    data: { ...archive, units: [reserve] },
  });
  assert.equal(full.status(), 403);
  assert.match(await full.text(), /200 units/);
  const importedCollection = await (
    await dm.request.get(destinationUrl)
  ).json();
  assert.equal(importedCollection.units.length, 200);
  assert.equal(importedCollection.units[199].name, "Reserve 199");
  const copiedUnit = importedCollection.units[0];
  assert.deepEqual(copiedUnit.base, archive.units[0].base);
  assert.deepEqual(
    await sharp(Buffer.from(copiedUnit.webp, "base64")).raw().toBuffer(),
    await sharp(Buffer.from(archive.units[0].webp, "base64")).raw().toBuffer(),
  );
  assert.equal(
    (await pl.request.post(archiveURL, { data: archive })).status(),
    403,
  );
  assert.equal(
    (await dm.request.post(archiveURL, { data: archive })).status(),
    403,
  );
  await dm.getByLabel("Forget Watchman").click();
  await dm
    .getByText("Place Watchman", { exact: true })
    .waitFor({ state: "detached" });
  const broken = {
    ...archive,
    units: [
      ...archive.units,
      { ...archive.units[0], name: "Broken", webp: "bad" },
    ],
  };
  assert.equal(
    (await dm.request.post(archiveURL, { data: broken })).status(),
    403,
  );
  assert.deepEqual((await (await dm.request.get(archiveURL)).json()).units, []);
  archive.units[0].source = "MM";
  await dm.getByLabel("Import collection").setInputFiles(file(archive));
  await dm.getByText("Place Watchman", { exact: true }).waitFor();
  const importedUnit = (await (await dm.request.get(archiveURL)).json())
    .units[0];
  assert.deepEqual(importedUnit.base, archive.units[0].base);
  assert.equal(importedUnit.tags, archive.units[0].tags);
  for (const image of [archive.units[0].webp, importedUnit.webp])
    assert.equal(
      (await sharp(Buffer.from(image, "base64")).metadata()).width,
      256,
    );
  await dm.getByText("Transfer collection").click();
  const occupiedPosition = { name: "Watchman", x: drag.x, y: drag.y };
  await importFile.setInputFiles(file([occupiedPosition, occupiedPosition]));
  await prepared.getByText(/2 imported pieces overlap each other/).waitFor();
  assert.equal(
    await prepared.getByText("Move preview to open space").count(),
    0,
  );
  const stackedOwner = nextView(owner),
    stackedPlayer = nextView(wizard);
  await prepared.getByText("Place hidden group with overlaps").click();
  const stack = (await stackedOwner).scene.tokens.filter((t) =>
    t.name.startsWith("Watchman"),
  );
  assert.equal(stack.length, 2);
  assert.ok(stack.every((t) => t.x === drag.x && t.y === drag.y));
  assert.ok(!JSON.stringify(await stackedPlayer).includes("Watchman"));
  await sendAndCheck(owner, { type: "undo" });
  await dm.locator(".piece.secret").first().waitFor({ state: "detached" });
  await importFile.setInputFiles(file([occupiedPosition]));
  await prepared.getByText("Place hidden group with overlaps").waitFor();
  await prepared.getByText("Move preview to open space").click();
  await prepared.getByText("Place hidden group", { exact: true }).waitFor();
  assert.equal(await prepared.getByText("Overlapping tokens").count(), 0);
  assert.equal(await dm.locator(".piece.secret").count(), 0);
  const edgeGroup = Array.from({ length: 100 }, (_, i) => ({
    name: "Watchman",
    x: 29 + (i % 10),
    y: 19 + Math.floor(i / 10),
  }));
  await importFile.setInputFiles(file(edgeGroup));
  await prepared.getByText(/99 of 100 outside the map/).waitFor();
  await prepared.getByText(/Watchman uses a different edition/).waitFor();
  await sendAndCheck(owner, { type: "edition", legacy: true });
  await prepared
    .getByText(/Watchman uses a different edition/)
    .waitFor({ state: "detached" });
  await sendAndCheck(owner, { type: "edition", legacy: false });
  await prepared.getByText(/Watchman uses a different edition/).waitFor();
  assert.ok(await placeGroup.isDisabled());
  await prepared.getByText("Fit group to map").click();
  assert.ok(await placeGroup.isEnabled());
  assert.equal(await prepared.locator("circle").count(), 100);
  const edgeAdded = nextView(owner),
    edgePlayer = nextView(wizard);
  await placeGroup.click();
  const edgeTokens = (await edgeAdded).scene.tokens.filter((t) =>
    t.name.startsWith("Watchman"),
  );
  assert.equal(edgeTokens.length, 100);
  assert.deepEqual(
    [0, 25, 26, 99].map((i) => edgeTokens[i].name),
    ["Watchman A", "Watchman Z", "Watchman AA", "Watchman CV"],
  );
  assert.ok(
    edgeTokens.every(
      (t) => t.x >= 20 && t.x + t.size <= 30 && t.y >= 10 && t.y + t.size <= 20,
    ),
  );
  assert.ok(!JSON.stringify(await edgePlayer).includes("Watchman"));
  await sendAndCheck(owner, { type: "undo" });
  await dm.locator(".piece.secret").first().waitFor({ state: "detached" });
  console.log(
    "Fit and undo a 100-token hidden encounter at the map edge passed",
  );
  const positions = [
    { name: "Watchman", x: 2, y: 3 },
    { name: "Watchman", x: 5, y: 6, customName: "West gate lookout" },
  ];
  await importFile.setInputFiles(file(positions));
  await placeGroup.waitFor();
  await importFile.setInputFiles(file([{ name: "Watchman", x: "oops", y: 1 }]));
  await dm
    .locator("aside output")
    .filter({ hasText: "Invalid encounter" })
    .waitFor();
  assert.equal(await placeGroup.count(), 0);
  await importFile.setInputFiles(file(positions));
  await dm.getByText("Save creature", { exact: true }).click();
  await prepared.getByText("Duplicate name · Watchman").waitFor();
  assert.ok(await placeGroup.isDisabled());
  await dm.getByLabel("Forget Watchman").last().click();
  await placeGroup.click();
  await dm.locator(".piece.secret").nth(1).waitFor();
  const checkGuest = await connect(pl);
  assert.ok(!JSON.stringify(checkGuest.view).includes("Watchman"));
  checkGuest.sock.close();
  const getting = dm.waitForEvent("download");
  await prepared.getByText("Export placed creatures (2)").click();
  const downloaded = await getting;
  assert.deepEqual(
    JSON.parse(await readFile(await downloaded.path(), "utf8")),
    positions,
  );
  console.log(
    "Combined bestiary filters, missing entries, hidden deployment and encounter round trip passed",
  );
  await dm.getByText("Combat", { exact: true }).click();
  await dm
    .locator("aside .order button")
    .filter({ hasText: "Watchman A" })
    .click();
  const layerUpdate = nextView(owner);
  const maskedLayer = await sendAndCheck(owner, {
    type: "stage",
    update: { kind: "Map", asset: map.id, x: 1, y: 1, width: 5, hidden: false },
  });
  const mapLayer = (await layerUpdate).scene.stage!.at(-1)!;
  assert.equal(mapLayer.kind, "Map");
  assert.ok(!JSON.stringify(maskedLayer).includes(map.id));
  const ref = dm.getByRole("button", { name: "Action reference · 2024" });
  await ref.click();
  const searchGuide = dm.getByLabel("Search action reference");
  await searchGuide.fill("advance grapple");
  await dm.getByText("Advance grapple · House rule · action").click();
  await dm.getByText("Show 5 ft reach").click();
  await dm
    .locator(".aimTitle")
    .filter({ hasText: "Advance grapple" })
    .waitFor();
  const shapeChoice = dm.getByLabel("Template shape");
  for (const [shape, element] of Object.entries({
    Range: "circle",
    Cube: "rect",
    Line: "rect",
    Cone: "path",
    Circle: "circle",
    Cylinder: "circle",
    Emanation: "circle",
  })) {
    await shapeChoice.selectOption(shape);
    await dm.locator(".aimDock").getByText("Fit", { exact: true }).click();
    const local = dm.locator(".template > line + g > " + element);
    await local.waitFor();
    assert.equal(await dm.locator("aside").isVisible(), false);
    const box = (await local.boundingBox())!,
      dock = (await dm.locator(".aimDock").boundingBox())!,
      title = (await dm.locator(".aimTitle").boundingBox())!;
    assert.ok(
      box.width > 0 &&
        box.height > 0 &&
        box.y >= title.y + title.height - 1 &&
        box.y + box.height <= dock.y + 1,
      shape + " overlaps targeting controls",
    );
    assert.equal(await pl.locator(".template > line").count(), 0);
  }
  await dm.getByText("Back", { exact: true }).click();
  await sendAndCheck(owner, { type: "stage", op: "remove", key: mapLayer.key });
  console.log("Seven local template shapes on a layered map passed");
  if ((await ref.getAttribute("aria-expanded")) === "false") await ref.click();
  await searchGuide.fill("stabilize");
  await dm.getByText("Stabilize · Action").click();
  await dm.getByText("Medicine · 1d20 unmodified").click();
  await dm
    .locator(".result")
    .filter({ hasText: "Stabilize · Medicine" })
    .first()
    .waitFor();
  await ref.click();
  const sameModifier = dm.getByRole("button", { name: "1d20+4", exact: true });
  for (const [index, expected, wrong] of [
    [0, "1d4", "1d8"],
    [1, "1d8", "1d4"],
  ] as const) {
    await sameModifier.nth(index).click();
    const result = dm.locator(".result").first();
    await result.getByText("Crit " + expected, { exact: true }).waitFor();
    assert.equal(
      await result.getByText("Crit " + wrong, { exact: true }).count(),
      0,
    );
  }
  const attack = dm.getByRole("button", { name: "1d20+5", exact: true });
  for (const [key, mode] of [
    ["Shift", "advantage"],
    ["Control", "disadvantage"],
    ["Meta", "disadvantage"],
  ] as const) {
    const count = await dm.locator(".result").count();
    await attack.click({ modifiers: [key] });
    await dm.locator(".result").nth(count).waitFor();
    assert.match(
      await dm.locator(".result small").first().innerText(),
      new RegExp("1d20\\+5 " + mode + " "),
    );
  }
  await dm.locator(".result").first().getByText("Crit 1d6+3").click();
  await dm
    .locator(".result")
    .first()
    .filter({ hasText: "Watchman A · Damage" })
    .waitFor();
  assert.match(
    await dm.locator(".result small").first().innerText(),
    /1d6\+3 ×2 dice/,
  );
  assert.equal(await pl.getByText(/Watchman A/).count(), 0);
  await dm.getByLabel("Dice formula").fill("1d6+3");
  const criticalSynced = Promise.all([nextView(owner), nextView(wizard)]);
  await dm.getByRole("button", { name: "Critical", exact: true }).click();
  await criticalSynced;
  await dm
    .locator(".result")
    .first()
    .filter({ hasText: "1d6+3 ×2 dice" })
    .waitFor();
  const freshHost = nextView(owner);
  const reset = await sendAndCheck(owner, { type: "combat", op: "reset" });
  assert.equal(reset.tracker.round, 0);
  assert.ok(
    reset.tracker.entries.every(
      (e: { initiative?: number }) => e.initiative == null,
    ),
  );
  const covert = (await freshHost).scene.tokens.find(
    (t: { name: string }) => t.name === "Watchman A",
  );
  assert.ok(covert);
  const portraitReply = await dm.request.post(
    url + "/api/upload/" + r.id + "/token",
    {
      multipart: {
        file: { name: "Private filename.png", mimeType: "image/png", buffer },
      },
    },
  );
  assert.ok(portraitReply.ok());
  const decoy = (await portraitReply.json()).id;
  await denied(decoy);
  await sendAndCheck(owner, {
    type: "drop",
    id: covert.id,
    x: covert.x,
    y: covert.y,
  });
  const disguise = {
    type: "combat",
    op: "alias",
    id: covert.id,
    value: "Hooded figure",
  };
  await sendAndCheck(wizard, { ...disguise, portrait: decoy }, true);
  await sendAndCheck(owner, { ...disguise, portrait: map.id }, true);
  await dm
    .locator("aside .order button")
    .filter({ hasText: "Watchman A" })
    .click();
  await dm.getByLabel("Player-facing alias").fill(disguise.value);
  assert.equal(
    await dm.getByLabel("Player portrait", { exact: true }).inputValue(),
    "unknown",
  );
  const disguiseSaved = nextView(wizard);
  await dm.getByText("Set disguise", { exact: true }).click();
  await disguiseSaved;
  const mystery = await sendAndCheck(owner, {
    type: "combat",
    op: "hide",
    id: covert.id,
  });
  assert.ok(
    mystery.scene.tokens.some(
      (t: any) => t.id === covert.id && t.name === "Hooded figure",
    ),
  );
  assert.ok(!JSON.stringify(mystery).includes("Watchman"));
  assert.ok(
    mystery.tracker.log.some((l: any) => l.label === "Hooded figure · Roll"),
  );
  assert.ok(!JSON.stringify(mystery).includes(covert.asset));
  await denied(covert.asset);
  const portraitOf = (page: typeof pl) =>
    page.locator('.piece[title="Hooded figure"] img');
  await portraitOf(pl).evaluate((img: HTMLImageElement) => img.decode());
  assert.equal(await portraitOf(pl).getAttribute("src"), "/unknown.svg");
  await dm.getByLabel("Player portrait", { exact: true }).selectOption(decoy);
  const switched = nextView(wizard);
  await dm.getByText("Update disguise", { exact: true }).click();
  const disguised = await switched;
  assert.ok(!JSON.stringify(disguised).includes("Private filename"));
  assert.ok(!JSON.stringify(disguised).includes(covert.asset));
  await pl.waitForFunction(
    (id) =>
      document
        .querySelector<HTMLImageElement>('.piece[title="Hooded figure"] img')
        ?.src.endsWith(id),
    decoy,
  );
  assert.ok(
    (
      await dm.locator('.piece[title="Watchman A"] img').getAttribute("src")
    )?.endsWith(covert.asset),
  );
  assert.equal(
    (await pl.request.get(url + "/api/image/" + r.id + "/" + decoy)).status(),
    200,
  );
  for (const type of ["undo", "redo"]) {
    const state = await sendAndCheck(owner, { type });
    assert.equal(
      state.scene.tokens.find((t: any) => t.id === covert.id).asset,
      decoy,
    );
    await denied(covert.asset);
  }
  const disclose = nextView(wizard);
  await dm.getByText("Reveal identity", { exact: true }).click();
  const revealed = await disclose;
  assert.equal(
    revealed.scene.tokens.find((t) => t.id === covert.id)?.asset,
    covert.asset,
  );
  await denied(decoy);
  console.log(
    "Anonymous and custom portraits, DM-only artwork, map undo and reveal passed",
  );
  assert.ok(revealed.tracker.entries.some((e: any) => e.name === "Watchman A"));
  await sendAndCheck(owner, { type: "combat", op: "hide", id: covert.id });
  const roundAction = (op: string, extra = {}) =>
    sendAndCheck(owner, { type: "combat", op, ...extra });
  await roundAction("set", { id: unit.id, value: 20 });
  await roundAction("set", { id: covert.id, value: 30 });
  await roundAction("set", { id: target.id, value: 25 });
  const follow = dm.getByRole("button", { name: "Follow turns" });
  assert.equal(await follow.getAttribute("aria-pressed"), "false");
  await follow.click();
  const initialZoom = await dm
    .locator(".board")
    .evaluate((el) => getComputedStyle(el).transform.split(",")[0]);
  const firstTurn = await roundAction("start");
  await dm.waitForFunction(() => {
    const piece = document
        .querySelector(".piece.turn")
        ?.getBoundingClientRect(),
      area = document.querySelector(".area")?.getBoundingClientRect();
    return (
      piece &&
      area &&
      Math.abs(piece.x + piece.width / 2 - area.x - area.width / 2) < 3 &&
      Math.abs(piece.y + piece.height / 2 - area.y - area.height / 2) < 3
    );
  });
  await follow.click();
  assert.equal(
    await dm
      .locator(".board")
      .evaluate((el) => getComputedStyle(el).transform.split(",")[0]),
    initialZoom,
  );
  assert.equal(firstTurn.tracker.active, "");
  assert.ok(!JSON.stringify(firstTurn).includes("Watchman"));
  assert.equal(await pl.locator(".turnNotice").count(), 0);
  await roundAction("next");
  // The dragon belongs to the wizard by assignment. Remove the assignment
  // so its turn is now controlled by the DM.
  await sendAndCheck(owner, {
    type: "edit",
    id: target.id,
    name: target.name,
    size: target.size,
    angle: target.angle,
    locked: false,
    controller: "",
  });
  await pl.getByText("Up next", { exact: true }).waitFor();
  assert.equal(await dm.locator(".turnNotice").count(), 0);
  await roundAction("next");
  await pl.getByText("Your turn", { exact: true }).waitFor();

  console.log("Roll shortcuts, critical dice and visible turn notices passed");
  await roundAction("end");
  const placeAt = (id: string, x: number) =>
    sendAndCheck(owner, { type: "drop", id, x, y: 4 });
  await placeAt(unit.id, 1);
  await placeAt(target.id, 6);
  const light = (id: string, key: string, value: number) =>
    roundAction("field", { id, key, value });
  await light(unit.id, "sight", 30);
  await light(target.id, "light", 5);
  await light(target.id, "dimLight", 10);
  const lit = await sendAndCheck(owner, { type: "lighting", value: "Dark" });
  assert.ok(lit.scene.tokens.some((t: any) => t.id === target.id));
  const mapUrl = (state: any) =>
    url +
    "/api/tile/" +
    r.id +
    "/" +
    scene +
    "/" +
    state.scene.revision +
    "/0/0";
  const sample = async (page: typeof dm, state: any, extra = "") => {
    const response = await page.request.get(mapUrl(state) + extra);
    assert.ok(response.ok());
    const grid = state.scene.grid;
    return (
      await sharp(await response.body())
        .extract({
          left: Math.floor(grid.x + 6.5 * grid.size),
          top: Math.floor(grid.y + 4.5 * grid.size),
          width: 1,
          height: 1,
        })
        .raw()
        .toBuffer()
    )[0];
  };
  assert.ok((await sample(pl, lit)) > 200);
  const wallView = nextView(owner);
  const dark = await sendAndCheck(owner, {
    type: "stage",
    update: { kind: "Wall", x: 4, y: 0, end: { x: 4, y: 12 } },
  });
  const wall = (await wallView).scene.stage!.at(-1)!;
  assert.ok(!dark.scene.tokens.some((t: any) => t.id === target.id));
  assert.ok((await sample(pl, dark)) < 50);
  await denied(target.asset);
  assert.equal((await pl.request.get(mapUrl(lit))).status(), 403);
  const spectator = await b.newPage();
  assert.ok(
    (
      await spectator.request.post(url + "/api/join", {
        data: { invite: r.invite, name: "Observer" },
      })
    ).ok(),
  );
  const isolated = await connect(spectator);
  assert.equal(isolated.view.scene.tokens.length, 0);
  assert.ok(
    (await sample(
      spectator,
      dark,
      "?viewer=" + encodeURIComponent(wizard.view.me),
    )) < 50,
  );
  const observerLeft = nextView(
    wizard,
    (view) => !view.people.some((p) => p.id === isolated.view.me),
  );
  isolated.sock.close();
  await spectator.close();
  await observerLeft;
  const windowView = await sendAndCheck(owner, {
    type: "stage",
    key: wall.key,
    update: { kind: "Window" },
  });
  assert.ok((await sample(pl, windowView)) > 200);
  const fogged = await sendAndCheck(owner, {
    type: "fog",
    hide: true,
    keys: ["6,4"],
  });
  assert.ok((await sample(pl, fogged)) < 50);
  await denied(target.asset);
  await sendAndCheck(owner, { type: "fog", hide: false, keys: ["6,4"] });
  await dm
    .locator("aside .order button")
    .filter({ hasText: unit.name })
    .first()
    .click();
  await dm.getByText("Light and senses", { exact: true }).click();
  assert.equal(
    await dm.getByLabel("Darkvision (ft)", { exact: true }).inputValue(),
    "30",
  );
  await dm.getByText("Show my range overlay").click();
  await dm.locator(".visionRanges").waitFor();
  assert.equal(await pl.locator(".visionRanges").count(), 0);
  await dm.getByText("Hide my range overlay").click();
  await sendAndCheck(owner, { type: "lighting", value: "Bright" });
  console.log(
    "Private vision overlay, viewer isolation, wall, window and manual fog tile checks passed",
  );
  const transform = { type: "form", id: unit.id, asset: covert.asset };
  await sendAndCheck(wizard, transform, true);
  await denied(covert.asset);
  await dm.locator(".forms summary").click();
  await dm.getByLabel("Preview saved form").selectOption(covert.asset);
  const sharedPreview = nextView(wizard);
  await dm.getByText("Share stats and art with controller").click();
  const restricted = await sharedPreview;
  assert.equal(restricted.collection, undefined);
  assert.ok(restricted.formOptions);
  assert.deepEqual(Object.keys(restricted.formOptions), [unit.id]);
  assert.equal(restricted.formOptions[unit.id].length, 1);
  assert.equal(restricted.formOptions[unit.id][0].base.notes, undefined);
  await sendAndCheck(wizard, { ...transform, id: target.id }, true);
  await sendAndCheck(owner, { type: "permission", key: "stats", value: false });
  await sendAndCheck(wizard, transform, true);
  await denied(covert.asset);
  await sendAndCheck(owner, { type: "permission", key: "stats", value: true });
  if (!(await pl.locator("aside").isVisible()))
    await pl.locator("[title=Library]").tap();
  await pl.getByText("Combat", { exact: true }).tap();
  await pl
    .locator("aside .order button")
    .filter({ hasText: unit.name })
    .first()
    .tap();
  await pl.locator(".forms summary").tap();
  await pl.getByLabel("Preview saved form").selectOption(covert.asset);
  await pl
    .locator(".formPreview img")
    .evaluate((img: HTMLImageElement) => img.decode());
  const applied = nextView(wizard);
  await pl.getByText("Apply form", { exact: true }).tap();
  assert.equal(
    (await applied).scene.tokens.find((t: any) => t.id === unit.id)!.asset,
    covert.asset,
  );
  const reverted = nextView(wizard);
  await pl.getByText(/Restore original · Watchman/).tap();
  assert.equal(
    (await reverted).scene.tokens.find((t: any) => t.id === unit.id)!.asset,
    unit.asset,
  );
  const revoked = nextView(wizard);
  await dm.getByText("Revoke controller access").click();
  assert.deepEqual((await revoked).formOptions, {});
  await denied(covert.asset);
  await sendAndCheck(wizard, transform, true);
  console.log(
    "Mobile controller preview, saved form, restore and revocation passed",
  );
  await dm.getByText("Tools", { exact: true }).click();
  const dmTools = dm.locator("aside .combat");
  const switchTool = async (name: string) => {
    await dmTools.getByRole("button", { name, exact: true }).click();
    await dmTools.getByText("Token-specific controls", { exact: true }).click();
  };
  await dmTools.getByText("Token-specific controls", { exact: true }).click();
  await dmTools.getByLabel("Participant").selectOption(unit.id);
  await switchTool("Chase");
  const roleSaved = nextView(wizard);
  await dmTools.getByLabel("Chase role").selectOption("Pursuer");
  assert.ok(!JSON.stringify(await roleSaved).includes("Pursuer"));
  await switchTool("Naval");
  await dmTools.getByText("Officers and stations").click();
  const officerSaved = nextView(wizard);
  await dmTools
    .getByRole("textbox", { name: "Captain", exact: true })
    .fill("Private skipper");
  await dmTools.getByRole("textbox", { name: "Captain", exact: true }).blur();
  assert.ok(!JSON.stringify(await officerSaved).includes("Private skipper"));
  await dmTools.getByLabel("Station order").selectOption("Aim");
  await dm.route("**/data/vehicles.json", (route) =>
    route.fulfill({
      json: {
        vehicle: [
          {
            name: "Private cutter",
            source: "TEST",
            hull: { ac: 15, hp: 40 },
            weapon: [{ name: "Dart", entries: ["{@damage 1d8}"] }],
          },
        ],
      },
    }),
  );
  const navalCatalogue = dmTools
    .locator(".readyKits:visible details.toolReference")
    .filter({
      has: dm.locator("summary", { hasText: "Naval source catalogue" }),
    });
  await navalCatalogue.locator("summary:visible").click();
  await navalCatalogue.getByText("Load from 5etools", { exact: true }).click();
  await navalCatalogue.getByLabel("Reference entry").selectOption({ index: 1 });
  await navalCatalogue
    .locator(".referenceText")
    .filter({ hasText: "HP 40" })
    .waitFor();
  const shipRoll = nextView(wizard);
  await navalCatalogue.getByText("Roll 1d8", { exact: true }).click();
  assert.ok(!JSON.stringify(await shipRoll).includes("Private cutter"));
  await switchTool("Mass combat");
  const rosterSaved = nextView(wizard);
  await dmTools.getByLabel("Formation roster").fill("Three hidden archers");
  await dmTools.getByLabel("Formation roster").blur();
  assert.ok(
    !JSON.stringify(await rosterSaved).includes("Three hidden archers"),
  );
  await switchTool("Chase");
  assert.equal(await dmTools.getByLabel("Chase role").inputValue(), "Pursuer");
  await switchTool("Naval");
  await dmTools.getByText("Officers and stations").click();
  assert.equal(
    await dmTools
      .getByRole("textbox", { name: "Captain", exact: true })
      .inputValue(),
    "Private skipper",
  );
  assert.equal(await dmTools.getByLabel("Station order").inputValue(), "Aim");
  await switchTool("Mass combat");
  assert.equal(
    await dmTools.getByLabel("Formation roster").inputValue(),
    "Three hidden archers",
  );
  console.log(
    "Private chase, ship reference, officers, station orders and formation roster passed",
  );
  owner.sock.close();
  wizard.sock.close();
  console.log("All six live player permission switches passed");
  const rotated = await dm.request.post(url + "/api/rooms", {
    data: { action: "rotate", id: r.id },
  });
  assert.ok(rotated.ok());
  await pl.getByText("Access ended. Return home").waitFor();
  const old = await pl.request.post(url + "/api/join", {
    data: { invite: r.invite, name: "Guest" },
  });
  assert.equal(old.status(), 403);
  assert.deepEqual(browserErrors, []);
  console.log("Device, session and restart checks passed");
} finally {
  await b.close();
  child.kill();
}

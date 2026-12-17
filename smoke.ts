import { chromium } from "playwright";
import sharp from "sharp";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { io } from "socket.io-client";
import { once } from "node:events";
const password = randomUUID(),
  url = "http://localhost:3719",
  dir = "data/test-" + randomUUID();
async function start() {
  const child = spawn(process.execPath, ["--import", "tsx", "server.ts"], {
    env: {
      ...process.env,
      PUBLIC_URL: "",
      CODEX_PREVIEW_HOST: "table.example.test",
      PORT: "3719",
      DATA_DIR: dir,
      DM_PASSWORD: password,
    },
    stdio: "inherit",
  });
  for (let i = 0; i < 80; i++) {
    if (
      await fetch(url + "/health").then(
        (r) => r.ok,
        () => false,
      )
    )
      return child;
    await new Promise((r) => setTimeout(r, 150));
  }
  child.kill();
  throw Error("Startup failed");
}
let child = await start();
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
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
  for (const p of [dm, pl]) {
    p.setDefaultTimeout(5000);
    p.on("pageerror", console.error);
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
  await dm.getByText("Sign in", { exact: true }).click();
  await dm.getByPlaceholder("New room name").fill("Lost valley");
  assert.equal(navigations, 0);
  await dm.getByText("Create room").click();
  await dm.waitForSelector(".board");
  const r = (await (await dm.request.get(url + "/api/rooms")).json())[0];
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
  const reject = async (data: any, reason: RegExp) => {
    const error = new Promise<string>((ok) => guest.sock.once("problem", ok));
    guest.sock.emit("act", { scene, ...data });
    assert.match(await error, reason);
  };
  await reject({ type: "fog", all: true, hide: true }, /denied/);
  const preview = new Promise((ok) => guest.sock.once("motion", ok));
  host.sock.emit("act", { scene, type: "drag", id: target.id, x: 2, y: 2 });
  await preview;
  await reject({ type: "drop", id: target.id, x: 1, y: 3 }, /Another player/);
  host.sock.disconnect();
  await dm.locator("[title=Select]").click();
  await dm.locator(".piece").click();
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
  child.kill();
  await once(child, "exit");
  child = await start();
  await dm.reload();
  await dm.locator(".piece").nth(1).waitFor();
  await dm.waitForSelector(".piece svg");
  console.log("Session and restart checks passed");
} finally {
  await b.close();
  child.kill();
}

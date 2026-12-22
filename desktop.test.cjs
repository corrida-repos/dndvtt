const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { mkdirSync, rmSync } = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { _electron } = require("playwright");

test(
  "desktop exposes a native Beyond bridge, opens the dashboard, and stops its host",
  { skip: process.platform !== "win32", timeout: 45000 },
  async (t) => {
    const data = path.join(os.tmpdir(), "waystone-electron-" + randomUUID());
    mkdirSync(data, { recursive: true });
    let desktop;
    t.after(async () => {
      if (desktop) await desktop.close();
      rmSync(data, { recursive: true, force: true });
    });

    desktop = await _electron.launch({
      args: [path.resolve(".")],
      env: {
        ...process.env,
        WAYSTONE_NODE_PATH: process.execPath,
        WAYSTONE_PORT: "0",
        WAYSTONE_DATA_DIR: path.join(data, "data"),
        WAYSTONE_BACKUP_DIR: path.join(data, "backups"),
        WAYSTONE_USER_DATA_DIR: path.join(data, "user-data"),
        WAYSTONE_SKIP_EXTENSION_SETUP_NOTICE: "1",
        CLOUDFLARED: path.join(data, "cloudflared.exe"),
      },
    });
    const page = await desktop.firstWindow();
    await page.waitForFunction(
      () => location.hostname === "127.0.0.1" && location.pathname === "/",
    );
    await page.getByRole("heading", { name: "Your rooms" }).waitFor();
    const port = new URL(page.url()).port;

    assert.equal(
      await page.evaluate(() => typeof window.waystoneNative?.connect),
      "function",
      "the desktop dashboard should expose the native Beyond bridge",
    );
    assert.equal(
      await page.evaluate(() => typeof window.waystoneNative?.send),
      "function",
      "the native reader should be able to send bridge updates",
    );
    const connected = await page.evaluate(() =>
      window.waystoneNative.connect({
        campaign: "300",
        code: "fixture",
      }),
    );
    assert.equal(connected.ok, true);
    assert.equal(
      await page.evaluate(() => typeof window.waystoneNative?.close),
      "function",
      "the native Beyond session should be closable",
    );

    await desktop.close();
    desktop = undefined;

    let stopped = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      try {
        await fetch("http://127.0.0.1:" + port + "/health", {
          signal: AbortSignal.timeout(300),
        });
      } catch {
        stopped = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(stopped, "closing the desktop app should stop its local host");
  },
);

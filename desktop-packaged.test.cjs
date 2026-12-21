const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { _electron } = require("playwright");

test(
  "packaged desktop starts the bundled host and installs its extension",
  {
    skip:
      process.platform !== "win32" ||
      !existsSync(path.resolve("release", "win-unpacked", "Waystone.exe")),
    timeout: 45000,
  },
  async (t) => {
    const data = path.join(os.tmpdir(), "waystone-packaged-" + randomUUID());
    const userData = path.join(data, "user-data");
    const extensionDirectory = path.join(data, "Beyond");
    const packagedCloudflared = path.resolve(
      "release",
      "win-unpacked",
      "resources",
      "waystone",
      "cloudflared.exe",
    );
    assert.ok(existsSync(packagedCloudflared));
    mkdirSync(userData, { recursive: true });
    writeFileSync(
      path.join(userData, "settings.json"),
      JSON.stringify({
        autoUpdatesEnabled: false,
        extensionUpdatesEnabled: false,
        lastExtensionCheckAt: 0,
      }),
    );
    let desktop;
    t.after(async () => {
      if (desktop) await desktop.close();
      rmSync(data, { recursive: true, force: true });
    });

    desktop = await _electron.launch({
      executablePath: path.resolve("release", "win-unpacked", "Waystone.exe"),
      env: {
        ...process.env,
        WAYSTONE_PORT: "0",
        WAYSTONE_DATA_DIR: path.join(data, "data"),
        WAYSTONE_BACKUP_DIR: path.join(data, "backups"),
        WAYSTONE_USER_DATA_DIR: userData,
        WAYSTONE_EXTENSION_DIR: extensionDirectory,
        WAYSTONE_SKIP_EXTENSION_SETUP_NOTICE: "1",
        WAYSTONE_SKIP_EXTENSION_UPDATE_NOTICE: "1",
        CLOUDFLARED: path.join(data, "cloudflared-disabled.exe"),
      },
    });
    const page = await desktop.firstWindow();
    await page.waitForFunction(
      () => location.hostname === "127.0.0.1" && location.pathname === "/",
    );
    await page.getByRole("heading", { name: "Your rooms" }).waitFor();
    const port = new URL(page.url()).port;
    const manifest = JSON.parse(
      readFileSync(path.join(extensionDirectory, "manifest.json"), "utf8"),
    );
    assert.equal(manifest.name, "Waystone Beyond");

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
    assert.ok(stopped, "closing the packaged app should stop its local host");
  },
);

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { execFileSync } = require("node:child_process");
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

const packagedDirectory = path.resolve("release", "win-unpacked");
const executablePath = path.join(packagedDirectory, "Waystone.exe");

test(
  "packaged desktop contains its host dependencies and installs its extension",
  {
    skip: process.platform !== "win32" || !existsSync(executablePath),
    timeout: 45000,
  },
  async (t) => {
    const data = path.join(os.tmpdir(), "waystone-packaged-" + randomUUID());
    const userData = path.join(data, "user-data");
    const extensionDirectory = path.join(data, "Beyond");
    const runtimeDirectory = path.join(
      packagedDirectory,
      "resources",
      "waystone",
    );
    let desktop;
    t.after(async () => {
      if (desktop) await desktop.close();
      rmSync(data, { recursive: true, force: true });
    });
    mkdirSync(data, { recursive: true });
    const updateConfiguration = readFileSync(path.join(packagedDirectory, "resources", "app-update.yml"), "utf8");
    assert.match(updateConfiguration, /^owner: corrida-repos$/m);
    assert.match(updateConfiguration, /^repo: dndvtt$/m);
    assert.ok(
      existsSync(
        path.join(runtimeDirectory, "node_modules", "tsx", "package.json"),
      ),
      "the packaged host should include its tsx runtime dependency",
    );
    execFileSync(
      path.join(runtimeDirectory, "node.exe"),
      ["--import", "tsx", "-e", ""],
      {
        cwd: runtimeDirectory,
        env: { ...process.env, NODE_PATH: "" },
        timeout: 15000,
      },
    );
    const packagedCloudflared = path.join(runtimeDirectory, "cloudflared.exe");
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

    desktop = await _electron.launch({
      executablePath,
      env: {
        ...process.env,
        NODE_PATH: "",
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

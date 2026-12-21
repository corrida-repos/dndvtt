const assert = require("node:assert/strict");
const { createHash, randomUUID } = require("node:crypto");
const {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} = require("node:fs");
const { execFileSync } = require("node:child_process");
const { createServer } = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { _electron } = require("playwright");

function quotePowerShell(value) {
  return "'" + value.replace(/'/g, "''") + "'";
}

test(
  "desktop installs and updates Beyond, opens the dashboard, and stops its host",
  { skip: process.platform !== "win32", timeout: 45000 },
  async (t) => {
    const data = path.join(os.tmpdir(), "waystone-electron-" + randomUUID());
    mkdirSync(data, { recursive: true });
    const extensionSource = path.join(data, "next-extension");
    const extensionArchive = path.join(data, "Waystone-Beyond.zip");
    const extensionDirectory = path.join(data, "installed-extension");
    const bundledExtension = path.resolve("Waystone Beyond");
    cpSync(bundledExtension, extensionSource, { recursive: true });
    const manifestPath = path.join(extensionSource, "manifest.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    const parts = manifest.version.split(".").map(Number);
    parts[parts.length - 1]++;
    const nextVersion = parts.join(".");
    manifest.version = nextVersion;
    writeFileSync(manifestPath, JSON.stringify(manifest), "utf8");
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory(" +
          quotePowerShell(extensionSource) +
          ", " +
          quotePowerShell(extensionArchive) +
          ")",
      ],
      { stdio: "pipe" },
    );
    const archiveBytes = readFileSync(extensionArchive);
    const checksum =
      createHash("sha256").update(archiveBytes).digest("hex") +
      "  Waystone-Beyond.zip\n";
    const requests = [];
    const releaseServer = createServer((request, response) => {
      requests.push(request.url);
      if (request.url === "/releases") {
        const baseUrl = "http://127.0.0.1:" + releaseServer.address().port;
        response.setHeader("Content-Type", "application/json");
        response.end(
          JSON.stringify([
            {
              tag_name: "extension-v" + nextVersion,
              draft: false,
              prerelease: false,
              assets: [
                {
                  name: "Waystone-Beyond.zip",
                  browser_download_url: baseUrl + "/Waystone-Beyond.zip",
                },
                {
                  name: "Waystone-Beyond.zip.sha256",
                  browser_download_url: baseUrl + "/Waystone-Beyond.zip.sha256",
                },
              ],
            },
          ]),
        );
      } else if (request.url === "/Waystone-Beyond.zip") {
        response.setHeader("Content-Length", archiveBytes.length);
        response.end(archiveBytes);
      } else if (request.url === "/Waystone-Beyond.zip.sha256") {
        response.end(checksum);
      } else {
        response.writeHead(404);
        response.end();
      }
    });
    await new Promise((resolve) =>
      releaseServer.listen(0, "127.0.0.1", resolve),
    );
    let desktop;
    t.after(async () => {
      if (desktop) await desktop.close();
      await new Promise((resolve) => releaseServer.close(resolve));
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
        WAYSTONE_EXTENSION_DIR: extensionDirectory,
        WAYSTONE_EXTENSION_RELEASES_URL:
          "http://127.0.0.1:" + releaseServer.address().port + "/releases",
        WAYSTONE_CHECK_EXTENSION_UPDATES: "1",
        WAYSTONE_SKIP_EXTENSION_SETUP_NOTICE: "1",
        WAYSTONE_SKIP_EXTENSION_UPDATE_NOTICE: "1",
        CLOUDFLARED: path.join(data, "cloudflared.exe"),
      },
    });
    const page = await desktop.firstWindow();
    await page.waitForFunction(
      () => location.hostname === "127.0.0.1" && location.pathname === "/",
    );
    await page.getByRole("heading", { name: "Your rooms" }).waitFor();
    const port = new URL(page.url()).port;

    const updateDeadline = Date.now() + 30000;
    while (Date.now() < updateDeadline) {
      if (
        existsSync(path.join(extensionDirectory, "manifest.json")) &&
        JSON.parse(
          readFileSync(path.join(extensionDirectory, "manifest.json"), "utf8"),
        ).version === nextVersion
      ) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(
      JSON.parse(
        readFileSync(path.join(extensionDirectory, "manifest.json"), "utf8"),
      ).version,
      nextVersion,
      "the desktop app should download and install the latest extension release",
    );
    assert.ok(requests.includes("/releases"));
    assert.ok(requests.includes("/Waystone-Beyond.zip"));
    assert.ok(requests.includes("/Waystone-Beyond.zip.sha256"));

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

const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  session,
  shell,
} = require("electron");
const fs = require("node:fs");
const { spawn } = require("node:child_process");
const path = require("node:path");
const { autoUpdater } = require("electron-updater");
const { createExtensionManager } = require("./extension-manager.cjs");

if (process.env.WAYSTONE_USER_DATA_DIR) {
  const userDataDirectory = path.resolve(process.env.WAYSTONE_USER_DATA_DIR);
  fs.mkdirSync(userDataDirectory, { recursive: true });
  app.setPath("userData", userDataDirectory);
}

const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) app.quit();

let host;
let window;
let dashboardReady = false;
let quitting = false;
let allowQuit = false;
let stdoutBuffer = "";
let stderrOutput = "";
let dashboardBaseUrl = "http://127.0.0.1:3377/";
let queuedLinks = [];
let pendingLink;
let preferences = {
  autoUpdatesEnabled: true,
  extensionUpdatesEnabled: true,
  lastExtensionCheckAt: 0,
};
let checkingUpdates = false;
let manualUpdateCheck = false;
let checkingExtensionUpdates = false;
let extensionDirectory;
let extensionManager;
let nativeBeyondSession;
const nativeBeyondWindows = new Map();

function waitForLoginLink(timeoutMs = 30000) {
  if (queuedLinks.length) return Promise.resolve(queuedLinks.shift());
  if (pendingLink) {
    return Promise.reject(
      new Error("A dashboard link request is already active."),
    );
  }
  return new Promise((resolve, reject) => {
    const request = {
      resolve: (url) => {
        clearTimeout(request.timeout);
        pendingLink = undefined;
        resolve(url);
      },
      reject: (error) => {
        clearTimeout(request.timeout);
        pendingLink = undefined;
        reject(error);
      },
      timeout: undefined,
    };
    request.timeout = setTimeout(() => {
      request.reject(new Error("Waystone did not provide a dashboard link."));
    }, timeoutMs);
    pendingLink = request;
  });
}

function receiveOutput(chunk) {
  stdoutBuffer += chunk.toString();
  const lines = stdoutBuffer.split(/\r?\n/);
  stdoutBuffer = lines.pop() || "";
  for (const line of lines) {
    const url = line.match(/http:\/\/127\.0\.0\.1:\d+\/host\/[\w-]+/)?.[0];
    if (!url) continue;
    dashboardBaseUrl = new URL(url).origin + "/";
    if (pendingLink) pendingLink.resolve(url);
    else queuedLinks.push(url);
  }
}

function localDashboardUrl() {
  return dashboardBaseUrl;
}

function showExternal(url) {
  void shell.openExternal(url).catch((error) => {
    dialog.showErrorBox("Could not open browser", error.message);
  });
}

function openNativeBeyondUrl(url, title) {
  if (!nativeBeyondSession) return;
  const nativeWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 720,
    minHeight: 520,
    title: title || "D&D Beyond",
    webPreferences: {
      partition: "persist:waystone-beyond",
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "beyond-preload.cjs"),
    },
  });
  nativeWindow.webContents.setWindowOpenHandler(({ url: nextUrl }) => {
    if (/^https:\/\/(?:www\.)?dndbeyond\.com\//i.test(nextUrl)) {
      openNativeBeyondUrl(nextUrl);
      return { action: "deny" };
    }
    showExternal(nextUrl);
    return { action: "deny" };
  });
  nativeWindow.webContents.on("did-finish-load", () => {
    const current = nativeWindow.webContents.getURL();
    if (!/^https:\/\/(?:www\.)?dndbeyond\.com\//i.test(current)) return;
    void nativeWindow.webContents
      .executeJavaScript(
        fs.readFileSync(
          app.isPackaged
            ? path.join(
                process.resourcesPath,
                "waystone",
                "Waystone Beyond",
                "reader.js",
              )
            : path.join(app.getAppPath(), "Waystone Beyond", "reader.js"),
          "utf8",
        ),
        true,
      )
      .catch((error) =>
        console.error("Could not start native Beyond reader:", error),
      );
  });
  nativeWindow.on("closed", () => {
    for (const [key, value] of nativeBeyondWindows)
      if (value === nativeWindow) nativeBeyondWindows.delete(key);
  });
  void nativeWindow.loadURL(url);
  return nativeWindow;
}

async function nativeBeyondSend(payload) {
  if (!nativeBeyondSession) throw new Error("D&D Beyond is not connected.");
  const response = await fetch(new URL("/api/bridge", dashboardBaseUrl).href, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      code: nativeBeyondSession.code,
      campaign: nativeBeyondSession.campaign,
      ...payload,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const message = await response.text().catch(() => "");
    throw new Error(message || "Waystone declined the D&D Beyond update.");
  }
  return response.json();
}

function preferencesPath() {
  return path.join(app.getPath("userData"), "settings.json");
}

function loadPreferences() {
  try {
    const saved = JSON.parse(fs.readFileSync(preferencesPath(), "utf8"));
    return {
      autoUpdatesEnabled: saved.autoUpdatesEnabled !== false,
      extensionUpdatesEnabled: saved.extensionUpdatesEnabled !== false,
      lastExtensionCheckAt: Number.isFinite(saved.lastExtensionCheckAt)
        ? saved.lastExtensionCheckAt
        : 0,
    };
  } catch (error) {
    if (error.code === "ENOENT") {
      return {
        autoUpdatesEnabled: true,
        extensionUpdatesEnabled: true,
        lastExtensionCheckAt: 0,
      };
    }
    throw error;
  }
}

function savePreferences() {
  const file = preferencesPath();
  const temporary = file + ".tmp";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(temporary, JSON.stringify(preferences, null, 2), "utf8");
  fs.renameSync(temporary, file);
}

function downloadUpdate() {
  void autoUpdater.downloadUpdate().catch((error) => {
    dialog.showErrorBox("Update download failed", error.message);
  });
}

function checkForUpdates(manual = false) {
  if (!app.isPackaged) {
    if (manual)
      dialog.showMessageBox({
        type: "info",
        message: "Updates are available in installed desktop builds.",
      });
    return;
  }
  if (checkingUpdates) {
    if (manual)
      dialog.showMessageBox({
        type: "info",
        message: "Waystone is already checking for updates.",
      });
    return;
  }
  checkingUpdates = true;
  manualUpdateCheck = manual;
  void autoUpdater.checkForUpdates().catch((error) => {
    checkingUpdates = false;
    const notify = manualUpdateCheck;
    manualUpdateCheck = false;
    if (notify) dialog.showErrorBox("Update check failed", error.message);
    else console.error("Automatic update check failed:", error);
  });
}

function stopHostThen(action) {
  if (!host || host.exitCode !== null) {
    action();
    return;
  }
  quitting = true;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    allowQuit = true;
    action();
  };
  const timeout = setTimeout(() => host.kill(), 3000);
  timeout.unref();
  host.once("exit", finish);
  host.stdin.write("q\n", (error) => {
    if (error) host.kill();
  });
}

function installDownloadedUpdate() {
  stopHostThen(() => autoUpdater.quitAndInstall());
}

function configureUpdater() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = preferences.autoUpdatesEnabled;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("error", (error) => {
    checkingUpdates = false;
    const notify = manualUpdateCheck;
    manualUpdateCheck = false;
    if (notify) dialog.showErrorBox("Update failed", error.message);
    else console.error("Automatic update failed:", error);
  });
  autoUpdater.on("update-available", (info) => {
    checkingUpdates = false;
    if (preferences.autoUpdatesEnabled) {
      manualUpdateCheck = false;
      return;
    }
    const notify = manualUpdateCheck;
    manualUpdateCheck = false;
    if (!notify) return;
    void dialog
      .showMessageBox(window, {
        type: "info",
        message: "Waystone " + info.version + " is available.",
        detail: "Download it now?",
        buttons: ["Download", "Later"],
        defaultId: 0,
        cancelId: 1,
      })
      .then(({ response }) => {
        if (response === 0) downloadUpdate();
      });
  });
  autoUpdater.on("update-not-available", () => {
    checkingUpdates = false;
    const notify = manualUpdateCheck;
    manualUpdateCheck = false;
    if (notify)
      void dialog.showMessageBox(window, {
        type: "info",
        message: "Waystone is up to date.",
      });
  });
  autoUpdater.on("update-downloaded", (info) => {
    void dialog
      .showMessageBox(window, {
        type: "info",
        message: "Waystone " + info.version + " is ready to install.",
        detail:
          "Restart Waystone now, or install it the next time you close the app.",
        buttons: ["Restart now", "Later"],
        defaultId: 0,
        cancelId: 1,
      })
      .then(({ response }) => {
        if (response === 0) installDownloadedUpdate();
      });
  });
  setTimeout(() => checkForUpdates(), 5000).unref();
  setInterval(() => checkForUpdates(), 4 * 60 * 60 * 1000).unref();
}

function openChromeExtensionsPage() {
  const chromePaths = [
    process.env.PROGRAMFILES,
    process.env["PROGRAMFILES(X86)"],
    process.env.LOCALAPPDATA,
  ]
    .filter(Boolean)
    .map((root) =>
      path.join(root, "Google", "Chrome", "Application", "chrome.exe"),
    );
  const chromePath = chromePaths.find((candidate) => fs.existsSync(candidate));
  if (!chromePath) {
    dialog.showErrorBox(
      "Could not find Chrome",
      "Open Chrome and navigate to chrome://extensions to continue.",
    );
    return;
  }
  const browser = spawn(chromePath, ["chrome://extensions"], {
    detached: true,
    stdio: "ignore",
  });
  browser.once("error", (error) => {
    dialog.showErrorBox("Could not open Chrome", error.message);
  });
  browser.unref();
}

function openExtensionFolder() {
  void shell.openPath(extensionDirectory).then((error) => {
    if (error) dialog.showErrorBox("Could not open extension folder", error);
  });
}

function extensionInstructions(isUpdate) {
  const message = isUpdate
    ? "Waystone Beyond has been updated to version " +
      extensionManager.getInstalledVersion() +
      "."
    : "Waystone Beyond is ready to add to Chrome.";
  const detail = isUpdate
    ? "Chrome does not automatically reload unpacked extensions. Open chrome://extensions, find Waystone Beyond, and click Reload. The extension files are in:\n\n" +
      extensionDirectory
    : "In Chrome, open chrome://extensions, enable Developer mode, choose Load unpacked, and select this folder:\n\n" +
      extensionDirectory +
      "\n\nWhen the app downloads a later update, return to chrome://extensions and click Reload.";
  void dialog
    .showMessageBox(window, {
      type: "info",
      title: isUpdate ? "Waystone Beyond updated" : "Set up Waystone Beyond",
      message,
      detail,
      buttons: ["Open Chrome extensions", "Open extension folder", "Later"],
      defaultId: 2,
      cancelId: 2,
    })
    .then(({ response }) => {
      if (response === 0) {
        openChromeExtensionsPage();
      } else if (response === 1) {
        openExtensionFolder();
      }
    });
}

function showExtensionSetup() {
  if (!extensionDirectory || !window) return;
  const version = extensionManager.getInstalledVersion();
  void dialog
    .showMessageBox(window, {
      type: "info",
      title: "Waystone Beyond for Chrome",
      message: "Waystone Beyond " + version + " is installed on this computer.",
      detail:
        "In Chrome, open chrome://extensions, enable Developer mode, choose Load unpacked, and select:\n\n" +
        extensionDirectory +
        "\n\nAfter an extension update, click Reload beside Waystone Beyond on the same page.",
      buttons: ["Open Chrome extensions", "Open extension folder", "Done"],
      defaultId: 2,
      cancelId: 2,
    })
    .then(({ response }) => {
      if (response === 0) {
        openChromeExtensionsPage();
      } else if (response === 1) {
        openExtensionFolder();
      }
    });
}

async function checkForExtensionUpdates(manual = false) {
  if (!extensionManager || checkingExtensionUpdates) {
    if (manual && checkingExtensionUpdates) {
      void dialog.showMessageBox(window, {
        type: "info",
        message: "Waystone Beyond is already checking for updates.",
      });
    }
    return;
  }
  if (!manual && !preferences.extensionUpdatesEnabled) return;
  if (
    !manual &&
    !app.isPackaged &&
    process.env.WAYSTONE_CHECK_EXTENSION_UPDATES !== "1"
  ) {
    return;
  }
  const day = 24 * 60 * 60 * 1000;
  if (!manual && Date.now() - preferences.lastExtensionCheckAt < day) {
    return;
  }

  checkingExtensionUpdates = true;
  try {
    const result = await extensionManager.checkAndUpdate();
    preferences = { ...preferences, lastExtensionCheckAt: Date.now() };
    savePreferences();
    if (result.status === "updated") {
      if (process.env.WAYSTONE_SKIP_EXTENSION_UPDATE_NOTICE !== "1") {
        extensionInstructions(true);
      }
    } else if (manual) {
      void dialog.showMessageBox(window, {
        type: "info",
        message:
          result.status === "unavailable"
            ? "No Waystone Beyond release has been published yet."
            : "Waystone Beyond is up to date.",
      });
    }
  } catch (error) {
    console.error("Waystone Beyond update check failed:", error);
    if (manual) {
      dialog.showErrorBox("Waystone Beyond update check failed", error.message);
    }
  } finally {
    checkingExtensionUpdates = false;
  }
}

async function openDashboardInBrowser() {
  if (!host || host.exitCode !== null) {
    dialog.showErrorBox(
      "Waystone is not running",
      "Start Waystone before opening a browser session.",
    );
    return;
  }
  try {
    const link = waitForLoginLink();
    host.stdin.write("p\n");
    showExternal(await link);
  } catch (error) {
    dialog.showErrorBox("Could not open browser session", error.message);
  }
}

function buildMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "Waystone",
        submenu: [
          {
            label: "Open dashboard in browser",
            click: openDashboardInBrowser,
          },
          {
            label: "Connect D&D Beyond in app…",
            click: () => {
              if (!window) return;
              void window.loadURL(localDashboardUrl());
            },
          },
          {
            label: "Close D&D Beyond windows",
            click: () => {
              for (const nativeWindow of nativeBeyondWindows.values())
                if (!nativeWindow.isDestroyed()) nativeWindow.close();
              nativeBeyondWindows.clear();
              nativeBeyondSession = undefined;
            },
          },
          {
            label: "Automatically download updates",
            type: "checkbox",
            checked: preferences.autoUpdatesEnabled,
            enabled: app.isPackaged,
            click: (item) => {
              const previous = preferences;
              preferences = {
                ...preferences,
                autoUpdatesEnabled: item.checked,
              };
              try {
                savePreferences();
              } catch (error) {
                preferences = previous;
                item.checked = previous.autoUpdatesEnabled;
                dialog.showErrorBox("Could not save settings", error.message);
                return;
              }
              autoUpdater.autoDownload = preferences.autoUpdatesEnabled;
              if (preferences.autoUpdatesEnabled) checkForUpdates();
            },
          },
          {
            label: "Check for updates…",
            enabled: app.isPackaged,
            click: () => checkForUpdates(true),
          },
          { type: "separator" },
          { role: "quit" },
        ],
      },
      {
        label: "Help",
        submenu: [
          {
            label: "Waystone hosting guide",
            click: () =>
              showExternal(
                "https://github.com/corrida-repos/dndvtt/blob/main/README.md",
              ),
          },
        ],
      },
    ]),
  );
}

function createWindow() {
  window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 640,
    show: false,
    title: "Waystone",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "beyond-preload.cjs"),
    },
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    showExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith(localDashboardUrl())) return;
    event.preventDefault();
    showExternal(url);
  });
  window.once("ready-to-show", () => window.show());
  void window.loadFile(path.join(__dirname, "splash.html"));
  if (dashboardReady) void window.loadURL(localDashboardUrl());
  window.on("closed", () => {
    window = undefined;
    if (process.platform !== "darwin") app.quit();
  });
}

function rejectPendingLink(error) {
  if (pendingLink) pendingLink.reject(error);
}

ipcMain.handle("waystone-beyond-connect", async (_event, payload) => {
  const campaign = String(payload?.campaign || "").match(
    /^[1-9]\d{0,14}$/,
  )?.[0];
  const code = String(payload?.code || "").match(/^.{1,64}$/)?.[0];
  if (!campaign || !code) throw new Error("Invalid D&D Beyond connection.");
  nativeBeyondSession = { campaign, code };
  const existing = nativeBeyondWindows.get("campaign");
  if (existing && !existing.isDestroyed()) {
    existing.focus();
    await existing.loadURL("https://www.dndbeyond.com/campaigns/" + campaign);
  } else {
    nativeBeyondWindows.set(
      "campaign",
      openNativeBeyondUrl(
        "https://www.dndbeyond.com/campaigns/" + campaign,
        "Waystone · D&D Beyond Campaign",
      ),
    );
  }
  return { ok: true };
});

ipcMain.handle("waystone-beyond-send", async (_event, payload) => {
  return nativeBeyondSend(payload);
});

ipcMain.handle("waystone-beyond-open-sheets", async (_event, ids) => {
  if (!Array.isArray(ids)) return { ok: false };
  for (const value of ids.slice(0, 100)) {
    const id = String(value).match(/^([1-9]\d{0,14})$/)?.[1];
    if (!id) continue;
    const existing = nativeBeyondWindows.get("sheet:" + id);
    if (existing && !existing.isDestroyed()) continue;
    nativeBeyondWindows.set(
      "sheet:" + id,
      openNativeBeyondUrl(
        "https://www.dndbeyond.com/characters/" + id,
        "Waystone · D&D Beyond Character " + id,
      ),
    );
  }
  return { ok: true };
});

ipcMain.handle("waystone-beyond-close", async () => {
  for (const nativeWindow of nativeBeyondWindows.values())
    if (!nativeWindow.isDestroyed()) nativeWindow.close();
  nativeBeyondWindows.clear();
  nativeBeyondSession = undefined;
  return { ok: true };
});

function startHost() {
  const projectRoot = app.isPackaged
    ? path.join(process.resourcesPath, "waystone")
    : app.getAppPath();
  const localAppData =
    process.env.LOCALAPPDATA ||
    path.join(app.getPath("home"), "AppData", "Local");
  const dataRoot = process.env.WAYSTONE_DATA_DIR
    ? path.resolve(process.env.WAYSTONE_DATA_DIR)
    : path.join(localAppData, "Waystone", "data");
  const backupRoot = process.env.WAYSTONE_BACKUP_DIR
    ? path.resolve(process.env.WAYSTONE_BACKUP_DIR)
    : path.join(localAppData, "Waystone", "backups");
  extensionDirectory = process.env.WAYSTONE_EXTENSION_DIR
    ? path.resolve(process.env.WAYSTONE_EXTENSION_DIR)
    : path.join(localAppData, "Waystone", "Beyond");
  const bundledExtensionDirectory = path.join(projectRoot, "Waystone Beyond");
  extensionManager = createExtensionManager({
    extensionDirectory,
    bundledExtensionDirectory,
    releasesUrl:
      process.env.WAYSTONE_EXTENSION_RELEASES_URL ||
      "https://api.github.com/repos/corrida-repos/dndvtt/releases?per_page=100",
  });
  host = spawn(
    app.isPackaged
      ? path.join(projectRoot, "node.exe")
      : process.env.WAYSTONE_NODE_PATH || "node",
    ["--import", "tsx", "server.ts"],
    {
      cwd: projectRoot,
      env: {
        ...process.env,
        WAYSTONE_HOME: "1",
        WAYSTONE_AUTO_OPEN: "0",
        PORT: process.env.WAYSTONE_PORT || "3377",
        DATA_DIR: dataRoot,
        BACKUP_DIR: backupRoot,
        CLOUDFLARED:
          process.env.CLOUDFLARED || path.join(projectRoot, "cloudflared.exe"),
      },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    },
  );
  host.stdout.on("data", receiveOutput);
  host.stderr.on("data", (chunk) => {
    stderrOutput = (stderrOutput + chunk.toString()).slice(-4000);
  });
  host.on("error", (error) => {
    rejectPendingLink(error);
    if (!quitting) {
      const guidance = app.isPackaged
        ? "The bundled Waystone host could not be started. Reinstall the desktop app."
        : "Make sure Node.js 24 is installed and available on PATH.";
      dialog.showErrorBox(
        "Could not start Waystone",
        guidance + "\n\n" + error.message,
      );
      app.quit();
    }
  });
  host.on("exit", (code) => {
    rejectPendingLink(
      new Error("The Waystone server stopped before opening the dashboard."),
    );
    if (quitting) return;
    const detail = stderrOutput.trim();
    dialog.showErrorBox(
      "Waystone stopped",
      (code === 0 ? "The host has stopped." : "The host exited unexpectedly.") +
        (detail ? "\n\n" + detail : ""),
    );
    app.quit();
  });

  const initialLink = waitForLoginLink();
  void initialLink
    .then(async (url) => {
      dashboardReady = true;
      if (window) await window.loadURL(url);
    })
    .catch((error) => {
      if (!quitting) {
        dialog.showErrorBox("Waystone did not start", error.message);
        app.quit();
      }
    });
}

app.on("second-instance", () => {
  if (!window) createWindow();
  if (window) {
    if (window.isMinimized()) window.restore();
    window.focus();
  }
});

app.whenReady().then(() => {
  try {
    preferences = loadPreferences();
  } catch (error) {
    dialog.showErrorBox(
      "Could not read settings",
      "Waystone will use default update settings for this session.\n\n" +
        error.message,
    );
  }
  buildMenu();
  configureUpdater();
  createWindow();
  if (singleInstance) startHost();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", (event) => {
  if (allowQuit || !host || host.exitCode !== null) return;
  event.preventDefault();
  if (quitting) return;
  stopHostThen(() => app.quit());
});

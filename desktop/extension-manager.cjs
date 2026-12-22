const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const extractZip = require("extract-zip");

const archiveName = "Waystone-Beyond.zip";
const checksumName = archiveName + ".sha256";
const maximumArchiveSize = 25 * 1024 * 1024;
const requestTimeoutMs = 30000;

function parseVersion(version) {
  if (typeof version !== "string" || !/^\d+(?:\.\d+){1,3}$/.test(version)) {
    throw new Error("Invalid Waystone Beyond version: " + version);
  }
  const components = version.split(".").map(Number);
  if (components.some((component) => component > 65535)) {
    throw new Error("Invalid Waystone Beyond version: " + version);
  }
  return components;
}

function compareVersions(left, right) {
  const leftParts = parseVersion(left);
  const rightParts = parseVersion(right);
  const length = Math.max(leftParts.length, rightParts.length);
  for (let index = 0; index < length; index++) {
    const difference = (leftParts[index] || 0) - (rightParts[index] || 0);
    if (difference) return Math.sign(difference);
  }
  return 0;
}

function versionFromTag(tagName) {
  const match = /^extension-v(\d+(?:\.\d+){1,3})$/.exec(tagName || "");
  if (!match) return undefined;
  parseVersion(match[1]);
  return match[1];
}

function findLatestExtensionRelease(releases) {
  let latest;
  for (const release of releases) {
    if (release.draft || release.prerelease) continue;
    const version = versionFromTag(release.tag_name);
    if (!version) continue;
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const archive = assets.find((asset) => asset.name === archiveName);
    const checksum = assets.find((asset) => asset.name === checksumName);
    if (!archive?.browser_download_url || !checksum?.browser_download_url) {
      continue;
    }
    if (!latest || compareVersions(version, latest.version) > 0) {
      latest = { version, archive, checksum };
    }
  }
  return latest;
}

function readInstalledVersion(directory) {
  const manifestPath = path.join(directory, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  parseVersion(manifest.version);
  return manifest.version;
}

function ensureBundledExtension(extensionDirectory, bundledDirectory) {
  if (fs.existsSync(extensionDirectory)) {
    readInstalledVersion(extensionDirectory);
    return false;
  }
  const bundledVersion = readInstalledVersion(bundledDirectory);
  fs.mkdirSync(path.dirname(extensionDirectory), { recursive: true });
  fs.cpSync(bundledDirectory, extensionDirectory, { recursive: true });
  return Boolean(bundledVersion);
}

async function responseBuffer(response, maxBytes) {
  if (!response.ok) {
    throw new Error("GitHub returned HTTP " + response.status + ".");
  }
  const advertisedSize = Number(response.headers.get("content-length"));
  if (Number.isFinite(advertisedSize) && advertisedSize > maxBytes) {
    throw new Error("The Waystone Beyond download is larger than expected.");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) {
      throw new Error("The Waystone Beyond download is larger than expected.");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

function validateDownloadUrl(value, releasesUrl) {
  const url = new URL(value);
  const releases = new URL(releasesUrl);
  const localTestHost =
    releases.protocol === "http:" &&
    ["127.0.0.1", "localhost"].includes(releases.hostname);
  if (
    !(url.protocol === "https:" && url.hostname === "github.com") &&
    !(localTestHost && url.protocol === "http:" && url.host === releases.host)
  ) {
    throw new Error("Waystone Beyond release assets must come from GitHub.");
  }
  return url.href;
}

async function fetchLatestRelease(releasesUrl, fetchImpl) {
  const url = new URL(releasesUrl);
  const response = await fetchImpl(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "Waystone-Desktop",
    },
    signal: AbortSignal.timeout(requestTimeoutMs),
  });
  const releases = JSON.parse(
    (await responseBuffer(response, 2 * 1024 * 1024)).toString("utf8"),
  );
  if (!Array.isArray(releases)) {
    throw new Error("GitHub returned an invalid release list.");
  }
  return findLatestExtensionRelease(releases);
}

async function downloadReleaseAsset(asset, releasesUrl, fetchImpl, maxBytes) {
  const response = await fetchImpl(
    validateDownloadUrl(asset.browser_download_url, releasesUrl),
    { signal: AbortSignal.timeout(requestTimeoutMs) },
  );
  return responseBuffer(response, maxBytes);
}

async function installRelease({
  release,
  extensionDirectory,
  releasesUrl,
  fetchImpl,
}) {
  const archive = await downloadReleaseAsset(
    release.archive,
    releasesUrl,
    fetchImpl,
    maximumArchiveSize,
  );
  const checksum = await downloadReleaseAsset(
    release.checksum,
    releasesUrl,
    fetchImpl,
    1024,
  );
  const expectedHash = /^([a-f\d]{64})\b/i.exec(checksum.toString("utf8"))?.[1];
  if (!expectedHash) {
    throw new Error("The Waystone Beyond release has an invalid checksum.");
  }
  const actualHash = crypto.createHash("sha256").update(archive).digest();
  const expectedHashBytes = Buffer.from(expectedHash, "hex");
  if (!crypto.timingSafeEqual(actualHash, expectedHashBytes)) {
    throw new Error("The Waystone Beyond download failed its SHA-256 check.");
  }

  const parentDirectory = path.dirname(extensionDirectory);
  fs.mkdirSync(parentDirectory, { recursive: true });
  const temporaryDirectory = fs.mkdtempSync(
    path.join(parentDirectory, ".waystone-beyond-"),
  );
  const archivePath = path.join(temporaryDirectory, archiveName);
  const extractedDirectory = path.join(temporaryDirectory, "extracted");
  const stagedDirectory = extensionDirectory + ".update-" + crypto.randomUUID();
  const backupDirectory =
    extensionDirectory + ".previous-" + crypto.randomUUID();
  let movedOldDirectory = false;
  try {
    fs.writeFileSync(archivePath, archive, { flag: "wx" });
    fs.mkdirSync(extractedDirectory);
    await extractZip(archivePath, { dir: extractedDirectory });
    const packagedVersion = readInstalledVersion(extractedDirectory);
    if (packagedVersion !== release.version) {
      throw new Error(
        "The extension archive version does not match release " +
          release.version +
          ".",
      );
    }
    fs.renameSync(extractedDirectory, stagedDirectory);
    fs.renameSync(extensionDirectory, backupDirectory);
    movedOldDirectory = true;
    try {
      fs.renameSync(stagedDirectory, extensionDirectory);
    } catch (error) {
      fs.renameSync(backupDirectory, extensionDirectory);
      movedOldDirectory = false;
      throw error;
    }
    try {
      fs.rmSync(backupDirectory, { recursive: true, force: true });
    } catch (error) {
      console.warn(
        "Could not remove the previous Waystone Beyond files:",
        error,
      );
    }
  } catch (error) {
    if (movedOldDirectory && !fs.existsSync(extensionDirectory)) {
      fs.renameSync(backupDirectory, extensionDirectory);
    }
    throw error;
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
    if (fs.existsSync(stagedDirectory)) {
      fs.rmSync(stagedDirectory, { recursive: true, force: true });
    }
  }
}

function createExtensionManager({
  extensionDirectory,
  bundledExtensionDirectory,
  releasesUrl,
  fetchImpl = globalThis.fetch,
}) {
  return {
    ensureInstalled() {
      return ensureBundledExtension(
        extensionDirectory,
        bundledExtensionDirectory,
      );
    },
    getInstalledVersion() {
      return readInstalledVersion(extensionDirectory);
    },
    async checkAndUpdate() {
      const currentVersion = readInstalledVersion(extensionDirectory);
      const release = await fetchLatestRelease(releasesUrl, fetchImpl);
      if (!release) return { status: "unavailable" };
      if (compareVersions(release.version, currentVersion) <= 0) {
        return { status: "current", version: currentVersion };
      }
      await installRelease({
        release,
        extensionDirectory,
        releasesUrl,
        fetchImpl,
      });
      return { status: "updated", version: release.version };
    },
  };
}

module.exports = {
  compareVersions,
  createExtensionManager,
  findLatestExtensionRelease,
};

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  compareVersions,
  findLatestExtensionRelease,
} = require("./desktop/extension-manager.cjs");

test("extension versions are compared as numeric components", () => {
  assert.equal(compareVersions("1.10.0", "1.9.9"), 1);
  assert.equal(compareVersions("1.2", "1.2.0"), 0);
  assert.equal(compareVersions("1.2.1", "1.2.2"), -1);
  assert.throws(() => compareVersions("1.2-beta", "1.2.0"), /Invalid/);
});

test("only complete, stable Waystone Beyond releases are eligible", () => {
  const release = (tag_name, overrides = {}) => ({
    tag_name,
    draft: false,
    prerelease: false,
    assets: [
      {
        name: "Waystone-Beyond.zip",
        browser_download_url: "https://github.com/example/extension.zip",
      },
      {
        name: "Waystone-Beyond.zip.sha256",
        browser_download_url: "https://github.com/example/extension.sha256",
      },
    ],
    ...overrides,
  });
  const latest = findLatestExtensionRelease([
    release("extension-v1.9.9"),
    release("extension-v1.10.0"),
    release("extension-v2.0.0", { prerelease: true }),
    release("v99.0.0"),
    release("extension-v3.0.0", {
      assets: [{ name: "Waystone-Beyond.zip" }],
    }),
  ]);
  assert.equal(latest.version, "1.10.0");
});

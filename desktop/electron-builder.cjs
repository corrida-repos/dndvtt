const path = require("node:path");

module.exports = {
  appId: "com.corrida.waystone",
  productName: "Waystone",
  asar: true,
  directories: {
    app: process.env.WAYSTONE_DESKTOP_APP_DIR,
    output: "release",
  },
  extraResources: [
    {
      from: process.env.WAYSTONE_RUNTIME_DIR,
      to: "waystone",
    },
    {
      from: path.join(process.env.WAYSTONE_RUNTIME_DIR, "node_modules"),
      to: "waystone/node_modules",
    },
  ],
  publish: [
    {
      provider: "github",
      owner: "diogocorreia98",
      repo: "dndvtt-electron",
      releaseType: "release",
    },
  ],
  win: {
    target: [{ target: "nsis", arch: ["x64"] }],
    artifactName: "Waystone-${version}-Setup.${ext}",
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: "Waystone",
  },
};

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

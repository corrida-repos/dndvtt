import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { build } from "vite";

// Keep builds separate from the release and test client in dist/.
const port = process.env.DEV_PORT || "3378";
const password = randomBytes(18).toString("base64url");
const watcher = await build({
  envFile: false,
  build: {
    outDir: "data/dev/client",
    watch: { exclude: ["**/data/**", "**/dist/**"] },
  },
});
let server;
watcher.on("event", (event) => {
  if (event.code === "ERROR") console.error(event.error);
  if (event.code !== "END" || server) return;
  console.log(
    `Local development http://127.0.0.1:${port}\nTemporary DM password ${password}`,
  );
  server = spawn(process.execPath, ["--watch", "server.ts"], {
    stdio: "inherit",
    env: {
      ...process.env,
      WAYSTONE_HOME: "0",
      PUBLIC_URL: "",
      CODEX_PREVIEW_HOST: "",
      BACKUP_DIR: "",
      PORT: port,
      DATA_DIR: "data/dev/rooms",
      CLIENT_DIR: "data/dev/client",
      LOOPBACK_ONLY: "1",
      DM_PASSWORD: password,
    },
  });
  server.once("exit", async (code) => {
    await watcher.close();
    process.exitCode = code ?? 0;
  });
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    server?.kill();
    watcher.close();
  });
}

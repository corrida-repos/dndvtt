import { spawn } from "node:child_process";
import type { TestContext } from "node:test";
import { existsSync } from "node:fs";
import { chromium } from "playwright";

export const executablePath =
  process.env.CHROMIUM ||
  (existsSync("/usr/bin/chromium")
    ? "/usr/bin/chromium"
    : chromium.executablePath());

export const testEnv = {
  ...process.env,
  WAYSTONE_HOME: "0",
  PUBLIC_URL: "",
  CODEX_PREVIEW_HOST: "",
  BACKUP_DIR: "",
  CLIENT_DIR: "dist",
  LOOPBACK_ONLY: "1",
};

// Let the OS assign a port so tests can run alongside a real Waystone host.
export async function launchTestServer(env: NodeJS.ProcessEnv) {
  const server = spawn(process.execPath, ["server.ts"], {
    env: { ...testEnv, PORT: "0", ...env },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const url = await new Promise<string>((resolve, reject) => {
      let output = "",
        started = false;
      const timer = setTimeout(
        () => reject(Error("Test server startup timed out")),
        15000,
      );
      server.stdout.on("data", (chunk) => {
        // Drain output after startup without retaining server logs.
        if (started) return;
        output += String(chunk);
        const address = output.match(
          /Server listening at (http:\/\/127\.0\.0\.1:\d+)/,
        );
        if (address) {
          clearTimeout(timer);
          resolve(address[1]);
          started = true;
          output = "";
        }
      });
      server.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
      server.once("exit", (code) => {
        clearTimeout(timer);
        reject(Error(`Test server exited (${code})`));
      });
    });
    return { server, url };
  } catch (error) {
    server.kill();
    throw error;
  }
}

export async function startTestServer(
  t: TestContext,
  dir: string,
  password: string,
) {
  const { server, url } = await launchTestServer({
    DATA_DIR: dir,
    DM_PASSWORD: password,
  });
  t.after(() => server.kill());
  return url;
}

// The actual extension deliberately targets the production loopback port.
// Substitute only that origin in disposable test scripts.
export function testExtensionScript(source: string, url: string) {
  return source.replaceAll("http://127.0.0.1:3377", url);
}

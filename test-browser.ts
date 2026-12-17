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

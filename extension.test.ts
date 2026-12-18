import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { testEnv } from "./test-browser.ts";

test(
  "Unpacked Chrome extension pairs, refreshes and reconnects with open tabs",
  { timeout: 80000 },
  async (t) => {
    const password = randomUUID(),
      url = "http://127.0.0.1:3377";
    const server = spawn(process.execPath, ["server.ts"], {
      env: {
        ...testEnv,
        PORT: "3377",
        DATA_DIR: resolve("data/extension-" + randomUUID()),
        DM_PASSWORD: password,
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    t.after(() => server.kill());
    await new Promise<void>((ok, fail) => {
      server.stdout.on("data", (b) => {
        if (String(b).includes("Server listening")) ok();
      });
      server.once("exit", () => fail(Error("Extension check needs port 3377")));
    });
    const path = resolve("Waystone Beyond");
    const ctx = await chromium.launchPersistentContext("", {
      executablePath: chromium.executablePath(),
      channel: "chromium",
      ignoreDefaultArgs: ["--disable-extensions"],
      args: [
        "--no-sandbox",
        "--enable-unsafe-swiftshader",
        "--disable-extensions-except=" + path,
        "--load-extension=" + path,
      ],
    });
    t.after(() => ctx.close());
    ctx.setDefaultTimeout(15000);
    // Intercept the two Beyond pages only. Chrome supplies actual extension APIs,
    // tab messaging, isolated content scripts, storage and service-worker requests.
    const beyond = "https://www.dndbeyond.com";
    ctx.on("response", (response) => {
      if (response.url().endsWith("/api/bridge"))
        console.log("Bridge response", response.status());
    });
    ctx.on("requestfailed", (request) =>
      console.log(
        "Network failure",
        new URL(request.url()).origin,
        request.failure()?.errorText,
      ),
    );
    ctx.on("weberror", (error) =>
      console.log("Fixture error", error.error().message),
    );
    await ctx.route(beyond + "/**", (route) => {
      const u = new URL(route.request().url());
      console.log("Rendering synthetic page", u.pathname);
      const body =
        u.pathname === "/campaigns/300"
          ? '<main><article><a href="/characters/801">Mira</a></article><ol class="GameLogEntries"></ol></main>'
          : '<h1 class="ddbc-character-name">Mira</h1><div class="ct-health-summary">19/25</div><div class="ddbc-armor-class-box__value">15</div>';
      return route.fulfill({ contentType: "text/html; charset=utf-8", body });
    });
    const dm = await ctx.newPage();
    await dm.goto(url);
    await dm.locator("#value").fill(password);
    await dm.getByText("Sign in", { exact: true }).click();
    await dm.getByPlaceholder("New room name").fill("Extension");
    await dm.getByText("Create room").click();
    await dm.locator("aside").getByText("Party", { exact: true }).click();
    await dm.waitForSelector("html[data-waystone-beyond]");
    await dm.getByLabel("Campaign URL").fill(beyond + "/campaigns/300");
    await dm.getByText("Link campaign").click();
    const card = dm.locator(".characterCard");
    await dm.getByText("Roster connected").waitFor();
    await card.getByText("19/25", { exact: true }).waitFor();
    const sheet = ctx.pages().find((p) => p.url().endsWith("/801"))!;
    assert.ok(sheet);
    await sheet
      .locator(".ct-health-summary")
      .evaluate((e) => (e.textContent = "14/25"));
    await card.getByText("14/25", { exact: true }).waitFor();
    await dm.getByText("Game Log", { exact: true }).click();
    await dm.getByText("Start log sync").click();
    await dm.getByText(/Connected · No completed/).waitFor();
    const campaign = ctx.pages().find((p) => p.url().endsWith("/300"))!;
    await campaign
      .locator("ol")
      .evaluate(
        (el) =>
          (el.innerHTML =
            '<li class="GameLogEntry" data-character-name="Mira" data-roll-id="one" data-visibility="Everyone"><time datetime="' +
            new Date().toISOString() +
            '"></time><span class="tss-RollType">Initiative</span><span class="RollTotal">17</span></li>'),
      );
    await dm
      .locator(".beyondLog article")
      .filter({ hasText: "Shared" })
      .waitFor();
    await dm.getByText("Party", { exact: true }).click();
    await dm.getByText("Reconnect campaign").click();
    await dm.getByText("Roster connected").waitFor();
    await sheet
      .locator(".ct-health-summary")
      .evaluate((e) => (e.textContent = "11/25"));
    await card.getByText("11/25", { exact: true }).waitFor();
    assert.equal(ctx.pages().filter((p) => p.url().endsWith("/801")).length, 1);
  },
);

import { X509Certificate, createHash } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:https";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawn, execFileSync } from "node:child_process";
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
    // Chrome-created tabs can navigate before Playwright installs page routes.
    // Serve those first requests locally as well, with no external DNS fallback.
    const beyond = "https://www.dndbeyond.com";
    const dir = mkdtempSync(resolve(tmpdir(), "waystone-fixture-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-subj",
        "/CN=www.dndbeyond.com",
        "-days",
        "1",
        "-keyout",
        "key.pem",
        "-out",
        "cert.pem",
      ],
      { cwd: dir, stdio: "ignore" },
    );
    const fixture = createServer(
      {
        key: readFileSync(resolve(dir, "key.pem")),
        cert: readFileSync(resolve(dir, "cert.pem")),
      },
      (req, res) => {
        const body =
          req.url === "/campaigns/300"
            ? '<main><article><a href="/characters/801">Mira</a></article><ol class="GameLogEntries"></ol></main>'
            : req.url === "/characters/801"
              ? '<h1 class="ddbc-character-name">Mira</h1><div class="ct-health-summary">19/25</div><div class="ddbc-armor-class-box__value">15</div>'
              : "";
        res.writeHead(body ? 200 : 404, {
          "Content-Type": "text/html; charset=utf-8",
        });
        res.end(body);
      },
    );
    fixture.listen(0, "127.0.0.1");
    await once(fixture, "listening");
    t.after(() => {
      fixture.closeAllConnections();
      fixture.close();
    });
    const addr = fixture.address();
    assert.ok(addr && typeof addr === "object");
    const spki = createHash("sha256")
      .update(
        new X509Certificate(
          readFileSync(resolve(dir, "cert.pem")),
        ).publicKey.export({ format: "der", type: "spki" }),
      )
      .digest("base64");
    const path = resolve("Waystone Beyond");
    const ctx = await chromium.launchPersistentContext("", {
      executablePath: chromium.executablePath(),
      channel: "chromium",
      ignoreDefaultArgs: ["--disable-extensions"],
      args: [
        "--no-sandbox",
        "--enable-unsafe-swiftshader",
        "--ignore-certificate-errors-spki-list=" + spki,
        "--disable-extensions-except=" + path,
        "--load-extension=" + path,
        "--host-resolver-rules=MAP www.dndbeyond.com 127.0.0.1:" +
          addr.port +
          ", MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
      ],
    });
    t.after(() => ctx.close());
    ctx.setDefaultTimeout(20000);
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
    assert.deepEqual(
      ctx
        .pages()
        .filter((p) => p.url().endsWith("/300"))
        .map((p) => p === campaign),
      [true],
    );
    await dm.getByText("Game Log", { exact: true }).click();
    await dm.getByText(/Connected · 1 visible/).waitFor();
    assert.equal(await dm.locator(".beyondLog article").count(), 1);
    await campaign.locator("ol").evaluate((el) => {
      const row = el.firstElementChild!.cloneNode(true) as HTMLElement;
      row.dataset.rollId = "two";
      row.querySelector("time")!.dateTime = new Date().toISOString();
      row.querySelector(".RollTotal")!.textContent = "12";
      el.prepend(row);
    });
    await dm
      .locator(".beyondLog article")
      .filter({ hasText: "Shared" })
      .locator("b")
      .filter({ hasText: /^12$/ })
      .waitFor();
    assert.equal(await dm.locator(".beyondLog article").count(), 2);
  },
);

import {
  executablePath,
  startTestServer,
  testExtensionScript,
} from "./test-browser.ts";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { chromium } from "playwright";
import test from "node:test";
import assert from "node:assert/strict";
import { io } from "socket.io-client";
import type { View } from "./shared.ts";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";

test(
  "QA servers coexist with separate ports and credentials",
  { timeout: 15000 },
  async (t) => {
    const a = randomUUID(),
      b = randomUUID();
    const [first, second] = await Promise.all([
      startTestServer(t, resolve("data/isolation-" + randomUUID()), a),
      startTestServer(t, resolve("data/isolation-" + randomUUID()), b),
    ]);
    assert.notEqual(first, second);
    const login = (url: string, password: string) =>
      fetch(url + "/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
    assert.equal((await login(first, a)).status, 200);
    assert.equal((await login(second, b)).status, 200);
    assert.equal((await login(second, a)).status, 403);
  },
);

test(
  "DM extension pairs a private campaign, syncs stats and admits only its characters",
  { timeout: 260000 },
  async (t) => {
    const dir = resolve("data/campaign-" + randomUUID()),
      password = randomUUID();
    const extension = resolve("Waystone Beyond");
    const url = await startTestServer(t, dir, password);
    const opts = {
      executablePath,
      args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
    };
    const browser = await chromium.launch(opts);
    t.after(() => browser.close());
    const ctx = await browser.newContext();
    // Exercise our actual scripts against local fixtures with an in-memory Chrome messaging adapter.
    let receive: any;
    function storage() {
      const values: Record<string, unknown> = {};
      return {
        get: async (key: string) => ({ [key]: values[key] }),
        set: async (v: object) => Object.assign(values, v),
      };
    }
    const chrome = {
      storage: { local: storage(), session: storage() },
      runtime: {
        onMessage: {
          addListener: (listener: unknown) => {
            receive = listener;
          },
        },
      },
      tabs: {
        query: async () => [
          ...ctx.pages().map((p, id) => ({ id, url: p.url() })),
          { id: 999, url: "https://www.dndbeyond.com/characters/801" },
        ],
        sendMessage: async (id: number, msg: any) => {
          if (id === 999) throw Error("Receiving end does not exist.");
          return ctx
            .pages()
            [id].evaluate(
              (m) =>
                new Promise((resolve) =>
                  (window as any).reader(m, {}, resolve),
                ),
              msg,
            );
        },
        create: async ({ url }: { url: string }) => {
          const page = await ctx.newPage();
          await page.goto(url);
        },
      },
    };
    vm.runInNewContext(
      testExtensionScript(readFileSync(extension + "/worker.js", "utf8"), url),
      {
        chrome,
        URL,
        AbortSignal,
        fetch,
        console,
      },
    );
    await ctx.exposeBinding(
      "dispatchFixture",
      ({ page }, msg) =>
        new Promise((resolve) => receive(msg, { url: page.url() }, resolve)),
    );
    await ctx.addInitScript(() => {
      const mock = window as any;
      mock.chrome = mock.chrome || {};
      mock.chrome.runtime = {
        id: "test",
        sendMessage: mock.dispatchFixture,
        onMessage: {
          addListener(fn: any) {
            mock.reader = fn;
          },
        },
      };
    });
    const localScript = testExtensionScript(
      readFileSync(extension + "/local.js", "utf8"),
      url,
    );
    await ctx.addInitScript({
      content:
        'window.addEventListener("DOMContentLoaded",()=>{' +
        localScript +
        "});",
    });
    const reader = readFileSync(extension + "/reader.js", "utf8");
    ctx.setDefaultTimeout(9000);

    const art = (
      await sharp({
        create: { width: 50, height: 50, channels: 3, background: "#dc9754" },
      })
        .png()
        .toBuffer()
    ).toString("base64");
    const longName = "Elowen, Santa Padroeira da Amnésia Seletiva";
    await ctx.route("https://www.dndbeyond.com/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      const who = path.endsWith("801") ? "Mira" : longName;
      const content =
        path === "/campaigns/300"
          ? `<main><article><a href="/characters/801">Mira</a></article><article id="other"><a href="/profile/user/characters/802">${longName}</a></article><div class="notes"><a href="/characters/999">Outsider</a></div></main>`
          : `<h1 class="ddbc-character-name">${who}</h1>
 <img class="ddbc-character-avatar__portrait" src="data:image/png;base64,${art}"/>
 <div class="ct-quick-info__health"><div class="styles_innerContainer"><div class="styles_item">Current <button id="hp">21</button></div><div class="styles_item">Max 39</div></div></div>
 <div class="ct-spells-spell">Fireball 150 ft 20 ft radius 8d6</div><div class="ct-spells-spell">Ray +7 range 60 ft 2d8+4</div><div data-action-type="bonus-action">Quick step range 15 ft 1d6</div><div data-action-type="reaction">Shield range 5 ft 1d4</div><div class="ct-spells-level-casting">Level 3 · 1/2</div><div class="ct-skills__item">Arcana +4</div><div class="ddbc-character-summary__classes">Druid 5</div>
 <div class="ddbc-armor-class-box__value">17</div>
 <div class="ddbc-ability-summary">STR <span class="ddbc-ability-summary__secondary">12</span></div>`;
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: "<body>" + content + "<script>" + reader + "</script></body>",
      });
    });
    // A second tab already has a reader before Waystone knows the roster.
    const existing = await ctx.newPage();
    await existing.goto("https://www.dndbeyond.com/characters/802");
    const dm = await ctx.newPage();
    await dm.goto(url);
    await dm.locator("#value").fill(password);
    await dm.getByText("Sign in", { exact: true }).click();
    await dm.getByPlaceholder("New room name").fill("Campaign");
    await dm.getByText("Create room").click();
    await dm.locator("aside").getByText("Party", { exact: true }).click();
    const [room] = await (await ctx.request.get(url + "/api/rooms")).json();
    await dm.waitForSelector("html[data-waystone-beyond]");
    await dm
      .getByLabel("Campaign URL")
      .fill("https://www.dndbeyond.com/campaigns/300");
    await dm.getByText("Link campaign", { exact: true }).click();
    await dm.getByText("Roster connected").waitFor();
    await dm.getByText("21/39", { exact: true }).nth(1).waitFor();
    assert.equal(ctx.pages().filter((p) => p.url().endsWith("/801")).length, 1);
    assert.equal(ctx.pages().filter((p) => p.url().endsWith("/802")).length, 1);
    const players = await chromium.launch(opts);
    t.after(() => players.close());
    const player = await players.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
    });
    player.setDefaultTimeout(8000);
    await player.goto(url + "/join/" + room.invite);
    await player.locator(".choices img").nth(1).waitFor();
    assert.equal(await player.locator(".choices button").count(), 2);
    await player.screenshot({ path: dir + "/join.png" });
    const join = (id: string) =>
      player.request.post(url + "/api/join", {
        data: { invite: room.invite, character: id },
      });
    assert.equal((await join("999")).status(), 403);
    await player
      .getByLabel(/paste your/)
      .fill("https://www.dndbeyond.com/characters/801");
    await player.getByText("Join room").tap();
    await player.getByTitle("Library").tap();
    await player.getByText("21/39", { exact: true }).waitFor();
    assert.equal(await player.locator(".characterCard").count(), 1);
    await player.getByText("Spells · 2").click();
    await player.getByText(/Fireball 150/).waitFor();
    assert.equal(await player.getByTitle("Armor class").innerText(), "17");
    assert.equal(
      await player.locator(".abilities b").first().innerText(),
      "12",
    );
    assert.equal((await join("801")).status(), 403);
    await player.getByText("Place token", { exact: true }).tap();
    await player.locator(".board").tap();
    await dm.locator(".piece[title=Mira]").waitFor();
    const guest = await players.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
    });
    guest.setDefaultTimeout(8000);
    await guest.goto(url + "/join/" + room.invite);
    await guest.getByText("In play").waitFor();
    assert.ok(await guest.getByRole("button", { name: /Mira/ }).isDisabled());
    await guest.getByRole("button", { name: /Elowen/ }).click();
    await guest.getByText("Join room").click();
    await guest.locator(".board").waitFor();
    assert.equal(
      (
        await guest.request.post(url + "/api/bridge", {
          headers: { Origin: "https://example.com" },
          data: {},
        })
      ).status(),
      403,
    );
    const checkCard = async (page: typeof dm, label: string) => {
      const card = page.locator(".characterCard").filter({ hasText: longName });
      await card.getByText("Refresh snapshot").waitFor();
      const bounds = await card.evaluate((el) => {
        const panel = el.closest("aside")!;
        return {
          card: el.scrollWidth - el.clientWidth,
          panel: panel.scrollWidth - panel.clientWidth,
        };
      });
      await card.screenshot({ path: dir + "/card-" + label + ".png" });
      assert.deepEqual(bounds, { card: 0, panel: 0 }, label);
    };
    await checkCard(dm, "dm");
    await guest.getByTitle("Library").click();
    for (const [width, height] of [
      [320, 640],
      [412, 553],
      [768, 1024],
      [1366, 768],
    ]) {
      await guest.setViewportSize({ width, height });
      await checkCard(guest, String(width));
    }
    await guest.getByLabel("Close library").click();
    const campaign = ctx.pages().find((p) => p.url().endsWith("/300"))!;
    await campaign.evaluate(() => {
      document
        .querySelector("main")!
        .insertAdjacentHTML(
          "beforeend",
          '<ol class="tss-xyz-GameLogEntries"></ol>',
        );
    });
    const addRoll = async (
      event: string,
      label: string,
      total: number,
      visibility: string,
    ) => {
      await campaign.evaluate(
        ({ event, label, total, visibility }) => {
          const row = document.createElement("li");
          row.className = "tss-xxx-GameLogEntry-Other-Flex";
          row.dataset.rollId = event;
          row.innerHTML =
            '<div class="tss-MessageContainer-Flex"><div class="tss-Line-Flex"><a href="/characters/801">Mira</a></div><span class="tss-RollType">' +
            label +
            '</span><span class="tss-RollTarget">' +
            visibility +
            '</span><div class="tss-DiceResultContainer"><div class="tss-Line-Notation">1d20+3</div><div class="tss-TotalContainer-Flex"><div class="tss-Total-Flex"><span>' +
            total +
            '</span></div></div></div><time datetime="' +
            new Date().toISOString() +
            '"></time></div>';
          document.querySelector("ol")!.prepend(row);
        },
        { event, label, total, visibility },
      );
    };
    await addRoll("old", "History", 9, "Everyone");
    await dm.getByText("Game Log", { exact: true }).click();
    await dm.getByText("Start log sync").click();
    await dm
      .locator(".beyondLog article")
      .filter({ hasText: "History" })
      .waitFor({ timeout: 16000 });
    await dm.getByLabel("Auto-apply public initiative").click();
    await dm.locator(".autoRoll input:checked").waitFor();
    await player.getByTitle("Library").tap();
    await player.getByText("Game Log", { exact: true }).tap();
    await player.getByText("No rolls shared yet.").waitFor();
    await addRoll("one", "Initiative", 19, "Everyone");
    await dm.getByText(/Initiative applied/).waitFor();
    await player
      .locator(".beyondLog article")
      .filter({ hasText: "Initiative" })
      .waitFor();
    await addRoll("one", "Initiative", 19, "Everyone");
    await addRoll("private", "Secret save", 12, "DM only");
    await addRoll("review", "Fire damage", 35, "");
    const damage = dm
      .locator(".beyondLog article")
      .filter({ hasText: "Fire damage" });
    await damage.waitFor();
    assert.equal(await dm.locator(".beyondLog article").count(), 4);
    assert.equal(await player.locator(".beyondLog article").count(), 1);
    await damage.getByText("Share with party").click();
    await player.getByText(/Fire damage/).waitFor();
    assert.equal(await player.getByText(/Secret save/).count(), 0);
    await damage.getByText("Hide from party").click();
    await player.getByText(/Fire damage/).waitFor({ state: "detached" });
    await campaign.evaluate(() => {
      document.querySelector("ol")!.insertAdjacentHTML(
        "afterbegin",
        `<li class="GameLogEntry" data-roll-id="combo" data-character-name="Mira">
      <div class="tss-DiceResultContainer"><span class="tss-RollType">To Hit</span><span class="RollTotal">16</span></div>
      <div class="tss-DiceResultContainer"><span class="tss-RollType">Slashing</span><span class="RollTotal">8</span></div></li>`,
      );
    });
    await dm
      .locator(".beyondLog article")
      .filter({ hasText: "Slashing" })
      .waitFor();
    assert.equal(
      await dm
        .locator(".beyondLog article")
        .filter({ hasText: "To Hit" })
        .locator("b")
        .innerText(),
      "16",
    );
    await player.getByLabel("Close library").tap();
    await dm.getByText("Party", { exact: true }).click();
    const sheet = ctx.pages().find((p) => p.url().endsWith("/801"))!;
    const oldImage = await player.locator(".piece img").getAttribute("src");
    const updatedArt = (
      await sharp({
        create: { width: 50, height: 50, channels: 3, background: "#43765b" },
      })
        .png()
        .toBuffer()
    ).toString("base64");
    await sheet.evaluate((art) => {
      document.querySelector(".ddbc-character-summary__classes")!.textContent =
        "Druid 4 / Ranger 1";
      document
        .querySelectorAll(".ct-spells-spell")
        .forEach((el) => el.remove());
      document.querySelector<HTMLImageElement>(
        ".ddbc-character-avatar__portrait",
      )!.src = "data:image/png;base64," + art;
      document.querySelector("#hp")!.textContent = "14";
    }, updatedArt);
    await player.waitForFunction(
      (old) =>
        document.querySelector(".piece img")?.getAttribute("src") !== old,
      oldImage,
    );
    await player.getByTitle("Library").tap();
    await player.getByText("Character", { exact: true }).tap();
    await player.getByText("14/39", { exact: true }).waitFor();
    await player.getByText("Druid 4 / Ranger 1").waitFor();
    await player.getByText("Spells · 2").waitFor();
    const res = await player.request.post(url + "/api/characters/" + room.id, {
      data: { action: "refresh", character: "802" },
    });
    assert.equal(res.status(), 403);
    await player.getByText("Refresh snapshot").tap();
    await player.getByText(/Requested a fresh reading/).waitFor();
    await player.getByText("Combat", { exact: true }).tap();
    assert.equal(
      await player.getByLabel("Initiative", { exact: true }).inputValue(),
      "19",
    );
    const mira = dm
      .locator(".partyOverview section")
      .filter({ hasText: "Mira" });
    await mira.getByText(/Level 5 · Controller/).waitFor();
    await mira.getByText("19", { exact: true }).waitFor();
    await dm.getByText("Combat", { exact: true }).click();
    await dm.getByText("Status requests", { exact: true }).click();
    await dm.getByLabel("Change to review").selectOption("Temporary HP");
    await dm.getByLabel("Amount (optional)").fill("4");
    await dm.getByText("Notify DM & controller").click();
    const update = player
      .locator(".reviewList section")
      .filter({ hasText: "requested Temporary HP" });
    await player.locator(".reviewBell").tap();
    await update.getByText("Edit status").tap();
    const tempHP = player.getByLabel("Temp HP", { exact: true });
    assert.equal(await tempHP.inputValue(), "");
    await tempHP.fill("4");
    await tempHP.blur();
    await player.locator(".reviewBell").tap();
    await update.getByText("Done").tap();
    await dm
      .locator(".reviewList section")
      .filter({ hasText: "requested Temporary HP" })
      .waitFor({ state: "detached" });
    await dm.getByText("Status requests", { exact: true }).click();
    await player.getByText("Status requests", { exact: true }).tap();
    await dm
      .locator("aside > .row")
      .getByText("Party", { exact: true })
      .click();
    await mira.getByText("4", { exact: true }).waitFor();
    assert.equal(await guest.locator(".reviewBell").count(), 0);
    const life = player.getByRole("group", { name: "Life status" });
    for (const state of ["Stable", "Dead", "Revive"]) {
      await life.getByRole("button", { name: state, exact: true }).tap();
      if (state === "Revive")
        await mira
          .getByText("Dead", { exact: true })
          .waitFor({ state: "detached" });
      else await mira.getByText(state, { exact: true }).waitFor();
      await mira.getByText("14/39", { exact: true }).waitFor();
    }
    await player.getByText(/Reminders & rules/).tap();
    const reminder = player.getByLabel("Review on round");
    await reminder.fill("1");
    await reminder.blur();
    await player.getByText("Clear reminder").waitFor();
    for (const [label, due] of [
      ["Check ward", "1"],
      ["Check blessing", "3"],
    ]) {
      await player.getByLabel("Effect name").fill(label);
      await player.getByLabel("Effect round").fill(due);
      await player.getByText("Add reminder", { exact: true }).tap();
      await player
        .getByText("Round " + due + " · " + label, { exact: true })
        .waitFor();
    }
    await player.getByText(/Reminders & rules/).tap();
    const initiative = player.getByLabel("Initiative", { exact: true });
    const waitForInitiative = async (value: string) =>
      player.waitForFunction(
        (expected) =>
          document.querySelector<HTMLInputElement>(
            'input[aria-label="Initiative"]',
          )?.value === expected,
        value,
      );
    await dm.getByText("Game Log", { exact: true }).click();
    const publicInitiative = async (
      event: string,
      total: number,
      applied: boolean,
    ) => {
      await addRoll(event, "Initiative", total, "Everyone");
      const article = dm
        .locator(".beyondLog article")
        .filter({ hasText: "Initiative" })
        .filter({
          has: dm
            .locator("b")
            .filter({ hasText: new RegExp("^" + total + "$") }),
        });
      await article.waitFor({ timeout: 16000 });
      assert.equal(
        (await article.innerText()).includes("Initiative applied"),
        applied,
      );
    };
    await publicInitiative("reroll", 13, true);
    await waitForInitiative("13");
    // Use a manual value outside Mira's d20 range to distinguish the next roll.
    await initiative.fill("31");
    await initiative.blur();
    await publicInitiative("after-manual", 17, false);
    assert.equal(await initiative.inputValue(), "31");
    await player.getByText("Reroll", { exact: true }).tap();
    await player.waitForFunction(
      () =>
        Number(
          document.querySelector<HTMLInputElement>(
            'input[aria-label="Initiative"]',
          )?.value,
        ) < 31,
    );
    const local = await initiative.inputValue();
    assert.ok(local);
    await publicInitiative("after-waystone", local === "11" ? 12 : 11, false);
    assert.equal(await initiative.inputValue(), local);
    const imported = dm
      .locator(".beyondLog article")
      .filter({ hasText: "Initiative" });
    assert.equal(await imported.count(), 4);
    await dm.getByText("Party", { exact: true }).click();
    await dm.getByText("Reconnect campaign").click();
    await dm.getByText("Roster connected").waitFor();
    await dm.getByText("Game Log", { exact: true }).click();
    await dm.getByText(/Connected · /).waitFor({ timeout: 16000 });
    assert.equal(
      await dm.getByLabel("Auto-apply public initiative").isChecked(),
      false,
    );
    assert.equal(ctx.pages().filter((p) => p.url().endsWith("/300")).length, 1);
    assert.equal(await imported.count(), 4);
    assert.equal(await initiative.inputValue(), local);
    await dm.getByText("Party", { exact: true }).click();
    await player
      .locator(".actions")
      .getByText("Bonus actions", { exact: true })
      .waitFor();
    await player
      .locator(".actions")
      .getByText("Reactions", { exact: true })
      .waitFor();
    await player.getByRole("button", { name: /^Pin Fireball/ }).tap();
    await player.getByRole("button", { name: /^Unpin Fireball/ }).waitFor();
    // Build a real map layer so the player preview includes the masked tiles.
    const background = await ctx.request.post(
      url + "/api/upload/" + room.id + "/map",
      {
        multipart: {
          file: {
            name: "Background.png",
            mimeType: "image/png",
            buffer: await sharp({
              create: {
                width: 900,
                height: 600,
                channels: 3,
                background: "#31404b",
              },
            })
              .png()
              .toBuffer(),
          },
        },
      },
    );
    assert.ok(background.ok());
    const sid = (await ctx.cookies(url)).find((c) => c.name === "sid")!.value;
    const socket = io(url, {
      extraHeaders: { Cookie: "sid=" + sid },
      transports: ["websocket"],
      auth: { room: room.id },
      forceNew: true,
      reconnection: false,
    });
    try {
      const initial = await new Promise<View>((resolve, reject) => {
        socket.once("view", resolve);
        socket.once("connect_error", reject);
      });
      socket.emit("act", {
        scene: initial.scene.id,
        type: "stage",
        update: {
          kind: "Map",
          asset: (await background.json()).id,
          x: 0,
          y: 0,
          width: 30,
          hidden: false,
        },
      });
      await player.waitForFunction(() =>
        Array.from(
          document.querySelectorAll<HTMLImageElement>(
            '.board img[src*="/api/tile/"]',
          ),
        ).some((img) => img.naturalWidth > 0),
      );
    } finally {
      socket.close();
    }
    const pinned = player.getByRole("button", { name: /^Unpin Fireball/ });
    await player
      .locator(".actionRow")
      .filter({ has: pinned })
      .getByText("Preview", { exact: true })
      .tap();
    for (const [width, height] of [
      [390, 844],
      [412, 553],
      [844, 390],
      [1024, 768],
      [1440, 900],
    ]) {
      await player.setViewportSize({ width, height });
      await player.locator(".template").waitFor();
      await player.waitForTimeout(200);
      const area = (await player.locator(".area").boundingBox())!;
      const dock = (await player.locator(".aimDock").boundingBox())!;
      const title = (await player.locator(".aimTitle").boundingBox())!;
      assert.ok(
        area.y >= title.y + title.height - 1 &&
          area.y + area.height <= dock.y + 1 &&
          dock.y + dock.height <= height + 1,
      );
      assert.equal(await player.locator("aside").isVisible(), false);
      await player
        .locator(".area")
        .tap({ position: { x: width * 0.55, y: area.height * 0.5 } });
      if (width === 412) {
        const path = player.locator(".template line");
        const x = await path.getAttribute("x2");
        await player.getByLabel("Share action roll").selectOption("private");
        await player.locator(".aimDice button").tap();
        await player
          .locator(".aimDice output")
          .filter({ hasText: /^\d+$/ })
          .waitFor();
        const total = Number(
          await player.locator(".aimDice output").textContent(),
        );
        assert.ok(total >= 8 && total <= 48);
        assert.equal(await path.getAttribute("x2"), x);
        assert.equal(
          await player
            .locator(".aimDice")
            .evaluate((el) => el.scrollWidth <= el.clientWidth),
          true,
        );
      }
      await player.screenshot({ path: dir + "/aim" + width + ".png" });
    }
    await player.getByLabel("Targets and sharing").tap();
    await player.getByText("Attach", { exact: true }).tap();
    await guest.locator(".template").waitFor();
    await player.getByText("Back", { exact: true }).tap();
    await player.getByText("Dismiss", { exact: true }).tap();
    await guest.locator(".template").waitFor({ state: "detached" });
    await player.getByText("Reroll", { exact: true }).waitFor();
    assert.equal(
      await player
        .locator(".unitcard")
        .getByLabel("HP", { exact: true })
        .inputValue(),
      "14",
    );
    assert.equal(
      await player.locator(".result").filter({ hasText: "Fireball" }).count(),
      1,
    );
    await player.setViewportSize({ width: 390, height: 844 });
    for (const [group, line] of [
      ["Bonus actions", "Quick step"],
      ["Reactions", "Shield"],
    ]) {
      const summary = player
        .locator(".actions summary")
        .filter({ hasText: group });
      if (
        !(await summary.evaluate(
          (el) => (el.parentElement as HTMLDetailsElement).open,
        ))
      )
        await summary.tap();
      await player
        .locator(".actionRow")
        .filter({ hasText: line })
        .getByText("Preview", { exact: true })
        .tap();
      await player.locator(".template").waitFor();
      await player.locator(".aimTitle").filter({ hasText: line }).waitFor();
      await player.locator(".aimDice button").waitFor();
      assert.equal(await player.locator("aside").isVisible(), false);
      const area = (await player.locator(".area").boundingBox())!;
      const caster = (await player
        .locator(".piece[title=Mira]")
        .boundingBox())!;
      assert.ok(
        caster.x >= area.x &&
          caster.y >= area.y &&
          caster.x + caster.width <= area.x + area.width &&
          caster.y + caster.height <= area.y + area.height,
      );
      await player.getByText("Back", { exact: true }).tap();
      await pinned.waitFor();
      assert.equal(
        await player
          .locator(".unitcard")
          .getByLabel("HP", { exact: true })
          .inputValue(),
        "14",
      );
    }
    await player
      .locator(".actionRow")
      .filter({ hasText: "Ray +7" })
      .getByText("Preview")
      .tap();
    await player.getByLabel("D20 roll mode").selectOption("advantage");
    await player.getByLabel("Share action roll").selectOption("private");
    await player.locator(".aimDice button").tap();
    await player
      .locator(".aimDice output")
      .filter({ hasText: /^\d+$/ })
      .waitFor();
    await player.getByLabel("Action dice").selectOption("2d8+4");
    assert.equal(await player.locator(".aimDice output").textContent(), "—");
    assert.equal(await player.getByLabel("D20 roll mode").count(), 0);
    await player.getByLabel("Roll formula").fill("999d8");
    assert.equal(await player.locator(".aimDice button").isEnabled(), false);
    await player.getByLabel("Roll formula").fill("1d4+12");
    await player.locator(".aimDice button").tap();
    await player.locator(".aimDice output[title^='1d4+12']").waitFor();
    assert.equal(
      await player.getByLabel("Share action roll").inputValue(),
      "private",
    );
    await player.getByText("Back", { exact: true }).tap();
    await dm.locator("aside").getByText("Combat", { exact: true }).click();
    await dm.getByText("Start combat", { exact: true }).click();
    await player
      .locator(".reviewDue")
      .filter({ hasText: "Check ward" })
      .waitFor();
    assert.equal(
      await player
        .locator(".reviewDue")
        .filter({ hasText: "Check blessing" })
        .count(),
      0,
    );
    assert.equal(await guest.getByText(/Check ward/).count(), 0);
    await player.getByLabel("Close library").tap();
    const turnBar = player.locator(".turnBar");
    const rewind = turnBar.getByText("Rewind");
    await rewind.waitFor();
    await player.getByText("Your turn", { exact: true }).waitFor();
    await player
      .locator(".conditionBadge")
      .filter({ hasText: "Review" })
      .waitFor();
    assert.equal(await guest.locator(".turnNotice").count(), 0);
    const actor = player.locator(".piece.turn");
    const input = await player.context().newCDPSession(player);
    for (const [width, height] of [
      [390, 844],
      [844, 390],
      [768, 1024],
      [1024, 768],
    ]) {
      await player.setViewportSize({ width, height });
      await player.getByTitle("Fit map").tap();
      const gesture = async (
        type: "touchStart" | "touchMove" | "touchEnd",
        xs: number[],
        y: number,
      ) =>
        input.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: xs.map((x, id) => ({ x, y, id })),
        });
      const area = (await player.locator(".area").boundingBox())!;
      const cx = area.x + area.width / 2,
        cy = area.y + area.height / 2;
      const board = (await player.locator(".board").boundingBox())!;
      await gesture("touchStart", [cx - 40, cx + 40], cy);
      await gesture("touchMove", [cx - 60, cx + 60], cy + 12);
      await gesture("touchEnd", [], 0);
      await player.waitForFunction(
        (w) =>
          document.querySelector(".board")!.getBoundingClientRect().width >
          w * 1.25,
        board.width,
      );
      await player.locator(".queue button[aria-current=true]").tap();
      const start = await actor.evaluate((el) => el.style.left);
      const waitForPosition = async (x: string) =>
        Promise.all(
          [dm, player].map((page) =>
            page.waitForFunction(
              (expected) =>
                document.querySelector<HTMLElement>(".piece.turn")?.style
                  .left === expected,
              x,
            ),
          ),
        );
      const drag = async (previous: string) => {
        const box = (await actor.boundingBox())!;
        assert.ok(box.y > (await turnBar.boundingBox())!.y);
        await gesture(
          "touchStart",
          [box.x + box.width / 2],
          box.y + box.height / 2,
        );
        await gesture(
          "touchMove",
          [box.x + box.width * 2.5],
          box.y + box.height / 2,
        );
        await gesture("touchEnd", [], 0);
        await dm.waitForFunction((x) => {
          const el = document.querySelector<HTMLElement>(".piece.turn");
          return !!el && el.style.left !== x;
        }, previous);
        const next = await dm
          .locator(".piece.turn")
          .evaluate((el) => el.style.left);
        await waitForPosition(next);
        return next;
      };
      const intermediate = await drag(start);
      const end = await drag(intermediate);
      assert.notEqual(end, start);
      await rewind.tap();
      await waitForPosition(intermediate);
      await rewind.tap();
      await waitForPosition(start);
      await player.screenshot({ path: dir + "/combat" + width + ".png" });
    }
    await dm.getByText("End", { exact: true }).click();
    await dm.getByText("Creatures", { exact: true }).click();
    await dm.getByLabel("Unit name").fill("Sentinel");
    await dm.getByLabel("HP", { exact: true }).fill("15");
    await dm.getByText("Save creature", { exact: true }).click();
    await dm.getByLabel("Quantity").fill("2");
    await dm.getByText("Place Sentinel", { exact: true }).click();
    await dm.locator(".board").click({ position: { x: 200, y: 200 } });
    await dm.locator(".piece.secret").nth(1).waitFor();
    await dm.getByTitle("Library").click();
    await dm.getByText("Combat", { exact: true }).click();
    assert.equal(
      await dm.locator(".result").filter({ hasText: "Fireball" }).count(),
      0,
    );
    await dm.getByText("Roll creatures", { exact: true }).click();
    await dm.locator(".result").filter({ hasText: "Sentinel B" }).waitFor();
    assert.equal(await player.getByText(/Sentinel/).count(), 0);
    await dm.locator(".order button").filter({ hasText: "Sentinel A" }).click();
    await dm.getByText("Reveal", { exact: true }).click();
    await player.locator(".piece[title='Sentinel A']").waitFor();
    await dm.getByText("Tools", { exact: true }).click();
    await dm.getByText("Mob", { exact: true }).click();
    await dm.getByText("Token-specific controls", { exact: true }).click();
    await dm.getByLabel("Attackers").fill("2");
    await dm.getByLabel("Attackers").blur();
    await dm.getByText("Roll up to 30 attacks").click();
    await dm.locator(".result").filter({ hasText: "Attack 2" }).waitFor();

    // Exercise every DM tool against the real room and a separate player.
    const tools = dm.locator("aside .combat");
    const enter = async (label: string, value: number) => {
      const field = tools.getByLabel(label, { exact: true });
      await field.fill(String(value));
      await field.blur();
      await tools
        .locator('input[value="' + value + '"]')
        .first()
        .waitFor();
    };
    await tools.getByLabel("Rules").selectOption("2014");
    await tools.getByText(/2014 group estimate/).waitFor();
    await tools.getByLabel("Rules").selectOption("2024");
    await tools.getByText(/Expected hits/).waitFor();
    await enter("Saving creatures", 3);
    await enter("Mob save bonus", -2);
    await tools.getByText("Roll up to 30 saves").click();
    await tools
      .locator(".result")
      .filter({ hasText: "Save 3" })
      .filter({ hasText: "1d20-2" })
      .waitFor();
    const exercises: [string, string, number, [string, string][]][] = [
      [
        "Trap",
        "Damage dice",
        3,
        [
          ["Search", "1d20"],
          ["Disarm", "1d20"],
          ["Save", "1d20"],
          ["Trap damage", "3d6"],
        ],
      ],
      ["Object", "Object AC", 17, []],
      ["Treasure", "Gold pool", 103, [["Treasure table", "1d100"]]],
      ["Vehicle", "Driver bonus", 4, [["Handling", "1d20+4"]]],
      ["Morale", "Wisdom bonus", -1, [["Morale", "1d20-1"]]],
      [
        "Chase",
        "CON bonus",
        2,
        [
          ["Constitution", "1d20+2"],
          ["Complication", "1d20"],
        ],
      ],
      [
        "Naval",
        "Crew quality",
        5,
        [
          ["Crew", "1d20+5"],
          ["Lookout", "1d20+5"],
          ["Helm", "1d20+5"],
          ["Wind direction", "1d8"],
        ],
      ],
      [
        "Aerial",
        "Altitude (ft)",
        245,
        [
          ["Pilot", "1d20"],
          ["Fall", "20d6"],
        ],
      ],
      [
        "Mass combat",
        "Battle rating",
        7,
        [
          ["Formation", "1d20+7"],
          ["Opposition", "1d20"],
        ],
      ],
    ];
    for (const [mode, key, value, checks] of exercises) {
      await tools.getByRole("button", { name: mode, exact: true }).click();
      await tools.getByText("Token-specific controls", { exact: true }).click();
      await enter(key, value);
      if (mode === "Treasure") {
        await enter("Shares", 4);
        await tools.getByText(/25 gp per share · 3 gp left/).waitFor();
      }
      if (mode === "Chase")
        await tools.getByText(/Free Dash allowance 5/).waitFor();
      for (const [name, formula] of checks) {
        await tools
          .getByRole("button", { name: "Roll " + name, exact: true })
          .click();
        const row = tools
          .locator(".result")
          .first()
          .filter({ hasText: name + " · " });
        await row.waitFor();
        assert.ok(
          (await row.locator("small").innerText()).startsWith(formula + " "),
          name,
        );
      }
    }
    await tools.getByRole("button", { name: "Trap", exact: true }).click();
    await tools.getByText("Token-specific controls", { exact: true }).click();
    assert.equal(await tools.getByLabel("Damage dice").inputValue(), "3");
    const trapCatalogue = tools
      .locator(".readyKits:visible details.toolReference")
      .filter({
        has: dm.locator("summary", { hasText: "Trap source catalogue" }),
      });
    await trapCatalogue.locator("summary:visible").click();
    await trapCatalogue.getByLabel("Open local JSON").setInputFiles({
      name: "traps.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          trap: [
            {
              name: "Secret pit",
              source: "TEST",
              entries: [
                "Fall for {@damage 2d6}.",
                {
                  type: "table",
                  caption: "Deep pit",
                  colLabels: ["Tier", "Impact"],
                  rows: [["High", "{@damage 4d6}"]],
                },
              ],
            },
          ],
        }),
      ),
    });
    await trapCatalogue.getByLabel("Reference book").selectOption("TEST");
    await trapCatalogue.getByLabel("Find reference").fill("pit");
    await trapCatalogue
      .getByLabel("Reference entry")
      .selectOption({ index: 1 });
    await trapCatalogue
      .getByRole("row")
      .filter({ hasText: "High" })
      .getByText("Roll 4d6")
      .click();
    await tools
      .locator(".result")
      .first()
      .filter({ hasText: "Secret pit · High" })
      .waitFor();
    await trapCatalogue.getByText("Roll 2d6", { exact: true }).click();
    await tools
      .locator(".result")
      .first()
      .filter({ hasText: "Secret pit" })
      .waitFor();
    await tools.getByText("Request a status review").click();
    await tools.getByLabel("Affected token").selectOption({ label: "Mira" });
    await tools.getByLabel("Review type").selectOption("Resource");
    await tools.getByText("Notify DM and controller").click();
    await player.getByTitle("Library").tap();
    await player.getByText("Combat", { exact: true }).tap();
    const requests = player.getByText("Status requests", { exact: true });
    if ((await requests.getAttribute("aria-expanded")) === "false")
      await requests.tap();
    await player
      .locator(".reviewList")
      .getByText(/requested Resource/)
      .first()
      .waitFor();
    assert.equal(await player.getByText(/Secret pit/).count(), 0);
    assert.equal(
      await player
        .locator(".result")
        .filter({ hasText: /Formation ·|Trap damage ·|Crew ·|Save 3/ })
        .count(),
      0,
    );
    assert.equal(
      await player.getByRole("button", { name: "Tools", exact: true }).count(),
      0,
    );
    await player.getByLabel("Close library").tap();

    await campaign
      .locator("article")
      .first()
      .evaluate((el) => el.remove());
    await player.getByText("Access ended. Return home").waitFor();
    assert.equal((await join("801")).status(), 403);
  },
);

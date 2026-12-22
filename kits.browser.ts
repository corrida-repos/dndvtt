import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { io } from "socket.io-client";
import { executablePath, startTestServer } from "./test-browser";
import sharp from "sharp";
import type { View } from "./shared";

test(
  "ready cards work on a blank map, stay private and reload with scene state",
  { timeout: 60000 },
  async (t) => {
    const password = randomUUID();
    const url = await startTestServer(t, "data/kits-" + randomUUID(), password);
    const browser = await chromium.launch({
      executablePath,
      args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
    });
    t.after(() => browser.close());
    const dm = await browser.newPage({
      viewport: { width: 1366, height: 768 },
    });
    const guest = await browser.newPage();
    dm.setDefaultTimeout(7500);
    await dm.goto(url);
    await dm.getByLabel("DM password").fill(password);
    await dm.getByRole("button", { name: "Sign in" }).click();
    await dm.getByPlaceholder("New room name").fill("Prepared encounters");
    await dm.getByRole("button", { name: "Create room" }).click();
    await dm.getByRole("button", { name: "Tools", exact: true }).click();
    await dm.getByRole("button", { name: "Siege", exact: true }).click();
    await dm
      .getByLabel("Choose siege equipment")
      .selectOption({ label: "Ballista" });
    await dm.getByRole("button", { name: "Add Ballista" }).click();
    const ballista = dm
      .locator(".kitCard")
      .filter({ has: dm.getByText("Ballista", { exact: true }) });
    await ballista.waitFor();
    assert.equal(
      await ballista
        .getByRole("button", { name: "Fire", exact: true })
        .isEnabled(),
      false,
    );
    await ballista.getByRole("button", { name: "Load", exact: true }).click();
    await ballista.getByRole("button", { name: "Aim", exact: true }).click();
    await ballista.getByRole("button", { name: "Fire", exact: true }).click();
    await ballista
      .locator(".kitResult")
      .getByText("1d20+6", { exact: false })
      .waitFor();
    assert.equal(
      await ballista.getByLabel("Ammunition", { exact: true }).inputValue(),
      "9",
    );
    await ballista.getByLabel("DM notes").fill("Hidden firing position");
    await ballista.getByLabel("DM notes").blur();
    assert.equal(await dm.locator(".piece").count(), 0);
    const [room] = await (await dm.request.get(url + "/api/rooms")).json();
    await guest.goto(url + "/join/" + room.invite);
    await guest.getByLabel("Display name").fill("Guest");
    await guest.getByRole("button", { name: "Join room" }).click();
    await guest.locator(".board").waitFor();
    const cookie = (await guest.context().cookies()).find(
      (c) => c.name === "sid",
    )!;
    const socket = io(url, {
      extraHeaders: { Cookie: "sid=" + cookie.value },
      transports: ["websocket"],
      auth: { room: room.id },
      forceNew: true,
      reconnection: false,
    });
    t.after(() => socket.close());
    const view = await new Promise<any>((resolve) =>
      socket.once("view", resolve),
    );
    assert.equal(view.tracker.kits, undefined);
    assert.ok(!JSON.stringify(view).includes("Hidden firing position"));
    assert.equal(view.tracker.log.length, 0);
    await dm.reload();
    await dm.getByRole("button", { name: "Tools", exact: true }).click();
    await dm.getByRole("button", { name: "Siege", exact: true }).click();
    await ballista.waitFor();
    assert.equal(
      await ballista.getByLabel("Ammunition", { exact: true }).inputValue(),
      "9",
    );
    assert.equal(
      await ballista.getByLabel("DM notes").inputValue(),
      "Hidden firing position",
    );

    await dm.getByRole("button", { name: "Vehicle", exact: true }).click();
    await dm.getByText("Vehicle source catalogue", { exact: true }).click();
    await dm.getByLabel("Open local JSON").setInputFiles({
      name: "fixture.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          vehicle: [
            {
              name: "Fixture ship",
              source: "TEST",
              hull: { ac: 15, hp: 300 },
              weapon: [
                {
                  name: "Deck gun",
                  ac: 15,
                  hp: 50,
                  entries: ["{@hit 6} to hit, {@damage 3d10}"],
                },
              ],
            },
          ],
        }),
      ),
    });
    await dm
      .getByLabel("Reference entry")
      .selectOption({ label: "Fixture ship · TEST · vehicle" });
    await dm.getByRole("button", { name: "Prepare playable card" }).click();
    const ship = dm.locator(".kitCard").filter({ hasText: "Fixture ship" });
    await ship.getByLabel("Hull HP · AC 15", { exact: true }).waitFor();
    assert.equal(
      await ship
        .getByLabel("Deck gun HP · AC 15", { exact: true })
        .inputValue(),
      "50",
    );
    await ship
      .getByRole("button", { name: "Decrease Deck gun HP · AC 15" })
      .click();
    await ship
      .getByRole("button", { name: "Deck gun · 3d10", exact: true })
      .click();
    await ship
      .locator(".kitResult .result small")
      .filter({ hasText: "3d10" })
      .waitFor();
    assert.equal(
      await ship.getByLabel("Hull HP · AC 15", { exact: true }).inputValue(),
      "300",
    );
    assert.equal(
      await ship
        .getByLabel("Deck gun HP · AC 15", { exact: true })
        .inputValue(),
      "49",
    );
    assert.equal(
      await guest.getByRole("button", { name: "Tools", exact: true }).count(),
      0,
    );
    const downloaded = dm.waitForEvent("download");
    await ship.getByRole("button", { name: "Export card" }).click();
    const exportPath = await (await downloaded).path();
    await dm.getByText("Import a prepared feature", { exact: true }).click();
    await dm.getByLabel("Import prepared card").setInputFiles(exportPath!);
    await dm
      .locator(".kitCard")
      .filter({ hasText: "Fixture ship" })
      .nth(1)
      .waitFor();
    assert.equal(
      await dm
        .locator(".kitCard")
        .filter({ hasText: "Fixture ship" })
        .nth(1)
        .getByLabel("Deck gun HP · AC 15", { exact: true })
        .inputValue(),
      "50",
    );
    await dm.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await ship
      .first()
      .getByRole("button", { name: "Copy card", exact: true })
      .click();
    await ship.first().getByText("Card copied.", { exact: true }).waitFor();
    const copied = await dm.evaluate(() => navigator.clipboard.readText());
    await dm.getByLabel("Paste prepared card").fill(copied);
    await dm.getByRole("button", { name: "Prepare pasted card" }).click();
    await ship.nth(2).waitFor();
    assert.equal(
      await ship
        .nth(2)
        .getByLabel("Deck gun HP · AC 15", { exact: true })
        .inputValue(),
      "50",
    );
    await dm.setViewportSize({ width: 412, height: 850 });
    const activityWidths = await dm
      .locator(".dmToolNav button")
      .evaluateAll((buttons) =>
        buttons.map((button) => button.getBoundingClientRect().width),
      );
    assert.ok(
      activityWidths.every((width) => width >= 80),
      "DM activity labels need enough space to remain readable",
    );
    await dm.getByRole("button", { name: "Trap", exact: true }).click();
    await dm.getByText("Trap source catalogue", { exact: true }).click();
    await dm.getByLabel("Open local JSON").setInputFiles({
      name: "complex-trap.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          trap: [
            {
              name: "Sphere of Crushing Doom",
              source: "XGE",
              trapHazType: "CMPX",
              trigger: ["Open the door"],
              eActive: [
                {
                  type: "list",
                  items: [
                    {
                      name: "Sphere of Crushing Doom (Initiative 10)",
                      entry: "{@damage 4d10}",
                    },
                  ],
                },
              ],
            },
          ],
        }),
      ),
    });
    await dm
      .getByLabel("Reference entry")
      .selectOption({ label: "Sphere of Crushing Doom · XGE · trap" });
    await dm.getByRole("button", { name: "Prepare playable card" }).click();
    const trap = dm
      .locator(".kitCard")
      .filter({ hasText: "Sphere of Crushing Doom" });
    await trap.getByText("Dormant", { exact: true }).waitFor();
    assert.equal(
      await trap
        .getByRole("button", { name: "Initiative 10 · Sphere impact" })
        .isEnabled(),
      false,
    );
    await trap.getByRole("button", { name: "Trigger trap" }).click();
    await trap
      .getByRole("button", { name: "Initiative 10 · Sphere impact" })
      .click();
    await trap
      .locator(".kitResult .result small")
      .filter({ hasText: "4d10" })
      .waitFor();
    await dm.getByText("Active · Round 1", { exact: true }).waitFor();
    assert.equal(
      await trap
        .getByLabel("Sphere damage (d10)", { exact: true })
        .inputValue(),
      "6",
    );
  },
);

test(
  "the Treasure activity automatically prepares encounter loot and the source library stays DM-only",
  { timeout: 60000 },
  async (t) => {
    const password = randomUUID(),
      url = await startTestServer(t, "data/treasure-" + randomUUID(), password);
    const browser = await chromium.launch({
      executablePath,
      args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
    });
    t.after(() => browser.close());
    const dm = await browser.newPage({
        viewport: { width: 1366, height: 768 },
      }),
      guest = await browser.newPage();
    dm.setDefaultTimeout(7500);
    await dm.goto(url);
    await dm.getByLabel("DM password").fill(password);
    await dm.getByRole("button", { name: "Sign in" }).click();
    await dm.getByPlaceholder("New room name").fill("Loot fixture");
    await dm.getByRole("button", { name: "Create room" }).click();
    const [room] = await (await dm.request.get(url + "/api/rooms")).json();
    const loot = {
      individual: [
        {
          source: "XDMG",
          page: 120,
          crMin: 0,
          crMax: 4,
          table: [{ min: 1, max: 100, coins: { gp: "10" } }],
        },
        {
          source: "XDMG",
          page: 120,
          crMin: 5,
          crMax: 10,
          table: [{ min: 1, max: 100, coins: { gp: "90" } }],
        },
      ],
      hoard: [
        {
          source: "XDMG",
          page: 120,
          crMin: 5,
          crMax: 10,
          coins: { gp: "100" },
          table: [{ min: 1, max: 100 }],
        },
      ],
    };
    assert.ok(
      (
        await dm.request.post(url + "/api/compendium/book", {
          data: { path: "loot.json", data: loot },
        })
      ).ok(),
    );
    const cookie = (await dm.context().cookies()).find(
      (c) => c.name === "sid",
    )!;
    const socket = io(url, {
      extraHeaders: { Cookie: "sid=" + cookie.value },
      transports: ["websocket"],
      auth: { room: room.id },
      forceNew: true,
      reconnection: false,
    });
    t.after(() => socket.close());
    let state = await new Promise<View>((resolve) =>
      socket.once("view", resolve),
    );
    async function act(command: object, predicate: (view: View) => boolean) {
      state = await new Promise<View>((resolve, reject) => {
        const clear = () => {
          clearTimeout(timer);
          socket.off("view", received);
          socket.off("problem", problem);
        };
        const timer = setTimeout(() => {
          clear();
          reject(Error("No view for " + JSON.stringify(command)));
        }, 5000);
        function received(view: View) {
          if (!predicate(view)) return;
          clear();
          resolve(view);
        }
        function problem(message: string) {
          clear();
          reject(Error(message));
        }
        socket.on("view", received);
        socket.once("problem", problem);
        socket.emit("act", { scene: state.scene.id, ...command });
      });
    }
    const image = await sharp({
      create: { width: 32, height: 32, channels: 3, background: "#995555" },
    })
      .png()
      .toBuffer();
    for (const [name, cr, party] of [
      ["Goblin", "1/4", false],
      ["Ogre", "5", false],
      ["Ally", "20", true],
    ] as const) {
      const reply = await dm.request.post(
        url + "/api/upload/" + room.id + "/token",
        {
          multipart: {
            file: { name: name + ".png", mimeType: "image/png", buffer: image },
          },
        },
      );
      assert.ok(reply.ok());
      const asset = await reply.json();
      await act(
        {
          type: "saveUnit",
          unit: {
            name,
            size: 1,
            asset: asset.id,
            base: { hp: 12, maxHp: 12, cr, party },
          },
        },
        (v) => !!v.collection?.some((c) => c.name === name),
      );
      const count = state.scene.tokens.length;
      await act(
        {
          type: "deploy",
          asset: asset.id,
          count: 1,
          hidden: !party,
          x: 2 + count * 2,
          y: 2,
        },
        (v) => v.scene.tokens.length === count + 1,
      );
    }
    await dm.getByRole("button", { name: "Tools", exact: true }).click();
    for (const activity of ["Naval", "Chase", "Trap", "Treasure", "Trap"]) {
      await dm.getByRole("button", { name: activity, exact: true }).click();
      assert.equal(
        await dm.locator(".readyKits").count(),
        1,
        activity + " left a previous activity mounted",
      );
    }
    await dm.getByRole("button", { name: "Treasure", exact: true }).click();
    const rewards = dm.locator(".treasureDesk .kitCard summary");
    await rewards.filter({ hasText: /^Goblin · CR 1\/4$/ }).waitFor();
    await rewards.filter({ hasText: /^Ogre · CR 5$/ }).waitFor();
    assert.equal(
      await rewards.filter({ hasText: /^Ally · CR 20$/ }).count(),
      0,
    );
    await dm
      .locator(".treasureTotal")
      .getByText("100 GP", { exact: true })
      .waitFor();
    await dm.getByText("Prepare a treasure hoard", { exact: true }).click();
    await dm.getByRole("button", { name: "Generate hoard for Ogre" }).click();
    await dm.getByText("Ogre · CR 5 · Hoard", { exact: true }).waitFor();
    await dm
      .locator(".treasureTotal")
      .getByText("200 GP", { exact: true })
      .waitFor();
    await dm.reload();
    await dm.getByRole("button", { name: "Tools", exact: true }).click();
    await dm.getByRole("button", { name: "Treasure", exact: true }).click();
    await dm
      .locator(".treasureTotal")
      .getByText("200 GP", { exact: true })
      .waitFor();
    await dm.getByText(/Source library ·/).click();
    await dm.route(
      "https://api.github.com/repos/5etools-mirror-3/5etools-src/git/trees/*",
      (route) =>
        route.fulfill({
          json: {
            truncated: false,
            tree: [
              { type: "blob", path: "data/trapshazards.json" },
              { type: "blob", path: "data/loot.json" },
            ],
          },
        }),
    );
    await dm.route("**/data/trapshazards.json", (route) =>
      route.fulfill({
        json: {
          trap: [
            {
              name: "Fixture pressure plate",
              source: "TEST",
              entries: ["Fixture"],
            },
          ],
        },
      }),
    );
    await dm
      .getByRole("button", { name: "Save 5etools source library" })
      .click();
    await dm
      .getByText("2 / 2 source JSON files saved", { exact: true })
      .waitFor();
    await dm.getByLabel("Search source library").fill("pressure TEST");
    await dm.getByRole("button", { name: "Search saved sources" }).click();
    await dm.getByRole("button", { name: /Fixture pressure plate/ }).click();
    await dm.getByRole("button", { name: "Prepare in scene" }).click();
    await dm
      .locator(".kitCard")
      .filter({ hasText: "Fixture pressure plate" })
      .waitFor();

    await guest.goto(url + "/join/" + room.invite);
    await guest.getByLabel("Display name").fill("Guest");
    await guest.getByRole("button", { name: "Join room" }).click();
    await guest.locator(".board").waitFor();
    for (const path of [
      "compendium",
      "compendium/book?path=loot.json",
      "compendium/search?q=pressure",
    ]) {
      assert.equal(
        (await guest.request.get(url + "/api/" + path)).status(),
        403,
      );
    }
    const guestCookie = (await guest.context().cookies()).find(
      (c) => c.name === "sid",
    )!;
    const observer = io(url, {
      extraHeaders: { Cookie: "sid=" + guestCookie.value },
      transports: ["websocket"],
      auth: { room: room.id },
      forceNew: true,
      reconnection: false,
    });
    t.after(() => observer.close());
    const view = await new Promise<View>((resolve) =>
      observer.once("view", resolve),
    );
    assert.equal(view.tracker.treasure, undefined);
    assert.equal(view.tracker.kits, undefined);
    assert.ok(!JSON.stringify(view).includes("Fixture pressure plate"));
  },
);

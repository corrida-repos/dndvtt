import { test } from "node:test";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { testEnv, executablePath } from "./test-browser.ts";
import assert from "node:assert/strict";
import sharp from "sharp";

test(
  "DM portrait cropping, fantasy group preview, renames and prepared names",
  { timeout: 110000 },
  async (t) => {
    const password = randomUUID(),
      url = "http://127.0.0.1:3739",
      dir = "data/names-" + randomUUID();
    const server = spawn(process.execPath, ["server.ts"], {
      env: { ...testEnv, PORT: "3739", DATA_DIR: dir, DM_PASSWORD: password },
    });
    t.after(() => {
      server.kill();
    });
    await new Promise<void>((ok, fail) => {
      server.stdout.on("data", (d) => {
        if (String(d).includes("Server listening")) ok();
      });
      server.once("exit", () => fail(Error("Need port 3739")));
    });
    const browser = await chromium.launch({
      executablePath,
      args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
    });
    t.after(() => browser.close());
    const dm = await browser.newPage({
      viewport: { width: 1366, height: 768 },
      hasTouch: true,
    });
    const errors: string[] = [];
    dm.on("pageerror", (e) => errors.push(e.message));
    dm.setDefaultTimeout(7500);
    try {
      await dm.goto(url);
      await dm.locator("#value").fill(password);
      const click = async (name: string) =>
        dm.getByRole("button", { name, exact: true }).click();
      await click("Sign in");
      await dm.getByPlaceholder("New room name").fill("Names");
      await click("Create room");
      await click("Creatures");
      const [room] = await (await dm.request.get(url + "/api/rooms")).json();
      const image = await sharp({
        create: { width: 900, height: 300, channels: 3, background: "#ff0000" },
      })
        .composite([
          {
            input: await sharp({
              create: {
                width: 300,
                height: 300,
                channels: 3,
                background: "#0000ff",
              },
            })
              .png()
              .toBuffer(),
            left: 600,
            top: 0,
          },
        ])
        .png()
        .toBuffer();
      await dm.getByLabel("Unit name").fill("Goblin");
      const file = dm.getByLabel("Custom portrait");
      await file.setInputFiles({
        name: "broken.png",
        mimeType: "image/png",
        buffer: Buffer.from("broken"),
      });
      await dm.getByText(/Choose a readable PNG/).waitFor();
      assert.ok(
        await dm.getByText("Save creature", { exact: true }).isDisabled(),
      );
      await file.setInputFiles({
        name: "monster.png",
        mimeType: "image/png",
        buffer: image,
      });
      const preview = dm.getByLabel("Token preview");
      await preview.waitFor();
      const pixel = async (x: number) =>
        preview.evaluate(
          (c, x) => [
            ...(c as HTMLCanvasElement)
              .getContext("2d")!
              .getImageData(x, x, 1, 1).data,
          ],
          x,
        );
      assert.equal((await pixel(0))[3], 0);
      assert.equal((await pixel(256))[0], 255);
      await click("Square");
      await dm.getByLabel("Horizontal position").press("End");
      await dm.waitForFunction(
        () =>
          document
            .querySelector<HTMLCanvasElement>(".portraitCrop canvas")!
            .getContext("2d")!
            .getImageData(256, 256, 1, 1).data[2] === 255,
      );
      assert.equal((await pixel(0))[3], 255);
      await click("Round");
      await dm.screenshot({ path: dir + "/crop.png" });
      await click("Save creature");
      await dm.getByText("Place Goblin", { exact: true }).waitFor();
      const packed = await (
        await dm.request.get(url + "/api/collection/" + room.id)
      ).json();
      const art = sharp(Buffer.from(packed.units[0].webp, "base64"));
      const { data, info } = await art
        .raw()
        .toBuffer({ resolveWithObject: true });
      assert.deepEqual(
        [info.width, info.height, info.channels, data[3]],
        [512, 512, 4, 0],
      );
      assert.ok(data[(256 * 512 + 256) * 4 + 2] > 240);
      await dm.getByLabel("Quantity").fill("3");
      const mode = dm.getByLabel("Group naming").first();
      assert.equal(await mode.inputValue(), "letters");
      await mode.selectOption("fantasy");
      await click("Place Goblin");
      const dialog = dm.getByRole("dialog");
      const species = dialog.getByLabel("Species", { exact: true });
      assert.equal(await species.inputValue(), "Goblin");
      await dialog.getByLabel("Name 2", { exact: true }).fill("Ember");
      await click("Reroll all");
      assert.equal(
        await dialog.getByLabel("Name 2", { exact: true }).inputValue(),
        "Ember",
      );
      await click("Reroll name 1");
      await dm.screenshot({ path: dir + "/group.png" });
      await click("Choose position");
      await dm.locator(".board").click({ position: { x: 240, y: 220 } });
      const ember = dm.locator('.piece[title="Ember"]');
      await ember.waitFor();
      assert.equal(await dm.locator(".piece.secret").count(), 3);
      await ember.click();
      await click("Ember");
      await species.fill("Dragon");
      await dialog.getByText("Dragon", { exact: true }).click();
      await dialog.getByLabel("Variant").selectOption("Red");
      await click("Generate name");
      const field = dialog.getByLabel("Token name", { exact: true });
      assert.notEqual(await field.inputValue(), "Ember");
      for (const [width, height] of [
        [1366, 768],
        [768, 1024],
        [390, 844],
        [320, 568],
        [844, 390],
      ]) {
        await dm.setViewportSize({ width, height });
        await dialog.waitFor();
        assert.ok(
          await dialog.evaluate(
            (el) =>
              el.scrollWidth <= el.clientWidth + 1 &&
              el.getBoundingClientRect().width <= innerWidth,
          ),
        );
        await dm.screenshot({ path: dir + "/dialog" + width + ".png" });
      }
      await dm.setViewportSize({ width: 1366, height: 768 });
      await click("Cancel");
      await ember.waitFor();
      await click("Ember");
      await click("Generate name");
      const name = await field.inputValue();
      await click("Save");
      await dm.getByTitle(name, { exact: true }).first().waitFor();
      await dm.reload();
      await dm.getByTitle(name, { exact: true }).first().waitFor();
      await click("Creatures");
      const prepared = dm
        .locator("details")
        .filter({ hasText: "Prepared encounter" });
      await prepared.locator("summary").click();
      await prepared.locator("input").setInputFiles({
        name: "test.json",
        mimeType: "application/json",
        buffer: Buffer.from(
          JSON.stringify([
            { name: "Goblin", x: 2, y: 3, customName: "Pinned" },
            { name: "Goblin", x: 3, y: 3 },
          ]),
        ),
      });
      await prepared.getByLabel("Group naming").selectOption("fantasy");
      await prepared.getByText("Place hidden group").click();
      assert.ok(
        await dialog
          .getByLabel("Name 1", { exact: true })
          .evaluate((el) => (el as HTMLInputElement).readOnly),
      );
      await click("Reroll all");
      assert.equal(
        await dialog.getByLabel("Name 1", { exact: true }).inputValue(),
        "Pinned",
      );
      const generated = await dialog
        .getByLabel("Name 2", { exact: true })
        .inputValue();
      await dialog.getByText("Place hidden group").click();
      await dm.getByTitle("Pinned", { exact: true }).first().waitFor();
      await dm.getByTitle(generated, { exact: true }).first().waitFor();
      const pl = await browser.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      pl.setDefaultTimeout(5000);
      pl.on("pageerror", (e) => errors.push(e.message));
      await pl.goto(url + "/join/" + room.invite);
      await pl.locator("#value").fill("Guest");
      await pl.getByText("Join room").tap();
      await pl.locator(".board").waitFor();
      assert.equal(await pl.locator(".piece").count(), 0);
      await pl.locator("[title=Library]").tap();
      await pl.locator("input[type=file]").setInputFiles({
        name: "Kobold.png",
        mimeType: "image/png",
        buffer: image,
      });
      await pl.getByText("Place token · Cancel").waitFor();
      await pl.locator(".area").tap({ position: { x: 200, y: 300 } });
      await pl.locator(".piece[title=Kobold]").tap();
      const tap = async (name: string) =>
        pl.getByRole("button", { name, exact: true }).tap();
      await tap("Kobold");
      await tap("Generate name");
      const renamed = await pl
        .getByLabel("Token name", { exact: true })
        .inputValue();
      assert.notEqual(renamed, "Kobold");
      await tap("Save");
      await dm.getByTitle(renamed, { exact: true }).first().waitFor();
      assert.deepEqual(errors, []);
    } catch (e) {
      await dm.screenshot({ path: dir + "/failure.png" });
      console.log(dir, errors);
      throw e;
    }
  },
);

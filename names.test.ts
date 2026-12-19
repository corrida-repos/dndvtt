import { test } from "node:test";
import assert from "node:assert/strict";
import { generate, suggest } from "./fantasy-names.ts";
import { traditions, monsters } from "./name-catalog.ts";

test("each naming tradition and variant supports 100 distinct suggestions within token limits", () => {
  for (const [species, options] of Object.entries(traditions)) {
    for (const variant of ["", ...options]) {
      const used = new Set<string>();
      for (let i = 0; i < 100; i++) {
        const name = generate(
          {
            species,
            variant,
            gender: (["Any", "Feminine", "Masculine", "Neutral"] as const)[
              i % 4
            ],
          },
          used,
        );
        assert.ok(
          name.length <= 64 &&
            name.trim() === name &&
            !name.includes("undefined"),
          species + " " + variant,
        );
        used.add(name.toLowerCase());
      }
      assert.equal(used.size, 100);
    }
  }
});
test("species hints use the most specific known style before falling back to type", () => {
  for (const category of [
    "Aberration",
    "Beast",
    "Celestial",
    "Construct",
    "Dragon",
    "Elemental",
    "Fey",
    "Fiend",
    "Giant",
    "Humanoid",
    "Monstrosity",
    "Ooze",
    "Plant",
    "Undead",
  ])
    assert.ok(category in monsters);
  for (const [name, species, variant] of [
    ["Ancient Red Dragon", "Dragon", "Red"],
    ["Goblin Boss", "Goblin", ""],
    ["Drow Mage", "Elf", "Drow"],
    ["Svirfneblin", "Gnome", "Deep"],
    ["Hill Giant", "Giant", "Hill"],
    ["Mind Flayer", "Aberration", "Mind Flayer"],
    ["Yuan-ti Pureblood", "Yuan-ti", "Pureblood"],
  ])
    assert.deepEqual(suggest(name, "humanoid"), { species, variant });
  assert.equal(suggest("Thorn", "plant")?.species, "Plant");
  assert.equal(suggest("Unknown"), undefined);
});

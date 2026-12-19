// Audit source entries directly. Use audit-bestiary.ts separately for resolved variants.
import { readFileSync } from "node:fs";
import { creature, formatEntries } from "./bestiary.ts";
import { formulas, followUps, actionRows } from "./Aim.tsx";
import { roll } from "./combat.ts";

const files = process.argv.slice(2);
if (!files.length) throw Error("Supply one or more local bestiary JSON files");
const failures: string[] = [];
let entries = 0,
  dice = 0,
  attacks = 0,
  legendary = 0,
  printedCosts = 0,
  details = 0;
for (const file of files) {
  const { monster } = JSON.parse(readFileSync(file, "utf8"));
  for (const m of monster) {
    const notes = creature(m).base.notes!;
    const fail = (field: string) =>
      failures.push([m.source, m.name, field].join(" · "));
    function expectNote(text: string, key: string) {
      details++;
      if (!text || !notes.includes(text)) fail(key);
    }
    for (const key of ["resist", "immune", "vulnerable", "conditionImmune"]) {
      for (const entry of m[key] || []) {
        if (typeof entry === "object")
          expectNote(
            formatEntries(entry.note || entry.special || entry[key]?.[0]),
            key,
          );
      }
    }
    for (const block of m.spellcasting || []) {
      if (block.ritual?.length)
        expectNote(formatEntries(block.ritual), "ritual");
      if (block.chargesItem)
        expectNote(block.chargesItem.split("|")[0], "charge source");
      for (const key of ["restLong", "recharge", "legendary", "charges"]) {
        for (const list of Object.values(block[key] || {}))
          expectNote(formatEntries(list), key);
      }
    }
    for (const key of [
      "action",
      "trait",
      "bonus",
      "reaction",
      "legendary",
      "mythic",
    ]) {
      for (const entry of m[key] || []) {
        entries++;
        if (key === "legendary") {
          legendary++;
          if (/costs?\s+\d/i.test(entry.name)) printedCosts++;
        }
        if (entry.name && !notes.includes(entry.name))
          fail(key + " · " + entry.name);
        for (const line of actionRows(formatEntries(entry))) {
          const options = formulas(line);
          for (const formula of options) {
            dice++;
            try {
              roll(formula, "normal", false, () => 1);
            } catch {
              fail("Invalid roll " + formula);
            }
          }
          if (/\[1d20/.test(line) && /\[\d+d(?!20)/.test(line)) {
            attacks++;
            if (!options.some((f) => followUps(f, options).length))
              fail("Missing follow-up for " + entry.name);
          }
        }
      }
    }
  }
}
console.log(
  JSON.stringify(
    {
      books: files.length,
      entries,
      dice,
      attacks,
      details,
      legendary,
      printedCosts,
      failures,
    },
    null,
    2,
  ),
);
if (!entries || failures.length) process.exitCode = 1;

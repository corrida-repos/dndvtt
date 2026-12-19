// npx tsx audit-names.ts <local directory with races.json and names.json>
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { aliases, revision, sources, traditions } from "./name-catalog.ts";
const dir = process.argv[2];
if (!dir) throw Error("Supply the local 5etools data folder at " + revision);
const read = (file: string) =>
  JSON.parse(readFileSync(join(dir, file + ".json"), "utf8"));
const { race, subrace } = read("races");
const eligible = (r: { source: string }) => sources.includes(r.source);
const missing = new Set<string>();
function check(path: string) {
  const [key, variant] = path.split(":");
  if (
    !Object.hasOwn(traditions, key) ||
    (variant && !traditions[key].includes(variant))
  )
    missing.add(path);
}
for (const r of race.filter(eligible)) {
  check(aliases[r.name] ?? r.name);
  for (const entry of r.entries || []) {
    if (
      ![
        "Giant Ancestry",
        "Draconic Ancestry",
        "Fiendish Legacy",
        "Elven Lineage",
        "Gnomish Lineage",
        "Gem Ancestry",
      ].includes(entry.name)
    )
      continue;
    for (const part of entry.entries || []) {
      const choices = (part.rows || [])
        .map((row: string[]) => row[0])
        .concat((part.items || []).map((i: any) => i.name));
      for (const name of choices)
        if (typeof name === "string")
          check(
            r.name.split(" (")[0] +
              ":" +
              name
                .replace(/.*\((\w+) Giant\)/, "$1")
                .replace(/ (Elf|Gnome)$/, ""),
          );
    }
  }
}
for (const r of subrace.filter(eligible)) {
  if (!r.name) continue;
  const variant = r.name
    .replace(/^Variant; /, "")
    .replace("Deep/Svirfneblin", "Deep");
  for (const v of variant === "Moon Elf or Sun Elf Descent"
    ? ["Moon Elf Descent", "Sun Elf Descent"]
    : [variant])
    check(r.raceName + ":" + v);
}
for (const t of read("names").name.find((n: any) => n.name === "Human").tables)
  check("Human:" + t.option.split(",")[0]);
console.log({
  revision,
  speciesRecords: race.filter(eligible).length,
  subraceRecords: subrace.filter(eligible).length,
  missing: [...missing],
});
if (
  missing.size ||
  race.filter(eligible).length !== 119 ||
  subrace.filter(eligible).length !== 70
)
  process.exitCode = 1;

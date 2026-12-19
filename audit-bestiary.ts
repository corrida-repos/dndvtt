// Run against a local copy of the 5etools data/bestiary directory.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { catalog } from "./bestiary.ts";
import { template } from "./combat.ts";
const directory = process.argv[2];
if (!directory)
  throw Error(
    "Supply a local bestiary directory with index.json and template.json",
  );
function read(name: string) {
  if (!/^[a-zA-Z0-9_-]+\.json$/.test(name))
    throw Error("Invalid book filename");
  return JSON.parse(readFileSync(join(directory, name), "utf8"));
}
const books = Object.values<string>(read("index.json"));
const monsters = books.flatMap((file) => {
  const data = read(file);
  if (!Array.isArray(data.monster)) throw Error("No monster array in " + file);
  return data.monster;
});
const skipped: string[] = [];
const units = catalog(monsters, read("template.json").monsterTemplate, skipped);
const invalid = units.flatMap((u) => {
  const result = template.safeParse(u);
  return result.success
    ? []
    : [
        {
          name: u.name,
          source: u.source,
          fields: result.error.issues.map((i) => i.path.join(".")),
        },
      ];
});
console.log(
  JSON.stringify(
    {
      books: books.length,
      records: monsters.length,
      loaded: units.length,
      skipped,
      invalid,
    },
    null,
    2,
  ),
);
if (
  invalid.length ||
  !units.length ||
  units.length + skipped.length !== monsters.length
)
  process.exitCode = 1;

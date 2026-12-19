import { aliases, traditions, monsters } from "./name-catalog";
export type Style = {
  species: string;
  variant: string;
  gender: "Any" | "Feminine" | "Masculine" | "Neutral";
};
// Each row supplies roots, masculine / feminine / neutral endings and family imagery.
const palettes: Record<string, string[]> = {};
function palette(
  types: string,
  roots: string,
  m: string,
  f: string,
  n: string,
  clans: string,
) {
  for (const type of types.split("|")) palettes[type] = [roots, m, f, n, clans];
}
palette(
  "Human|Humanoid|Custom Lineage|Reborn|Half-Elf|Khoravar",
  "Mar Cor Sil Dev Ar Val Fen Lin Tor Al Ros Bren",
  "an os er ic",
  "ia elle a ine",
  "is en el in",
  "West Grey Meadow Brook Thorn Gold",
);
palette(
  "Elf|Kalashtar|Firbolg|Fairy|Fey|Eladrin|Shadar-kai|High|Wood|Astral",
  "Aer Eil Syl Thal Faen Cal Mir Leth Nai Il Vael Rhi",
  "ion or iel ar",
  "ia ielle ith ea",
  "is en ir ael",
  "Star Mist Moon Dew Dawn Willow",
);
palette(
  "Drow|Drow Descent|Hexblood|Dhampir|Undead|Vampire|Lich",
  "Zyr Xil Vel Nyss Mor Drav Ser Vesh Nyr Lil Vael Zar",
  "os ath ir orn",
  "a ith ara yss",
  "eth ae is yl",
  "Night Veil Dusk Ash Raven Pale",
);
palette(
  "Dwarf|Deep|Duergar|Giant|Goliath",
  "Brun Kor Dur Tor Hild Orm Skar Dren Bor Kald Grim Vorn",
  "rik in gar orn",
  "a dis ra ild",
  "en ar ek un",
  "Iron Flint Stone Storm Brass Frost",
);
palette(
  "Goblin|Kobold|Grung|Bullywug|Kender|Pixie",
  "Gri Zi Snib Nek Vek Gub Kro Tib Ruk Pip Skri Dik",
  "k z ik g",
  "ka i a za",
  "x b it zik",
  "Mud Tangle Nettle Wasp Rust Moss",
);
palette(
  "Orc|Half-Orc|Hobgoblin|Bugbear|Ogre|Troll|Grimlock|Gnoll|Troglodyte|Minotaur",
  "Grak Ur Vorg Skul Drak Tar Zog Brak Murg Krosh Har Ghor",
  "og uk ak ash",
  "a gra ka sha",
  "ek ar un or",
  "Rage Horn Scar Flint Blood Bone",
);
palette(
  "Dragonborn|Dragon|Fiend|Monstrosity|Dracolich",
  "Vyr Az Thar Khar Vor Syth Rhaz Zor Mal Kraz Drax Xar",
  "ax or ak on",
  "ia ara yth ana",
  "ix ath is ex",
  "Ember Ruby Onyx Cinder Scorch Scale",
);
palette(
  "Lizardfolk|Yuan-ti|Kuo-Toa|Thri-kreen|Medusa",
  "Ssil Ik Xa Tzek Hiss Zek Chit Ak Tlas Kes Viss Rix",
  "ak us ik iss",
  "a ya ia ith",
  "ix es ek il",
  "Scale Sun Marsh Reed Glass Fang",
);
palette(
  "Gnome|Halfling|Harengon|Satyr|Giff|Hadozee",
  "Pip Wil Tob Fin Bri Fen Nim Tans Bel Kit Moss Nor",
  "in o er ett",
  "a ie ella etta",
  "el en it y",
  "Briar Bramble Clover Honey Pepper Copper",
);
palette(
  "Aarakocra|Triton|Merfolk|Locathah|Tortle|Sea|Aquatic Elf Descent",
  "Kae Ree Tii Sha Vai Aer Rai Keo Oru Nym Lua Sal",
  "os an on ik",
  "a ia ori ella",
  "is en il es",
  "Wind Coral Wave Sky Reef Foam",
);
palette(
  "Aasimar|Celestial|Genasi|Elemental|Tiefling",
  "Aur Az Eli Sah Sol Mir Iss Tam Zae Ner Iri Zeph",
  "iel an or us",
  "iah a ara issa",
  "is el eth ah",
  "Light Rain Halo Dawn Flame Dust",
);
palette(
  "Gith|Githyanki|Githzerai|Aberration|Plasmoid|Ooze",
  "Zai Xur Il Vra Eth Qua Thri Kith Rra Yl Qor Om",
  "ath ak ar ork",
  "a i yra iss",
  "ek iz eth ul",
  "Void Rift Astral Echo Dream Thought",
);
palette(
  "Lupin|Shifter|Beast|Centaur|Plant|Changeling",
  "Ash Rei Syl Cor Tal Aer Fern Ol Var Dar Ren Oak",
  "an or us ar",
  "a ia elle ena",
  "is en il es",
  "Wild Fern Oak Rain Moss Wolf",
);
palette(
  "Warforged|Autognome|Construct|Kenku|Tabaxi|Skeleton|Zombie",
  "Tin Ro Ark Mir Tek Zel Brin Bolt Kett Ferr Tek Riv",
  "on us ar or",
  "a ia ina ea",
  "is al en ix",
  "Steel Ash Brass Frost Iron Copper",
);
const regions: Record<string, string> = {
  Calishite: "Jas Far Hal Nyr Zam Qad",
  Chondathan: "Ar Helm Dar Ran Gor Mer",
  Damaran: "Bor Vlas Dren Yul Osk Tar",
  Illuskan: "Ul Ragn Tor Jor Bjarn Svend",
  Mulan: "Hes Ankh Nes Ram Set Tef",
  Rashemi: "Yar Vek Dor Fye Nyr Sev",
  Shou: "Lin Shen Rui Jia Lian Yun",
  Tethyrian: "El Mar Cor Ald Faer Tom",
  Turami: "Sal Mer Ama Rom Pao Luc",
  Arabic: "Sal Jam Am Nur Har Qas",
  Celtic: "Ail Bran Eir Nia Rhyd Cad",
  Chinese: "Wei Yan Min Yun Qing Xiu",
  Egyptian: "Nef Ank Os Ram Set Men",
  English: "Ed Will Rob Al Ced Hen",
  French: "Luc Mar Et Jul Flor Ren",
  German: "Fried Albr Ger Diet Hart Sig",
  Greek: "Nik Dem Lys Dor Theo Alex",
  Indian: "Dev Am Kir Sha Raj Ar",
  Japanese: "Yuki Hiro Nao Ren Aki Hana",
  Mesoamerican: "Itz Xoch Cit Atl Quet Tol",
  "Niger-Congo": "Ade Nia Obi Ayo Kwe Ama",
  Norse: "Sven Har Liv Tor Eir Finn",
  Polynesian: "Kai Moa Tua Lua Hina Rei",
  Roman: "Oct Val Jul Cass Luc Mar",
  Slavic: "Mira Vlad Yar Ves Rad Stan",
  Spanish: "Alv Ines Sol Mar Luz Est",
};
const tone: Record<string, string> = {
  Black: "Mur Vrash Nox",
  Blue: "Zal Arc Vol",
  Brass: "Aur Bar Ras",
  Bronze: "Kor Bron Tav",
  Copper: "Kop Rus Pyr",
  Gold: "Aur Sol Hel",
  Green: "Vir Moss Thyr",
  Red: "Pyr Ash Rak",
  Silver: "Syl Lun Lys",
  White: "Fros Wyn Eir",
  Amethyst: "Am Vio Yth",
  Crystal: "Krys Gleam Zir",
  Emerald: "Em Vir Jade",
  Sapphire: "Saph Laz Ner",
  Topaz: "Top Sol Amber",
  Fire: "Ign Pyr Ash",
  Storm: "Vol Tor Rai",
  Stone: "Karn Tor Gran",
  Frost: "Rim Eir Gel",
  Hill: "Bar Dun Tal",
  Cloud: "Cir Nim Aer",
  Air: "Zeph Vay Aer",
  Earth: "Ter Oru Dal",
  Water: "Mar Riv Ner",
  Forest: "Syl Bri Fern",
  Rock: "Flin Clak Kor",
  Moon: "Lun Sel Mae",
  Sun: "Sol Aur Hel",
  Abyssal: "Xar Ghar Zath",
  Chthonic: "Mor Nyx Ner",
  Infernal: "Mal Vex Azh",
  Shadow: "Noct Vel Dus",
};
const pick = (s: string) => {
  const a = s.split(" ");
  return a[Math.floor(Math.random() * a.length)];
};
function hash(s: string) {
  let n = 0;
  for (const c of s) n = (31 * n + c.charCodeAt(0)) >>> 0;
  return n;
}
const things =
  "Bell Hammer Glass Door Thunder Branch Coin Step Wing Reed Drum Whistle Stone Chain Wheel Bottle Blade";
const imagery =
  "Rain Snow Mist Wind Moon Sky Ash Tide Star Dawn Sun Reed Cloud Dusk Moss Storm Frost Brook Oak Pine";
const traits =
  "Bold Quick Quiet Steady Lucky Keen Nimble Bright Patient Crooked Fierce Red Wise Pale Gentle Brave Swift";
const virtue =
  "Hope Mercy Resolve Grace Truth Faith Wisdom Charity Joy Patience Honour Justice Valor Pride Wonder Chance Fortune";
function candidate({ species, variant, gender }: Style) {
  const [roots, m, f, n, clans] =
    palettes[variant] ?? palettes[species] ?? palettes.Human;
  const end = pick(
    gender === "Feminine"
      ? f
      : gender === "Masculine"
        ? m
        : gender === "Neutral"
          ? n
          : [m, f, n].join(" "),
  );
  const accent = variant || species;
  const sounds =
    species === "Dragon" || species === "Fiend"
      ? "ar az or ath yr an el ur ix"
      : "al er in an el or is en ar";
  const family =
    pick(clans) +
    pick(
      "watch song fall ward stone hand wind crest brook heart way forge root shade thorn mark",
    );
  const useFamily = Math.random() < 0.48;
  const title = pick(traits);
  if (species === "Kenku")
    return (
      pick(
        "Falling Cracking Breaking Distant Echoing Ringing Rustling Rolling Tapping Singing Shaking Rattling Dripping Clattering Snapping",
      ) +
      " " +
      pick(things)
    );
  if (species === "Tabaxi")
    return (
      pick(
        "Whisper Light Cloud Paw Leaf Breeze Star Shade Song Feather Flame",
      ) +
      " " +
      pick("under beyond above beneath across beside") +
      " the " +
      pick(imagery)
    );
  if (["Warforged", "Construct", "Autognome"].includes(species))
    return (
      pick(clans) +
      pick(
        "heart lock arm wheel spring stitch gear watch smith spark bell pin key hammer eye",
      ) +
      (useFamily ? " " + pick("Prime Echo Seven Nine Grey Ember") : "")
    );
  if (
    variant === "Virtue" ||
    (species === "Tiefling" && !variant && Math.random() < 0.25)
  )
    return (
      (useFamily
        ? pick("True Last Bright Silent Iron Sweet Burning Ever Lost Pale") +
          " "
        : "") + pick(virtue)
    );
  const pool = regions[variant] ?? tone[variant] ?? roots;
  const root = pick(pool);
  const mid = sounds.split(" ");
  const idx = hash(accent);
  const bridge =
    Math.random() < 0.46
      ? ""
      : mid[(idx + Math.floor(Math.random() * 5)) % mid.length];
  const joiner =
    (["Drow", "Githyanki", "Githzerai"].includes(variant) ||
      species === "Thri-kreen") &&
    bridge
      ? "'"
      : "";
  let name = root + joiner + bridge + end;
  if (["Chinese", "Shou", "Japanese"].includes(variant))
    name =
      root +
      " " +
      pick(
        variant === "Japanese"
          ? "Aki Mei Yui Haru Yori Rei Sora Nao"
          : "An Ming Lan Yue Hui Tao Ren Bo",
      ) +
      pick(
        variant === "Japanese" ? "ko to mi ka ro na" : "lin yun an wei yi he",
      );
  if (species === "Dragonborn") return useFamily ? family + " " + name : name;
  if (species === "Goliath") return name + " " + family;
  if (species === "Dragon" || species === "Fiend" || species === "Undead")
    return (
      name +
      (useFamily
        ? ", the " +
          pick("Keeper Herald Scourge Warden Shadow Hunger Voice Bane") +
          " of " +
          pick(imagery)
        : "")
    );
  if (
    ["Goblin", "Kobold", "Orc", "Ogre", "Troll", "Gnoll", "Bugbear"].includes(
      species,
    )
  )
    return name + (useFamily ? " the " + title : "");
  return (
    name +
    (useFamily ? " " + family : Math.random() < 0.15 ? " the " + title : "")
  );
}
export function generate(style: Style, used: Set<string>) {
  for (let attempt = 0; attempt < 256; attempt++) {
    const name = candidate(style);
    if (name.length <= 64 && !used.has(name.toLowerCase())) return name;
  }
  // Even a very crowded room should leave a usable suggestion.
  for (let i = 0; ; i++) {
    const name =
      candidate(style).slice(0, 49) + " " + pick(traits) + " " + (i + 1);
    if (!used.has(name.toLowerCase())) return name;
  }
}
const hints = new Map<string, string>();
for (const key of Object.keys(traditions)) {
  hints.set(key, key);
  for (const variant of traditions[key]) {
    hints.set(variant + " " + key, key + ":" + variant);
    if (
      monsters[key] &&
      ![
        "Cloud",
        "Fire",
        "Stone",
        "Water",
        "Earth",
        "Air",
        "Frost",
        "Hill",
        "Storm",
        ...traditions.Dragon,
      ].includes(variant)
    )
      hints.set(variant, key + ":" + variant);
  }
}
for (const [hint, key] of Object.entries(aliases)) hints.set(hint, key);
const ranked = [...hints].sort(([a], [b]) => b.length - a.length);
export function suggest(name: string, kind = "") {
  for (const source of [name, kind]) {
    const words =
      " " + source.toLowerCase().replace(/[^a-z0-9'-]+/g, " ") + " ";
    const match = ranked.find(([hint]) =>
      words.includes(
        " " + hint.toLowerCase().replace(/[^a-z0-9'-]+/g, " ") + " ",
      ),
    );
    if (match) {
      const [species, variant = ""] = match[1].split(":");
      return { species, variant };
    }
  }
}

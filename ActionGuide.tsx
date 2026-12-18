import React, { useState } from "react";
import type { Character } from "./shared";
import type { Stats } from "./combat";

type Rule = [
  name: string,
  cost: string,
  description: string,
  checks?: string[],
  reach?: number,
];
export function guide(legacy: boolean, speed?: number): Rule[] {
  const grapple = legacy
    ? "Roll Athletics against the target’s Athletics or Acrobatics."
    : "The defender makes a Strength or Dexterity save against 8 + your Strength modifier + proficiency.";
  const contest = legacy ? ["Athletics"] : [];
  const stride = speed == null ? "your speed" : speed + " ft";
  return [
    [
      "Attack",
      "Action",
      "Choose a weapon or strike on the card. Compare the attack total to AC, then choose damage dice if it hits.",
    ],
    [
      "Dash",
      "Action",
      "Gain extra movement equal to " +
        stride +
        " this turn. Set Dash on the turn bar yourself.",
    ],
    [
      "Disengage",
      "Action",
      "Your movement avoids opportunity attacks for the rest of the turn.",
    ],
    [
      "Dodge",
      "Action",
      "Until your next turn, visible attackers usually have disadvantage against you and you have advantage on Dexterity saves. Check incapacitation and speed.",
    ],
    [
      "Help",
      "Action",
      "Assist a check or distract an enemy within 5 ft for an ally’s attack. Confirm who benefits.",
      [],
      5,
    ],
    [
      "Hide",
      "Action",
      legacy
        ? "Ask whether you can hide. Roll Stealth against observers’ perception."
        : "Check cover and enemy sight lines. Roll Stealth against DC 15 and keep the result for searches.",
      ["Stealth"],
    ],
    ...(legacy
      ? []
      : ([
          [
            "Influence",
            "Action",
            "Describe the approach. The DM chooses a suitable social skill and DC.",
            ["Deception", "Intimidation", "Performance", "Persuasion"],
          ],
          [
            "Study",
            "Action",
            "Recall information or analyze clues. Choose the appropriate check.",
            ["Arcana", "History", "Investigation", "Nature", "Religion"],
          ],
        ] as Rule[])),
    [
      legacy ? "Cast a Spell" : "Magic",
      "Varies",
      "Check the casting time, components and slot on the spell. Use Preview on its card for targeting.",
    ],
    [
      "Ready",
      "Action + reaction",
      "Describe the trigger and response. Use a reaction when it occurs. Holding a spell requires concentration.",
    ],
    [
      "Search",
      "Action",
      "Look for a creature or clue. Ask the DM which skill applies.",
      legacy
        ? ["Perception", "Investigation"]
        : ["Perception", "Insight", "Medicine", "Survival"],
    ],
    [
      legacy ? "Use an Object" : "Utilize",
      "Action",
      "Use an item that requires an action. Check its description.",
    ],
    [
      "Stabilize",
      "Action",
      "Try a DC 10 Medicine check on a dying creature within reach. Update life status manually.",
      ["Medicine"],
      5,
    ],
    [
      "Grapple",
      "One attack",
      "Use a free hand on a creature within reach, at most one size larger. " +
        grapple,
      contest,
      5,
    ],
    [
      "Shove",
      "One attack",
      "Choose prone or push 5 ft. " + grapple,
      contest,
      5,
    ],
    [
      "Escape a grapple",
      "Action",
      legacy
        ? "Contest your Athletics or Acrobatics against the grappler’s Athletics."
        : "Roll Athletics or Acrobatics against the escape DC.",
      ["Athletics", "Acrobatics"],
    ],
    [
      "Unarmed strike",
      "One attack",
      "Roll Strength plus proficiency against AC. Base damage is 1 + Strength modifier. Check your features.",
      [],
      5,
    ],
    [
      "Two-weapon fighting",
      "Bonus action",
      "Check the Light weapon requirements and any features that modify the extra attack or damage.",
    ],
    [
      "Opportunity attack",
      "Reaction",
      "When a visible enemy leaves your reach, make a melee attack before it leaves. Check for Disengage or forced movement.",
    ],
    [
      "Improvised weapon",
      "One attack",
      "Agree on proficiency and weapon type with the DM. If no weapon matches, typical damage is 1d4.",
      ["1d4"],
    ],
    [
      "Move",
      "Movement",
      "Move up to " +
        stride +
        ". Check difficult terrain, crawling and other movement costs.",
    ],
    [
      "Drop prone",
      "No action",
      "Mark Prone manually. Crawling costs extra movement.",
    ],
    [
      "Stand up",
      "Movement",
      "Spend " +
        (speed == null ? "half your speed" : Math.floor(speed / 2) + " ft") +
        " and remove Prone. You need sufficient movement and a speed above zero.",
    ],
    [
      "Jump",
      "Movement",
      "With a 10 ft running start, long jump up to your Strength score in feet or high jump 3 + Strength modifier in feet. Halve for a standing jump.",
    ],
    [
      "Climb or swim",
      "Movement",
      "Without the matching speed, each foot usually costs an extra foot. The DM may ask for Athletics.",
      ["Athletics"],
    ],
    [
      "Mount or dismount",
      "Movement",
      "Spend half your speed. Check that the mount is willing and within 5 ft.",
      [],
      5,
    ],
    [
      "Interact with an object",
      "Free interaction",
      "Check if this is your first simple interaction this turn. More involved uses may cost an action.",
    ],
    [
      "Drink or administer a healing potion",
      legacy ? "Action" : "Bonus action",
      "Check the potion type. A basic Potion of Healing restores 2d4 + 2. Edit HP and inventory by hand.",
      ["2d4+2"],
    ],
    [
      "Speak",
      "No action",
      "Keep it brief. Check whether silence or another effect prevents speech.",
    ],
    [
      "Legendary action",
      "Legendary",
      "Only if the stat block lists it. Check the printed cost and timing at another creature’s turn end. Track remaining uses manually.",
    ],
    [
      "Disarm",
      "Optional · attack",
      "Contest a weapon attack against Athletics or Acrobatics to knock an item loose.",
    ],
    [
      "Mark",
      "Optional · melee attack",
      "Declare the mark when making a melee attack. Review the 2014 DMG opportunity attack benefit.",
    ],
    [
      "Overrun",
      "Optional · action or bonus",
      "Contest Athletics against Athletics to move through a hostile space. Check relative size.",
      ["Athletics"],
    ],
    [
      "Tumble",
      "Optional · action or bonus",
      "Contest Acrobatics against Acrobatics to pass through an enemy space.",
      ["Acrobatics"],
    ],
    [
      "Shove aside",
      "Optional · attack",
      "Use the 2014 shove contest with disadvantage on your Athletics check to move the target sideways.",
      ["Athletics"],
    ],
    [
      "Climb onto a bigger creature",
      "Optional · action",
      "Contest Athletics or Acrobatics against the larger creature’s Acrobatics.",
      ["Athletics", "Acrobatics"],
    ],
    [
      "Called shot",
      "House rule · attack",
      "Agree on a body part before rolling. Use the weapon attack against AC + 2. Ask the DM about injury saves and duration.",
    ],
    [
      "Advance grapple",
      "House rule · action",
      "After maintaining a grapple to your next turn, choose a choke, body pin or arm pin. " +
        grapple,
      contest,
      5,
    ],
    [
      "Bind with rope",
      "House rule · action",
      "After maintaining a pin, confirm rope and free hands. " + grapple,
      contest,
      5,
    ],
    [
      "Break ally free",
      "House rule · action",
      legacy
        ? "Contest Athletics against the grappler’s Athletics."
        : "Roll Athletics against the escape DC.",
      ["Athletics"],
      5,
    ],
    [
      "Forced movement",
      "House rule · response",
      "If a grapple would break, ask the DM about a Strength save and a clear path for both creatures.",
    ],
  ];
}

export function skillDice(skill: string, sheet?: Character, notes?: string) {
  if (/^\d+d/.test(skill)) return skill;
  const row = sheet?.sections?.Skills?.find((x) =>
    x.toLowerCase().split(/\W+/).includes(skill.toLowerCase()),
  );
  const bonus = row
    ?.replaceAll("−", "-")
    .match(/[+-]\s*\d+/)?.[0]
    .replace(/\s/g, "");
  if (bonus) return "1d20" + bonus;
  const printed = notes?.match(
    new RegExp("\\b" + skill + "\\s+\\[(1d20[+-]\\d+)\\]", "i"),
  );
  return printed?.[1];
}
export function ActionGuide({
  legacy,
  sheet,
  stats,
  roll,
  reach,
}: {
  legacy: boolean;
  sheet?: Character;
  stats: Stats;
  roll: (f: string, label: string, e: React.MouseEvent) => void;
  reach: (name: string, feet: number) => void;
}) {
  const [open, toggle] = useState(false),
    [query, search] = useState(""),
    [cost, filter] = useState("");
  const rules = guide(legacy, stats.speed);
  const matches = rules.filter(
    ([name, c, text, checks]) =>
      (!cost || c.startsWith(cost)) &&
      [name, c, text, ...(checks || [])]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="actionGuide">
      <button aria-expanded={open} onClick={() => toggle(!open)}>
        Action reference · {legacy ? "2014" : "2024"}
      </button>
      {open && (
        <>
          <input
            aria-label="Search action reference"
            placeholder="Search actions or skills"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Action cost"
            value={cost}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All costs</option>
            {Array.from(new Set(rules.map((r) => r[1].split(" · ")[0]))).map(
              (c) => (
                <option key={c}>{c}</option>
              ),
            )}
          </select>
          <small>
            Confirm 2014 DMG options and house rules with the DM. Unmodified
            dice need your own bonus. Apply results manually.
          </small>
          {!matches.length && <p>No matching actions.</p>}
          {matches.map(([name, c, text, checks, distance]) => (
            <details key={name}>
              <summary>
                {name} · {c}
              </summary>
              <p>{text}</p>
              <div className="cluster">
                {checks?.map((skill) => {
                  const f = skillDice(skill, sheet, stats.notes);
                  return (
                    <button
                      key={skill}
                      onClick={(e) =>
                        roll(f || "1d20", name + " · " + skill, e)
                      }
                    >
                      {skill}
                      {skill !== f ? " · " + (f || "1d20 unmodified") : ""}
                    </button>
                  );
                })}
                {distance && (
                  <button onClick={() => reach(name, distance)}>
                    Show {distance} ft reach
                  </button>
                )}
              </div>
            </details>
          ))}
        </>
      )}
    </div>
  );
}

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Dices, X, Search } from "lucide-react";
import { generate, suggest, type Style } from "./fantasy-names";
import {
  aliases,
  monsterNames,
  speciesNames,
  traditions,
} from "./name-catalog";
export type NameTarget = { name: string; kind?: string; customName?: string };
const storageKey = "waystone:name-style";
function preferences(): Style {
  try {
    const s = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (
      s &&
      Object.hasOwn(traditions, s.species) &&
      (!s.variant || traditions[s.species].includes(s.variant)) &&
      ["Any", "Feminine", "Masculine", "Neutral"].includes(s.gender)
    )
      return s;
  } catch {}
  return { species: "Human", variant: "", gender: "Any" };
}

function Species({
  style,
  change,
  group,
}: {
  style: Style;
  change: (s: Style) => void;
  group: boolean;
}) {
  const [query, search] = useState<string | null>(null);
  const filter = query?.toLowerCase().trim() ?? "";
  const visible = (item: string) =>
    item.toLowerCase().includes(filter) ||
    traditions[item]?.some((v) => v.toLowerCase().includes(filter)) ||
    Object.entries(aliases).some(
      ([a, k]) => k.split(":")[0] === item && a.toLowerCase().includes(filter),
    );
  const lists: [string, string[]][] = [
    ["Species", speciesNames.filter(visible)],
    ["Monsters", monsterNames.filter(visible)],
  ];
  function select(species: string) {
    const variant =
      Object.entries(aliases)
        .find(
          ([alias, target]) =>
            alias.toLowerCase() === filter && target.startsWith(species + ":"),
        )?.[1]
        .split(":")[1] ||
      (filter &&
        traditions[species]?.find((s) => s.toLowerCase().includes(filter))) ||
      "";
    change({ ...style, species, variant });
    search(null);
  }
  return (
    <div
      className="nameSpecies"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) search(null);
      }}
    >
      <label>
        Species
        <span>
          <Search size={16} />
          <input
            aria-label="Species"
            autoComplete="off"
            placeholder="Find species or monster"
            value={query ?? (style.species || "Auto · by creature")}
            onFocus={() => search("")}
            onClick={() => {
              if (query === null) search("");
            }}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query !== null) {
                e.preventDefault();
                search(null);
                e.currentTarget.blur();
              } else if (e.key === "Enter" && query !== null) {
                e.preventDefault();
                const match = lists.flatMap((l) => l[1]);
                const exact = match.find((v) => v.toLowerCase() === filter);
                if (match.length) select(exact || match[0]);
                e.currentTarget.blur();
              }
            }}
          />
        </span>
      </label>
      {query !== null && (
        <div className="nameChoices">
          {group && !filter && (
            <button type="button" onClick={() => select("")}>
              Auto · by creature
            </button>
          )}
          {lists.map(([title, list]) =>
            list.length ? (
              <React.Fragment key={title}>
                <strong>{title}</strong>
                {list.map((key) => (
                  <button
                    type="button"
                    key={key}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => select(key)}
                  >
                    {key}
                  </button>
                ))}
              </React.Fragment>
            ) : null,
          )}
          {lists.every(([, items]) => !items.length) && <p>No match</p>}
        </div>
      )}
    </div>
  );
}
export function NamePicker({
  targets,
  existing,
  current,
  apply,
  cancel,
  button,
  plain = false,
}: {
  targets: NameTarget[];
  existing: string[];
  current?: string;
  apply: (names: string[]) => void;
  cancel: () => void;
  button: string;
  plain?: boolean;
}) {
  const group = current === undefined;
  const dialog = useRef<HTMLDialogElement>(null);
  const [saved] = useState(preferences);
  const [hints] = useState(() => targets.map((t) => suggest(t.name, t.kind)));
  const [style, setStyle] = useState<Style>(() => ({
    ...saved,
    ...(hints[0] ?? {}),
    ...(group && new Set(targets.map((t) => t.name)).size > 1
      ? { species: "", variant: "" }
      : {}),
  }));
  const [fixed, setFixed] = useState(() => targets.map((t) => !!t.customName));
  function roll(next: Style, previous: string[], index?: number) {
    const used = new Set(
      [...existing, ...previous, ...targets.map((t) => t.customName || "")].map(
        (s) => s.trim().toLowerCase(),
      ),
    );
    return targets.map((t, i) => {
      if (t.customName) return t.customName;
      if (index !== undefined ? index !== i : fixed[i]) return previous[i];
      const choice = next.species
        ? next
        : { ...saved, ...hints[i], gender: next.gender };
      const name = generate(choice, used);
      used.add(name.toLowerCase());
      return name;
    });
  }
  const [names, setNames] = useState(() =>
    group ? roll(style, []) : [current!],
  );
  const change = (next: Style) => {
    setStyle(next);
    if (group) setNames(roll(next, names));
  };
  const values = names.map((n) => n.trim());
  const invalid = values.some((n) => !n || n.length > 64);
  const duplicate =
    group &&
    values.some(
      (n, i) =>
        !targets[i].customName &&
        values.some((s, j) => j !== i && s.toLowerCase() === n.toLowerCase()),
    );
  const variants = traditions[style.species] ?? [];
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return createPortal(
    <dialog
      className="nameDialog"
      ref={dialog}
      aria-label={group ? "Name group" : "Rename token"}
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (invalid || duplicate) return;
          try {
            if (!plain)
              localStorage.setItem(
                storageKey,
                JSON.stringify(
                  style.species ? style : { ...saved, gender: style.gender },
                ),
              );
          } catch {}
          apply(values);
        }}
      >
        <div className="nameHeading">
          <h2>{group ? "Name group" : "Rename token"}</h2>
          <button aria-label="Close names" type="button" onClick={cancel}>
            <X />
          </button>
        </div>
        {!plain && (
          <div className="nameOptions">
            <Species style={style} change={change} group={group} />
            <label>
              Gender
              <select
                value={style.gender}
                onChange={(e) =>
                  change({
                    ...style,
                    gender: e.target.value as Style["gender"],
                  })
                }
              >
                {["Any", "Feminine", "Masculine", "Neutral"].map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </label>
            {!!variants.length && (
              <label>
                Variant
                <select
                  value={style.variant}
                  onChange={(e) =>
                    change({ ...style, variant: e.target.value })
                  }
                >
                  <option value="">Any</option>
                  {variants.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
        <div className="nameResults">
          {names.map((name, i) => (
            <div className="nameResult" key={i}>
              <label>
                {group
                  ? targets[i].name + (targets[i].customName ? " · Saved" : "")
                  : "Token name"}
                <textarea
                  rows={2}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      if (!group) e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  aria-label={group ? "Name " + (i + 1) : "Token name"}
                  value={name}
                  maxLength={64}
                  readOnly={!!targets[i].customName}
                  autoComplete="off"
                  onChange={(e) => {
                    setNames(
                      names.map((s, j) =>
                        i === j ? e.target.value.replace(/[\r\n]+/g, " ") : s,
                      ),
                    );
                    setFixed(fixed.map((f, j) => i === j || f));
                  }}
                />
              </label>
              {!plain && !targets[i].customName && (
                <button
                  type="button"
                  className="on"
                  title="Generate name"
                  aria-label={
                    group ? "Reroll name " + (i + 1) : "Generate name"
                  }
                  onClick={() => {
                    setNames(roll(style, names, i));
                    setFixed(fixed.map((f, j) => i !== j && f));
                  }}
                >
                  <Dices />
                </button>
              )}
            </div>
          ))}
        </div>
        {duplicate && (
          <small role="alert">Choose different names for each creature.</small>
        )}
        <div className="nameFooter">
          {group && (
            <button type="button" onClick={() => setNames(roll(style, names))}>
              <Dices />
              Reroll all
            </button>
          )}
          <button type="button" onClick={cancel}>
            Cancel
          </button>
          <button className="primary" disabled={invalid || duplicate}>
            {button}
          </button>
        </div>
      </form>
    </dialog>,
    document.body,
  );
}

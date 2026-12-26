import { Forms } from "./Forms";
import { ActionGuide } from "./ActionGuide";
import { Spellbook } from "./Library";
import { Inventory } from "./Tools";
import {
  shapes,
  action,
  actionRows,
  formulas,
  followUps,
  type Aim,
} from "./Aim";
import React, { useState } from "react";
import {
  dueReminders,
  imageUrl,
  unknownPortrait,
  type Token,
  ranges,
  rangeKeys,
  conditionChoices,
  reviewKinds,
  abilities,
  type View,
} from "./shared";
import type { Stats } from "./combat";
import type { DamageCheck } from "./damage";
type Send = (type: string, data?: any) => void;
function Disguise({
  room,
  v,
  token,
  apply,
}: {
  room: string;
  v: View;
  token: Token;
  apply: (value: string, portrait: string) => void;
}) {
  const [portrait, choose] = useState(
    token.publicAsset ?? (token.alias ? "" : unknownPortrait),
  );
  const assets = v.assets.filter((a) => !a.map && a.owner === "dm");
  return (
    <form
      className="aliasEditor"
      onSubmit={(e) => {
        e.preventDefault();
        const alias = String(
          new FormData(e.currentTarget).get("alias") || "",
        ).trim();
        if (alias) apply(alias, portrait);
      }}
    >
      <label>
        Player-facing alias
        <input
          maxLength={64}
          required
          name="alias"
          placeholder="Hooded figure"
          defaultValue={token.alias}
        />
      </label>
      <div className="portraitPair">
        <img src={imageUrl(room, token.asset)} alt="DM portrait" />
        <label>
          Player portrait
          <select
            aria-label="Player portrait"
            value={portrait}
            onChange={(e) => choose(e.target.value)}
          >
            <option value={unknownPortrait}>Unknown figure</option>
            <option value="">Show current artwork</option>
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.folder ? a.folder + " / " : ""}
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <img
          src={imageUrl(room, portrait || token.asset)}
          alt="Player portrait preview"
        />
      </div>
      <small>
        DM on the left · Player preview on the right.{" "}
        {portrait && portrait !== token.asset
          ? "Set before revealing the token."
          : "This shows the real artwork."}
      </small>
      <div className="cluster">
        <button type="submit">
          {token.alias ? "Update disguise" : "Set disguise"}
        </button>
        {token.alias && (
          <button type="button" onClick={() => apply("", "")}>
            Reveal identity
          </button>
        )}
      </div>
      {token.alias && <small>Current alias · {token.alias}</small>}
    </form>
  );
}
function NumberField({
  label,
  value,
  save,
  disabled,
}: {
  disabled?: boolean;
  label: string;
  value?: number;
  save: (v: number | null) => void;
}) {
  return (
    <label>
      {label}
      <input
        disabled={disabled}
        aria-label={label}
        type="number"
        key={String(value)}
        defaultValue={value}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const x = e.target.value;
          if (x !== String(value ?? "")) save(x === "" ? null : Number(x));
        }}
      />
    </label>
  );
}
export function CombatPanel({
  room,
  v,
  send,
  selected,
  vision,
  setVision,
  reviewOpen,
  setReviewOpen,
  follow,
  setFollow,
  preview: showPreview,
}: {
  room: string;
  v: View;
  send: Send;
  selected: string;
  vision: string;
  setVision: (id: string) => void;
  reviewOpen: boolean;
  setReviewOpen: (x: boolean) => void;
  follow: boolean;
  setFollow: (on: boolean) => void;
  preview: (a: Aim) => void;
}) {
  const { entries, log, round, active } = v.tracker;
  const [id, pick] = useState(selected),
    [formula, set] = useState("1d20"),
    [mode, M] = useState("normal"),
    [scope, V] = useState("public");
  const [resolutionLabel, setResolutionLabel] = useState("Action"),
    [resolutionTargets, setResolutionTargets] = useState<
      Record<string, { check: DamageCheck; conditions: string[] }>
    >({}),
    [resolutionRolls, setResolutionRolls] = useState([
      { formula: "1d6", type: "fire" },
    ]),
    [resolutionCritical, setResolutionCritical] = useState(false),
    [resolutionRequest, setResolutionRequest] = useState(""),
    [resolutionTestKind, setResolutionTestKind] = useState<
      "manual" | "none" | "attack" | "save"
    >("attack"),
    [resolutionAttack, setResolutionAttack] = useState("1d20+5"),
    [resolutionDC, setResolutionDC] = useState("15"),
    [resolutionAbility, setResolutionAbility] =
      useState<(typeof abilities)[number]>("DEX"),
    [resolutionSaveEffect, setResolutionSaveEffect] = useState<
      "half" | "negates"
    >("half"),
    [resolutionTestMode, setResolutionTestMode] = useState("normal");
  React.useEffect(() => pick(selected), [selected]);
  React.useEffect(() => {
    if (!resolutionRequest) return;
    if (
      v.tracker.resolutions?.some(
        (resolution) => resolution.key === resolutionRequest,
      )
    ) {
      setResolutionRequest("");
      return;
    }
    const timer = setTimeout(() => setResolutionRequest(""), 6000);
    return () => clearTimeout(timer);
  }, [resolutionRequest, v.tracker.resolutions]);
  const preview = (a: Aim) => showPreview({ ...a, mode, scope });
  const entry =
      entries.find((e) => e.id === id) ?? entries.find((e) => e.stats),
    a = entry?.stats;
  const [target, setTarget] = useState(""),
    [kind, setKind] = useState<string>(reviewKinds[0]),
    [condition, setCondition] = useState<string>(conditionChoices[0]),
    [change, setChange] = useState("Review"),
    [amount, setAmount] = useState("");
  const card = React.useRef<HTMLDivElement>(null);
  const reviewTarget = entries.find((e) => e.id === target) ?? entry;
  const canEdit = v.dm || v.permissions?.stats !== false;
  const editStatus = (id: string) => {
    pick(id);
    setReviewOpen(false);
    requestAnimationFrame(() =>
      card.current?.scrollIntoView({ block: "start" }),
    );
  };
  const token = v.scene.tokens.find((t) => t.id === entry?.id);
  const sheet = v.characters?.find((c) =>
    entry?.characterId ? c.id === entry.characterId : c.asset === token?.asset,
  );
  const notes = React.useMemo(() => actionRows(a?.notes || ""), [a?.notes]);
  const groups = new Map<string, string[]>();
  for (const [section, rows] of Object.entries(sheet?.sections || {})) {
    if (
      ![
        "Attacks",
        "Bonus actions",
        "Reactions",
        "Spells",
        "Skills",
        "Saves",
        "Features",
      ].includes(section)
    )
      continue;
    for (const row of rows) {
      const key = sheet?.favorites?.includes(row)
        ? "Pinned"
        : /\bbonus action\b/i.test(row)
          ? "Bonus actions"
          : /^(?:reaction\b)|\b(?:as a|1) reaction\b/i.test(row)
            ? "Reactions"
            : section;
      if (!groups.has(key)) groups.set(key, []);
      if (!groups.get(key)!.includes(row)) groups.get(key)!.push(row);
    }
  }
  const act = (op: string, data = {}) =>
    send("combat", { op, id: entry?.id, ...data });
  const field = (key: keyof Stats, value: unknown) =>
    act("field", { key, value });
  const dice = (
    formula: string,
    label = "Dice",
    critical = false,
    event?: React.MouseEvent,
    options: string[] = [],
  ) =>
    act("roll", {
      id: label === "Dice" ? undefined : entry?.id,
      formula,
      label,
      critical,
      choices: followUps(formula, options),
      scope,
      mode:
        event && /^1?d20\b/i.test(formula)
          ? event.shiftKey
            ? "advantage"
            : event.ctrlKey || event.metaKey
              ? "disadvantage"
              : mode
          : mode,
    });
  const prepareDamage = (event: React.FormEvent) => {
    event.preventDefault();
    const targets = Object.entries(resolutionTargets).map(([id, target]) => ({
      id,
      ...target,
    }));
    if (!targets.length || resolutionRequest) return;
    const request = crypto.randomUUID();
    setResolutionRequest(request);
    send("combat", {
      op: "prepareDamage",
      request,
      label: resolutionLabel,
      critical: resolutionCritical,
      test:
        resolutionTestKind === "attack"
          ? {
              kind: "attack",
              formula: resolutionAttack,
              mode: resolutionTestMode,
            }
          : resolutionTestKind === "save"
            ? {
                kind: "save",
                ability: resolutionAbility,
                dc: Number(resolutionDC),
                mode: resolutionTestMode,
                success: resolutionSaveEffect,
              }
            : { kind: resolutionTestKind },
      rolls: resolutionRolls,
      targets,
    });
  };
  const resolutionAction = (op: string, data: object) =>
    send("combat", { op, ...data });
  return (
    <section className="combat">
      {v.dm && (
        <details className="damageResolution" open>
          <summary>Reviewed damage</summary>
          <p>
            Resolve attacks and saves first. This prepares a defense-aware
            preview; HP and conditions change only when you apply it.
          </p>
          <form onSubmit={prepareDamage}>
            <label>
              Action
              <input
                maxLength={100}
                required
                value={resolutionLabel}
                onChange={(e) => setResolutionLabel(e.target.value)}
              />
            </label>
            <label>
              Attack and save resolution
              <select
                value={resolutionTestKind}
                onChange={(e) => {
                  const next = e.target.value as typeof resolutionTestKind;
                  setResolutionTestKind(next);
                  if (next !== "manual") setResolutionCritical(false);
                }}
              >
                <option value="attack">Roll attack vs AC</option>
                <option value="save">Roll saving throw vs DC</option>
                <option value="manual">Enter known result</option>
                <option value="none">No attack or save</option>
              </select>
            </label>
            {resolutionTestKind === "attack" && (
              <>
                <label>
                  Attack formula
                  <input
                    aria-label="Attack formula"
                    maxLength={100}
                    value={resolutionAttack}
                    onChange={(e) => setResolutionAttack(e.target.value)}
                  />
                </label>
                <label>
                  Attack roll mode
                  <select
                    value={resolutionTestMode}
                    onChange={(e) => setResolutionTestMode(e.target.value)}
                  >
                    <option value="normal">Normal</option>
                    <option value="advantage">Advantage</option>
                    <option value="disadvantage">Disadvantage</option>
                  </select>
                </label>
              </>
            )}
            {resolutionTestKind === "save" && (
              <>
                <label>
                  Saving throw ability
                  <select
                    value={resolutionAbility}
                    onChange={(e) =>
                      setResolutionAbility(
                        e.target.value as (typeof abilities)[number],
                      )
                    }
                  >
                    {abilities.map((ability) => (
                      <option key={ability}>{ability}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Save DC
                  <input
                    aria-label="Save DC"
                    type="number"
                    min={1}
                    max={100}
                    value={resolutionDC}
                    onChange={(e) => setResolutionDC(e.target.value)}
                  />
                </label>
                <label>
                  Successful save
                  <select
                    value={resolutionSaveEffect}
                    onChange={(e) =>
                      setResolutionSaveEffect(
                        e.target.value as "half" | "negates",
                      )
                    }
                  >
                    <option value="half">Half damage</option>
                    <option value="negates">No damage</option>
                  </select>
                </label>
                <label>
                  Save roll mode
                  <select
                    value={resolutionTestMode}
                    onChange={(e) => setResolutionTestMode(e.target.value)}
                  >
                    <option value="normal">Normal</option>
                    <option value="advantage">Advantage</option>
                    <option value="disadvantage">Disadvantage</option>
                  </select>
                </label>
              </>
            )}
            {resolutionRolls.map((part, index) => (
              <div className="cluster damagePart" key={index}>
                <label>
                  Damage formula
                  <input
                    aria-label={"Damage formula " + (index + 1)}
                    maxLength={100}
                    required
                    value={part.formula}
                    onChange={(e) =>
                      setResolutionRolls((old) =>
                        old.map((item, i) =>
                          i === index
                            ? { ...item, formula: e.target.value }
                            : item,
                        ),
                      )
                    }
                  />
                </label>
                <label>
                  Damage type
                  <select
                    aria-label={"Damage type " + (index + 1)}
                    value={part.type}
                    onChange={(e) =>
                      setResolutionRolls((old) =>
                        old.map((item, i) =>
                          i === index
                            ? { ...item, type: e.target.value }
                            : item,
                        ),
                      )
                    }
                  >
                    {[
                      "acid",
                      "bludgeoning",
                      "cold",
                      "fire",
                      "force",
                      "lightning",
                      "necrotic",
                      "piercing",
                      "poison",
                      "psychic",
                      "radiant",
                      "slashing",
                      "thunder",
                      "untyped",
                    ].map((type) => (
                      <option key={type}>{type}</option>
                    ))}
                  </select>
                </label>
                {resolutionRolls.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setResolutionRolls((old) =>
                        old.filter((_, i) => i !== index),
                      )
                    }
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
            <div className="cluster">
              <button
                type="button"
                disabled={resolutionRolls.length >= 8}
                onClick={() =>
                  setResolutionRolls((old) => [
                    ...old,
                    { formula: "1d6", type: "fire" },
                  ])
                }
              >
                Add damage type
              </button>
              {resolutionTestKind === "manual" && (
                <label>
                  <input
                    type="checkbox"
                    checked={resolutionCritical}
                    onChange={(e) => setResolutionCritical(e.target.checked)}
                  />
                  Manual critical damage
                </label>
              )}
            </div>
            <h4>Targets and outcomes</h4>
            {entries
              .filter(
                (target) =>
                  target.stats?.hp != null && target.stats.maxHp != null,
              )
              .map((target) => {
                const selectedTarget = resolutionTargets[target.id];
                return (
                  <div className="damageTargetChoice" key={target.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={!!selectedTarget}
                        onChange={(e) =>
                          setResolutionTargets((old) => {
                            const next = { ...old };
                            if (e.target.checked)
                              next[target.id] = {
                                check: "no check",
                                conditions: [],
                              };
                            else delete next[target.id];
                            return next;
                          })
                        }
                      />
                      {target.name} · HP {target.stats?.hp}
                    </label>
                    {selectedTarget && (
                      <>
                        {resolutionTestKind === "manual" ? (
                          <label>
                            Resolved outcome
                            <select
                              value={selectedTarget.check}
                              onChange={(e) =>
                                setResolutionTargets((old) => ({
                                  ...old,
                                  [target.id]: {
                                    ...old[target.id],
                                    check: e.target.value as DamageCheck,
                                  },
                                }))
                              }
                            >
                              {[
                                "attack hit",
                                "attack miss",
                                "save failed",
                                "save half",
                                "save negates",
                                "no check",
                              ].map((check) => (
                                <option key={check}>{check}</option>
                              ))}
                            </select>
                          </label>
                        ) : (
                          <small>
                            {resolutionTestKind === "attack"
                              ? "AC " + (target.stats?.ac ?? "unknown")
                              : resolutionTestKind === "save"
                                ? `${resolutionAbility} save +${target.stats?.saves?.[resolutionAbility] ?? "unknown"}`
                                : "No attack/save check"}
                          </small>
                        )}
                        <label>
                          Conditions on target
                          <select
                            multiple
                            size={3}
                            value={selectedTarget.conditions}
                            onChange={(e) =>
                              setResolutionTargets((old) => ({
                                ...old,
                                [target.id]: {
                                  ...old[target.id],
                                  conditions: Array.from(
                                    e.target.selectedOptions,
                                    (option) => option.value,
                                  ),
                                },
                              }))
                            }
                          >
                            {conditionChoices.slice(1).map((condition) => (
                              <option key={condition}>{condition}</option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}
                  </div>
                );
              })}
            <button
              className="primary"
              disabled={
                !Object.keys(resolutionTargets).length || !!resolutionRequest
              }
            >
              Roll and preview
            </button>
          </form>
          {(v.tracker.resolutions ?? []).map((resolution) => (
            <section className="damagePreview" key={resolution.key}>
              <h4>
                {resolution.label} · {resolution.edition} rules ·{" "}
                {resolution.status}
              </h4>
              <p>
                {resolution.rolls
                  .map(
                    (part) =>
                      `${part.type} ${part.formula} ${part.detail || ""}` +
                      (part.total == null
                        ? " (rolled per target)"
                        : ` = ${part.total}`),
                  )
                  .join(" · ")}
              </p>
              {resolution.targets.map((result) => {
                const decisions = new Map(
                  result.components.flatMap((component) =>
                    component.defenses.map(
                      (defense) => [defense.key, defense] as const,
                    ),
                  ),
                );
                return (
                  <div key={result.id}>
                    <strong>
                      {result.name} · {result.check} ·{" "}
                      {result.damage == null
                        ? "damage pending DM decision"
                        : result.damage + " damage"}
                    </strong>
                    {result.test && (
                      <small>
                        {result.test.kind} {result.test.ability || ""} ·{" "}
                        {result.test.formula} {result.test.detail} ={" "}
                        {result.test.total} vs {result.test.targetNumber}
                        {result.test.critical ? " · Critical hit" : ""}
                      </small>
                    )}
                    {result.components.map((component, index) => (
                      <small key={index}>
                        {component.type}: {component.formula} {component.detail}{" "}
                        → {component.raw} raw, {component.afterSave} after save,{" "}
                        {component.total == null ? "pending" : component.total}{" "}
                        adjusted
                        {component.defenses.length
                          ? " · " +
                            component.defenses
                              .map((defense) =>
                                defense.applies === undefined
                                  ? defense.label + " (decision needed)"
                                  : defense.label +
                                    (defense.applies
                                      ? " applies"
                                      : " does not apply"),
                              )
                              .join("; ")
                          : ""}
                      </small>
                    ))}
                    {Array.from(decisions.values())
                      .filter((defense) => defense.applies === undefined)
                      .map((defense) => (
                        <label key={defense.key}>
                          Does this defense apply? · {defense.label}
                          <select
                            value={
                              result.decisions[defense.key] === undefined
                                ? ""
                                : String(result.decisions[defense.key])
                            }
                            onChange={(e) => {
                              if (!e.target.value) return;
                              resolutionAction("damageDefense", {
                                resolution: resolution.key,
                                target: result.id,
                                defense: defense.key,
                                applies: e.target.value === "true",
                              });
                            }}
                          >
                            <option value="">Choose before applying</option>
                            <option value="true">Applies</option>
                            <option value="false">Does not apply</option>
                          </select>
                        </label>
                      ))}
                    {result.conditions.length > 0 && (
                      <small>
                        Conditions to apply: {result.conditions.join(", ")}
                      </small>
                    )}
                  </div>
                );
              })}
              {resolution.status === "pending" && (
                <div className="cluster">
                  <button
                    className="primary"
                    disabled={resolution.targets.some(
                      (target) =>
                        target.damage == null || target.unresolved.length > 0,
                    )}
                    onClick={() =>
                      resolutionAction("damageApply", {
                        resolution: resolution.key,
                      })
                    }
                  >
                    Confirm and apply
                  </button>
                  <button
                    onClick={() =>
                      resolutionAction("damageCancel", {
                        resolution: resolution.key,
                      })
                    }
                  >
                    Cancel
                  </button>
                </div>
              )}
            </section>
          ))}
        </details>
      )}
      <button
        aria-expanded={reviewOpen}
        onClick={() => setReviewOpen(!reviewOpen)}
      >
        Status requests
      </button>
      {reviewOpen && (
        <div className="reviewPanel">
          <h3>Manual updates</h3>
          <p>
            Check the result and choose who is affected. Only edit a token after
            confirming the outcome. Marking a request done clears it for both
            the DM and controller.
          </p>
          {!canEdit && (
            <p>Stat editing is off. Ask the DM to make the change.</p>
          )}
          {entries.flatMap((e) =>
            dueReminders(e, round).map((r) => (
              <div key={r.key} className="cluster">
                <button onClick={() => editStatus(e.id)}>
                  Review {r.label} · {e.name}
                </button>
                {canEdit && r.key !== e.id && (
                  <button
                    onClick={() =>
                      act("effectReminder", { id: e.id, key: r.key })
                    }
                  >
                    Done
                  </button>
                )}
              </div>
            )),
          )}
          <div className="reviewList">
            {v.tracker.reviews?.map((item) => {
              const subject = entries.find((e) => e.id === item.token);
              return (
                <section key={item.key}>
                  <strong>
                    {item.direct ? "Update" : "Check roll"} ·{" "}
                    {subject?.name ?? (item.token ? "Removed token" : "Table")}
                  </strong>
                  <p>{item.message}</p>
                  <div className="cluster">
                    {item.direct && subject?.stats && canEdit && (
                      <button onClick={() => editStatus(subject.id)}>
                        Edit status
                      </button>
                    )}
                    {canEdit && (
                      <button
                        onClick={() =>
                          act("reviewed", { id: item.token, key: item.key })
                        }
                      >
                        Done
                      </button>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
          {!!entries.length && (
            <>
              <label>
                Affected token
                <select
                  value={reviewTarget?.id ?? ""}
                  onChange={(e) => setTarget(e.target.value)}
                >
                  {entries.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Change to review
                <select
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value);
                    setAmount("");
                  }}
                >
                  {reviewKinds.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              {kind === "Condition" && (
                <>
                  <label>
                    Condition change
                    <select
                      value={change}
                      onChange={(e) => setChange(e.target.value)}
                    >
                      {["Review", "Add", "Remove"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Condition name
                    <select
                      value={condition}
                      onChange={(e) => setCondition(e.target.value)}
                    >
                      {conditionChoices.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              {["Damage", "Healing", "Temporary HP"].includes(kind) && (
                <label>
                  Amount (optional)
                  <input
                    type="number"
                    min="0"
                    max="100000"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
              )}
              <div className="cluster">
                {reviewTarget?.stats && canEdit && (
                  <button onClick={() => editStatus(reviewTarget.id)}>
                    Edit selected token
                  </button>
                )}
                <button
                  disabled={
                    !reviewTarget ||
                    (!!amount &&
                      (!Number.isInteger(+amount) ||
                        +amount < 0 ||
                        +amount > 100000))
                  }
                  onClick={() => {
                    act("requestReview", {
                      id: reviewTarget?.id,
                      kind,
                      condition,
                      change,
                      amount: amount === "" ? undefined : Number(amount),
                    });
                    setAmount("");
                  }}
                >
                  Notify DM &amp; controller
                </button>
              </div>
            </>
          )}
        </div>
      )}
      <h3>{round ? "Round " + round : "Initiative"}</h3>
      <button
        className={follow ? "on" : ""}
        aria-pressed={follow}
        onClick={() => setFollow(!follow)}
      >
        Follow turns
      </button>
      {v.dm && (
        <>
          <div className="cluster">
            {["all", "creatures", "missing"].map((group) => (
              <button key={group} onClick={() => act("initiative", { group })}>
                Roll {group}
              </button>
            ))}
          </div>
          <div className="cluster">
            {round ? (
              <>
                <button onClick={() => act("prev")}>Previous</button>
                <button className="primary" onClick={() => act("next")}>
                  Next turn
                </button>
                <button onClick={() => act("end")}>End</button>
              </>
            ) : (
              <button className="primary" onClick={() => act("start")}>
                Start combat
              </button>
            )}
            <button
              onClick={() => {
                if (confirm("Clear all initiatives and end combat?"))
                  act("reset");
              }}
            >
              Reset
            </button>
          </div>
        </>
      )}
      {v.dm && (
        <label>
          Scene lighting
          <select
            value={v.scene.lighting || "Bright"}
            onChange={(e) => send("lighting", { value: e.target.value })}
          >
            <option>Bright</option>
            <option>Dim</option>
            <option>Dark</option>
          </select>
        </label>
      )}
      {v.scene.effects?.map((e) => (
        <div key={e.key} className="cluster">
          ◉ {e.name} · {e.size} ft {e.shape}
          {(v.dm || v.me === e.owner) && (
            <button onClick={() => send("unpin", { key: e.key })}>
              Dismiss
            </button>
          )}
        </div>
      ))}
      {entries.length === 0 && <p>Place a token on the map to add it here.</p>}
      <div className="order">
        {entries.map((e) => (
          <button
            key={e.id}
            className={entry?.id === e.id ? "on" : ""}
            onClick={() => pick(e.id)}
          >
            <b>
              {active === e.id ? "▶ " : ""}
              {e.excluded ? "–" : (e.initiative ?? "?")}
            </b>
            <img
              className="orderPortrait"
              alt=""
              src={imageUrl(
                room,
                v.scene.tokens.find((t) => t.id === e.id)?.asset ??
                  unknownPortrait,
              )}
            />
            <span>
              {e.name}
              {e.hidden ? " · hidden" : ""}
              {e.stats?.life &&
                e.stats.life !== "Active" &&
                " · " + e.stats.life}
              {dueReminders(e, round).length > 0 && " · Review"}
            </span>
            <small>{e.stats?.hp != null ? e.stats.hp + " HP" : ""}</small>
          </button>
        ))}
      </div>
      {entry && a && (
        <div key={entry.id} className="unitcard">
          <h3>
            {entry.name}
            {entry.form && " · " + entry.form}
          </h3>
          {v.dm && token?.owner === "dm" && !sheet && (
            <Disguise
              key={JSON.stringify([token.alias, token.publicAsset])}
              room={room}
              v={v}
              token={token}
              apply={(value, portrait) => act("alias", { value, portrait })}
            />
          )}
          <details className="visionSettings">
            <summary>Light and senses</summary>
            {v.dm ? (
              <>
                <div className="statgrid">
                  {rangeKeys.map((k) => (
                    <NumberField
                      key={k}
                      label={ranges[k][0] + " (ft)"}
                      value={a[k]}
                      save={(n) => field(k, n)}
                    />
                  ))}
                </div>
                <p>
                  Enter total ranges in feet, up to 300. For a torch, try 20
                  bright and 40 dim. A zero overrides an imported range. Clear
                  the field to restore it.
                </p>
              </>
            ) : null}
            <p>
              Light reaches everyone. Senses are personal. Tremorsense shows
              distance only.
            </p>
            <div className="visionLegend">
              {rangeKeys
                .filter((k) => a[k])
                .map((k) => (
                  <span style={{ color: ranges[k][1] }} key={k}>
                    {ranges[k][0]} · {a[k]} ft
                  </span>
                ))}
            </div>
            {rangeKeys.some((k) => a[k]) ? (
              <button
                aria-pressed={vision === entry.id}
                onClick={() => setVision(vision === entry.id ? "" : entry.id)}
              >
                {vision === entry.id
                  ? "Hide my range overlay"
                  : "Show my range overlay"}
              </button>
            ) : (
              <small>No ranges configured</small>
            )}
            <small>
              Private grid distances. Walls and fog still limit vision.
            </small>
          </details>
          <Forms
            key={entry.id}
            room={room}
            entry={entry}
            token={token}
            sheet={sheet}
            v={v}
            send={send}
          />
          {token && (
            <details className="actions" open>
              <summary>Actions</summary>
              <ActionGuide
                legacy={!!v.legacy}
                sheet={sheet}
                stats={a}
                roll={(f, label, e) => dice(f, label, false, e)}
                reach={(name, feet) =>
                  preview(
                    action(
                      token.id,
                      token,
                      name + " · " + feet + " ft",
                      "Range",
                    ),
                  )
                }
              />
              <div className="cluster">
                {shapes.map((shape) => (
                  <button
                    key={shape}
                    onClick={() =>
                      preview(action(token.id, token, shape, shape))
                    }
                  >
                    {shape}
                  </button>
                ))}
              </div>
              <Spellbook
                sheet={sheet}
                t={token}
                preview={preview}
                legacy={v.legacy}
              />
              {Array.from(groups)
                .sort(
                  ([a], [b]) => Number(b === "Pinned") - Number(a === "Pinned"),
                )
                .map(([k, rows]) => (
                  <details
                    key={k}
                    open={k === "Pinned" || k === "Spells" || k === "Attacks"}
                  >
                    <summary>{k}</summary>
                    {rows.map((line, i) => (
                      <div className="actionRow" key={i}>
                        <span>{line}</span>
                        {!["Skills", "Saves"].includes(k) && (
                          <button
                            aria-label={
                              (k === "Pinned" ? "Unpin " : "Pin ") + line
                            }
                            aria-pressed={k === "Pinned"}
                            onClick={() =>
                              send("favorite", {
                                character: sheet!.id,
                                row: line,
                                enabled: k !== "Pinned",
                              })
                            }
                          >
                            {k === "Pinned" ? "★ Unpin" : "☆ Pin"}
                          </button>
                        )}
                        <div className="cluster">
                          {!["Skills", "Saves"].includes(k) && (
                            <button
                              onClick={() =>
                                preview(action(token.id, token, line))
                              }
                            >
                              Preview
                            </button>
                          )}
                          {formulas(line).map((formula, j) => {
                            return (
                              <button
                                key={j}
                                title="D20 shortcuts · Shift for advantage, Ctrl or Cmd for disadvantage"
                                onClick={(e) =>
                                  dice(
                                    formula,
                                    line.slice(0, 65),
                                    false,
                                    e,
                                    formulas(line),
                                  )
                                }
                              >
                                {formula}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </details>
                ))}
              {notes
                .filter((l) =>
                  /cone|radius|cube|sphere|line|reach|range|cylinder|emanation/i.test(
                    l,
                  ),
                )
                .map((line, i) => (
                  <button
                    key={i}
                    onClick={() => preview(action(token.id, token, line))}
                  >
                    Preview {line.split(" · ")[0].slice(0, 32)}
                  </button>
                ))}
            </details>
          )}
          {a.notes && (
            <details open>
              <summary>Actions &amp; statistics</summary>
              <div style={{ whiteSpace: "pre-wrap" }}>
                {notes.map((line, n) => (
                  <div key={n}>
                    {line.split(/(\[[0-9d+ \-]+\])/gi).map((part, i) =>
                      i % 2 ? (
                        <button
                          key={i}
                          title="D20 shortcuts · Shift for advantage, Ctrl or Cmd for disadvantage"
                          onClick={(e) =>
                            dice(
                              part.slice(1, -1),
                              entry.name,
                              false,
                              e,
                              Array.from(
                                line.matchAll(/\[([0-9d+ \-]+)\]/gi),
                                (m) => m[1],
                              ).slice((i - 1) / 2),
                            )
                          }
                        >
                          {part.slice(1, -1)}
                        </button>
                      ) : (
                        part
                      ),
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}
          <div className="cluster">
            <NumberField
              label="Initiative"
              value={entry.initiative}
              save={(value) => act("set", { value })}
            />
            <button
              disabled={entry.excluded}
              onClick={() => act("initiative", { group: "one" })}
            >
              {entry.initiative == null ? "Roll initiative" : "Reroll"}
            </button>
          </div>
          <label>
            Initiative roll
            <select
              value={a.mode || "normal"}
              onChange={(e) => field("mode", e.target.value)}
            >
              <option>normal</option>
              <option>advantage</option>
              <option>disadvantage</option>
            </select>
          </label>
          <div ref={card} className="statgrid">
            {Object.entries({
              bonus: "Init mod",
              dex: "DEX",
              con: "CON",
              ac: "AC",
              hp: "HP",
              maxHp: "Max HP",
              temp: "Temp HP",
              speed: "Speed",
              success: "Saves ✓",
              failure: "Saves ×",
              ...(v.dm ? { tie: "Tie priority" } : {}),
            }).map(([k, label]) => (
              <NumberField
                key={k}
                disabled={!canEdit}
                label={label}
                value={a[k as keyof Stats] as number}
                save={(val) => field(k as keyof Stats, val)}
              />
            ))}
          </div>
          {v.dm && !a.party && (
            <label>
              Challenge rating
              <select
                value={a.cr ?? ""}
                onChange={(e) => field("cr", e.target.value || null)}
              >
                <option value="">Unrated</option>
                {[
                  "0",
                  "1/8",
                  "1/4",
                  "1/2",
                  ...Array.from({ length: 30 }, (_, i) => String(i + 1)),
                ].map((cr) => (
                  <option key={cr} value={cr}>
                    {cr}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="lifeControl">
            <div className="cluster" role="group" aria-label="Life status">
              <span>Life status</span>
              {(["Stable", "Dead", "Active"] as const).map((state) => (
                <button
                  key={state}
                  className={(a.life ?? "Active") === state ? "on" : ""}
                  aria-pressed={(a.life ?? "Active") === state}
                  disabled={!v.dm && v.permissions?.stats === false}
                  onClick={() => field("life", state)}
                >
                  {state === "Active" && a.life && a.life !== "Active"
                    ? a.life === "Dead"
                      ? "Revive"
                      : "Recover"
                    : state}
                </button>
              ))}
            </div>
            <small>Only the label changes. Edit HP and saves separately.</small>
          </div>
          <label>
            Conditions
            <input
              disabled={!canEdit}
              key={a.conditions}
              defaultValue={a.conditions}
              placeholder="Prone, poisoned…"
              onBlur={(e) => field("conditions", e.target.value)}
            />
          </label>
          <div className="cluster">
            <button
              disabled={!canEdit}
              className={a.concentration ? "on" : ""}
              onClick={() => field("concentration", !a.concentration)}
            >
              Concentrating
            </button>
            <button onClick={() => dice("1d20", "Death save")}>
              Death save
            </button>
          </div>
          <details className="conditionGuide">
            <summary>
              Reminders &amp; rules · {v.legacy ? "2014" : "2024"}
            </summary>
            <NumberField
              disabled={!v.dm && v.permissions?.stats === false}
              label="Review on round"
              value={a.reviewRound}
              save={(value) => field("reviewRound", value)}
            />
            {a.reviewRound != null && (
              <button
                disabled={!v.dm && v.permissions?.stats === false}
                onClick={() => field("reviewRound", null)}
              >
                Clear reminder
              </button>
            )}
            <p>
              Round reminders persist until cleared. Edit conditions by hand.
            </p>
            <h4>Separate effect reminders</h4>
            <small>
              Shared with the DM and controller. A reminder never ends an
              effect.
            </small>
            {canEdit && (
              <form
                className="effectReminder"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  const label = String(data.get("label") || "").trim();
                  if (label) {
                    act("effectReminder", {
                      label,
                      round: Number(data.get("round")),
                    });
                    e.currentTarget.reset();
                  }
                }}
              >
                <label>
                  Effect
                  <input
                    aria-label="Effect name"
                    name="label"
                    required
                    maxLength={64}
                    placeholder="Bless"
                  />
                </label>
                <label>
                  Round
                  <input
                    aria-label="Effect round"
                    name="round"
                    type="number"
                    min={1}
                    max={9999}
                    required
                    defaultValue={round + 1}
                  />
                </label>
                <button disabled={(entry.reminders?.length ?? 0) >= 12}>
                  Add reminder
                </button>
              </form>
            )}
            {entry.reminders?.map((r) => (
              <div key={r.key} className="cluster">
                <span>
                  Round {r.round} · {r.label}
                </span>
                {canEdit && (
                  <button onClick={() => act("effectReminder", { key: r.key })}>
                    Clear
                  </button>
                )}
              </div>
            ))}
            <h4>Concentration</h4>
            <p>
              Constitution save against 10 or half the damage rounded down,
              whichever is higher.{!v.legacy && " Maximum DC 30."} Use the save
              on the unit's sheet.
            </p>
            <h4>Exhaustion</h4>
            <p>
              {v.legacy
                ? "Effects accumulate. 1 · Disadvantage on ability checks. 2 · Half speed. 3 · Disadvantage on attack rolls and saves. 4 · Half maximum HP. 5 · Speed 0. 6 · Death."
                : "Each level gives −2 to D20 Tests and −5 ft to speed. Level 6 means death."}
            </p>
          </details>
          {dueReminders(entry, round).map((r) => (
            <p key={r.key} className="reviewDue" role="status">
              Review {entry.name}’s {r.label} · round {r.round}
            </p>
          ))}
          {v.dm && (
            <div className="cluster">
              <button onClick={() => field("party", !a.party)}>
                {a.party ? "Party" : "Creature"}
              </button>
              <button onClick={() => act("hide")}>
                {entry.hidden ? "Reveal" : "Hide"}
              </button>
              <button onClick={() => act("exclude")}>
                {entry.excluded ? "Include" : "Exclude"}
              </button>
            </div>
          )}
          <Inventory a={a} field={field} />
          {!!entry.overrides?.length && (
            <details>
              <summary>Clear manual overrides</summary>
              <div className="cluster">
                {entry.overrides.map((k) => (
                  <button key={k} onClick={() => field(k as keyof Stats, null)}>
                    {k} ×
                  </button>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
      <h3>Dice</h3>
      <div className="cluster">
        <select
          aria-label="Roll mode"
          value={mode}
          onChange={(e) => M(e.target.value)}
        >
          <option>normal</option>
          <option>advantage</option>
          <option>disadvantage</option>
        </select>
        <select
          aria-label="Visibility"
          value={scope}
          onChange={(e) => V(e.target.value)}
        >
          <option value="public">Everyone</option>
          <option value="dm">DM + me</option>
          <option value="private">Only me</option>
        </select>
      </div>
      <form
        className="cluster"
        onSubmit={(e) => {
          e.preventDefault();
          dice(formula);
        }}
      >
        <input
          aria-label="Dice formula"
          value={formula}
          onChange={(e) => set(e.target.value)}
        />
        <button className="primary">Roll</button>
        <button type="button" onClick={() => dice(formula, "Dice", true)}>
          Critical
        </button>
      </form>
      {log.map((l) => (
        <div key={l.id} className="result">
          <b>{l.total}</b>
          {l.who} · {l.label}
          <small>
            {l.scope} · {l.formula} {l.detail}
          </small>
          {l.choices?.length &&
          entries.some((e) => e.id === l.token && e.stats) ? (
            <div className="followDice">
              <small>Damage options · confirm the hit first</small>
              {l.choices.map((f) => (
                <div className="cluster" key={f}>
                  {[false, true].map((crit) => (
                    <button
                      key={String(crit)}
                      onClick={() =>
                        act("roll", {
                          id: l.token,
                          formula: f,
                          label: (l.label + " · Damage").slice(0, 100),
                          critical: crit,
                          scope: l.scope,
                          mode: "normal",
                        })
                      }
                    >
                      {crit ? "Crit" : "Damage"} {f}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </section>
  );
}

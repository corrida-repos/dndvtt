import { z } from "zod";

export const damageTypes = [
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
] as const;

export const damageDefenseKinds = [
  "resistance",
  "immunity",
  "vulnerability",
] as const;

export const damageDefenseSchema = z.object({
  kind: z.enum(damageDefenseKinds),
  types: z.array(z.string().trim().min(1).max(40)).min(1).max(20),
  condition: z.string().trim().max(500).optional(),
  source: z.string().trim().max(64).optional(),
});

export type DamageDefense = z.infer<typeof damageDefenseSchema>;
export type DamageComponent = {
  type: (typeof damageTypes)[number];
  formula: string;
  detail?: string;
  raw: number;
  afterSave: number;
  total: number | null;
  defenses: {
    key: string;
    kind: (typeof damageDefenseKinds)[number];
    label: string;
    applies?: boolean;
  }[];
};
export type DamageCheck =
  | "attack hit"
  | "attack miss"
  | "save failed"
  | "save half"
  | "save negates"
  | "no check";

export type DamageTest = {
  kind: "attack" | "saving throw";
  formula: string;
  detail: string;
  mode: "normal" | "advantage" | "disadvantage";
  total: number;
  die: number;
  targetNumber: number;
  ability?: string;
  critical?: boolean;
};

export type DamageTarget = {
  id: string;
  name: string;
  check: DamageCheck;
  before: {
    hp: number;
    temp: number;
    maxHp?: number;
    ac?: number;
    saves?: Partial<Record<string, number>>;
    defenses: DamageDefense[];
    conditions?: string;
    concentration?: boolean;
    life?: "Active" | "Stable" | "Dead";
  };
  test?: DamageTest;
  components: DamageComponent[];
  damage: number | null;
  conditions: string[];
  unresolved: string[];
};

const name = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

function defenseMatches(defense: DamageDefense, type: string) {
  return (
    defense.types.includes("*") ||
    defense.types.some((x) => x.toLowerCase() === type.toLowerCase())
  );
}

export function resolveDamageTarget(
  target: Omit<DamageTarget, "components" | "damage" | "unresolved"> & {
    rolls: {
      type: DamageComponent["type"];
      formula: string;
      detail?: string;
      total: number;
    }[];
    decisions?: Record<string, boolean>;
    test?: DamageTest;
  },
): DamageTarget {
  const { rolls, decisions = {}, check } = target;
  const noDamage = check === "attack miss" || check === "save negates";
  const half = check === "save half";
  const unresolved = new Set<string>();
  const components = rolls.map((roll) => {
    const afterSave = noDamage
      ? 0
      : half
        ? Math.floor(roll.total / 2)
        : roll.total;
    const defenses =
      afterSave === 0
        ? []
        : target.before.defenses
            .map((defense, index) => ({ defense, key: String(index) }))
            .filter(({ defense }) => defenseMatches(defense, roll.type))
            .map(({ defense, key }) => {
              const conditional =
                !!defense.condition || defense.types.includes("*");
              const applies = conditional ? decisions[key] : true;
              if (applies === undefined) unresolved.add(key);
              const label =
                name(defense.kind) +
                " · " +
                (defense.types.includes("*")
                  ? "unspecified damage"
                  : defense.types.join(", ")) +
                (defense.condition ? " · " + defense.condition : "") +
                (defense.source ? " · " + defense.source : "");
              return { key, kind: defense.kind, label, applies };
            });
    const active = defenses.filter((defense) => defense.applies === true);
    const immune = active.some((defense) => defense.kind === "immunity");
    const resistant = active.some((defense) => defense.kind === "resistance");
    const vulnerable = active.some(
      (defense) => defense.kind === "vulnerability",
    );
    const pending = defenses.some((defense) => defense.applies === undefined);
    const total = pending
      ? null
      : immune
        ? 0
        : resistant === vulnerable
          ? afterSave
          : resistant
            ? Math.floor(afterSave / 2)
            : afterSave * 2;
    return {
      type: roll.type,
      formula: roll.formula,
      detail: roll.detail,
      raw: roll.total,
      afterSave,
      total,
      defenses,
    };
  });
  const pending = unresolved.size > 0;
  const damage = pending
    ? null
    : components.reduce((sum, component) => sum + (component.total ?? 0), 0);
  return {
    id: target.id,
    name: target.name,
    check,
    before: target.before,
    test: target.test,
    components,
    damage,
    conditions: target.conditions,
    unresolved: [...unresolved],
  };
}

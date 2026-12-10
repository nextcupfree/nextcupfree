// Form state of the loyalty Tiers of a program (docs/protocol.md, «Уровни»).
import type { TierLevel, TiersConfig } from "@nextcupfree/sdk";

export type TierBasis = TiersConfig["basis"];

/** One level in the form; `threshold` is visits, or rubles (with kopecks) for `receipts`. */
export type TierLevelForm = { id: string; title: string; threshold: number | undefined; bonusPercent: number | undefined };

/** Off keeps the levels, so turning it back on restores them. */
export type TiersForm = { on: boolean; basis: TierBasis; periodDays: number | undefined; levels: TierLevelForm[] };

export const maxLevels = 5;
export const periodRange = { min: 30, max: 730, initial: 365 };
export const bonusRange = { min: 1, max: 500 };
export const titleMaxLength = 40;
/** The protocol's largest threshold: visits, or kopecks for `receipts`. */
const maxThreshold = 100_000_000_000;
/** The first level of a new block: 5 visits or 5 000 ₽, +50 %. */
const firstLevel = { visits: 5, receipts: 5000, bonusPercent: 50 };

export function tiersForm(tiers: TiersConfig | null | undefined): TiersForm {
  if (!tiers) return { on: false, basis: "visits", periodDays: periodRange.initial, levels: [] };
  return {
    on: true,
    basis: tiers.basis,
    periodDays: tiers.periodDays,
    levels: tiers.levels.map((level) => {
      const title = level.attrs?.public?.["title"];
      return {
        id: level.id,
        title: typeof title === "string" ? title : "",
        threshold: tiers.basis === "receipts" ? level.threshold / 100 : level.threshold,
        bonusPercent: level.bonusPercent,
      };
    }),
  };
}

/** Kopecks of a threshold typed in rubles; `undefined` unless it has at most two decimals. */
function kopecks(rubles: number): number | undefined {
  const value = Math.round(rubles * 100);
  return Math.abs(value - rubles * 100) < 1e-6 ? value : undefined;
}

/** A threshold in protocol units: visits, or kopecks for `receipts`. */
function protocolThreshold(basis: TierBasis, threshold: number | undefined): number | undefined {
  if (threshold === undefined) return undefined;
  return basis === "receipts" ? kopecks(threshold) : threshold;
}

/** The protocol block; `null` turns tiers off. Call only for a form without errors. */
export function toTiers(form: TiersForm): TiersConfig | null {
  if (!form.on) return null;
  return {
    basis: form.basis,
    periodDays: form.periodDays ?? periodRange.initial,
    levels: form.levels.map(
      (level): TierLevel => ({
        id: level.id,
        threshold: protocolThreshold(form.basis, level.threshold) ?? 1,
        bonusPercent: level.bonusPercent ?? bonusRange.min,
        attrs: { public: { title: level.title.trim() } },
      }),
    ),
  };
}

/** The first free `level-N` id (fits `^[a-z0-9-]{1,32}$`); ids of existing levels never change. */
export function newLevelId(levels: readonly Pick<TierLevelForm, "id">[]): string {
  const used = new Set(levels.map((l) => l.id));
  let n = 1;
  while (used.has(`level-${n}`)) n += 1;
  return `level-${n}`;
}

/** A new last level: twice the previous threshold, +50 % bonus over it (at most 500 %). */
export function addLevel(form: TiersForm, title: string): TiersForm {
  const previous = form.levels.at(-1);
  const threshold = previous?.threshold !== undefined ? previous.threshold * 2 : firstLevel[form.basis];
  const bonusPercent = previous?.bonusPercent !== undefined ? Math.min(bonusRange.max, previous.bonusPercent + 50) : firstLevel.bonusPercent;
  return { ...form, levels: [...form.levels, { id: newLevelId(form.levels), title, threshold, bonusPercent }] };
}

export type LevelErrors = Partial<{ title: "required"; threshold: "range" | "order"; bonusPercent: "range" | "order" }>;
export type TierErrors = { basis?: "receipts"; periodDays?: "range"; levels: LevelErrors[] };

/**
 * Client pre-checks of a block that is on (the server checks again): ranges, a title per level,
 * thresholds strictly increasing, bonuses not decreasing, `receipts` only with a counter with `earn`.
 */
export function tierErrors(form: TiersForm, receiptsAllowed: boolean): TierErrors {
  if (!form.on) return { levels: [] };
  const out: TierErrors = { levels: [] };
  if (form.basis === "receipts" && !receiptsAllowed) out.basis = "receipts";
  const days = form.periodDays;
  if (days === undefined || !Number.isInteger(days) || days < periodRange.min || days > periodRange.max) out.periodDays = "range";
  let previous: { threshold?: number; bonusPercent?: number } = {};
  for (const level of form.levels) {
    const errors: LevelErrors = {};
    if (level.title.trim() === "" || level.title.trim().length > titleMaxLength) errors.title = "required";
    const threshold = protocolThreshold(form.basis, level.threshold);
    const validThreshold = threshold !== undefined && Number.isInteger(threshold) && threshold >= 1 && threshold <= maxThreshold;
    if (!validThreshold) errors.threshold = "range";
    else if (previous.threshold !== undefined && threshold <= previous.threshold) errors.threshold = "order";
    const bonus = level.bonusPercent;
    const validBonus = bonus !== undefined && Number.isInteger(bonus) && bonus >= bonusRange.min && bonus <= bonusRange.max;
    if (!validBonus) errors.bonusPercent = "range";
    else if (previous.bonusPercent !== undefined && bonus < previous.bonusPercent) errors.bonusPercent = "order";
    out.levels.push(errors);
    previous = { ...(validThreshold ? { threshold } : {}), ...(validBonus ? { bonusPercent: bonus } : {}) };
  }
  return out;
}

export function hasTierErrors(errors: TierErrors): boolean {
  return errors.basis !== undefined || errors.periodDays !== undefined || errors.levels.some((l) => Object.keys(l).length > 0);
}

/**
 * The form field a refused path (`tiers.<path>`) points at: `basis`, `periodDays`,
 * `levels.<i>.<threshold|bonusPercent|title>` (a level id or attrs → its title), else `levels`.
 */
export function tierField(path: string): string | undefined {
  const parts = path.split(".");
  if (parts[0] !== "tiers") return undefined;
  const [, head, index, field] = parts;
  if (head === "basis" || head === "periodDays") return head;
  if (head === "levels" && index !== undefined && /^\d+$/.test(index)) {
    if (field === "threshold" || field === "bonusPercent") return `levels.${index}.${field}`;
    if (field === "id" || field === "attrs") return `levels.${index}.title`;
  }
  return "levels";
}

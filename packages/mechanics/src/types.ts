import type { ComponentType } from "react";
import type { AssetPack } from "@nextcupfree/assets";
import type { MechanicsMessageKey } from "./messages.ts";

// Structural subsets of the protocol's Program, Reward and CounterConfig
// (packages/protocol/openapi/openapi.yaml). `mechanics` does not depend on the
// SDK: apps pass SDK objects as they are, and these types accept them.

export type AttrsLike = {
  client?: Record<string, unknown>;
  staff?: Record<string, unknown>;
  owner?: Record<string, unknown>;
  public?: Record<string, unknown>;
};

export type CounterConfigLike = {
  maxPerOperation?: number;
  maxPerDay?: number;
  cooldownMinutes?: number;
  welcome?: number;
  carryOver?: boolean;
  /** Cashback: hundredths of a percent of the receipt (500 = 5 %). */
  earn?: { basisPoints: number };
  /** Points discount: at most this percent of the receipt, 1 unit = 1 ruble. */
  spend?: { maxPercent: number };
  /** The whole balance expires this many days after its last change. */
  expireAfterDays?: number;
};

export type RewardLike = {
  id: string;
  counter: string;
  cost: number;
  attrs?: AttrsLike;
};

/** Referrals of a Program (`ReferralConfig`). */
export type ReferralLike = {
  counter: string;
  referrerBonus: number;
  friendBonus: number;
  maxPer30Days: number;
};

/** A level of loyalty tiers (`TierLevel`); `attrs.public.title` is its name. */
export type TierLevelLike = { id: string; threshold: number; bonusPercent: number; attrs?: AttrsLike };

/** Loyalty tiers of a Program (`TiersConfig`): visits or receipt kopecks over `periodDays`. */
export type TiersLike = { basis: "visits" | "receipts"; periodDays: number; levels: TierLevelLike[] };

/** The Customer's tier in a Program (`CustomerTier`). */
export type TierLike = { level: string | null; value: number; next?: { level: string; threshold: number } };

/** A happy hours window (`HappyHoursWindow`): ISO weekdays 1–7, local `HH:MM`, `to` may be `24:00`. */
export type HappyHoursWindowLike = { days: number[]; from: string; to: string; bonusPercent: number };

/** Happy hours of a Program (`HappyHoursConfig`); `timeZone` comes only in the guest view. */
export type HappyHoursLike = { windows: HappyHoursWindowLike[]; timeZone?: string };

/**
 * The birthday gift of a Program (`BirthdayConfig`): fixed `amount` on `counter`, `percent` of the accrual,
 * a `discountPercent` the Cashier applies by hand, or only the Owner's `text`, which may go with any gift.
 */
export type BirthdayLike = { windowDays: number; counter?: string; amount?: number; percent?: number; discountPercent?: number; text?: string; greeting?: boolean };

/** Program configuration fields the mechanics read and write (`ProgramConfig`). */
export type ProgramLike = {
  mechanic: string;
  assetPack?: string;
  counters: Record<string, CounterConfigLike>;
  rewards: RewardLike[];
  referral?: ReferralLike;
  tiers?: TiersLike;
  happyHours?: HappyHoursLike;
  birthday?: BirthdayLike;
};

export type ViewProps = {
  program: ProgramLike;
  /** The Customer's balances in this Program: `customer.balances[programId]` (counter → units). */
  balances: Readonly<Record<string, number>>;
  /** Resolved Asset pack; when omitted the view resolves `program.assetPack` (unknown → default pack). */
  assetPack?: AssetPack;
  /** When balances expire: `customer.balanceExpiresAt[programId]` (counter → timestamp). */
  balanceExpiresAt?: Readonly<Record<string, string>> | undefined;
  /** The Customer's tier in this Program: `customer.tiers[programId]`. */
  tier?: TierLike | undefined;
  /** Current time for the happy hours line, ms; defaults to the clock. */
  now?: number;
};

/** Reminder rules of a Program (`Reminders` keys of the protocol). */
export type ReminderKind = "almostThere" | "rewardWaiting" | "winBack" | "expiring";

/** Field → message key in `mechanicsMessages`. Empty means valid. */
export type ConfigErrors = Partial<Record<string, MechanicsMessageKey>>;

export type ConfigEditorProps<C> = {
  value: C;
  onChange: (value: C) => void;
  errors: ConfigErrors;
};

/** One registry entry: everything the apps need to show and set up a Program of this type. */
export type MechanicDefinition<C> = {
  /** `program.mechanic` value. */
  type: string;
  /** Plural message of the mechanic's units («{count} отметок», «{count} баллов»); see `formatUnits`. */
  unitsKey: MechanicsMessageKey;
  /** Reminder rules that make sense for the mechanic; the admin offers only these. */
  reminderKinds: readonly ReminderKind[];
  /** The guest's card. */
  GuestView: ComponentType<ViewProps>;
  /** Compact balance for the Customer card on the register page. */
  AdminView: ComponentType<ViewProps>;
  /** Owner's form for the mechanic's part of the Program config. */
  ConfigEditor: ComponentType<ConfigEditorProps<C>>;
  defaultConfig: C;
  /** Client-side pre-check; the server stays authoritative. */
  validateConfig: (config: C) => ConfigErrors;
  fromProgramConfig: (program: ProgramLike) => C;
  /** Writes the edited fields into `base` (or a new Program config), keeping everything else of `base`. */
  toProgramConfig: (config: C, base?: ProgramLike) => ProgramLike;
  /**
   * The editor field behind a `VALIDATION_FAILED` `details.field` path (e.g. `counters.stamps.welcome`)
   * of the submitted `program`; `undefined` when the editor does not show that value.
   */
  protocolField: (path: string, program: ProgramLike) => string | undefined;
};

// Registry entries have different config types; `any` lets one map hold them
// while each entry stays fully typed where it is defined and used.
export type AnyMechanicDefinition = MechanicDefinition<any>;

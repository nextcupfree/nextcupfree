// In-memory store: one map per kind. Everything lives in process memory.
import type { components } from "../generated/schema.ts";
import { logger } from "../platform/log.ts";

const log = logger("store");

export type S = components["schemas"];
export type Scope = "client" | "staff" | "owner" | "public";
export type ScopeData = Record<string, unknown>;
export type Attrs = Partial<Record<Scope, ScopeData>>;

export type PasskeyRec = {
  id: string;
  publicKey: Uint8Array;
  counter: number;
  transports?: string[];
  name?: string;
  createdAt: number;
};

/**
 * `plan` is the stored plan; the Paid period lives in `paidPlan` until `paidUntil`, the Trial, once
 * started, in `trialPlan` until `trialEndsAt` (models/plan.ts).
 */
export type BusinessRec = {
  id: string;
  name: string;
  plan: S["Plan"];
  paidPlan?: S["Plan"];
  paidUntil?: number;
  trialPlan?: S["Plan"];
  trialEndsAt?: number;
  logoImageId?: string;
  attrs: Attrs;
  createdAt: number;
  /** When the last email about low ratings went out (one per rolling hour). */
  lowRatingMailAt?: number;
};
export type ImageRec = {
  id: string;
  businessId: string;
  contentType: "image/png" | "image/jpeg" | "image/webp";
  bytes: Uint8Array;
  width: number;
  height: number;
  attrs: Attrs;
  createdAt: number;
};
export type LocationRec = {
  id: string;
  businessId: string;
  name: string;
  address?: string;
  timezone?: string;
  /** For Wallet passes nearby (Apple); ranges are checked by the service. */
  coordinates?: { lat: number; lng: number };
  attrs: Attrs;
  createdAt: number;
  archived: boolean;
};
export type RegisterRec = {
  id: string;
  businessId: string;
  locationId: string;
  name: string;
  code: string;
  attrs: Attrs;
  createdAt: number;
  archived: boolean;
};
/** A Linked account: the provider and the account id there (`subject`). */
export type SocialLinkRec = { provider: string; subject: string; linkedAt: number };
export type StaffRec = {
  id: string;
  businessId: string;
  role: "owner" | "cashier";
  locationIds?: string[];
  displayName: string;
  email?: string;
  /** Language of the emails to this staff member; the earliest Owner's is the business's (docs/protocol.md «Языки»). */
  locale: S["Locale"];
  /** An Owner's own setting: `false` turns the emails about low ratings off. */
  lowRatingEmails?: boolean;
  /** An Owner's own setting: `false` turns the Weekly email off. */
  weeklyEmails?: boolean;
  /** Turns the Weekly email off without signing in; made with the first one and kept. Never logged. */
  weeklyEmailToken?: string;
  attrs: Attrs;
  createdAt: number;
  passkeys: PasskeyRec[];
  /** Linked accounts, at most one per provider. */
  social?: SocialLinkRec[];
};
export type ProgramRec = {
  id: string;
  businessId: string;
  mechanic: string;
  assetPack?: string;
  counters: Record<string, S["CounterConfig"]>;
  rewards: S["Reward"][];
  reminders?: S["Reminders"];
  referral?: S["ReferralConfig"];
  tiers?: S["TiersConfig"];
  happyHours?: S["HappyHoursConfig"];
  birthday?: S["BirthdayConfig"];
  active: boolean;
  locationIds?: string[];
  attrs: Attrs;
  createdAt: number;
};
export type GuestRec = { id: string; email?: string; passkeys: PasskeyRec[]; social?: SocialLinkRec[]; createdAt: number };
export type PushSubscription = S["PushSubscriptionInput"]["subscription"];
export type DeviceRec = { id: string; token: string; guestId: string; push?: PushSubscription; createdAt: number };
export type CustomerRec = {
  id: string;
  businessId: string;
  guestId: string;
  marker: string;
  attrs: Attrs;
  consent?: { textVersion: string; at: number };
  /** `{ [programId]: { [counter]: balance } }`; only counters with operations. */
  balances: Record<string, Record<string, number>>;
  /** `{ [programId]: { [counter]: time of the last balance change } }` (Reminder occasions). */
  balanceChangedAt: Record<string, Record<string, number>>;
  createdAt: number;
  lastSeenAt: number;
  /** Code of the Customer's Referral link, once asked for; cleared with the Customer. */
  referralCode?: string;
  /** The guest's birthday (day and month) with its consent; deleted by the guest (ADR-0013). */
  birthday?: { month: number; day: number; consent: { textVersion: string; at: number } };
  /** Last change of the birthday; kept after the date is deleted (yearly change limit). */
  birthdaySetAt?: number;
  /**
   * The Partnership whose offer created this Customer (`joinPartner`), until its first staff accrual
   * counts a first purchase (ADR-0015). No link to the guest's Customer at the other business.
   */
  partnerId?: string;
  /** A pending Partner bonus: a copy of the offer's bonus at join time, given with the first staff accrual in its program. */
  partnerBonus?: S["PartnerOfferBonus"];
};
export type ScanRec = {
  id: string;
  businessId: string;
  registerId: string;
  customerId: string;
  deviceId: string;
  marker: string;
  scannedAt: number;
  createdAt: number;
};
export type OperationKind = "accrual" | "welcome" | "redemption" | "adjustment" | "import" | "expiry" | "referral" | "tier" | "happyHour" | "birthday" | "survey" | "partner" | "offer" | "bagCode";
export type OperationRec = {
  id: string;
  businessId: string;
  customerId: string;
  programId: string;
  counter: string;
  kind: OperationKind;
  amount: number;
  staffId?: string;
  registerId?: string;
  reason?: string;
  /** Kopecks of the receipt: an accrual from a receipt, the redemption of a Points discount. */
  receiptAmount?: number;
  createdAt: number;
};
/**
 * A friend (`friendId`, created by the Referral link of `referrerId`) waiting for their first staff
 * accrual; settled once. `referrerId` follows recovery merges and stays after the referrer is deleted.
 */
export type ReferralRec = {
  id: string;
  businessId: string;
  friendId: string;
  referrerId: string;
  status: "pending" | "rewarded" | "capped" | "void";
  createdAt: number;
  settledAt?: number;
};
/** Private Feedback of a guest to the Owner; follows recovery merges, deleted with the guest. */
export type FeedbackRec = {
  id: string;
  businessId: string;
  customerId: string;
  rating: number;
  /** In the order of `FeedbackReason`; empty without any. */
  reasons: S["FeedbackReason"][];
  text?: string;
  locationId?: string;
  /** Staff member of the latest accrual in the 24 hours before; never recalculated. */
  staffId?: string;
  readAt?: number;
  resolvedAt?: number;
  /** The Owner's note. */
  note?: string;
  /** A low rating waiting for the next email to the Owners. */
  alertPending?: boolean;
  createdAt: number;
};
/** A Survey of the Owner (docs/protocol.md «Опросы»). */
export type SurveyRec = {
  id: string;
  businessId: string;
  title: string;
  questions: S["SurveyQuestion"][];
  reward?: S["SurveyReward"];
  status: S["SurveyStatus"];
  showAfterAccrual: boolean;
  activatedAt?: number;
  closedAt?: number;
  createdAt: number;
};
/** Answers of one Customer to a Survey; follows recovery merges, deleted with the guest or the survey. Texts are never logged. */
export type SurveyResponseRec = {
  id: string;
  businessId: string;
  surveyId: string;
  customerId: string;
  answers: S["SurveyAnswer"][];
  /** A copy of the survey's reward at answer time. */
  reward?: S["SurveyReward"];
  rewardStatus?: "pending" | "given";
  createdAt: number;
};
/** What one business offers to the guests of its partner (texts are trimmed; never logged). */
export type PartnerOfferRec = { text: string; address?: string; bonus?: S["PartnerOfferBonus"] };
/** One side of a Partnership: its offer and the guests who came to it through the Partnership. */
export type PartnerSideRec = { businessId: string; offer?: PartnerOfferRec; joined: number; firstPurchases: number };
/** A Partnership of two businesses (ADR-0015): one record, two views; the inviting business is the first side. */
export type PartnershipRec = { id: string; sides: [PartnerSideRec, PartnerSideRec]; createdAt: number };
/** The open Partner invite of a business: only the hash of its token is kept. Deleted when used or replaced. */
export type PartnerInviteRec = { businessId: string; tokenHash: string; expiresAt: number };
/** A Card import; only the hash of its Claim link token is kept. */
export type CardImportRec = {
  id: string;
  businessId: string;
  programId: string;
  counter: string;
  amount: number;
  label?: string;
  tokenHash: string;
  expiresAt: number;
  /** The Owner who created it (`staffId` of the import Operation). */
  createdBy: string;
  createdAt: number;
  claimedAt?: number;
  /** The Customer that got the Stamps; follows recovery merges, cleared by `DELETE /guest`. */
  customerId?: string;
};
/** Bag codes issued at once; `used` is counted from the codes. */
export type CodeBatchRec = {
  id: string;
  businessId: string;
  programId: string;
  counter: string;
  issued: number;
  expiresAt: number;
  createdAt: number;
  cancelledAt?: number;
};
/** A Bag code; only the hash of the printed code is kept. */
export type BagCodeRec = {
  batchId: string;
  codeHash: string;
  usedAt?: number;
  /** The Customer that got the unit; follows recovery merges, cleared by `DELETE /guest`. */
  customerId?: string;
};
/** What the Owner offers as a Prepaid pack (docs/protocol.md «Абонементы»). */
export type PackTypeRec = { id: string; businessId: string; title: string; units: number; price: number; active: boolean; createdAt: number };
/** A sold Prepaid pack: a copy of the terms; `left` is the sum of `units` of its entries. Prices in kopecks. */
export type PackRec = {
  id: string;
  businessId: string;
  packTypeId: string;
  /** Follows recovery merges; stays when the guest deletes their data. */
  customerId: string;
  title: string;
  units: number;
  left: number;
  price: number;
  status: S["PackStatus"];
  refundAmount?: number;
  /** Who sold it and where. */
  staffId: string;
  registerId: string;
  createdAt: number;
  closedAt?: number;
};
/** An immutable Pack entry. */
export type PackEntryRec = {
  id: string;
  businessId: string;
  packId: string;
  kind: S["PackEntryKind"];
  units: number;
  amount: number;
  staffId?: string;
  registerId?: string;
  undoes?: string;
  createdAt: number;
};
/** A Plan payment; the simulated provider settles it (`/_dev/checkout/{id}`, `/_test/plan-payments/{id}/settle`). */
export type PlanPaymentRec = {
  id: string;
  businessId: string;
  offerId: string;
  days: number;
  price: S["Price"];
  status: S["PlanPaymentStatus"];
  /** The Owner who started it. */
  staffId: string;
  createdAt: number;
  settledAt?: number;
  paidFrom?: number;
  paidUntil?: number;
};
export type RedemptionStatus = S["RedemptionStatus"];
export type RedemptionRec = {
  id: string;
  businessId: string;
  customerId: string;
  programId: string;
  kind: S["RedemptionKind"];
  /** Only for kind `reward`. */
  rewardId?: string;
  counter: string;
  cost: number;
  /** Only for kind `discount`: kopecks of the receipt. */
  receiptAmount?: number;
  status: RedemptionStatus;
  staffId?: string;
  registerId?: string;
  operationId?: string;
  requestedAt: number;
  expiresAt: number;
  confirmedAt?: number;
  /** Current one-time token; replaced by resend, cleared when settled. */
  confirmToken?: string;
};
export type SegmentRec = { id: string; businessId: string; name: string; query: S["Query"]; attrs: Attrs; createdAt: number };
export type BroadcastRec = {
  id: string;
  businessId: string;
  title: string;
  body: string;
  imageUrl?: string;
  url?: string;
  segmentId: string;
  /** A Survey invitation (ADR-0014). */
  surveyId?: string;
  /** A Personal offer for every recipient (ADR-0020). */
  offer?: S["BroadcastOffer"];
  scheduledAt?: string;
  status: S["BroadcastStatus"];
  /** Set by `broadcast.send`. */
  queuedAt?: number;
  recipients?: number;
  delivered?: number;
  attrs: Attrs;
  createdAt: number;
};
export type RecipientState = "pending" | "dispatched" | "skipped" | "cancelled";
/** One Customer selected by `broadcast.send`; counted against broadcast quotas unless cancelled. */
export type BroadcastRecipientRec = {
  businessId: string;
  broadcastId: string;
  customerId: string;
  queuedAt: number;
  dueAt: number;
  state: RecipientState;
};
/** A Reminder found for an occasion; counted against the weekly limit unless skipped. */
export type ReminderRec = {
  id: string;
  businessId: string;
  customerId: string;
  programId: string;
  /** Empty for `winBack`. */
  counter: string;
  kind: `reminder.${keyof S["Reminders"]}` | "reminder.birthday";
  occasionAt: number;
  queuedAt: number;
  dueAt: number;
  state: "pending" | "dispatched" | "skipped";
};
/** A Personal offer: a copy of its terms and exactly one source (ADR-0020). */
export type OfferRec = {
  id: string;
  businessId: string;
  customerId: string;
  broadcastId?: string;
  reminderId?: string;
  programId: string;
  counter: string;
  amount: number;
  createdAt: number;
  expiresAt: number;
  /** Set when an accrual used it. */
  givenAt?: number;
};
export type CustomRec = { id: string; businessId: string; kind: string; attrs: Attrs; createdAt: number; updatedAt: number };
export type EntitySchemaRec = { businessId: string; kind: string; scopes: Partial<Record<Scope, Record<string, unknown>>>; updatedAt: number };
export type SessionRec = { token: string; staffId: string; createdAt: number };
export type TokenKind = "sign-in" | "sign-up" | "invite" | "invite-email" | "guest-recovery" | "install" | "guest-code" | "wallet-apple";
export type TokenRec = { token: string; kind: TokenKind; expiresAt: number; used: boolean; data: Record<string, string | undefined> };
export type ChallengePurpose = "staff-register" | "staff-login" | "guest-register" | "guest-login";
export type ChallengeRec = { id: string; challenge: string; purpose: ChallengePurpose; subjectId?: string; rpID: string; expiresAt: number };
/** A one-time Social sign-in state (10 minutes), bound to the browser by the `ncf_social` cookie. */
export type SocialStateRec = {
  state: string;
  /** Value of the `ncf_social` cookie set by `start`. */
  binding: string;
  app: "guest" | "staff";
  provider: string;
  intent?: "signIn" | "signUp" | "link";
  /** Staff member who started `link`. */
  staffId?: string;
  /** Device token that started a guest flow, if any. */
  deviceToken?: string;
  businessName?: string;
  email?: string;
  locale?: S["Locale"];
  returnTo?: string;
  expiresAt: number;
  used: boolean;
};
/** What the simulated provider reported for an authorization code. */
export type SocialCodeRec = { code: string; state: string; provider: string; subject: string; email?: string; emailVerified: boolean };
/** Emails with a one-time link. */
export type LinkEmailKind = "sign-in" | "sign-up" | "invite" | "guest-recovery";
export type EmailKind = LinkEmailKind | "low-rating" | "weekly";
/** An email the server would send (`token` unless `low-rating`); `subject` and `text` are in `locale` (the dev panel shows them, `/_test/emails` does not). */
export type EmailRec = { to: string; kind: EmailKind; token?: string; sentAt: number; locale: S["Locale"]; subject: string; text: string; weekly?: S["TestWeeklyEmail"] };
export type NotificationRec = {
  id: string;
  businessId: string;
  customerId?: string;
  /** Set for a Broadcast notification (`notifications` report dataset). */
  broadcastId?: string;
  payload: S["NotificationPayload"];
  sentAt: number;
};

/**
 * A Wallet pass of a Customer and Program (ADR-0016). `fingerprint` is the content last rendered:
 * the scanner bumps `updatedAt` and records updates when it changes.
 */
export type WalletPassRec = {
  /** `wps_…`: the Apple serial number and the Google object id suffix. */
  id: string;
  provider: S["WalletProviderId"];
  businessId: string;
  customerId: string;
  programId: string;
  code: string;
  /** Apple `authenticationToken`. */
  authToken: string;
  locale: S["Locale"];
  state: "active" | "voided";
  voidedAt?: number;
  /** Google: the guest pressed «Сохранить» on the simulated save page. */
  saved?: boolean;
  fingerprint: string;
  classFingerprint: string;
  rewardReady: boolean;
  createdAt: number;
  updatedAt: number;
};
/** An Apple device subscribed to a pass. */
export type AppleRegistrationRec = { device: string; passId: string; pushToken: string; createdAt: number };
/** A pass update the server would have sent (`/_test/wallet-updates`). */
export type WalletUpdateRec = {
  provider: S["WalletProviderId"];
  kind: "apns" | "object" | "class";
  passId: string;
  customerId: string;
  programId: string;
  balance?: Record<string, number>;
  state: "active" | "voided";
  notify?: boolean;
  at: number;
};

export class Store {
  businesses = new Map<string, BusinessRec>();
  locations = new Map<string, LocationRec>();
  registers = new Map<string, RegisterRec>();
  staff = new Map<string, StaffRec>();
  sessions = new Map<string, SessionRec>();
  programs = new Map<string, ProgramRec>();
  guests = new Map<string, GuestRec>();
  /** By device token (the `ncf_device` cookie value). */
  devices = new Map<string, DeviceRec>();
  customers = new Map<string, CustomerRec>();
  scans = new Map<string, ScanRec>();
  operations = new Map<string, OperationRec>();
  redemptions = new Map<string, RedemptionRec>();
  packTypes = new Map<string, PackTypeRec>();
  packs = new Map<string, PackRec>();
  /** In the order they were written. */
  packEntries = new Map<string, PackEntryRec>();
  segments = new Map<string, SegmentRec>();
  broadcasts = new Map<string, BroadcastRec>();
  /** By `${broadcastId}:${customerId}`. */
  broadcastRecipients = new Map<string, BroadcastRecipientRec>();
  /** By `${customerId}:${programId}:${counter}:${kind}:${occasionAt}` (one Reminder per occasion). */
  reminders = new Map<string, ReminderRec>();
  offers = new Map<string, OfferRec>();
  custom = new Map<string, CustomRec>();
  images = new Map<string, ImageRec>();
  cardImports = new Map<string, CardImportRec>();
  codeBatches = new Map<string, CodeBatchRec>();
  /** By code batch id. */
  bagCodes = new Map<string, BagCodeRec[]>();
  referrals = new Map<string, ReferralRec>();
  feedback = new Map<string, FeedbackRec>();
  /** Weeks already handled, by `${businessId}:${date of its Monday}`, with the Advice of the email. */
  weeklyEmails = new Map<string, { advice?: S["TestWeeklyAdvice"]["kind"] }>();
  surveys = new Map<string, SurveyRec>();
  surveyResponses = new Map<string, SurveyResponseRec>();
  partnerships = new Map<string, PartnershipRec>();
  /** By business id: at most one open invite per business. */
  partnerInvites = new Map<string, PartnerInviteRec>();
  planPayments = new Map<string, PlanPaymentRec>();
  /** By `${businessId}:${kind}`. */
  entitySchemas = new Map<string, EntitySchemaRec>();
  tokens = new Map<string, TokenRec>();
  challenges = new Map<string, ChallengeRec>();
  /** By state. */
  socialStates = new Map<string, SocialStateRec>();
  /** By code of the simulated provider. */
  socialCodes = new Map<string, SocialCodeRec>();
  walletPasses = new Map<string, WalletPassRec>();
  /** By `${device}:${passId}`. */
  appleRegistrations = new Map<string, AppleRegistrationRec>();
  walletUpdates: WalletUpdateRec[] = [];
  emails: EmailRec[] = [];
  notifications: NotificationRec[] = [];

  reset(): void {
    for (const value of Object.values(this)) {
      if (value instanceof Map) value.clear();
    }
    this.emails = [];
    this.notifications = [];
    this.walletUpdates = [];
    log.info("store reset");
  }

  customerOf(guestId: string, businessId: string): CustomerRec | undefined {
    for (const c of this.customers.values()) if (c.guestId === guestId && c.businessId === businessId) return c;
    return undefined;
  }

  customersOfGuest(guestId: string): CustomerRec[] {
    return [...this.customers.values()].filter((c) => c.guestId === guestId);
  }

  devicesOfGuest(guestId: string): DeviceRec[] {
    return [...this.devices.values()].filter((d) => d.guestId === guestId);
  }

  activeLocations(businessId: string): LocationRec[] {
    return [...this.locations.values()].filter((l) => l.businessId === businessId && !l.archived);
  }

  activeRegisters(businessId: string): RegisterRec[] {
    return [...this.registers.values()].filter((r) => r.businessId === businessId && !r.archived);
  }

  activePrograms(businessId: string): ProgramRec[] {
    return [...this.programs.values()].filter((p) => p.businessId === businessId && p.active);
  }
}

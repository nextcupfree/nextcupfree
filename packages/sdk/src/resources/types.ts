import type { components, operations } from "../generated/schema.ts";
import type { ServerEvent } from "../transport/sse.ts";

/** Shapes of the protocol, generated from openapi.yaml. */
export type Schemas = components["schemas"];

type OperationId = keyof operations;
type JsonOf<T> = T extends { content: { "application/json": infer B } } ? B : never;
type ResponsesOf<K extends OperationId> = operations[K]["responses"];

/** JSON request body of an operation. */
export type Body<K extends OperationId> = operations[K] extends { requestBody?: infer R } ? JsonOf<NonNullable<R>> : never;
/** JSON body of the 200/201 response of an operation. */
export type Ok<K extends OperationId> = JsonOf<ResponsesOf<K>[Extract<keyof ResponsesOf<K>, 200 | 201>]>;
/** Query parameters of an operation. */
export type QueryOf<K extends OperationId> = NonNullable<operations[K]["parameters"]["query"]>;

export type Meta = Schemas["Meta"];
export type GuestScanInput = Schemas["GuestScanInput"];
export type GuestScanResult = Schemas["GuestScanResult"];
export type ScanFeed = Schemas["ScanFeed"];
export type FeedScan = Schemas["FeedScan"];
export type AccrualCreateInput = Schemas["AccrualCreateInput"];
export type AccrualResult = Schemas["AccrualResult"];
export type TestBusinessInput = Schemas["TestBusinessInput"];
export type TestBusiness = Schemas["TestBusiness"];
export type TestStaffSessionInput = Schemas["TestStaffSessionInput"];
export type TestStaffSession = Schemas["TestStaffSession"];
export type TestClock = Schemas["TestClock"];
export type ProgramConfig = Schemas["ProgramConfig"];
export type Reminders = Schemas["Reminders"];
export type CounterConfig = Schemas["CounterConfig"];
export type CounterEarn = Schemas["CounterEarn"];
export type CounterSpend = Schemas["CounterSpend"];
export type BalanceExpiries = Schemas["BalanceExpiries"];
export type ReferralConfig = Schemas["ReferralConfig"];
export type TiersConfig = Schemas["TiersConfig"];
export type HappyHoursConfig = Schemas["HappyHoursConfig"];
export type HappyHoursWindow = Schemas["HappyHoursWindow"];
export type BirthdayConfig = Schemas["BirthdayConfig"];
export type CustomerBirthdayBonus = Schemas["CustomerBirthdayBonus"];
export type GuestBirthday = Schemas["GuestBirthday"];
export type TierLevel = Schemas["TierLevel"];
export type CustomerTiers = Schemas["CustomerTiers"];
export type CustomerTier = Schemas["CustomerTier"];
export type Feedback = Schemas["Feedback"];
export type FeedbackReason = Schemas["FeedbackReason"];
export type Survey = Schemas["Survey"];
export type SurveyStatus = Schemas["SurveyStatus"];
export type SurveyQuestion = Schemas["SurveyQuestion"];
export type SurveyQuestionKind = Schemas["SurveyQuestionKind"];
export type SurveyQuestionInput = Schemas["SurveyQuestionInput"];
export type SurveyInput = Schemas["SurveyInput"];
export type SurveyPatch = Schemas["SurveyPatch"];
export type SurveyReward = Schemas["SurveyReward"];
export type SurveyAnswer = Schemas["SurveyAnswer"];
export type SurveyResponse = Schemas["SurveyResponse"];
export type SurveyResponseInput = Schemas["SurveyResponseInput"];
export type SurveyResults = Schemas["SurveyResults"];
export type SurveyQuestionResult = Schemas["SurveyQuestionResult"];
export type GuestSurvey = Schemas["GuestSurvey"];
export type Partner = Schemas["Partner"];
export type PartnerOffer = Schemas["PartnerOffer"];
export type PartnerOfferBonus = Schemas["PartnerOfferBonus"];
export type PublicPartnerOffer = Schemas["PublicPartnerOffer"];
export type PartnerPatch = Schemas["PartnerPatch"];
export type PartnerInvite = Schemas["PartnerInvite"];
export type PartnerInvitePreview = Schemas["PartnerInvitePreview"];
export type GuestPartnerOffer = Schemas["GuestPartnerOffer"];
export type PartnerJoinInput = Schemas["PartnerJoinInput"];
export type PartnerJoined = Schemas["PartnerJoined"];
export type ReferralLink = Schemas["ReferralLink"];
export type GuestCard = Schemas["GuestCard"];
export type Customer = Schemas["Customer"];
export type Operation = Schemas["Operation"];
export type Entity = Schemas["Entity"];
export type EntityKind = Schemas["EntityKind"];
export type Redemption = Schemas["Redemption"];
export type RedemptionKind = Schemas["RedemptionKind"];
/** A Redemption of a Reward: it has a `rewardId`. */
export type RewardRedemption = Redemption & { kind: "reward"; rewardId: string };
/** A Points discount on a receipt: `cost` points (= rubles) off `receiptAmount` kopecks. */
export type DiscountRedemption = Omit<Redemption, "rewardId"> & { kind: "discount"; receiptAmount: number };
/** `redemption.request` of a Reward. */
export type RewardRedemptionInput = { customerId: string; programId: string; rewardId: string; registerId?: string };
/** `redemption.request` of a Points discount: `amount` points off a receipt of `receiptAmount` kopecks. */
export type DiscountRedemptionInput = { customerId: string; programId: string; counter: string; amount: number; receiptAmount: number; registerId?: string };
export type RedemptionRequestInput = RewardRedemptionInput | DiscountRedemptionInput;
export type Segment = Schemas["Segment"];
export type Broadcast = Schemas["Broadcast"];
export type BroadcastStatus = Schemas["BroadcastStatus"];
export type BroadcastOffer = Schemas["BroadcastOffer"];
export type WinBackOffer = Schemas["WinBackOffer"];
export type PersonalOffer = Schemas["PersonalOffer"];
export type Plan = Schemas["Plan"];
export type Trial = Schemas["Trial"];
export type PaidPeriod = Schemas["PaidPeriod"];
export type Price = Schemas["Price"];
export type PlanOffer = Schemas["PlanOffer"];
export type PlanPayment = Schemas["PlanPayment"];
export type PlanPaymentStatus = Schemas["PlanPaymentStatus"];
export type Image = Schemas["Image"];
export type CardImport = Schemas["CardImport"];
export type CardImportStatus = Schemas["CardImportStatus"];
export type CardImportLink = Schemas["CardImportLink"];
export type CardImportRow = Schemas["CardImportRow"];
export type CardImportInput = Schemas["CardImportInput"];
export type CardImportClaim = Schemas["CardImportClaim"];
export type CodeBatch = Schemas["CodeBatch"];
export type CodeBatchStatus = Schemas["CodeBatchStatus"];
export type CodeBatchLinks = Schemas["CodeBatchLinks"];
export type CodeBatchInput = Schemas["CodeBatchInput"];
export type BagCodeUse = Schemas["BagCodeUse"];
export type PackType = Schemas["PackType"];
export type PackTypeInput = Schemas["PackTypeInput"];
export type PackTypePatch = Schemas["PackTypePatch"];
export type PrepaidPack = Schemas["PrepaidPack"];
export type PackStatus = Schemas["PackStatus"];
export type PackEntry = Schemas["PackEntry"];
export type PackEntryKind = Schemas["PackEntryKind"];
export type PackResult = Schemas["PackResult"];
export type CustomerPack = Schemas["CustomerPack"];
export type PackUndoable = Schemas["PackUndoable"];
export type GuestPackEntry = Schemas["GuestPackEntry"];
export type PublicBusiness = Schemas["PublicBusiness"];
export type Query = Schemas["Query"];
export type SocialProviderId = Schemas["SocialProviderId"];
export type SocialStart = Schemas["SocialStart"];
export type SocialStaffStartInput = Schemas["SocialStaffStartInput"];
export type GuestSocialStartInput = Schemas["GuestSocialStartInput"];
export type SocialCompleteInput = Schemas["SocialCompleteInput"];
export type SocialIdentity = Schemas["SocialIdentity"];
export type SocialStaffResult = Schemas["SocialStaffResult"];
export type GuestSocialResult = Schemas["GuestSocialResult"];
export type GuestRecovery = Schemas["GuestRecovery"];
export type QueryResult = Schemas["QueryResult"];

export type ScanCreatedEvent = Schemas["ScanCreatedEvent"];
export type AccrualCreatedEvent = Schemas["AccrualCreatedEvent"];
export type CustomerPushReadyEvent = Schemas["CustomerPushReadyEvent"];
export type RedemptionEvent = Schemas["RedemptionEvent"];
export type PackChangedEvent = Schemas["PackChangedEvent"];

type Typed<T extends string, D> = ServerEvent<D> & { type: T };

/** Events of a register stream (`x-events` of `GET /registers/{registerId}/events`). */
export type RegisterEvent =
  | Typed<"scan.created", ScanCreatedEvent>
  | Typed<"accrual.created", AccrualCreatedEvent>
  | Typed<"customer.pushReady", CustomerPushReadyEvent>
  | Typed<"redemption.requested", RedemptionEvent>
  | Typed<"redemption.confirmed", RedemptionEvent>
  | Typed<"redemption.expired", RedemptionEvent>
  | Typed<"pack.changed", PackChangedEvent>;

/** Events of the guest stream (`GET /guest/events`): the register set without scans. */
export type GuestEvent = Exclude<RegisterEvent, { type: "scan.created" }>;
export type WalletProviderId = Schemas["WalletProviderId"];
export type WalletPassInput = Schemas["WalletPassInput"];
export type WalletPassLink = Schemas["WalletPassLink"];
export type Coordinates = Schemas["Coordinates"];
export type ApplePassSerials = Schemas["ApplePassSerials"];
export type TestWalletUpdates = Schemas["TestWalletUpdates"];
export type TestWalletUpdate = TestWalletUpdates["items"][number];
export type Location = Schemas["Location"];

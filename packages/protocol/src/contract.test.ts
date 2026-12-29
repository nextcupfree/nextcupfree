import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Ajv } from "ajv";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { PROTOCOL_VERSION } from "./index.ts";

const root = (p: string) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
const read = (p: string) => readFileSync(root(p), "utf8");

type Schema = Record<string, unknown>;
type Operation = {
  operationId?: string;
  requestBody?: { required?: boolean; content?: Record<string, { schema?: Schema }> };
  tags?: string[];
  parameters?: { $ref?: string; name?: string; in?: string }[];
  responses?: Record<string, { $ref?: string; headers?: Record<string, unknown>; content?: Record<string, { schema?: Schema }> }>;
  security?: unknown[];
  "x-events"?: Record<string, { $ref?: string }>;
  "x-test-only"?: boolean;
  "x-read-only"?: boolean;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: {
    schemas: Record<string, Schema>;
    responses: Record<string, { content?: Record<string, { schema?: Schema }> }>;
    parameters: Record<string, { $ref?: string; schema?: { enum?: string[]; pattern?: string } }>;
  };
};

const spec = parse(read("packages/protocol/openapi/openapi.yaml")) as Spec;
const protocolDoc = read("docs/protocol.md");

const methods = ["get", "post", "put", "patch", "delete"] as const;
const operations = Object.entries(spec.paths).flatMap(([path, item]) =>
  methods.filter((m) => item[m]).map((m) => ({ key: `${m.toUpperCase()} ${path}`, method: m, path, op: item[m] as Operation })),
);

/** Every endpoint of docs/protocol.md (plus gaps resolved in the v0.1 plan) → operationId. */
const expected: Record<string, string> = {
  "GET /meta": "getMeta",
  // Guest API
  "POST /guest/scan": "guestScan",
  "GET /guest/cards": "listGuestCards",
  "GET /guest/events": "streamGuestEvents",
  "POST /guest/push-subscriptions": "createPushSubscription",
  "DELETE /guest/consents/{businessId}": "deleteMarketingConsent",
  "POST /guest/install-links": "createInstallLink",
  "GET /manifest/{token}": "getInstallManifest",
  "POST /guest/claim-install": "claimInstall",
  "POST /guest/redemptions/{redemptionId}/confirm": "confirmRedemption",
  "GET /guest/code": "getGuestCode",
  "PATCH /guest/customers/{customerId}/attrs": "patchGuestCustomerAttrs",
  "POST /guest/customers/{customerId}/referral-link": "createReferralLink",
  "POST /guest/referrals/accept": "acceptReferral",
  "POST /guest/customers/{customerId}/feedback": "createFeedback",
  "GET /guest/customers/{customerId}/pack-entries": "listGuestPackEntries",
  "POST /guest/customers/{customerId}/survey-responses": "createSurveyResponse",
  "POST /guest/partner-offers/{partnerId}/join": "joinPartner",
  "POST /guest/customers/{customerId}/wallet-passes": "createWalletPass",
  "PUT /guest/customers/{customerId}/birthday": "setBirthday",
  "DELETE /guest/customers/{customerId}/birthday": "deleteBirthday",
  "GET /guest/recovery": "getGuestRecovery",
  "POST /guest/recovery/passkey/register/options": "guestPasskeyRegisterOptions",
  "POST /guest/recovery/passkey/register/verify": "guestPasskeyRegisterVerify",
  "POST /guest/recovery/passkey/login/options": "guestPasskeyLoginOptions",
  "POST /guest/recovery/passkey/login/verify": "guestPasskeyLoginVerify",
  "POST /guest/recovery/email": "guestRecoveryEmailRequest",
  "POST /guest/recovery/email/verify": "guestRecoveryEmailVerify",
  "DELETE /guest": "deleteGuest",
  "POST /weekly-email/unsubscribe": "unsubscribeWeeklyEmail",
  "POST /guest/card-imports/claim": "claimCardImport",
  "POST /guest/bag-codes/use": "useBagCode",
  "POST /guest/recovery/social/{provider}/start": "guestSocialStart",
  "POST /guest/recovery/social/complete": "guestSocialComplete",
  "DELETE /guest/recovery/social/{provider}": "guestSocialUnlink",
  // Staff sign-in
  "POST /auth/sign-up": "authSignUp",
  "POST /auth/email-link": "authEmailLink",
  "POST /auth/email-link/verify": "authEmailLinkVerify",
  "POST /auth/passkey/register/options": "authPasskeyRegisterOptions",
  "POST /auth/passkey/register/verify": "authPasskeyRegisterVerify",
  "POST /auth/passkey/login/options": "authPasskeyLoginOptions",
  "POST /auth/passkey/login/verify": "authPasskeyLoginVerify",
  "POST /auth/invite/accept": "authInviteAccept",
  "POST /auth/logout": "authLogout",
  "GET /auth/session": "getSession",
  "POST /auth/social/{provider}/start": "authSocialStart",
  "POST /auth/social/complete": "authSocialComplete",
  "GET /auth/social": "getStaffSocial",
  "DELETE /auth/social/{provider}": "authSocialUnlink",
  "GET /social/{provider}/return/{app}": "socialReturnGet",
  "POST /social/{provider}/return/{app}": "socialReturn",
  // Register
  "GET /registers/{registerId}/events": "streamRegisterEvents",
  "GET /registers/{registerId}/scans": "listRegisterScans",
  "POST /registers/{registerId}/lookup": "lookupCustomer",
  // Entities
  "GET /entities/{kind}": "listEntities",
  "POST /entities/{kind}": "createEntity",
  "GET /entities/{kind}/{id}": "getEntity",
  "PATCH /entities/{kind}/{id}": "updateEntity",
  "DELETE /entities/{kind}/{id}": "deleteEntity",
  "PATCH /entities/{kind}/{id}/attrs": "patchEntityAttrs",
  "GET /entity-schemas/{kind}": "getEntitySchema",
  "GET /surveys/{surveyId}/results": "getSurveyResults",
  "PUT /entity-schemas/{kind}": "putEntitySchema",
  "DELETE /entity-schemas/{kind}": "deleteEntitySchema",
  // Commands
  "POST /commands/accrual.create": "accrualCreate",
  "POST /commands/redemption.request": "redemptionRequest",
  "POST /commands/redemption.resend": "redemptionResend",
  "POST /commands/redemption.cancel": "redemptionCancel",
  "POST /commands/operation.adjust": "operationAdjust",
  "POST /commands/staff.invite": "staffInvite",
  "POST /commands/broadcast.send": "broadcastSend",
  "POST /commands/trial.start": "startTrial",
  "POST /commands/cardImport.create": "cardImportCreate",
  "POST /commands/cardImport.link": "cardImportLink",
  "POST /commands/codeBatch.create": "codeBatchCreate",
  "POST /commands/codeBatch.cancel": "codeBatchCancel",
  "POST /commands/pack.sell": "packSell",
  "POST /commands/pack.use": "packUse",
  "POST /commands/pack.undo": "packUndo",
  "POST /commands/pack.refund": "packRefund",
  "POST /commands/planPayment.create": "createPlanPayment",
  "POST /commands/partnerInvite.create": "createPartnerInvite",
  "POST /commands/partnerInvite.accept": "acceptPartnerInvite",
  "GET /partner-invites/{token}": "getPartnerInvite",
  // Wallet passes (Apple Wallet web service routes are defined by Apple)
  "GET /wallet/apple/download/{token}": "downloadApplePass",
  "POST /wallet/apple/v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}/{serialNumber}": "registerApplePassDevice",
  "DELETE /wallet/apple/v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}/{serialNumber}": "unregisterApplePassDevice",
  "GET /wallet/apple/v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}": "listApplePassSerials",
  "GET /wallet/apple/v1/passes/{passTypeIdentifier}/{serialNumber}": "getApplePass",
  "POST /wallet/apple/v1/log": "logApplePass",
  // Reports
  "POST /query": "runQuery",
  "POST /export": "runExport",
  // Images
  "POST /images": "uploadImage",
  "GET /images/{imageId}": "getImage",
  // Test-support extension
  "POST /_test/reset": "testReset",
  "POST /_test/businesses": "testCreateBusiness",
  "POST /_test/staff-sessions": "testCreateStaffSession",
  "POST /_test/clock": "testSetClock",
  "POST /_test/plan-payments/{id}/settle": "testSettlePlanPayment",
  "POST /_test/social/authorize": "testSocialAuthorize",
  "GET /_test/notifications": "testListNotifications",
  "GET /_test/emails": "testListEmails",
  "GET /_test/wallet-updates": "testListWalletUpdates",
};

/** Resolves a local `#/components/...` reference. */
function deref<T>(value: T & { $ref?: string }): T {
  if (!value.$ref) return value;
  const target = value.$ref.replace(/^#\//, "").split("/").reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], spec);
  if (target === undefined) throw new Error(`unresolved ${value.$ref}`);
  return deref(target as T & { $ref?: string });
}

/** JSON code blocks of docs/protocol.md that follow a heading or marker text. */
function jsonBlockAfter(marker: string): unknown {
  const at = protocolDoc.indexOf(marker);
  if (at < 0) throw new Error(`marker not found in docs/protocol.md: ${marker}`);
  const m = /```json\n([\s\S]*?)```/.exec(protocolDoc.slice(at));
  if (!m?.[1]) throw new Error(`no json block after ${marker}`);
  return JSON.parse(m[1]);
}

/** Ajv over the OpenAPI 3.0 components (draft-07 compatible; Ajv supports `nullable`, strict off tolerates `example`). */
function componentValidator(name: string) {
  const ajv = new Ajv({ strict: false, allErrors: true });
  addFormats.default(ajv);
  ajv.addSchema({ $id: "spec", components: spec.components }, "spec");
  return ajv.compile({ $ref: `spec#/components/schemas/${name}` });
}

function schemaValidator(file: string) {
  const ajv = new Ajv2020({ strict: true, allErrors: true });
  addFormats.default(ajv);
  return ajv.compile(JSON.parse(read(`packages/protocol/schemas/${file}`)) as Schema);
}

describe("openapi.yaml covers docs/protocol.md", () => {
  it.each(Object.entries(expected))("%s → %s", (key, operationId) => {
    const found = operations.find((o) => o.key === key);
    expect(found, `missing ${key}`).toBeDefined();
    expect(found?.op.operationId).toBe(operationId);
  });

  it("has no operations outside the list", () => {
    expect(operations.map((o) => o.key).filter((k) => !(k in expected))).toEqual([]);
  });
});

describe("operation conventions", () => {
  it.each(operations.map((o) => [o.key, o] as const))("%s", (_key, { method, path, op }) => {
    expect(op.operationId).toBeTruthy();
    expect(op.tags?.length).toBe(1);
    const responses = Object.entries(op.responses ?? {});
    // Every error response uses the common error envelope.
    for (const [status, raw] of responses) {
      if (!/^[45]/.test(status)) continue;
      const schema = deref(raw).content?.["application/json"]?.schema;
      expect(schema?.["$ref"], `${status} must use Error`).toBe("#/components/schemas/Error");
    }
    // Everything but metadata may be not implemented by a server yet.
    if (op.operationId !== "getMeta") expect(op.responses?.["501"], "501 NOT_IMPLEMENTED").toBeDefined();
    // Mutations accept Idempotency-Key (test-support and read-only POSTs excluded).
    if (method !== "get" && !path.startsWith("/_test/") && op["x-read-only"] !== true) {
      expect(op.parameters?.some((p) => p.$ref === "#/components/parameters/IdempotencyKey"), "Idempotency-Key").toBe(true);
    }
    if (path.startsWith("/_test/")) expect(op["x-test-only"]).toBe(true);
  });

  it("declares typed events for both streams", () => {
    const events = (key: string) => {
      const op = operations.find((o) => o.key === key)?.op;
      const map = op?.["x-events"] ?? {};
      for (const ref of Object.values(map)) expect(() => deref(ref)).not.toThrow();
      return Object.keys(map).sort();
    };
    expect(events("GET /registers/{registerId}/events")).toEqual(
      ["accrual.created", "customer.pushReady", "pack.changed", "redemption.confirmed", "redemption.expired", "redemption.requested", "scan.created"].sort(),
    );
    expect(events("GET /guest/events")).toEqual(
      ["accrual.created", "customer.pushReady", "pack.changed", "redemption.confirmed", "redemption.expired", "redemption.requested"].sort(),
    );
  });
});

describe("error codes", () => {
  it("contains every code of the core error table", () => {
    const section = protocolDoc.slice(protocolDoc.indexOf("### Коды ошибок ядра"), protocolDoc.indexOf("## Метаданные"));
    const codes = [...section.matchAll(/^\| (.+?) \|/gm)].flatMap((m) => [...(m[1] ?? "").matchAll(/`([A-Z_]+)`/g)].map((c) => c[1]));
    expect(codes.length).toBeGreaterThan(10);
    expect(spec.components.schemas["ErrorCode"]?.["enum"]).toEqual(expect.arrayContaining(codes));
  });
});

describe("representative documents", () => {
  it("validates the program example of docs/protocol.md against ProgramConfig", () => {
    const validate = componentValidator("ProgramConfig");
    const example = jsonBlockAfter("### Пример программы");
    expect(validate(example), JSON.stringify(validate.errors)).toBe(true);
    expect(example).toMatchObject({ counters: { stamps: { welcome: 1, carryOver: false } } });
  });

  it("knows referrals and tiers in a program and rejects bad levels", () => {
    const validate = componentValidator("ProgramConfig");
    const example = jsonBlockAfter("### Пример программы") as Record<string, unknown>;
    expect(example).toMatchObject({
      referral: { counter: "stamps", referrerBonus: 2, friendBonus: 1, maxPer30Days: 5 },
      tiers: { basis: "visits", periodDays: 90 },
    });
    const level = { id: "gold", threshold: 10, bonusPercent: 100 };
    expect(validate({ ...example, tiers: { basis: "visits", periodDays: 90, levels: [{ ...level, id: "Gold" }] } })).toBe(false);
    expect(validate({ ...example, tiers: { basis: "spend", periodDays: 90, levels: [level] } })).toBe(false);
    expect(validate({ ...example, tiers: { basis: "visits", periodDays: 29, levels: [level] } })).toBe(false);
    expect(validate({ ...example, tiers: { basis: "visits", periodDays: 90, levels: [] } })).toBe(false);
    expect(validate({ ...example, referral: { counter: "stamps", referrerBonus: 0, friendBonus: 1, maxPer30Days: 5 } })).toBe(false);
    const patch = componentValidator("ProgramPatch");
    expect(patch({ referral: null, tiers: null }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ referral: { counter: "stamps", referrerBonus: 1, friendBonus: 0, maxPer30Days: 1 } }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ referral: { counter: "stamps" } })).toBe(false);
  });

  it("knows the server bonuses, Customer tiers, pending referrals and the referral notification", () => {
    const kinds = (spec.components.schemas["Operation"]?.["properties"] as Record<string, Schema>)["kind"]?.["enum"];
    expect(kinds).toEqual(expect.arrayContaining(["referral", "tier"]));
    const result = componentValidator("AccrualResult");
    const op = { id: "op_2", customerId: "cus_1", programId: "prg_1", counter: "stamps", kind: "tier", amount: 1, staffId: "stf_1", createdAt: "2026-12-10T10:00:00Z" };
    expect(result({ operation: { ...op, kind: "accrual" }, balance: 2, bonuses: [op] }), JSON.stringify(result.errors)).toBe(true);
    const customer = componentValidator("Customer");
    const tiers = { prg_1: { level: null, value: 3, next: { level: "silver", threshold: 5 } } };
    expect(customer({ id: "cus_1", marker: "🦊 47", pushReady: false, balances: {}, tiers }), JSON.stringify(customer.errors)).toBe(true);
    const card = componentValidator("GuestCard");
    const business = { id: "biz_1", name: "Кофейня", branding: false };
    expect(card({ business, customer: { id: "cus_1", marker: "🦊 47", pushReady: false, balances: {} }, programs: [], marketingConsent: false, referral: { status: "pending" } }), JSON.stringify(card.errors)).toBe(true);
    const payload = deref(spec.components.schemas["NotificationPayload"] as Schema & { $ref?: string });
    expect((payload["properties"] as Record<string, Schema>)["kind"]?.["enum"]).toContain("referral.rewarded");
    const accept = componentValidator("ReferralAccept");
    expect(accept({ businessId: "biz_1", cards: [] }), JSON.stringify(accept.errors)).toBe(true);
  });

  it("keeps Feedback for the Owner: an entity kind, a read flag and a guest input", () => {
    const pattern = new RegExp(String(spec.components.schemas["EntityKind"]?.["pattern"]));
    expect(pattern.test("feedback")).toBe(true);
    const feedback = componentValidator("Feedback");
    const row = { id: "fbk_1", customerId: "cus_1", rating: 4, text: "Вкусно", createdAt: "2026-12-10T10:00:00Z" };
    expect(feedback(row), JSON.stringify(feedback.errors)).toBe(true);
    expect(feedback({ ...row, rating: 6 })).toBe(false);
    const patch = componentValidator("FeedbackPatch");
    expect(patch({ read: true }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ read: false })).toBe(false);
    const input = componentValidator("FeedbackInput");
    expect(input({ rating: 5 }), JSON.stringify(input.errors)).toBe(true);
    expect(input({ rating: 0 })).toBe(false);
    const created = operations.find((o) => o.key === "POST /guest/customers/{customerId}/feedback");
    expect(Object.keys(created?.op.responses ?? {})).toContain("201");
  });

  it("knows happy hours and the birthday bonus in a program and rejects bad windows", () => {
    const validate = componentValidator("ProgramConfig");
    const example = jsonBlockAfter("### Пример программы") as Record<string, unknown>;
    expect(example).toMatchObject({
      happyHours: { windows: [{ days: [1, 2, 3, 4, 5], from: "15:00", to: "17:00", bonusPercent: 100 }] },
      birthday: { windowDays: 7, counter: "stamps", amount: 2 },
    });
    const window = { days: [1], from: "10:00", to: "24:00", bonusPercent: 50 };
    expect(validate({ ...example, happyHours: { windows: [window] } }), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ ...example, happyHours: { windows: [{ ...window, days: [8] }] } })).toBe(false);
    expect(validate({ ...example, happyHours: { windows: [{ ...window, days: [] }] } })).toBe(false);
    expect(validate({ ...example, happyHours: { windows: [{ ...window, from: "24:00" }] } })).toBe(false);
    expect(validate({ ...example, happyHours: { windows: [{ ...window, to: "9:00" }] } })).toBe(false);
    expect(validate({ ...example, happyHours: { windows: [{ ...window, bonusPercent: 501 }] } })).toBe(false);
    expect(validate({ ...example, happyHours: { windows: Array.from({ length: 11 }, () => window) } })).toBe(false);
    expect(validate({ ...example, birthday: { windowDays: 15, percent: 50 } })).toBe(false);
    expect(validate({ ...example, birthday: { windowDays: 0, percent: 50, greeting: false } }), JSON.stringify(validate.errors)).toBe(true);
    const patch = componentValidator("ProgramPatch");
    expect(patch({ happyHours: null, birthday: null }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ happyHours: { windows: [window] }, birthday: { windowDays: 3, counter: "stamps", amount: 1 } }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ happyHours: { windows: [] } })).toBe(false);
  });

  it("knows the happy hour and birthday bonuses, the guest birthday and its greeting", () => {
    const kinds = (spec.components.schemas["Operation"]?.["properties"] as Record<string, Schema>)["kind"]?.["enum"];
    expect(kinds).toEqual(expect.arrayContaining(["happyHour", "birthday"]));
    const customer = componentValidator("Customer");
    const base = { id: "cus_1", marker: "🦊 47", pushReady: false, balances: {} };
    expect(customer({ ...base, birthdayBonus: { prg_1: "available" } }), JSON.stringify(customer.errors)).toBe(true);
    expect(customer({ ...base, birthdayBonus: { prg_1: "soon" } })).toBe(false);
    const card = componentValidator("GuestCard");
    const business = { id: "biz_1", name: "Кофейня", branding: false };
    const birthday = { month: 3, day: 16, setAt: "2026-12-10T10:00:00Z", changeableAt: "2027-12-10T10:00:00Z" };
    expect(card({ business, customer: base, programs: [], marketingConsent: false, birthday }), JSON.stringify(card.errors)).toBe(true);
    const input = componentValidator("BirthdayInput");
    expect(input({ month: 2, day: 29, consent: { textVersion: "2026-12-10" } }), JSON.stringify(input.errors)).toBe(true);
    expect(input({ month: 2, day: 29 })).toBe(false);
    expect(input({ month: 13, day: 1, consent: { textVersion: "v1" } })).toBe(false);
    expect(input({ month: 1, day: 1, year: 1990, consent: { textVersion: "v1" } })).toBe(false);
    const payload = deref(spec.components.schemas["NotificationPayload"] as Schema & { $ref?: string });
    expect((payload["properties"] as Record<string, Schema>)["kind"]?.["enum"]).toContain("reminder.birthday");
    const set = operations.find((o) => o.key === "PUT /guest/customers/{customerId}/birthday");
    expect(Object.keys(set?.op.responses ?? {})).toEqual(expect.arrayContaining(["200", "403", "404", "422"]));
    const del = operations.find((o) => o.key === "DELETE /guest/customers/{customerId}/birthday");
    expect(Object.keys(del?.op.responses ?? {})).toContain("204");
  });

  it("validates the survey example of docs/protocol.md and keeps Surveys for the Owner", () => {
    const pattern = new RegExp(String(spec.components.schemas["EntityKind"]?.["pattern"]));
    expect(pattern.test("survey")).toBe(true);
    expect(pattern.test("survey-response")).toBe(true);
    const input = componentValidator("SurveyInput");
    const example = jsonBlockAfter("### Пример опроса") as Record<string, unknown>;
    expect(input(example), JSON.stringify(input.errors)).toBe(true);
    const question = { id: "taste", kind: "rating", text: "Как вкус?" };
    expect(input({ title: "Опрос", questions: [] })).toBe(false);
    expect(input({ title: "Опрос", questions: Array.from({ length: 6 }, (_, i) => ({ ...question, id: `q${i}` })) })).toBe(false);
    expect(input({ title: "Опрос", questions: [{ ...question, id: "Taste" }] })).toBe(false);
    expect(input({ title: "Опрос", questions: [{ ...question, kind: "scale" }] })).toBe(false);
    expect(input({ title: "Опрос", questions: [question], reward: { programId: "prg_1", counter: "stamps", amount: 1001 } })).toBe(false);
    const patch = componentValidator("SurveyPatch");
    expect(patch({ status: "active" }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ reward: null, showAfterAccrual: false }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ status: "draft" })).toBe(false);
    const survey = componentValidator("Survey");
    const row = { id: "srv_1", title: "Опрос", questions: [{ ...question, required: true }], status: "active", showAfterAccrual: true, responses: 0, createdAt: "2026-12-10T10:00:00Z" };
    expect(survey(row), JSON.stringify(survey.errors)).toBe(true);
    const answer = componentValidator("SurveyResponseInput");
    expect(answer({ surveyId: "srv_1", answers: [{ questionId: "taste", rating: 5 }, { questionId: "drink", choice: 0 }, { questionId: "more", text: "Сырники" }] }), JSON.stringify(answer.errors)).toBe(true);
    expect(answer({ surveyId: "srv_1", answers: [{ questionId: "taste", rating: 6 }] })).toBe(false);
    const response = componentValidator("SurveyResponse");
    expect(response({ id: "srs_1", surveyId: "srv_1", customerId: "cus_1", answers: [{ questionId: "taste", rating: 4 }], rewardStatus: "pending", createdAt: "2026-12-10T10:00:00Z" }), JSON.stringify(response.errors)).toBe(true);
    const results = componentValidator("SurveyResults");
    expect(results({ surveyId: "srv_1", responses: 1, questions: [{ questionId: "taste", kind: "rating", answered: 1, average: 4, counts: [0, 0, 0, 1, 0] }] }), JSON.stringify(results.errors)).toBe(true);
    const card = componentValidator("GuestCard");
    const business = { id: "biz_1", name: "Кофейня", branding: false };
    const reward = { programId: "prg_1", counter: "stamps", amount: 1 };
    const guestSurvey = { id: "srv_1", title: "Опрос", questions: row.questions, showAfterAccrual: true, reward };
    expect(card({ business, customer: { id: "cus_1", marker: "🦊 47", pushReady: false, balances: {} }, programs: [], marketingConsent: false, survey: guestSurvey, surveyReward: reward }), JSON.stringify(card.errors)).toBe(true);
    const kinds = (spec.components.schemas["Operation"]?.["properties"] as Record<string, Schema>)["kind"]?.["enum"];
    expect(kinds).toEqual(expect.arrayContaining(["survey", "partner"]));
    const broadcast = componentValidator("BroadcastInput");
    expect(broadcast({ title: "Опрос", body: "Ответьте на 3 вопроса", segmentId: "seg_1", surveyId: "srv_1" }), JSON.stringify(broadcast.errors)).toBe(true);
    const payload = deref(spec.components.schemas["NotificationPayload"] as Schema & { $ref?: string });
    expect(Object.keys(payload["properties"] as Record<string, Schema>)).toContain("surveyId");
    const created = operations.find((o) => o.key === "POST /guest/customers/{customerId}/survey-responses");
    expect(Object.keys(created?.op.responses ?? {})).toEqual(expect.arrayContaining(["201", "400", "403", "404", "429"]));
  });

  it("validates the partner offer example of docs/protocol.md and keeps Partners for the Owner", () => {
    const pattern = new RegExp(String(spec.components.schemas["EntityKind"]?.["pattern"]));
    expect(pattern.test("partner")).toBe(true);
    const list = operations.find((o) => o.key === "GET /entities/{kind}")?.op as Operation & { description?: string };
    expect(list.description).toMatch(/`survey-response` and `partner` are Owner-only/);
    expect(String(spec.components.schemas["Partner"]?.["description"])).toMatch(/Owner only/);
    const create = operations.find((o) => o.key === "POST /entities/{kind}")?.op as Operation & { description?: string };
    expect(create.description).not.toMatch(/Creatable kinds:[^.]*`partner`/);
    const offer = componentValidator("PartnerOffer");
    const example = jsonBlockAfter("### Пример предложения партнёра") as Record<string, unknown>;
    expect(offer(example), JSON.stringify(offer.errors)).toBe(true);
    expect(offer({ text: "" })).toBe(false);
    expect(offer({ text: "x".repeat(141) })).toBe(false);
    expect(offer({ text: "Кофе", address: "x".repeat(121) })).toBe(false);
    expect(offer({ text: "Кофе", bonus: { programId: "prg_1", counter: "stamps", amount: 1001 } })).toBe(false);
    const patch = componentValidator("PartnerPatch");
    expect(patch({ myOffer: example }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ myOffer: null }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ myOffer: { text: "Кофе", bonus: null } }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({})).toBe(false);
    expect(patch({ myOffer: { text: "Кофе" }, theirOffer: { text: "Чай" } })).toBe(false);
    const business = { id: "biz_2", name: "Пекарня", branding: false };
    const partner = componentValidator("Partner");
    const row = { id: "prt_1", business, myOffer: example, theirOffer: { text: "Круассан в подарок", bonus: { amount: 2, counter: "stamps" } }, stats: { joined: 3, firstPurchases: 1 }, sent: 5, createdAt: "2026-12-10T10:00:00Z" };
    expect(partner(row), JSON.stringify(partner.errors)).toBe(true);
    expect(partner({ id: "prt_1", business, stats: { joined: 0, firstPurchases: 0 }, sent: 0, createdAt: "2026-12-10T10:00:00Z" }), JSON.stringify(partner.errors)).toBe(true);
    const theirOffer = deref((spec.components.schemas["PublicPartnerOffer"]?.["properties"] as Record<string, Schema>)["bonus"] as Schema);
    expect(Object.keys(theirOffer["properties"] as Record<string, Schema>)).not.toContain("programId");
    const invite = componentValidator("PartnerInvite");
    expect(invite({ url: "https://admin.nextcupfree.com/partners/accept?token=abcdefghijklmnop", token: "abcdefghijklmnop", expiresAt: "2026-12-17T10:00:00Z" }), JSON.stringify(invite.errors)).toBe(true);
    const preview = componentValidator("PartnerInvitePreview");
    expect(preview({ business, expiresAt: "2026-12-17T10:00:00Z" }), JSON.stringify(preview.errors)).toBe(true);
    const accept = componentValidator("PartnerInviteAcceptInput");
    expect(accept({ token: "abcdefghijklmnop" }), JSON.stringify(accept.errors)).toBe(true);
    expect(accept({ token: "short" })).toBe(false);
    const card = componentValidator("GuestCard");
    const guestOffer = { partnerId: "prt_1", business, text: "Круассан в подарок", address: "ул. Ленина, 5", bonus: { amount: 2, counter: "stamps" }, hasCard: false };
    expect(card({ business: { id: "biz_1", name: "Кофейня", branding: false }, customer: { id: "cus_1", marker: "🦊 47", pushReady: false, balances: {} }, programs: [], marketingConsent: false, partnerOffers: [guestOffer] }), JSON.stringify(card.errors)).toBe(true);
    const guestBonus = deref((spec.components.schemas["GuestPartnerOffer"]?.["properties"] as Record<string, Schema>)["bonus"] as Schema);
    expect(Object.keys(guestBonus["properties"] as Record<string, Schema>)).not.toContain("programId");
    const join = componentValidator("PartnerJoinInput");
    expect(join({ customerId: "cus_1" }), JSON.stringify(join.errors)).toBe(true);
    expect(join({})).toBe(false);
    const joined = componentValidator("PartnerJoined");
    expect(joined({ businessId: "biz_2", cards: [] }), JSON.stringify(joined.errors)).toBe(true);
    const joinOp = operations.find((o) => o.key === "POST /guest/partner-offers/{partnerId}/join")?.op;
    expect(Object.keys(joinOp?.responses ?? {})).toEqual(expect.arrayContaining(["200", "400", "404", "429"]));
    const acceptOp = operations.find((o) => o.key === "POST /commands/partnerInvite.accept")?.op;
    expect(Object.keys(acceptOp?.responses ?? {})).toEqual(expect.arrayContaining(["400", "403", "422"]));
    const kinds = (spec.components.schemas["Operation"]?.["properties"] as Record<string, Schema>)["kind"]?.["enum"];
    expect(kinds).toContain("partner");
    expect(String((spec.components.schemas["Plan"]?.["properties"] as Record<string, Schema>)["quotas"]?.["description"])).toContain("partners.max");
    expect(protocolDoc).toContain("/partners/accept?token=<token>");
  });

  it("keeps the survey average a double and spells out the partner clarifications", () => {
    const result = spec.components.schemas["SurveyQuestionResult"]?.["properties"] as Record<string, Schema>;
    expect(result["average"]).toMatchObject({ type: "number", format: "double" });
    const join = operations.find((o) => o.key === "POST /guest/partner-offers/{partnerId}/join")?.op as Operation & { description?: string };
    const text = String(join.description);
    expect(text.indexOf("RATE_LIMITED")).toBeGreaterThan(-1);
    expect(text.indexOf("RATE_LIMITED")).toBeLessThan(text.indexOf("NOT_FOUND"));
    expect(text).toMatch(/older one/);
    expect(String(spec.components.schemas["PublicPartnerOffer"]?.["description"])).toMatch(/no longer an active program/);
  });

  it("rejects unknown counter options", () => {
    const validate = componentValidator("ProgramConfig");
    const bad = { mechanic: "stamps", counters: { stamps: { welcom: 1 } }, rewards: [] };
    expect(validate(bad)).toBe(false);
  });

  it("validates the query example of docs/protocol.md against Query", () => {
    const validate = componentValidator("Query");
    const query = jsonBlockAfter("`POST /query`");
    expect(validate(query), JSON.stringify(validate.errors)).toBe(true);
  });

  it("validates the export example of docs/protocol.md against ExportInput", () => {
    const validate = componentValidator("ExportInput");
    const input = jsonBlockAfter("### Выгрузка");
    expect(validate(input), JSON.stringify(validate.errors)).toBe(true);
  });

  it("validates the image example of docs/protocol.md against Image", () => {
    const validate = componentValidator("Image");
    const image = jsonBlockAfter("### Картинки");
    expect(validate(image), JSON.stringify(validate.errors)).toBe(true);
  });

  it("requires the branding flag in the guest view of a business", () => {
    const validate = componentValidator("PublicBusiness");
    expect(validate({ id: "biz_1", name: "Кофейня" })).toBe(false);
    expect(validate({ id: "biz_1", name: "Кофейня", branding: true, logoImageId: "img_1" }), JSON.stringify(validate.errors)).toBe(true);
  });

  it("gives a program its attrs, so a guest can read the public scope", () => {
    const validate = componentValidator("Program");
    const program = { id: "prg_1", active: true, mechanic: "stamps", counters: { stamps: {} }, rewards: [] };
    expect(validate({ ...program, attrs: { public: { assetImages: { stampFilled: "img_1" } } } }), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ ...program, attrs: { public: "x" } })).toBe(false);
  });

  it("uploads images as raw PNG, JPEG or WebP bodies", () => {
    const upload = operations.find((o) => o.key === "POST /images")?.op;
    expect(Object.keys(upload?.requestBody?.content ?? {}).sort()).toEqual(["image/jpeg", "image/png", "image/webp"]);
    const get = operations.find((o) => o.key === "GET /images/{imageId}")?.op;
    expect(Object.keys(get?.responses?.["200"]?.content ?? {}).sort()).toEqual(["image/jpeg", "image/png", "image/webp"]);
  });

  it("lets the logo be cleared with null", () => {
    const validate = componentValidator("BusinessPatch");
    expect(validate({ logoImageId: null }), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ logoImageId: "img_1" }), JSON.stringify(validate.errors)).toBe(true);
  });

  it("takes an optional business for an Install link", () => {
    const op = operations.find((o) => o.key === "POST /guest/install-links")?.op;
    expect(op?.requestBody?.required ?? false).toBe(false);
    const validate = componentValidator("InstallLinkInput");
    expect(validate({ businessId: "biz_1" }), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ other: 1 })).toBe(false);
  });

  it("validates the card import example of docs/protocol.md against CardImportLink", () => {
    const validate = componentValidator("CardImportLink");
    const example = jsonBlockAfter("## Перенос карт");
    expect(validate(example), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ ...(example as object), status: "lost" })).toBe(false);
  });

  it("validates the card import command example against CardImportInput", () => {
    const validate = componentValidator("CardImportInput");
    const input = jsonBlockAfter("### Загрузка строк");
    expect(validate(input), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ programId: "prg_1", counter: "stamps", rows: [{ amount: 1, extra: 1 }] })).toBe(false);
  });

  it("gives a claim its business and the cards of the guest", () => {
    const validate = componentValidator("CardImportClaim");
    expect(validate({ businessId: "biz_1", cards: [] }), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ cards: [] })).toBe(false);
  });

  it("knows the operation kind import and the entity kind card-import", () => {
    const kinds = (spec.components.schemas["Operation"]?.["properties"] as Record<string, Schema>)["kind"]?.["enum"];
    expect(kinds).toContain("import");
    const pattern = new RegExp(String(spec.components.schemas["EntityKind"]?.["pattern"]));
    expect(pattern.test("card-import")).toBe(true);
  });

  it("validates the plan offers example against PlanOffer and knows the entity kind plan-payment", () => {
    const validate = componentValidator("PlanOffer");
    const { planOffers } = jsonBlockAfter("**Предложения тарифа**") as { planOffers: unknown[] };
    expect(planOffers.length).toBeGreaterThan(0);
    for (const offer of planOffers) expect(validate(offer), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ id: "month", days: 0, price: { amount: 1, currency: "RUB" } })).toBe(false);
    const pattern = new RegExp(String(spec.components.schemas["EntityKind"]?.["pattern"]));
    expect(pattern.test("plan-payment")).toBe(true);
  });

  it("requires the Paid period on a Business and only offers terms on a Plan payment", () => {
    const business = componentValidator("Business");
    const base = { id: "biz_1", name: "Кофейня", plan: { features: [], quotas: {} }, trial: { status: "available" }, createdAt: "2026-12-09T10:00:00Z" };
    expect(business(base)).toBe(false);
    expect(business({ ...base, paidPeriod: { status: "active", endsAt: "2027-01-08T10:00:00Z" } }), JSON.stringify(business.errors)).toBe(true);
    const payment = componentValidator("PlanPayment");
    const pending = { id: "pay_1", offerId: "month", days: 30, price: { amount: 99000, currency: "RUB" }, status: "pending", confirmationUrl: "https://pay.example/1", staffId: "stf_1", createdAt: "2026-12-09T10:00:00Z" };
    expect(payment(pending), JSON.stringify(payment.errors)).toBe(true);
    expect(payment({ ...pending, status: "refunded" })).toBe(false);
  });

  it("validates the points program example of docs/protocol.md against ProgramConfig", () => {
    const validate = componentValidator("ProgramConfig");
    const example = jsonBlockAfter("### Пример программы с баллами");
    expect(validate(example), JSON.stringify(validate.errors)).toBe(true);
    expect(example).toMatchObject({
      counters: { points: { carryOver: true, earn: { basisPoints: 500 }, spend: { maxPercent: 30 }, expireAfterDays: 180 } },
      reminders: { expiring: { beforeDays: 7 } },
    });
    const bad = (counter: object) => ({ mechanic: "points", counters: { points: { carryOver: true, ...counter } }, rewards: [] });
    expect(validate(bad({ earn: { basisPoints: 0 } }))).toBe(false);
    expect(validate(bad({ earn: { basisPoints: 10001 } }))).toBe(false);
    expect(validate(bad({ spend: { maxPercent: 101 } }))).toBe(false);
    expect(validate(bad({ expireAfterDays: 6 }))).toBe(false);
    expect(validate(bad({ expireAfterDays: 731 }))).toBe(false);
    expect(validate({ ...bad({}), reminders: { expiring: { beforeDays: 31 } } })).toBe(false);
  });

  it("accrues by units or by receipt amount and records the receipt", () => {
    const input = componentValidator("AccrualCreateInput");
    const base = { customerId: "cus_1", programId: "prg_1", counter: "points" };
    expect(input({ ...base, amount: 3 }), JSON.stringify(input.errors)).toBe(true);
    expect(input({ ...base, receiptAmount: 50000 }), JSON.stringify(input.errors)).toBe(true);
    expect(input({ ...base, receiptAmount: 100000001 })).toBe(false);
    const operation = componentValidator("Operation");
    const op = { id: "op_1", customerId: "cus_1", programId: "prg_1", counter: "points", kind: "accrual", amount: 25, receiptAmount: 50000, createdAt: "2026-12-10T10:00:00Z" };
    expect(operation(op), JSON.stringify(operation.errors)).toBe(true);
    expect(operation({ ...op, kind: "expiry", amount: -25 }), JSON.stringify(operation.errors)).toBe(true);
  });

  it("requests a Reward or a Points discount and tells them apart by kind", () => {
    const input = componentValidator("RedemptionRequestInput");
    expect(input({ customerId: "cus_1", programId: "prg_1", rewardId: "free-coffee" }), JSON.stringify(input.errors)).toBe(true);
    expect(input({ customerId: "cus_1", programId: "prg_1", counter: "points", amount: 240, receiptAmount: 80000 }), JSON.stringify(input.errors)).toBe(true);
    expect(input({ customerId: "cus_1", programId: "prg_1", other: 1 })).toBe(false);
    const redemption = componentValidator("Redemption");
    const discount = { id: "red_1", customerId: "cus_1", programId: "prg_1", kind: "discount", counter: "points", cost: 240, receiptAmount: 80000, status: "pending", requestedAt: "2026-12-10T10:00:00Z", expiresAt: "2026-12-10T10:05:00Z" };
    expect(redemption(discount), JSON.stringify(redemption.errors)).toBe(true);
    const { kind: _kind, ...withoutKind } = discount;
    expect(redemption(withoutKind)).toBe(false);
  });

  it("tells when balances expire and knows the expiring Reminder", () => {
    const customer = componentValidator("Customer");
    const c = { id: "cus_1", marker: "🦊 47", pushReady: true, balances: { prg_1: { points: 40 } }, balanceExpiresAt: { prg_1: { points: "2027-06-08T10:00:00Z" } } };
    expect(customer(c), JSON.stringify(customer.errors)).toBe(true);
    const payload = deref(spec.components.schemas["NotificationPayload"] as Schema & { $ref?: string });
    const kinds = (payload["properties"] as Record<string, Schema>)["kind"]?.["enum"];
    expect(kinds).toContain("reminder.expiring");
  });

  it("lists Social providers in the metadata and Linked accounts in the guest recovery", () => {
    const meta = componentValidator("Meta");
    const base = { protocol: "0.1.0", supports: ">=0.1.0 <0.2.0" };
    expect(meta({ ...base, socialProviders: ["telegram", "yandex", "vk"] }), JSON.stringify(meta.errors)).toBe(true);
    expect(meta({ ...base, socialProviders: ["Yandex ID"] })).toBe(false);
    const recovery = componentValidator("GuestRecovery");
    expect(recovery({ passkeys: [] })).toBe(false);
    expect(recovery({ passkeys: [], social: [{ provider: "telegram", linkedAt: "2026-12-10T10:00:00Z" }] }), JSON.stringify(recovery.errors)).toBe(true);
  });

  it("starts Social sign-in with an intent and completes it with the callback parameters", () => {
    const staff = componentValidator("SocialStaffStartInput");
    expect(staff({ intent: "signUp", businessName: "Кофейня", email: "owner@example.com", locale: "ru" }), JSON.stringify(staff.errors)).toBe(true);
    expect(staff({ intent: "signOut" })).toBe(false);
    const guest = componentValidator("GuestSocialStartInput");
    expect(guest({ returnTo: "/c/biz_1" }), JSON.stringify(guest.errors)).toBe(true);
    expect(guest({ returnTo: "//evil.example" })).toBe(false);
    expect(guest({ returnTo: "https://evil.example" })).toBe(false);
    // Browsers read a backslash as a slash.
    expect(guest({ returnTo: "/\\evil.example" })).toBe(false);
    expect(guest({ returnTo: "/c/a\\b" })).toBe(false);
    const complete = componentValidator("SocialCompleteInput");
    expect(complete({ state: "s".repeat(43), params: { code: "abc", device_id: "d1" } }), JSON.stringify(complete.errors)).toBe(true);
    expect(complete({ state: "s".repeat(43), params: { code: 1 } })).toBe(false);
    const result = componentValidator("GuestSocialResult");
    expect(result({ outcome: "joined", returnTo: "/", cards: [] }), JSON.stringify(result.errors)).toBe(true);
    expect(result({ outcome: "merged", cards: [] })).toBe(false);
  });

  it("brings the browser back from a form-answering provider with a 303 to the app", () => {
    const post = operations.find((o) => o.key === "POST /social/{provider}/return/{app}")?.op;
    expect(post?.["x-read-only"]).toBe(true);
    expect(post?.security).toEqual([]);
    expect(post?.requestBody?.content?.["application/x-www-form-urlencoded"]).toBeDefined();
    expect(deref(post?.responses?.["303"] ?? {}).headers?.["Location"]).toBeDefined();
    // Not an enum: another app is an unknown path (NOT_FOUND), not a validation failure.
    expect(spec.components.parameters["SocialReturnApp"]?.schema?.enum).toBeUndefined();
    const get = operations.find((o) => o.key === "GET /social/{provider}/return/{app}")?.op;
    expect(get?.parameters?.map((p) => p.name ?? p.$ref)).toContain("code");
    const form = componentValidator("SocialReturnForm");
    expect(form({ state: "s", code: "c", user: "{}" }), JSON.stringify(form.errors)).toBe(true);
    expect(form({ code: "c".repeat(4097) })).toBe(false);
  });

  it("validates the report definition example against report-definition.schema.json", () => {
    const validate = schemaValidator("report-definition.schema.json");
    const definition = jsonBlockAfter("Описание отчёта во фронтенде") as Record<string, unknown>;
    definition["query"] = jsonBlockAfter("`POST /query`");
    expect(validate(definition), JSON.stringify(validate.errors)).toBe(true);
  });

  const packIds = readdirSync(root("packages/assets/packs"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

  it("finds the asset packs", () => {
    expect(packIds).toContain("coffee-classic");
  });

  it.each(packIds)("validates the %s asset pack against asset-pack.schema.json", (id) => {
    const validate = schemaValidator("asset-pack.schema.json");
    const pack = JSON.parse(read(`packages/assets/packs/${id}/pack.json`)) as unknown;
    expect(validate(pack), JSON.stringify(validate.errors)).toBe(true);
  });

  const reportFiles = readdirSync(root("packages/reports"), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json") && entry.name !== "package.json" && !entry.name.startsWith("tsconfig"))
    .map((entry) => entry.name);

  it("finds the report definitions", () => {
    expect(reportFiles).toContain("customers.json");
  });

  it.each(reportFiles)("validates the %s report definition", (file) => {
    const validate = schemaValidator("report-definition.schema.json");
    const definition = JSON.parse(read(`packages/reports/${file}`)) as { id: string; query: unknown; denominator?: unknown };
    expect(validate(definition), JSON.stringify(validate.errors)).toBe(true);
    expect(`${definition.id}.json`).toBe(file);
    const query = componentValidator("Query");
    for (const q of [definition.query, definition.denominator].filter((v) => v !== undefined)) {
      expect(query(q), JSON.stringify(query.errors)).toBe(true);
    }
  });
});

describe("languages", () => {
  const locales = ["ru", "en", "kk", "uz", "de"];

  it("lists five locales in the spec and in docs/protocol.md «Языки»", () => {
    expect(spec.components.schemas["Locale"]?.["enum"]).toEqual(locales);
    const section = protocolDoc.slice(protocolDoc.indexOf("## Языки"), protocolDoc.indexOf("## Тестовое расширение"));
    expect(section.length).toBeGreaterThan(100);
    const rows = [...section.matchAll(/^\| `([a-z]{2})` \|/gm)].map((m) => m[1]);
    expect(rows).toEqual(locales);
    for (const source of ["StaffMember.locale", "Accept-Language", "LocalizedText", "язык владельца бизнеса"]) expect(section).toContain(source);
  });

  it("takes a locale at sign-up and refuses unknown ones", () => {
    const signUp = componentValidator("SignUpInput");
    for (const locale of locales) expect(signUp({ email: "owner@example.com", businessName: "Кофейня", locale }), JSON.stringify(signUp.errors)).toBe(true);
    expect(signUp({ email: "owner@example.com", businessName: "Кофейня", locale: "fr" })).toBe(false);
    expect(signUp({ email: "owner@example.com", businessName: "Кофейня", locale: "uz-Latn" })).toBe(false);
    const social = componentValidator("SocialStaffStartInput");
    expect(social({ intent: "signUp", businessName: "Кофейня", locale: "kk" }), JSON.stringify(social.errors)).toBe(true);
  });

  it("shows the staff locale and lets a staff member patch their own", () => {
    const member = componentValidator("StaffMember");
    const row = { id: "stf_1", role: "cashier", displayName: "Аня", createdAt: "2026-12-10T10:00:00Z" };
    expect(member({ ...row, locale: "uz" }), JSON.stringify(member.errors)).toBe(true);
    expect(member(row), JSON.stringify(member.errors)).toBe(true);
    expect(member({ ...row, locale: "fr" })).toBe(false);
    const patch = componentValidator("StaffPatch");
    expect(patch({ locale: "de" }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ displayName: "Аня", locale: "kk" }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ locale: "fr" })).toBe(false);
    expect(patch({ locale: null })).toBe(false);
    const entityPatch = componentValidator("EntityPatch");
    expect(entityPatch({ locale: "kk" }), JSON.stringify(entityPatch.errors)).toBe(true);
    const rules = String(spec.components.schemas["StaffPatch"]?.["description"]);
    expect(rules).toMatch(/only by the staff member themselves/);
    expect(rules).toMatch(/another staff member, also from the Owner → `FORBIDDEN`/);
    expect(rules).toMatch(/`VALIDATION_FAILED` \(`details.field:\s+"locale"`\)/);
    const update = operations.find((o) => o.key === "PATCH /entities/{kind}/{id}")?.op as Operation & { description?: string };
    expect(update.description).toMatch(/their own `locale`/);
  });

  it("documents Accept-Language on the guest operations that send email", () => {
    const param = spec.components.parameters["AcceptLanguage"] as { name?: string; in?: string; required?: boolean; description?: string };
    expect(param).toMatchObject({ name: "Accept-Language", in: "header", required: false });
    expect(param.description).toMatch(/`uz-Latn`, `uz-UZ`/);
    expect(param.description).toMatch(/→\s+`ru`/);
    const sendsEmail = ["POST /guest/recovery/email"];
    for (const key of sendsEmail) {
      const op = operations.find((o) => o.key === key)?.op;
      expect(op?.parameters?.some((p) => p.$ref === "#/components/parameters/AcceptLanguage"), key).toBe(true);
    }
    // Every other email kind goes to a staff member, in their own locale.
    const emails = spec.components.schemas["TestEmails"] as { properties: { items: { items: { properties: { kind: { enum: string[] } } } } } };
    expect(emails.properties.items.items.properties.kind.enum.filter((kind) => kind.startsWith("guest-"))).toEqual(["guest-recovery"]);
  });

  it.each(["asset-pack.schema.json", "report-definition.schema.json"])("keeps kk, uz and de optional in the localized texts of %s", (file) => {
    const localized = (JSON.parse(read(`packages/protocol/schemas/${file}`)) as { $defs: Record<string, Schema> }).$defs["localized"];
    expect(localized?.["required"]).toEqual(["ru", "en"]);
    expect(Object.keys(localized?.["properties"] as Record<string, Schema>)).toEqual(locales);
    const validate = schemaValidator(file);
    const base = file === "asset-pack.schema.json"
      ? (JSON.parse(read("packages/assets/packs/coffee-classic/pack.json")) as Record<string, unknown>)
      : (JSON.parse(read("packages/reports/customers.json")) as Record<string, unknown>);
    const withTitle = (title: Record<string, string>) => ({ ...base, title });
    expect(validate(withTitle({ ru: "Кофе", en: "Coffee" })), JSON.stringify(validate.errors)).toBe(true);
    expect(validate(withTitle({ ru: "Кофе", en: "Coffee", kk: "Кофе", uz: "Qahva", de: "Kaffee" })), JSON.stringify(validate.errors)).toBe(true);
    expect(validate(withTitle({ ru: "Кофе", de: "Kaffee" }))).toBe(false);
    expect(validate(withTitle({ ru: "Кофе", en: "Coffee", de: "" }))).toBe(false);
    expect(validate(withTitle({ ru: "Кофе", en: "Coffee", fr: "Café" }))).toBe(false);
  });
});

describe("version", () => {
  it("is 0.1.7 in the spec and the package constant", () => {
    expect(spec.info.version).toBe("0.1.7");
    expect(PROTOCOL_VERSION).toBe(spec.info.version);
  });
});

describe("behaviour fixed for 0.1.0", () => {
  type Described = { description?: string };
  const schemes = (spec.components as unknown as { securitySchemes: Record<string, Described> }).securitySchemes;

  it("gives a staff session a fixed lifetime of 30 days", () => {
    const text = String(schemes["staffSession"]?.description);
    expect(text).toMatch(/30 days/);
    expect(text).toMatch(/not extended/);
    expect(text).toContain("Max-Age=2592000");
    expect(protocolDoc).toMatch(/Сессия сотрудника действует 30 дней/);
  });

  it("names the Locations and Registers of a test business", () => {
    const locations = (spec.components.schemas["TestBusinessInput"]?.["properties"] as Record<string, Described>)["locations"];
    expect(String(locations?.description)).toMatch(/`Location 1`.*`Register 1`/s);
    expect(String(locations?.description)).toMatch(/across the business/);
    expect(protocolDoc).toContain("`Register 1`");
  });

  it("keeps the push subscription expiration time a double", () => {
    const input = spec.components.schemas["PushSubscriptionInput"]?.["properties"] as Record<string, Schema>;
    const subscription = input["subscription"]?.["properties"] as Record<string, Schema>;
    expect(subscription["expirationTime"]).toMatchObject({ type: "number", format: "double", nullable: true });
  });
});

describe("Wallet passes", () => {
  it("knows the Wallet providers, the pass input and link", () => {
    const meta = componentValidator("Meta");
    expect(meta({ protocol: "0.1.0", supports: ">=0.1.0", walletProviders: ["apple", "google"] }), JSON.stringify(meta.errors)).toBe(true);
    expect(meta({ protocol: "0.1.0", supports: ">=0.1.0", walletProviders: ["samsung"] })).toBe(false);
    const input = componentValidator("WalletPassInput");
    expect(input({ programId: "prg_1", provider: "apple" }), JSON.stringify(input.errors)).toBe(true);
    expect(input({ programId: "prg_1" })).toBe(false);
    const link = componentValidator("WalletPassLink");
    expect(link({ provider: "apple", url: "/api/v1/wallet/apple/download/t", expiresAt: "2026-12-11T10:10:00Z" }), JSON.stringify(link.errors)).toBe(true);
  });

  it("keeps Location coordinates in range and lets a patch clear them", () => {
    const input = componentValidator("LocationInput");
    expect(input({ name: "Центр", coordinates: { lat: 55.755864, lng: 37.617698 } }), JSON.stringify(input.errors)).toBe(true);
    // Ranges are checked by the server (details.reason "range"), like IANA time zones.
    expect(input({ name: "Центр", coordinates: { lat: "55", lng: 37 } })).toBe(false);
    expect(input({ name: "Центр", coordinates: { lat: 0 } })).toBe(false);
    const patch = componentValidator("LocationPatch");
    expect(patch({ coordinates: null }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ coordinates: { lat: -33.8688, lng: 151.2093 } }), JSON.stringify(patch.errors)).toBe(true);
  });

  it("describes the Apple Wallet web service with the ApplePass scheme", () => {
    const authorized = ["registerApplePassDevice", "unregisterApplePassDevice", "getApplePass"];
    for (const o of operations.filter((x) => x.path.startsWith("/wallet/apple/v1/"))) {
      const schemes = (o.op.security ?? []).flatMap((s) => Object.keys(s as object));
      expect(schemes, o.key).toEqual(authorized.includes(String(o.op.operationId)) ? ["applePass"] : []);
    }
    const pass = operations.find((o) => o.op.operationId === "getApplePass");
    expect(Object.keys(pass?.op.responses ?? {})).toEqual(expect.arrayContaining(["200", "304", "401"]));
  });
});

describe("behaviour added in 0.1.1", () => {
  it("lets a broadcast patch remove the link and the image with null", () => {
    const patch = componentValidator("BroadcastPatch");
    expect(patch({ url: null }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ imageUrl: null }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ url: "https://example.com/menu", imageUrl: null }), JSON.stringify(patch.errors)).toBe(true);
    expect(String(spec.components.schemas["BroadcastPatch"]?.["description"])).toMatch(/`url: null`.*`imageUrl: null`/s);
    expect(protocolDoc).toMatch(/`url: null` и `imageUrl: null`/);
  });

  it("keeps null out of a new broadcast", () => {
    const create = componentValidator("BroadcastInput");
    const base = { title: "Новое меню", body: "Заходите попробовать", segmentId: "seg_1" };
    expect(create(base), JSON.stringify(create.errors)).toBe(true);
    expect(create({ ...base, url: null })).toBe(false);
    expect(create({ ...base, imageUrl: null })).toBe(false);
  });
});

describe("behaviour added in 0.1.2", () => {
  it("takes a discount and the Owner's text as a birthday gift", () => {
    const validate = componentValidator("BirthdayConfig");
    for (const ok of [
      { windowDays: 0, discountPercent: 10 },
      { windowDays: 14, discountPercent: 100, text: "Скидка на всё меню" },
      { windowDays: 3, text: "Десерт в подарок" },
      { windowDays: 7, counter: "stamps", amount: 2, text: "Две отметки сверху" },
      { windowDays: 7, percent: 50, text: "я".repeat(140) },
    ]) {
      expect(validate(ok), JSON.stringify(validate.errors)).toBe(true);
    }
    expect(validate({ windowDays: 7, discountPercent: 0 })).toBe(false);
    expect(validate({ windowDays: 7, discountPercent: 101 })).toBe(false);
    expect(validate({ windowDays: 7, text: "" })).toBe(false);
    expect(validate({ windowDays: 7, text: "я".repeat(141) })).toBe(false);
  });

  it("takes the same gifts in a program patch", () => {
    const patch = componentValidator("ProgramPatch");
    expect(patch({ birthday: { windowDays: 0, discountPercent: 10, text: "На всё меню" } }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ birthday: { windowDays: 0, discountPercent: 101 } })).toBe(false);
    // The nullable copy in ProgramPatch must keep the fields and bounds of BirthdayConfig.
    const bounds = (s: Schema | undefined) =>
      Object.fromEntries(
        Object.entries((s?.["properties"] ?? {}) as Record<string, Schema>).map(([k, v]) => [k, [v["type"], v["minimum"], v["maximum"], v["minLength"], v["maxLength"]]]),
      );
    const copy = (spec.components.schemas["ProgramPatch"]?.["properties"] as Record<string, Schema>)["birthday"];
    expect(bounds(copy)).toEqual(bounds(spec.components.schemas["BirthdayConfig"]));
  });

  it("describes the gift rules and the guest's name", () => {
    expect(String(spec.components.schemas["BirthdayConfig"]?.["description"])).toMatch(/At most one of `amount`, `percent` and\s+`discountPercent`/);
    expect(protocolDoc).toMatch(/\| `discountPercent` \|/);
    expect(protocolDoc).toMatch(/\| `text` \|/);
    expect(protocolDoc).toMatch(/`attrs\.client\.name`/);
    expect(protocolDoc).toMatch(/`nameConsent`/);
  });
});

describe("behaviour added in 0.1.3", () => {
  const reasons = ["taste", "service", "speed", "cleanliness", "atmosphere", "price"];

  it("takes the reasons of a rating", () => {
    expect(spec.components.schemas["FeedbackReason"]?.["enum"]).toEqual(reasons);
    const input = componentValidator("FeedbackInput");
    expect(input({ rating: 2, reasons: ["speed", "price"] }), JSON.stringify(input.errors)).toBe(true);
    expect(input({ rating: 5, reasons: [] }), JSON.stringify(input.errors)).toBe(true);
    expect(input({ rating: 5, reasons: ["music"] })).toBe(false);
    expect(input({ reasons: ["taste"] })).toBe(false);
  });

  it("gives the Owner the Cashier, the reasons, the resolution and the note", () => {
    const base = { id: "fbk_1", customerId: "cus_1", rating: 2, createdAt: "2026-12-12T10:00:00Z" };
    const feedback = componentValidator("Feedback");
    expect(feedback(base), JSON.stringify(feedback.errors)).toBe(true);
    expect(feedback({ ...base, staffId: "stf_1", reasons, resolvedAt: "2026-12-12T11:00:00Z", note: "Позвонить" }), JSON.stringify(feedback.errors)).toBe(true);
  });

  it("changes Feedback by read, resolved and note, at least one of them", () => {
    const patch = componentValidator("FeedbackPatch");
    for (const ok of [{ read: true }, { resolved: true }, { resolved: false }, { note: "Извинились" }, { note: null }, { read: true, resolved: true, note: "Да" }]) {
      expect(patch(ok), JSON.stringify(patch.errors)).toBe(true);
    }
    for (const bad of [{}, { read: false }, { resolved: null }, { note: 1 }, { rating: 5 }]) expect(patch(bad), JSON.stringify(bad)).toBe(false);
  });

  it("has an Owner's own setting for low rating emails", () => {
    const patch = componentValidator("StaffPatch");
    expect(patch({ lowRatingEmails: false }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ lowRatingEmails: null })).toBe(false);
    const emails = componentValidator("TestEmails");
    expect(emails({ items: [{ to: "owner@example.com", kind: "low-rating", sentAt: "2026-12-12T10:00:00Z" }] }), JSON.stringify(emails.errors)).toBe(true);
  });

  it("queries Feedback and its reasons", () => {
    const query = componentValidator("Query");
    const definition = new Ajv2020({ strict: false }).compile(JSON.parse(read("packages/protocol/schemas/report-definition.schema.json")) as Schema);
    for (const dataset of ["feedback", "feedbackReasons"]) {
      expect(query({ dataset, measures: ["count"] }), JSON.stringify(query.errors)).toBe(true);
      const report = { id: "r", title: { ru: "Оценка", en: "Rating" }, query: { dataset, measures: ["avg:rating"] }, view: { type: "number", format: "rating" } };
      expect(definition(report), JSON.stringify(definition.errors)).toBe(true);
      expect(protocolDoc).toContain(`| \`${dataset}\` |`);
    }
    expect(query({ dataset: "feedbacks" })).toBe(false);
    expect(protocolDoc).toContain("### Письмо о низкой оценке");
  });
});

describe("behaviour added in 0.1.4", () => {
  const offer = { programId: "prg_1", counter: "stamps", amount: 1, validDays: 7 };

  it("attaches a Personal offer to a Broadcast and removes it with null", () => {
    const input = componentValidator("BroadcastInput");
    const base = { title: "Ждём вас", body: "Приходите на кофе", segmentId: "seg_1" };
    expect(input({ ...base, offer }), JSON.stringify(input.errors)).toBe(true);
    for (const bad of [{ ...offer, amount: 0 }, { ...offer, amount: 1001 }, { ...offer, validDays: 0 }, { ...offer, validDays: 31 }, { ...offer, percent: 5 }, { counter: "stamps", amount: 1, validDays: 7 }]) {
      expect(input({ ...base, offer: bad }), JSON.stringify(bad)).toBe(false);
    }
    const patch = componentValidator("BroadcastPatch");
    expect(patch({ offer }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ offer: null }), JSON.stringify(patch.errors)).toBe(true);
    const broadcast = componentValidator("Broadcast");
    expect(broadcast({ ...base, id: "brd_1", status: "sent", createdAt: "2026-12-29T10:00:00Z", offer }), JSON.stringify(broadcast.errors)).toBe(true);
  });

  it("attaches a Personal offer to the winBack rule only", () => {
    const reminders = componentValidator("Reminders");
    const rule = { counter: "stamps", amount: 1, validDays: 7 };
    expect(reminders({ winBack: { afterDays: 30, offer: rule } }), JSON.stringify(reminders.errors)).toBe(true);
    expect(reminders({ winBack: { afterDays: 30, offer } })).toBe(false);
    expect(reminders({ almostThere: { afterDays: 7, offer: rule } })).toBe(false);
  });

  it("shows live offers on the Customer and writes the Operation kind offer", () => {
    const customer = componentValidator("Customer");
    const base = { id: "cus_1", marker: "🦊 47", pushReady: true, balances: {} };
    const live = { id: "ofr_1", programId: "prg_1", counter: "stamps", amount: 1, expiresAt: "2027-01-05T21:00:00Z" };
    expect(customer({ ...base, offers: [live] }), JSON.stringify(customer.errors)).toBe(true);
    expect(customer({ ...base, offers: [{ ...live, expiresAt: undefined }] })).toBe(false);
    expect((spec.components.schemas["Operation"]?.["properties"] as Record<string, Schema>)["kind"]?.["enum"]).toContain("offer");
    expect(protocolDoc).toContain("## Персональные предложения");
  });
});

describe("behaviour added in 0.1.5", () => {
  it("has an Owner's own setting for the Weekly email", () => {
    const patch = componentValidator("StaffPatch");
    expect(patch({ weeklyEmails: false }), JSON.stringify(patch.errors)).toBe(true);
    expect(patch({ weeklyEmails: null })).toBe(false);
  });

  it("unsubscribes by a token without a session, an Origin or a key", () => {
    const op = operations.find((o) => o.key === "POST /weekly-email/unsubscribe")?.op as Operation & { description?: string };
    expect(op.security).toEqual([]);
    expect(op.requestBody).toBeUndefined();
    expect(op.parameters).toContainEqual(expect.objectContaining({ name: "token", in: "query", required: true }));
    expect(Object.keys(op.responses ?? {})).toEqual(["204", "400", "404", "501"]);
  });

  it("shows tests what a Weekly email says", () => {
    const emails = componentValidator("TestEmails");
    const email = (weekly: Schema) => ({ items: [{ to: "owner@example.com", kind: "weekly", token: "t", sentAt: "2026-12-28T06:00:00Z", weekly }] });
    const base = { weekStart: "2026-12-21", visits: 120, newCustomers: 14 };
    expect(emails(email({ ...base, previousVisits: 98, cameBack: 5, receipts: 345000, advice: { kind: "happyHours", weekday: 2 } })), JSON.stringify(emails.errors)).toBe(true);
    expect(emails(email({ ...base, rewards: 7 })), JSON.stringify(emails.errors)).toBe(true);
    expect(emails(email({ ...base, advice: { kind: "buyPlan" } }))).toBe(false);
    for (const text of ["## Письмо недели", "/unsubscribe?token=<token>", "List-Unsubscribe-Post"]) expect(protocolDoc).toContain(text);
  });
});

describe("behaviour added in 0.1.6", () => {
  it("validates the Code batch example of docs/protocol.md against CodeBatchLinks", () => {
    const validate = componentValidator("CodeBatchLinks");
    const example = jsonBlockAfter("## Коды в пакет") as object;
    expect(validate(example), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ ...example, status: "waiting" })).toBe(false);
    expect(validate({ ...example, links: undefined })).toBe(false);
  });

  it("takes a Program, a counter and a count to issue Bag codes", () => {
    const validate = componentValidator("CodeBatchInput");
    expect(validate({ programId: "prg_1", counter: "stamps", count: 24 }), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ programId: "prg_1", counter: "stamps" })).toBe(false);
    expect(validate({ programId: "prg_1", counter: "stamps", count: 24, amount: 2 })).toBe(false);
  });

  it("gives a used Bag code its business and the cards of the guest", () => {
    const input = componentValidator("BagCodeInput");
    expect(input({ code: "abc" }), JSON.stringify(input.errors)).toBe(true);
    expect(input({ token: "abc" })).toBe(false);
    const result = componentValidator("BagCodeUse");
    expect(result({ businessId: "biz_1", cards: [] }), JSON.stringify(result.errors)).toBe(true);
    expect(result({ cards: [] })).toBe(false);
  });

  it("knows the operation kind bagCode and the entity kind code-batch", () => {
    expect((spec.components.schemas["Operation"]?.["properties"] as Record<string, Schema>)["kind"]?.["enum"]).toContain("bagCode");
    const pattern = new RegExp(String(spec.components.schemas["EntityKind"]?.["pattern"]));
    expect(pattern.test("code-batch")).toBe(true);
  });
});

describe("behaviour added in 0.1.7", () => {
  it("validates the Prepaid pack examples of docs/protocol.md", () => {
    for (const [marker, schema] of [
      ["### Вид абонемента", "PackType"],
      ["### Проданный абонемент", "PrepaidPack"],
      ["### Что видят кассир и гость", "CustomerPack"],
    ] as const) {
      const validate = componentValidator(schema);
      expect(validate(jsonBlockAfter(marker)), `${schema}: ${JSON.stringify(validate.errors)}`).toBe(true);
    }
  });

  it("takes the terms the Cashier saw to sell a pack", () => {
    const validate = componentValidator("PackSellInput");
    const input = { customerId: "cus_1", packTypeId: "pkt_1", units: 10, price: { amount: 160000, currency: "RUB" }, registerId: "reg_1" };
    expect(validate(input), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ ...input, price: undefined })).toBe(false);
    expect(validate({ ...input, registerId: undefined })).toBe(false);
  });

  it("needs a register to write units off and only the entry to undo", () => {
    const use = componentValidator("PackUseInput");
    expect(use({ packId: "ppk_1", units: 1, registerId: "reg_1" }), JSON.stringify(use.errors)).toBe(true);
    expect(use({ packId: "ppk_1", units: 1 })).toBe(false);
    const undo = componentValidator("PackUndoInput");
    expect(undo({ entryId: "pen_1" }), JSON.stringify(undo.errors)).toBe(true);
    expect(undo({ packId: "ppk_1" })).toBe(false);
  });

  it("hides the Staff member and the amount from the guest", () => {
    const properties = Object.keys(spec.components.schemas["GuestPackEntry"]?.["properties"] as Record<string, Schema>);
    expect(properties).not.toContain("staffId");
    expect(properties).not.toContain("amount");
  });

  it("knows the kinds, the notification and the dataset", () => {
    const kinds = new RegExp(String(spec.components.schemas["EntityKind"]?.["pattern"]));
    for (const kind of ["pack-type", "prepaid-pack"]) expect(kinds.test(kind), kind).toBe(true);
    expect(new RegExp(String(spec.components.schemas["QueryDataset"]?.["pattern"])).test("packEntries")).toBe(true);
    const payload = spec.components.schemas["NotificationPayload"]?.["properties"] as Record<string, Schema>;
    expect(payload["kind"]?.["enum"]).toContain("pack.used");
  });
});

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { createClient } from "../index.ts";
import { type Call, fakeFetch, header, json } from "../transport/test-helpers.ts";

const base = "http://s/api/v1";
type Client = ReturnType<typeof createClient>;

type Row = {
  operationId: string;
  call: (c: Client) => Promise<unknown>;
  method: string;
  path: string;
  body?: unknown;
  /** The body is sent as is (an image), not as JSON. */
  raw?: { type: string };
  /** Response the fake server returns (default: 200 {}). */
  response?: () => Response;
};

const ok = () => json(200, {});
const empty = (status: number) => new Response(null, { status });
const pkpass = () => new Response(new Uint8Array([0x50, 0x4b, 3, 4]), { status: 200, headers: { "content-type": "application/vnd.apple.pkpass" } });

/** Every protocol operation: SDK method → HTTP request. Streams are covered in events.test.ts. */
const rows: Row[] = [
  { operationId: "getMeta", call: (c) => c.meta(), method: "GET", path: "/meta" },
  // Guest
  { operationId: "guestScan", call: (c) => c.guest.scan({ registerCode: "abc" }), method: "POST", path: "/guest/scan", body: { registerCode: "abc" } },
  { operationId: "listGuestCards", call: (c) => c.guest.cards(), method: "GET", path: "/guest/cards" },
  {
    operationId: "createPushSubscription",
    call: (c) => c.guest.subscribePush({ subscription: { endpoint: "https://push.test/1", keys: { p256dh: "k", auth: "a" } }, consent: { businessId: "biz_1", textVersion: "v1" } }),
    method: "POST", path: "/guest/push-subscriptions",
    body: { subscription: { endpoint: "https://push.test/1", keys: { p256dh: "k", auth: "a" } }, consent: { businessId: "biz_1", textVersion: "v1" } },
  },
  { operationId: "deleteMarketingConsent", call: (c) => c.guest.withdrawConsent("biz_1"), method: "DELETE", path: "/guest/consents/biz_1", response: () => empty(204) },
  { operationId: "createInstallLink", call: (c) => c.guest.createInstallLink(), method: "POST", path: "/guest/install-links" },
  {
    operationId: "createInstallLink", call: (c) => c.guest.createInstallLink({ businessId: "biz_1" }),
    method: "POST", path: "/guest/install-links", body: { businessId: "biz_1" },
  },
  {
    operationId: "uploadImage", call: (c) => c.images.upload(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })),
    method: "POST", path: "/images", raw: { type: "image/png" },
  },
  { operationId: "getInstallManifest", call: (c) => c.guest.installManifest("tok/1"), method: "GET", path: "/manifest/tok%2F1" },
  {
    operationId: "claimCardImport", call: (c) => c.guest.claimCardImport({ token: "t".repeat(16) }),
    method: "POST", path: "/guest/card-imports/claim", body: { token: "t".repeat(16) },
  },
  {
    operationId: "useBagCode", call: (c) => c.guest.useBagCode({ code: "c".repeat(16) }),
    method: "POST", path: "/guest/bag-codes/use", body: { code: "c".repeat(16) },
  },
  { operationId: "listGuestPackEntries", call: (c) => c.guest.packEntries("cus/1"), method: "GET", path: "/guest/customers/cus%2F1/pack-entries" },
  {
    operationId: "packSell",
    call: (c) => c.commands.packSell({ customerId: "cus_1", packTypeId: "pkt_1", units: 10, price: { amount: 160000, currency: "RUB" }, registerId: "reg_1" }),
    method: "POST", path: "/commands/pack.sell",
    body: { customerId: "cus_1", packTypeId: "pkt_1", units: 10, price: { amount: 160000, currency: "RUB" }, registerId: "reg_1" },
  },
  {
    operationId: "packUse", call: (c) => c.commands.packUse({ packId: "ppk_1", units: 1, registerId: "reg_1" }),
    method: "POST", path: "/commands/pack.use", body: { packId: "ppk_1", units: 1, registerId: "reg_1" },
  },
  { operationId: "packUndo", call: (c) => c.commands.packUndo({ entryId: "pen_1" }), method: "POST", path: "/commands/pack.undo", body: { entryId: "pen_1" } },
  {
    operationId: "packRefund", call: (c) => c.commands.packRefund({ packId: "ppk_1", amount: 0 }),
    method: "POST", path: "/commands/pack.refund", body: { packId: "ppk_1", amount: 0 },
  },
  { operationId: "claimInstall", call: (c) => c.guest.claimInstall({ token: "t".repeat(16) }), method: "POST", path: "/guest/claim-install", body: { token: "t".repeat(16) } },
  {
    operationId: "confirmRedemption", call: (c) => c.guest.confirmRedemption("rdm_1", { token: "c".repeat(16) }),
    method: "POST", path: "/guest/redemptions/rdm_1/confirm", body: { token: "c".repeat(16) },
  },
  { operationId: "getGuestCode", call: (c) => c.guest.code(), method: "GET", path: "/guest/code" },
  {
    operationId: "patchGuestCustomerAttrs", call: (c) => c.guest.patchAttrs("cus_1", { patch: { nickname: "Аня" } }),
    method: "PATCH", path: "/guest/customers/cus_1/attrs", body: { patch: { nickname: "Аня" } },
  },
  {
    operationId: "createWalletPass", call: (c) => c.guest.addWalletPass("cus_1", { programId: "prg_1", provider: "apple" }),
    method: "POST", path: "/guest/customers/cus_1/wallet-passes", body: { programId: "prg_1", provider: "apple" },
  },
  { operationId: "createReferralLink", call: (c) => c.guest.referralLink("cus_1"), method: "POST", path: "/guest/customers/cus_1/referral-link" },
  {
    operationId: "acceptReferral", call: (c) => c.guest.acceptReferral({ code: "ABCD2345EFGH" }),
    method: "POST", path: "/guest/referrals/accept", body: { code: "ABCD2345EFGH" },
  },
  {
    operationId: "createFeedback", call: (c) => c.guest.sendFeedback("cus_1", { rating: 4, text: "Вкусно" }),
    method: "POST", path: "/guest/customers/cus_1/feedback", body: { rating: 4, text: "Вкусно" }, response: () => json(201, { id: "fbk_1", createdAt: "2026-12-10T10:00:00Z" }),
  },
  {
    operationId: "setBirthday", call: (c) => c.guest.setBirthday("cus_1", { month: 3, day: 16, consent: { textVersion: "v1" } }),
    method: "PUT", path: "/guest/customers/cus_1/birthday", body: { month: 3, day: 16, consent: { textVersion: "v1" } },
  },
  {
    operationId: "joinPartner", call: (c) => c.guest.joinPartner("prt/1", { customerId: "cus_1" }),
    method: "POST", path: "/guest/partner-offers/prt%2F1/join", body: { customerId: "cus_1" },
  },
  {
    operationId: "createSurveyResponse", call: (c) => c.guest.answerSurvey("cus_1", { surveyId: "srv_1", answers: [{ questionId: "taste", rating: 5 }] }),
    method: "POST", path: "/guest/customers/cus_1/survey-responses", body: { surveyId: "srv_1", answers: [{ questionId: "taste", rating: 5 }] },
    response: () => json(201, { id: "srs_1", createdAt: "2026-12-10T10:00:00Z" }),
  },
  { operationId: "deleteBirthday", call: (c) => c.guest.deleteBirthday("cus_1"), method: "DELETE", path: "/guest/customers/cus_1/birthday", response: () => empty(204) },
  { operationId: "getGuestRecovery", call: (c) => c.guest.recovery.get(), method: "GET", path: "/guest/recovery" },
  { operationId: "guestPasskeyRegisterOptions", call: (c) => c.guest.recovery.passkeyRegisterOptions(), method: "POST", path: "/guest/recovery/passkey/register/options" },
  {
    operationId: "guestPasskeyRegisterVerify", call: (c) => c.guest.recovery.passkeyRegisterVerify({ challengeId: "ch", credential: {} }),
    method: "POST", path: "/guest/recovery/passkey/register/verify", body: { challengeId: "ch", credential: {} },
  },
  { operationId: "guestPasskeyLoginOptions", call: (c) => c.guest.recovery.passkeyLoginOptions(), method: "POST", path: "/guest/recovery/passkey/login/options" },
  {
    operationId: "guestPasskeyLoginVerify", call: (c) => c.guest.recovery.passkeyLoginVerify({ challengeId: "ch", credential: {} }),
    method: "POST", path: "/guest/recovery/passkey/login/verify", body: { challengeId: "ch", credential: {} },
  },
  {
    operationId: "guestRecoveryEmailRequest", call: (c) => c.guest.recovery.requestEmail({ email: "a@b.ru" }),
    method: "POST", path: "/guest/recovery/email", body: { email: "a@b.ru" }, response: () => empty(202),
  },
  {
    operationId: "guestSocialStart", call: (c) => c.guest.recovery.social.start("telegram", { returnTo: "/c/biz_1" }),
    method: "POST", path: "/guest/recovery/social/telegram/start", body: { returnTo: "/c/biz_1" },
  },
  {
    operationId: "guestSocialComplete", call: (c) => c.guest.recovery.social.complete({ state: "s".repeat(43), params: { code: "c2" } }),
    method: "POST", path: "/guest/recovery/social/complete", body: { state: "s".repeat(43), params: { code: "c2" } },
  },
  {
    operationId: "guestSocialUnlink", call: (c) => c.guest.recovery.social.unlink("telegram"),
    method: "DELETE", path: "/guest/recovery/social/telegram", response: () => empty(204),
  },
  {
    operationId: "guestRecoveryEmailVerify", call: (c) => c.guest.recovery.verifyEmail({ token: "e".repeat(16) }),
    method: "POST", path: "/guest/recovery/email/verify", body: { token: "e".repeat(16) },
  },
  { operationId: "deleteGuest", call: (c) => c.guest.deleteData(), method: "DELETE", path: "/guest", response: () => empty(204) },
  // Staff sign-in
  {
    operationId: "authSignUp", call: (c) => c.auth.signUp({ email: "o@b.ru", businessName: "Кофейня" }),
    method: "POST", path: "/auth/sign-up", body: { email: "o@b.ru", businessName: "Кофейня" }, response: () => empty(202),
  },
  { operationId: "authEmailLink", call: (c) => c.auth.emailLink({ email: "o@b.ru" }), method: "POST", path: "/auth/email-link", body: { email: "o@b.ru" }, response: () => empty(202) },
  {
    operationId: "authEmailLinkVerify", call: (c) => c.auth.verifyEmailLink({ token: "v".repeat(16) }),
    method: "POST", path: "/auth/email-link/verify", body: { token: "v".repeat(16) },
  },
  { operationId: "authPasskeyRegisterOptions", call: (c) => c.auth.passkeyRegisterOptions(), method: "POST", path: "/auth/passkey/register/options" },
  {
    operationId: "authPasskeyRegisterVerify", call: (c) => c.auth.passkeyRegisterVerify({ challengeId: "ch", credential: {}, name: "Mac" }),
    method: "POST", path: "/auth/passkey/register/verify", body: { challengeId: "ch", credential: {}, name: "Mac" },
  },
  { operationId: "authPasskeyLoginOptions", call: (c) => c.auth.passkeyLoginOptions(), method: "POST", path: "/auth/passkey/login/options" },
  {
    operationId: "authPasskeyLoginVerify", call: (c) => c.auth.passkeyLoginVerify({ challengeId: "ch", credential: {} }),
    method: "POST", path: "/auth/passkey/login/verify", body: { challengeId: "ch", credential: {} },
  },
  {
    operationId: "authInviteAccept", call: (c) => c.auth.acceptInvite({ token: "i".repeat(16), email: "c@b.ru", displayName: "Оля" }),
    method: "POST", path: "/auth/invite/accept", body: { token: "i".repeat(16), email: "c@b.ru", displayName: "Оля" }, response: () => empty(202),
  },
  { operationId: "authLogout", call: (c) => c.auth.logout(), method: "POST", path: "/auth/logout", response: () => empty(204) },
  {
    operationId: "unsubscribeWeeklyEmail", call: (c) => c.auth.unsubscribeWeeklyEmail({ token: "tok/1" }),
    method: "POST", path: "/weekly-email/unsubscribe?token=tok%2F1", response: () => empty(204),
  },
  { operationId: "getSession", call: (c) => c.auth.session(), method: "GET", path: "/auth/session" },
  {
    operationId: "authSocialStart", call: (c) => c.auth.social.start("yandex", { intent: "signUp", businessName: "Кофейня", email: "o@b.ru" }),
    method: "POST", path: "/auth/social/yandex/start", body: { intent: "signUp", businessName: "Кофейня", email: "o@b.ru" },
  },
  {
    operationId: "authSocialComplete", call: (c) => c.auth.social.complete({ state: "s".repeat(43), params: { code: "c1" } }),
    method: "POST", path: "/auth/social/complete", body: { state: "s".repeat(43), params: { code: "c1" } },
  },
  { operationId: "getStaffSocial", call: (c) => c.auth.social.list(), method: "GET", path: "/auth/social" },
  { operationId: "authSocialUnlink", call: (c) => c.auth.social.unlink("vk"), method: "DELETE", path: "/auth/social/vk", response: () => empty(204) },
  // Register
  { operationId: "listRegisterScans", call: (c) => c.registers.scans("reg_1", { since: "t" }), method: "GET", path: "/registers/reg_1/scans?since=t" },
  { operationId: "lookupCustomer", call: (c) => c.registers.lookup("reg_1", { guestCode: "gc" }), method: "POST", path: "/registers/reg_1/lookup", body: { guestCode: "gc" } },
  // Entities
  {
    operationId: "listEntities",
    call: (c) => c.entities.list("location", { filter: [{ field: "name", op: "contains", value: "Центр" }], cursor: "cur", limit: 10 }),
    method: "GET", path: `/entities/location?filter=${encodeURIComponent(JSON.stringify([{ field: "name", op: "contains", value: "Центр" }]))}&cursor=cur&limit=10`,
  },
  { operationId: "createEntity", call: (c) => c.entities.create("location", { name: "Центр" }), method: "POST", path: "/entities/location", body: { name: "Центр" } },
  { operationId: "getEntity", call: (c) => c.entities.get("x-menu", "ent_1"), method: "GET", path: "/entities/x-menu/ent_1" },
  { operationId: "updateEntity", call: (c) => c.entities.update("register", "reg_1", { regenerateCode: true }), method: "PATCH", path: "/entities/register/reg_1", body: { regenerateCode: true } },
  { operationId: "deleteEntity", call: (c) => c.entities.delete("segment", "seg_1"), method: "DELETE", path: "/entities/segment/seg_1", response: () => empty(204) },
  {
    operationId: "patchEntityAttrs", call: (c) => c.entities.patchAttrs("customer", "cus_1", { scope: "staff", patch: { note: "без сахара" } }),
    method: "PATCH", path: "/entities/customer/cus_1/attrs", body: { scope: "staff", patch: { note: "без сахара" } },
  },
  { operationId: "getPartnerInvite", call: (c) => c.partners.previewInvite("tok/1"), method: "GET", path: "/partner-invites/tok%2F1" },
  { operationId: "getSurveyResults", call: (c) => c.surveys.results("srv/1"), method: "GET", path: "/surveys/srv%2F1/results" },
  { operationId: "getEntitySchema", call: (c) => c.entitySchemas.get("x-menu"), method: "GET", path: "/entity-schemas/x-menu" },
  {
    operationId: "putEntitySchema", call: (c) => c.entitySchemas.put("x-menu", { scopes: { public: { type: "object" } } }),
    method: "PUT", path: "/entity-schemas/x-menu", body: { scopes: { public: { type: "object" } } },
  },
  { operationId: "deleteEntitySchema", call: (c) => c.entitySchemas.delete("x-menu"), method: "DELETE", path: "/entity-schemas/x-menu", response: () => empty(204) },
  // Commands
  {
    operationId: "accrualCreate", call: (c) => c.commands.accrualCreate({ customerId: "cus_1", programId: "prg_1", counter: "stamps", amount: 1 }),
    method: "POST", path: "/commands/accrual.create", body: { customerId: "cus_1", programId: "prg_1", counter: "stamps", amount: 1 },
  },
  {
    operationId: "redemptionRequest", call: (c) => c.commands.redemptionRequest({ customerId: "cus_1", programId: "prg_1", rewardId: "free-coffee", registerId: "reg_1" }),
    method: "POST", path: "/commands/redemption.request", body: { customerId: "cus_1", programId: "prg_1", rewardId: "free-coffee", registerId: "reg_1" },
  },
  { operationId: "redemptionResend", call: (c) => c.commands.redemptionResend({ redemptionId: "rdm_1" }), method: "POST", path: "/commands/redemption.resend", body: { redemptionId: "rdm_1" } },
  { operationId: "redemptionCancel", call: (c) => c.commands.redemptionCancel({ redemptionId: "rdm_1" }), method: "POST", path: "/commands/redemption.cancel", body: { redemptionId: "rdm_1" } },
  {
    operationId: "operationAdjust", call: (c) => c.commands.operationAdjust({ customerId: "cus_1", programId: "prg_1", counter: "stamps", amount: -1, reason: "ошибка" }),
    method: "POST", path: "/commands/operation.adjust", body: { customerId: "cus_1", programId: "prg_1", counter: "stamps", amount: -1, reason: "ошибка" },
  },
  { operationId: "staffInvite", call: (c) => c.commands.staffInvite({ role: "cashier" }), method: "POST", path: "/commands/staff.invite", body: { role: "cashier" } },
  { operationId: "createPartnerInvite", call: (c) => c.partners.createInvite(), method: "POST", path: "/commands/partnerInvite.create" },
  { operationId: "acceptPartnerInvite", call: (c) => c.partners.acceptInvite("tok_1"), method: "POST", path: "/commands/partnerInvite.accept", body: { token: "tok_1" } },
  { operationId: "broadcastSend", call: (c) => c.commands.broadcastSend({ broadcastId: "brd_1" }), method: "POST", path: "/commands/broadcast.send", body: { broadcastId: "brd_1" } },
  { operationId: "startTrial", call: (c) => c.commands.startTrial(), method: "POST", path: "/commands/trial.start" },
  {
    operationId: "cardImportCreate", call: (c) => c.commands.cardImportCreate({ programId: "prg_1", counter: "stamps", rows: [{ amount: 2 }] }),
    method: "POST", path: "/commands/cardImport.create", body: { programId: "prg_1", counter: "stamps", rows: [{ amount: 2 }] },
  },
  {
    operationId: "cardImportLink", call: (c) => c.commands.cardImportLink({ cardImportId: "cim_1" }),
    method: "POST", path: "/commands/cardImport.link", body: { cardImportId: "cim_1" },
  },
  {
    operationId: "codeBatchCreate", call: (c) => c.commands.codeBatchCreate({ programId: "prg_1", counter: "stamps", count: 12 }),
    method: "POST", path: "/commands/codeBatch.create", body: { programId: "prg_1", counter: "stamps", count: 12 },
  },
  {
    operationId: "codeBatchCancel", call: (c) => c.commands.codeBatchCancel({ codeBatchId: "cbt_1" }),
    method: "POST", path: "/commands/codeBatch.cancel", body: { codeBatchId: "cbt_1" },
  },
  {
    operationId: "createPlanPayment", call: (c) => c.commands.createPlanPayment({ offerId: "month" }),
    method: "POST", path: "/commands/planPayment.create", body: { offerId: "month" },
  },
  // Reports
  {
    operationId: "runQuery", call: (c) => c.reports.query({ dataset: "operations", measures: ["count"] }),
    method: "POST", path: "/query", body: { dataset: "operations", measures: ["count"] },
  },
  {
    operationId: "runExport", call: (c) => c.reports.exportCsv({ dataset: "customers" }),
    method: "POST", path: "/export", body: { dataset: "customers", format: "csv" },
    response: () => new Response("id\ncus_1\n", { status: 200, headers: { "content-type": "text/csv" } }),
  },
  // Test-support extension
  { operationId: "testReset", call: (c) => c.testSupport.reset(), method: "POST", path: "/_test/reset", response: () => empty(204) },
  { operationId: "testCreateBusiness", call: (c) => c.testSupport.createBusiness({ name: "A" }), method: "POST", path: "/_test/businesses", body: { name: "A" } },
  {
    operationId: "testCreateStaffSession", call: (c) => c.testSupport.createStaffSession({ businessId: "biz_1", role: "owner" }),
    method: "POST", path: "/_test/staff-sessions", body: { businessId: "biz_1", role: "owner" },
  },
  { operationId: "testSetClock", call: (c) => c.testSupport.setClock(60), method: "POST", path: "/_test/clock", body: { offsetSeconds: 60 } },
  {
    operationId: "testSocialAuthorize", call: (c) => c.testSupport.socialAuthorize({ state: "s".repeat(43), subject: "u1", email: "u1@b.ru" }),
    method: "POST", path: "/_test/social/authorize", body: { state: "s".repeat(43), subject: "u1", email: "u1@b.ru" },
  },
  {
    operationId: "testSettlePlanPayment", call: (c) => c.testSupport.settlePlanPayment("pay_1", "canceled"),
    method: "POST", path: "/_test/plan-payments/pay_1/settle", body: { result: "canceled" },
  },
  { operationId: "testListNotifications", call: (c) => c.testSupport.notifications({ customerId: "cus_1" }), method: "GET", path: "/_test/notifications?customerId=cus_1" },
  // Wallet passes: the Apple Wallet web service is called by devices; the SDK covers it for conformance.
  { operationId: "downloadApplePass", call: (c) => c.walletApple.download("tok/1"), method: "GET", path: "/wallet/apple/download/tok%2F1", response: pkpass },
  {
    operationId: "registerApplePassDevice", call: (c) => c.walletApple.register({ device: "dev1", passType: "pass.test", serial: "wps_1", authToken: "a".repeat(32) }, { pushToken: "p1" }),
    method: "POST", path: "/wallet/apple/v1/devices/dev1/registrations/pass.test/wps_1", body: { pushToken: "p1" }, response: () => empty(201),
  },
  {
    operationId: "unregisterApplePassDevice", call: (c) => c.walletApple.unregister({ device: "dev1", passType: "pass.test", serial: "wps_1", authToken: "a".repeat(32) }),
    method: "DELETE", path: "/wallet/apple/v1/devices/dev1/registrations/pass.test/wps_1", response: () => empty(200),
  },
  {
    operationId: "listApplePassSerials", call: (c) => c.walletApple.serials("dev1", "pass.test", { passesUpdatedSince: "42" }),
    method: "GET", path: "/wallet/apple/v1/devices/dev1/registrations/pass.test?passesUpdatedSince=42",
  },
  {
    operationId: "getApplePass", call: (c) => c.walletApple.pass({ passType: "pass.test", serial: "wps_1", authToken: "a".repeat(32) }),
    method: "GET", path: "/wallet/apple/v1/passes/pass.test/wps_1", response: pkpass,
  },
  { operationId: "logApplePass", call: (c) => c.walletApple.log({ logs: ["x"] }), method: "POST", path: "/wallet/apple/v1/log", body: { logs: ["x"] }, response: () => empty(200) },
  { operationId: "testListWalletUpdates", call: (c) => c.testSupport.walletUpdates({ customerId: "cus_1" }), method: "GET", path: "/_test/wallet-updates?customerId=cus_1" },
  { operationId: "testListEmails", call: (c) => c.testSupport.emails({ to: "a@b.ru" }), method: "GET", path: "/_test/emails?to=a%40b.ru" },
];

const streams = ["streamGuestEvents", "streamRegisterEvents"];
/** Operations used as plain URLs (`<img src>`), not called: see `images.url`. */
const urlOnly = ["getImage"];
/** Called by a provider's page through browser navigation (a form post), never by the SDK: see docs/protocol.md «Вход через провайдеров». */
const browserOnly = ["socialReturn", "socialReturnGet"];

function specOperationIds(): string[] {
  const file = fileURLToPath(new URL("../../../protocol/openapi/openapi.yaml", import.meta.url));
  const spec = parse(readFileSync(file, "utf8")) as { paths: Record<string, Record<string, { operationId?: string }>> };
  return Object.values(spec.paths).flatMap((item) => Object.values(item).map((op) => op.operationId ?? "")).filter(Boolean);
}

async function run(row: Row): Promise<{ call: Call; result: unknown }> {
  const f = fakeFetch([row.response?.() ?? ok()]);
  const c = createClient({ baseUrl: base, fetch: f.fetch });
  const result = await row.call(c);
  const call = f.calls[0];
  if (!call) throw new Error("no request");
  return { call, result };
}

describe("SDK covers every protocol operation", () => {
  it("has a row for each operationId of openapi.yaml", () => {
    const covered = new Set([...rows.map((r) => r.operationId), ...streams, ...urlOnly, ...browserOnly]);
    // Parse the spec once: re-parsing it per operation took seconds on slow CI runners.
    const specIds = new Set(specOperationIds());
    expect([...specIds].filter((id) => !covered.has(id))).toEqual([]);
    expect([...covered].filter((id) => !specIds.has(id))).toEqual([]);
  });

  it.each(rows.map((r) => [r.operationId, r] as const))("%s", async (_id, row) => {
    const { call } = await run(row);
    expect(call.init.method ?? "GET").toBe(row.method);
    expect(call.url).toBe(base + row.path);
    if (row.raw) {
      expect(call.init.body).toBeInstanceOf(Blob);
      expect(header(call, "Content-Type")).toBe(row.raw.type);
    } else if (row.body === undefined) expect(call.init.body).toBeUndefined();
    else expect(JSON.parse(String(call.init.body))).toEqual(row.body);
    const mutation = row.method !== "GET";
    expect(header(call, "Idempotency-Key") !== null).toBe(mutation);
  });
});

describe("response shapes", () => {
  it("returns undefined for 202 and 204", async () => {
    const r202 = rows.find((r) => r.operationId === "authEmailLink");
    const r204 = rows.find((r) => r.operationId === "authLogout");
    if (!r202 || !r204) throw new Error("rows");
    expect((await run(r202)).result).toBeUndefined();
    expect((await run(r204)).result).toBeUndefined();
  });

  it("returns CSV export as text", async () => {
    const row = rows.find((r) => r.operationId === "runExport");
    if (!row) throw new Error("row");
    expect((await run(row)).result).toBe("id\ncus_1\n");
  });

  it("returns JSON export as a result table", async () => {
    const f = fakeFetch([json(200, { columns: [{ name: "id", type: "string" }], rows: [["cus_1"]] })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const out = await c.reports.exportJson({ dataset: "customers" });
    expect(out.rows).toEqual([["cus_1"]]);
    expect(JSON.parse(String(f.calls[0]?.init.body))).toEqual({ dataset: "customers", format: "json" });
  });
});

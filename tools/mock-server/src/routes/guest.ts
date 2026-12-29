import { guestChannel } from "../events/hub.ts";
import { sseStream } from "../events/sse.ts";
import { clearCookie, deviceCookie } from "../platform/cookies.ts";
import { unauthenticated } from "../platform/errors.ts";
import { accepted, type Handlers, noContent, ok } from "../platform/http.ts";
import type { GuestRec, S } from "../store/store.ts";
import { guestOf, maybeDevice, maybeGuest } from "../services/access.ts";
import { deleteGuest, guestCode, patchClientAttrs, subscribePush, withdrawConsent } from "../services/guest.ts";
import { authenticationOptions, passkeyView, registrationOptions, verifyAuthentication, verifyRegistration } from "../services/passkeys.ts";
import { attachDevice, claimInstall, createInstallLink, installManifest, recoveryInfo, requestRecoveryEmail, verifyRecoveryEmail } from "../services/recovery.ts";
import { takeBagCode } from "../services/bag-codes.ts";
import { claimCardImport } from "../services/card-imports.ts";
import { sendFeedback } from "../services/feedback.ts";
import { answerSurvey } from "../services/surveys.ts";
import { joinPartner } from "../services/partners.ts";
import { guestPackEntries } from "../services/packs.ts";
import { deleteBirthday, setBirthday } from "../services/birthday.ts";
import { acceptReferral, referralLink } from "../services/referrals.ts";
import { confirm } from "../services/redemption.ts";
import { guestScan } from "../services/scan.ts";
import { completeGuest, startGuest, unlinkGuest } from "../services/social.ts";
import { cards } from "../services/views.ts";

export const guestHandlers: Handlers = {
  guestScan: (ctx) => {
    const { result, cookies } = guestScan(ctx.app, maybeDevice(ctx), (ctx.body as S["GuestScanInput"]).registerCode, ctx.secure);
    return { status: 200, body: result, cookies };
  },
  listGuestCards: (ctx) => ok(cards(ctx.app, guestOf(ctx).guest.id)),
  streamGuestEvents: (ctx) => {
    const { guest } = guestOf(ctx);
    const last = ctx.req.headers["last-event-id"];
    return sseStream(ctx.app.hub, guestChannel(guest.id), Array.isArray(last) ? last[0] : last);
  },
  createPushSubscription: (ctx) => ok(subscribePush(ctx.app, guestOf(ctx), ctx.body as S["PushSubscriptionInput"])),
  deleteMarketingConsent: (ctx) => {
    withdrawConsent(ctx.app, guestOf(ctx), ctx.params["businessId"] ?? "");
    return noContent();
  },
  createInstallLink: (ctx) => ok(createInstallLink(ctx.app, guestOf(ctx), ctx.body as S["InstallLinkInput"] | undefined)),
  getInstallManifest: (ctx) => ({ status: 200, body: installManifest(ctx.app, ctx.params["token"] ?? ""), contentType: "application/manifest+json" }),
  claimInstall: (ctx) => {
    const r = claimInstall(ctx.app, maybeDevice(ctx), (ctx.body as S["TokenInput"]).token, ctx.secure);
    return { status: 200, body: r.cards, cookies: [r.cookie] };
  },
  useBagCode: (ctx) => takeBagCode(ctx.app, maybeDevice(ctx), (ctx.body as S["BagCodeInput"]).code, ctx.secure),
  claimCardImport: (ctx) => claimCardImport(ctx.app, maybeDevice(ctx), (ctx.body as S["TokenInput"]).token, ctx.secure),
  createReferralLink: (ctx) => ok(referralLink(ctx.app, guestOf(ctx), ctx.params["customerId"] ?? "")),
  acceptReferral: (ctx) => acceptReferral(ctx.app, maybeDevice(ctx), (ctx.body as S["ReferralCodeInput"]).code, ctx.secure),
  createFeedback: (ctx) => ({
    status: 201,
    body: sendFeedback(ctx.app, guestOf(ctx), ctx.params["customerId"] ?? "", ctx.body as S["FeedbackInput"]),
  }),
  createSurveyResponse: (ctx) => ({
    status: 201,
    body: answerSurvey(ctx.app, guestOf(ctx), ctx.params["customerId"] ?? "", ctx.body as S["SurveyResponseInput"]),
  }),
  joinPartner: (ctx) =>
    ok(joinPartner(ctx.app, guestOf(ctx), ctx.params["partnerId"] ?? "", ctx.body as S["PartnerJoinInput"], ctx.req.socket.remoteAddress ?? "unknown")),
  setBirthday: (ctx) => ok(setBirthday(ctx.app, guestOf(ctx), ctx.params["customerId"] ?? "", ctx.body as S["BirthdayInput"])),
  deleteBirthday: (ctx) => {
    deleteBirthday(ctx.app, guestOf(ctx), ctx.params["customerId"] ?? "");
    return noContent();
  },
  listGuestPackEntries: (ctx) => ok(guestPackEntries(ctx.app, guestOf(ctx), ctx.params["customerId"] ?? "")),
  confirmRedemption: (ctx) => ok(confirm(ctx.app, guestOf(ctx), ctx.params["redemptionId"] ?? "", (ctx.body as S["TokenInput"]).token)),
  getGuestCode: (ctx) => ok(guestCode(ctx.app, guestOf(ctx))),
  patchGuestCustomerAttrs: (ctx) =>
    ok(patchClientAttrs(ctx.app, guestOf(ctx), ctx.params["customerId"] ?? "", (ctx.body as S["ClientAttrsPatch"]).patch)),
  deleteGuest: (ctx) => {
    deleteGuest(ctx.app, guestOf(ctx));
    return noContent([clearCookie(deviceCookie, ctx.secure)]);
  },
  getGuestRecovery: (ctx) => ok(recoveryInfo(guestOf(ctx).guest)),
  guestSocialStart: (ctx) => startGuest(ctx, ctx.params["provider"] ?? "", ctx.body as S["GuestSocialStartInput"] | undefined),
  guestSocialComplete: (ctx) => completeGuest(ctx, ctx.body as S["SocialCompleteInput"]),
  guestSocialUnlink: (ctx) => {
    unlinkGuest(ctx.app, guestOf(ctx).guest, ctx.params["provider"] ?? "");
    return noContent();
  },
  guestRecoveryEmailRequest: (ctx) => {
    requestRecoveryEmail(ctx.app, maybeGuest(ctx), ctx.body as S["EmailInput"], ctx.req.headers["accept-language"]);
    return accepted();
  },
  guestRecoveryEmailVerify: (ctx) => {
    const r = verifyRecoveryEmail(ctx.app, maybeDevice(ctx), (ctx.body as S["TokenInput"]).token, ctx.secure);
    return { status: 200, body: r.cards, cookies: [r.cookie] };
  },
  guestPasskeyRegisterOptions: async (ctx) => {
    const { guest } = guestOf(ctx);
    return ok(await registrationOptions(ctx.app, "guest-register", { id: guest.id, name: "nextcupfree guest", passkeys: guest.passkeys }, ctx.origin));
  },
  guestPasskeyRegisterVerify: async (ctx) => {
    const { guest } = guestOf(ctx);
    const passkey = await verifyRegistration(ctx.app, "guest-register", guest.id, ctx.body as S["PasskeyVerifyInput"]);
    guest.passkeys.push(passkey);
    return ok(passkeyView(passkey));
  },
  guestPasskeyLoginOptions: async (ctx) => ok(await authenticationOptions(ctx.app, "guest-login", ctx.origin)),
  guestPasskeyLoginVerify: async (ctx) => {
    let owner: GuestRec | undefined;
    await verifyAuthentication(ctx.app, "guest-login", ctx.body as S["PasskeyVerifyInput"], (id) => {
      for (const g of ctx.app.store.guests.values()) {
        const p = g.passkeys.find((k) => k.id === id);
        if (p) {
          owner = g;
          return p;
        }
      }
      return undefined;
    });
    if (!owner) throw unauthenticated("unknown passkey");
    const cookie = attachDevice(ctx.app, maybeDevice(ctx), owner, ctx.secure);
    return { status: 200, body: cards(ctx.app, owner.id), cookies: [cookie] };
  },
};

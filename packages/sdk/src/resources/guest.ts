import { type Context, enc, type EventsOptions, stream } from "./context.ts";
import type { CommandOptions } from "./commands.ts";
import type { Body, GuestEvent, Ok } from "./types.ts";

/** Guest API: called from the guest's browser with the device cookie. */
export function guest(ctx: Context) {
  const { t } = ctx;
  return {
    /** Scan a register code; sets the device cookie on the first scan, may grant welcome Stamps to a new Customer. */
    scan: (input: Body<"guestScan">): Promise<Ok<"guestScan">> => t.request("POST", "/guest/scan", { body: input }),
    /** All cards of the guest across businesses. */
    cards: (): Promise<Ok<"listGuestCards">> => t.request("GET", "/guest/cards"),
    /** Live events of the guest's Customers; reconnects with Last-Event-ID, drops duplicates. */
    events: (o: EventsOptions = {}): AsyncGenerator<GuestEvent> => stream<GuestEvent>(ctx, "/guest/events", o),
    /** Save the device's push subscription; with `consent`, also the Marketing consent of one business. */
    subscribePush: (input: Body<"createPushSubscription">): Promise<Ok<"createPushSubscription">> =>
      t.request("POST", "/guest/push-subscriptions", { body: input }),
    /** Withdraw the Marketing consent of one business. */
    withdrawConsent: (businessId: string): Promise<void> => t.request("DELETE", `/guest/consents/${enc(businessId)}`),
    /**
     * One-time Install link that carries the guest identity into a Home Screen app.
     * With `businessId` (the card the guest installs from) the manifest may carry that business's name and logo.
     */
    createInstallLink: (input?: Body<"createInstallLink">): Promise<Ok<"createInstallLink">> =>
      t.request("POST", "/guest/install-links", input === undefined ? {} : { body: input }),
    /** Web app manifest of an Install link (`application/manifest+json`). */
    installManifest: (token: string): Promise<Ok<"getInstallManifest">> => t.request("GET", `/manifest/${enc(token)}`),
    /** Claim an Install link from the installed app: binds this device to the same guest. */
    claimInstall: (input: Body<"claimInstall">): Promise<Ok<"claimInstall">> =>
      t.request("POST", "/guest/claim-install", { body: input }),
    /** Take a Card import with the token of its Claim link; returns its business and every card of the guest. */
    claimCardImport: (input: Body<"claimCardImport">): Promise<Ok<"claimCardImport">> =>
      t.request("POST", "/guest/card-imports/claim", { body: input }),
    /**
     * Use a Bag code: 1 unit of its counter without a Cashier; returns its business and every card of the guest.
     * Pass the same `idempotencyKey` when a guest without a device repeats a call whose answer was lost.
     */
    useBagCode: (input: Body<"useBagCode">, o: CommandOptions = {}): Promise<Ok<"useBagCode">> =>
      t.request("POST", "/guest/bag-codes/use", { body: input, ...(o.idempotencyKey ? { idempotencyKey: o.idempotencyKey } : {}) }),
    /** The latest 50 Pack entries of a card, newest first. */
    packEntries: (customerId: string): Promise<Ok<"listGuestPackEntries">> => t.request("GET", `/guest/customers/${enc(customerId)}/pack-entries`),
    /** Redemption confirmation with the one-time token from the notification. */
    confirmRedemption: (redemptionId: string, input: Body<"confirmRedemption">): Promise<Ok<"confirmRedemption">> =>
      t.request("POST", `/guest/redemptions/${enc(redemptionId)}/confirm`, { body: input }),
    /** Short-lived Guest code to show as a QR code. */
    code: (): Promise<Ok<"getGuestCode">> => t.request("GET", "/guest/code"),
    /** JSON Merge Patch of the `client` attrs scope of one Customer. */
    patchAttrs: (customerId: string, input: Body<"patchGuestCustomerAttrs">): Promise<Ok<"patchGuestCustomerAttrs">> =>
      t.request("PATCH", `/guest/customers/${enc(customerId)}/attrs`, { body: input }),
    /** Stable Referral link of one Customer (`<guest app>/invite?code=<code>`); needs the plan feature `referrals`. */
    referralLink: (customerId: string): Promise<Ok<"createReferralLink">> =>
      t.request("POST", `/guest/customers/${enc(customerId)}/referral-link`),
    /** Accept a Referral link: creates the guest's card in its business; reuse the key to retry. */
    acceptReferral: (input: Body<"acceptReferral">, o: CommandOptions = {}): Promise<Ok<"acceptReferral">> =>
      t.request("POST", "/guest/referrals/accept", { body: input, ...(o.idempotencyKey ? { idempotencyKey: o.idempotencyKey } : {}) }),
    /** Private Feedback to the Owner (rating 1–5, optional reasons and text); one per Customer in 24 hours. */
    sendFeedback: (customerId: string, input: Body<"createFeedback">, o: CommandOptions = {}): Promise<Ok<"createFeedback">> =>
      t.request("POST", `/guest/customers/${enc(customerId)}/feedback`, { body: input, ...(o.idempotencyKey ? { idempotencyKey: o.idempotencyKey } : {}) }),
    /** Answer the active Survey of the business once; needs the plan feature `surveys`; reuse the key to retry. */
    answerSurvey: (customerId: string, input: Body<"createSurveyResponse">, o: CommandOptions = {}): Promise<Ok<"createSurveyResponse">> =>
      t.request("POST", `/guest/customers/${enc(customerId)}/survey-responses`, { body: input, ...(o.idempotencyKey ? { idempotencyKey: o.idempotencyKey } : {}) }),
    /**
     * Take a card at a partner of a business from its Partner offer: `customerId` is the guest's Customer at
     * the business showing the offer. Creates a Customer at the partner (with a pending Partner bonus when
     * offered) unless the guest has a card there; returns the partner's id and the guest's cards.
     */
    joinPartner: (partnerId: string, input: Body<"joinPartner">, o: CommandOptions = {}): Promise<Ok<"joinPartner">> =>
      t.request("POST", `/guest/partner-offers/${enc(partnerId)}/join`, { body: input, ...(o.idempotencyKey ? { idempotencyKey: o.idempotencyKey } : {}) }),
    /** Set the guest's birthday (day and month, with consent) in one business; needs the plan feature `birthday`. */
    setBirthday: (customerId: string, input: Body<"setBirthday">, o: CommandOptions = {}): Promise<Ok<"setBirthday">> =>
      t.request("PUT", `/guest/customers/${enc(customerId)}/birthday`, { body: input, ...(o.idempotencyKey ? { idempotencyKey: o.idempotencyKey } : {}) }),
    /** Delete the guest's birthday in one business; the yearly change limit keeps counting. */
    deleteBirthday: (customerId: string, o: CommandOptions = {}): Promise<void> =>
      t.request("DELETE", `/guest/customers/${enc(customerId)}/birthday`, o.idempotencyKey ? { idempotencyKey: o.idempotencyKey } : {}),
    /**
     * Add the card of one Customer and Program to Apple Wallet or Google Wallet (`Meta.walletProviders`).
     * Returns where to send the guest: the `.pkpass` download path (`apple`, valid until `expiresAt`) or the
     * Google save link. Repeats return the same pass; reuse the key to retry.
     */
    addWalletPass: (customerId: string, input: Body<"createWalletPass">, o: CommandOptions = {}): Promise<Ok<"createWalletPass">> =>
      t.request("POST", `/guest/customers/${enc(customerId)}/wallet-passes`, { body: input, ...(o.idempotencyKey ? { idempotencyKey: o.idempotencyKey } : {}) }),
    /** Delete the guest and every Customer, consent and subscription. */
    deleteData: (): Promise<void> => t.request("DELETE", "/guest"),

    /** Recovery of cards on a new phone; both ways are optional for the guest. */
    recovery: {
      get: (): Promise<Ok<"getGuestRecovery">> => t.request("GET", "/guest/recovery"),
      passkeyRegisterOptions: (): Promise<Ok<"guestPasskeyRegisterOptions">> =>
        t.request("POST", "/guest/recovery/passkey/register/options"),
      passkeyRegisterVerify: (input: Body<"guestPasskeyRegisterVerify">): Promise<Ok<"guestPasskeyRegisterVerify">> =>
        t.request("POST", "/guest/recovery/passkey/register/verify", { body: input }),
      passkeyLoginOptions: (): Promise<Ok<"guestPasskeyLoginOptions">> => t.request("POST", "/guest/recovery/passkey/login/options"),
      passkeyLoginVerify: (input: Body<"guestPasskeyLoginVerify">): Promise<Ok<"guestPasskeyLoginVerify">> =>
        t.request("POST", "/guest/recovery/passkey/login/verify", { body: input }),
      /** Always 202, whether or not the address is linked. */
      requestEmail: (input: Body<"guestRecoveryEmailRequest">): Promise<void> =>
        t.request("POST", "/guest/recovery/email", { body: input }),
      verifyEmail: (input: Body<"guestRecoveryEmailVerify">): Promise<Ok<"guestRecoveryEmailVerify">> =>
        t.request("POST", "/guest/recovery/email/verify", { body: input }),
      /** «Привязать кабинет»: link a provider account or recover the cards linked to it. */
      social: {
        /** Returns the provider page to send the browser to; sets the `ncf_social` binding cookie. */
        start: (provider: string, input?: Body<"guestSocialStart">): Promise<Ok<"guestSocialStart">> =>
          t.request("POST", `/guest/recovery/social/${enc(provider)}/start`, input === undefined ? {} : { body: input }),
        /** `state` and the other callback parameters of `/social/<provider>`; reuse the key to retry. */
        complete: (input: Body<"guestSocialComplete">, o: CommandOptions = {}): Promise<Ok<"guestSocialComplete">> =>
          t.request("POST", "/guest/recovery/social/complete", { body: input, ...(o.idempotencyKey ? { idempotencyKey: o.idempotencyKey } : {}) }),
        unlink: (provider: string): Promise<void> => t.request("DELETE", `/guest/recovery/social/${enc(provider)}`),
      },
    },
  };
}

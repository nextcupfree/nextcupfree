import { beforeEach, describe, expect, it } from "vitest";
import {
  Actor,
  addWalletPass,
  admin,
  freshEmail,
  lastEmail,
  loc,
  origin,
  passCodeOf,
  protocolError,
  refusal,
  scanIn,
  serverUrl,
  skipIfNotImplemented,
  walletProviders,
  world,
  type World,
} from "../support.ts";
import { SoftAuthenticator } from "../webauthn.ts";

const tokenOf = (manifestUrl: string) => manifestUrl.split("/").pop() ?? "";
/** A token of the right shape that no server issued. */
const strangerToken = "x".repeat(43);

describe("guest recovery", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  it("serves the Install link manifest without cookies until the link is claimed", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest);
      const link = await w.guest.client.guest.createInstallLink();
      const manifest = await fetch(`${serverUrl}${link.manifestUrl}`);
      expect(manifest.status).toBe(200);
      expect(((await manifest.json()) as { id?: string }).id).toBe("/");
      expect((await fetch(`${serverUrl}/api/v1/manifest/${strangerToken}`)).status).toBe(404);

      expect(await refusal(ctx, () => new Actor("phone").client.guest.claimInstall({ token: strangerToken }))).toMatchObject({ code: "UNAUTHENTICATED" });
      await new Actor("phone").client.guest.claimInstall({ token: tokenOf(link.manifestUrl) });
      expect((await fetch(`${serverUrl}${link.manifestUrl}`)).status).toBe(404);
    }));

  it("keeps the cards when a device claims its own Install link", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await scanIn(w.a, w.guest);
      const link = await w.guest.client.guest.createInstallLink();
      const claimed = await w.guest.client.guest.claimInstall({ token: tokenOf(link.manifestUrl) });
      expect(claimed.cards.map((c) => c.customer.id)).toEqual([cid]);
      expect((await w.guest.client.guest.cards()).cards.map((c) => c.customer.id)).toEqual([cid]);
    }));

  it("keeps one live Install link when the request is replayed", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await scanIn(w.a, w.guest);
      const fixed = w.guest.with({ idempotencyKey: "install-replay-0001" });
      const first = await fixed.client.guest.createInstallLink();
      const replay = await fixed.client.guest.createInstallLink();
      expect(replay.expiresAt).toBe(first.expiresAt);

      // A server that keeps only token hashes rotates the token; the old one must stop working.
      if (replay.manifestUrl !== first.manifestUrl) {
        expect((await fetch(`${serverUrl}${first.manifestUrl}`)).status).toBe(404);
        expect(await refusal(ctx, () => new Actor("old").client.guest.claimInstall({ token: tokenOf(first.manifestUrl) }))).toMatchObject({
          code: "UNAUTHENTICATED",
        });
      }
      expect((await fetch(`${serverUrl}${replay.manifestUrl}`)).status).toBe(200);
      const claimed = await new Actor("phone").client.guest.claimInstall({ token: tokenOf(replay.manifestUrl) });
      expect(claimed.cards.map((c) => c.customer.id)).toEqual([cid]);
    }));

  it("links a recovery email once and shows it masked", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest);
      expect(await w.guest.client.guest.recovery.get()).toEqual({ passkeys: [], social: [] });

      const email = freshEmail("guest");
      await w.guest.client.guest.recovery.requestEmail({ email });
      const { token } = await lastEmail(email, "guest-recovery");
      await w.guest.client.guest.recovery.verifyEmail({ token });
      const { email: masked } = await w.guest.client.guest.recovery.get();
      expect(masked).toMatch(/\*\*\*@/);
      expect(masked).not.toBe(email);

      expect(await refusal(ctx, () => w.guest.client.guest.recovery.verifyEmail({ token }))).toMatchObject({ code: "UNAUTHENTICATED" });
      expect(await refusal(ctx, () => new Actor("phone").client.guest.recovery.verifyEmail({ token: strangerToken }))).toMatchObject({
        code: "UNAUTHENTICATED",
      });
    }));

  it("accepts a recovery email request in the app's language and with any Accept-Language", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest);
      const email = freshEmail("uz-guest");
      // The email text is in the language of Accept-Language (a server unit concern); here: the request is accepted.
      expect(await w.guest.with({ locale: "uz" }).client.guest.recovery.requestEmail({ email })).toBeUndefined();
      const { token } = await lastEmail(email, "guest-recovery");
      await w.guest.client.guest.recovery.verifyEmail({ token });
      expect((await w.guest.client.guest.recovery.get()).email).toMatch(/\*\*\*@/);

      // The header never makes the request fail: a malformed one or a list without a supported tag.
      for (const header of ["uz-Latn-UZ, ru;q=0.8", "fr-FR, *;q=0.5", ";;q=x,@@", ""]) {
        const other = new Actor("phone", { headers: { "Accept-Language": header } });
        await scanIn(w.a, other);
        const address = freshEmail("any-language");
        expect(await other.client.guest.recovery.requestEmail({ email: address })).toBeUndefined();
        expect((await lastEmail(address, "guest-recovery")).kind).toBe("guest-recovery");
      }
    }));

  it("sends nothing for an unknown address without a device", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const email = freshEmail("nobody");
      await new Actor("anonymous").client.guest.recovery.requestEmail({ email });
      expect((await admin.client.testSupport.emails({ to: email })).items).toEqual([]);
    }));

  it("keeps staff and guest passkey challenges apart", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      expect(await refusal(ctx, () => new Actor("anonymous").client.auth.passkeyRegisterOptions())).toMatchObject({ code: "UNAUTHENTICATED" });

      await scanIn(w.a, w.guest);
      const authenticator = new SoftAuthenticator(origin);
      const reg = await w.guest.client.guest.recovery.passkeyRegisterOptions();
      await w.guest.client.guest.recovery.passkeyRegisterVerify({ challengeId: reg.challengeId, credential: authenticator.create(reg.options) });

      const phone = new Actor("phone");
      const staffLogin = await phone.client.auth.passkeyLoginOptions();
      const credential = authenticator.get(staffLogin.options);
      expect(await refusal(ctx, () => phone.client.guest.recovery.passkeyLoginVerify({ challengeId: staffLogin.challengeId, credential }))).toMatchObject({
        code: "VALIDATION_FAILED",
      });
      expect(phone.has("ncf_device")).toBe(false);
    }));

  it("signs every device out when the guest deletes the data", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await scanIn(w.a, w.guest);
      const link = await w.guest.client.guest.createInstallLink();
      const phone = new Actor("phone");
      await phone.client.guest.claimInstall({ token: tokenOf(link.manifestUrl) });

      await w.guest.client.guest.deleteData();
      expect(await refusal(ctx, () => phone.client.guest.cards())).toMatchObject({ code: "UNAUTHENTICATED" });
      const { items } = await w.ownerA.client.entities.list("customer");
      expect(items.map((c) => (c as { id: string }).id)).not.toContain(cid);
    }));

  it("moves Wallet passes to the remaining Customer and voids a pass that clashes", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const providers = await walletProviders();
      if (!providers.includes("apple") || !providers.includes("google")) ctx.skip("needs both Apple and Google Wallet on this server");
      const email = freshEmail("wallet");
      const oldCid = await scanIn(w.a, w.guest);
      const oldGoogle = await passCodeOf(await addWalletPass(w.guest, oldCid, w.a.programId, "google"));
      await w.guest.client.guest.recovery.requestEmail({ email });
      await w.guest.client.guest.recovery.verifyEmail({ token: (await lastEmail(email, "guest-recovery")).token });

      const phone = new Actor("phone");
      const newCid = await scanIn(w.a, phone);
      const newGoogle = await passCodeOf(await addWalletPass(phone, newCid, w.a.programId, "google"));
      const newApple = await passCodeOf(await addWalletPass(phone, newCid, w.a.programId, "apple"));
      await phone.client.guest.recovery.requestEmail({ email });
      const merged = await phone.client.guest.recovery.verifyEmail({ token: (await lastEmail(email, "guest-recovery")).token });
      const kept = merged.cards[0]?.customer.id ?? "";

      const cashier = w.cashierA.client.registers;
      const registerId = loc(w.a, 0).registerId;
      expect((await cashier.lookup(registerId, { guestCode: newApple })).id).toBe(kept);
      const outcomes = await Promise.all(
        [oldGoogle, newGoogle].map(async (guestCode) => {
          try {
            return (await cashier.lookup(registerId, { guestCode })).id;
          } catch {
            return (await protocolError(() => cashier.lookup(registerId, { guestCode }))).code;
          }
        }),
      );
      expect(outcomes.sort()).toEqual([kept, "NOT_FOUND"].sort());
    }));
});

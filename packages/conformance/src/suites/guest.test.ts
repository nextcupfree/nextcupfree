import { beforeEach, describe, expect, it } from "vitest";
import { Actor, addWalletPass, advance, freshEmail, lastEmail, loc, origin, passCodeOf, refusal, scanIn, serverUrl, skipIfNotImplemented, walletProviders, world, type World } from "../support.ts";
import { SoftAuthenticator } from "../webauthn.ts";

describe("guest", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  const accrue = (cid: string, amount: number) =>
    w.ownerA.client.commands.accrualCreate({ customerId: cid, programId: w.a.programId, counter: "stamps", amount });
  const stampsIn = async (guest: Actor, programId = w.a.programId) => {
    const card = (await guest.client.guest.cards()).cards.find((c) => c.programs.some((p) => p.id === programId));
    return card?.customer.balances[programId]?.["stamps"];
  };
  const scansOf = async (registerId: string, cid: string) =>
    (await w.cashierA.client.registers.scans(registerId)).items.filter((s) => s.customer.id === cid).length;

  it("lists one card per business", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest);
      await scanIn(w.b, w.guest);
      const { cards } = await w.guest.client.guest.cards();
      expect(cards.map((c) => c.business.id).sort()).toEqual([w.a.businessId, w.b.businessId].sort());
      expect(await refusal(ctx, () => new Actor("anonymous").client.guest.cards())).toMatchObject({ code: "UNAUTHENTICATED" });
    }));

  it("finds a guest by Guest code and creates the Customer like a first scan", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.b, w.guest);
      const { code, expiresAt } = await w.guest.client.guest.code();
      expect(Date.parse(expiresAt) - Date.now()).toBeLessThanOrEqual(5 * 60 * 1000 + 5000);
      const registerId = loc(w.a, 0).registerId;
      const customer = await w.cashierA.client.registers.lookup(registerId, { guestCode: code });
      expect(customer.id).toBeTruthy();
      expect((await w.guest.client.guest.cards()).cards.map((c) => c.business.id)).toContain(w.a.businessId);
      expect(await scansOf(registerId, customer.id)).toBe(1);
      // Every lookup is a visit: a known Customer gets a new scan in the feed too.
      expect((await w.cashierA.client.registers.lookup(registerId, { guestCode: code })).id).toBe(customer.id);
      expect(await scansOf(registerId, customer.id)).toBe(2);

      expect(await refusal(ctx, () => w.ownerB.client.registers.lookup(registerId, { guestCode: code }))).toMatchObject({ code: "NOT_FOUND" });
      await advance(5 * 60 + 1);
      expect(await refusal(ctx, () => w.cashierA.client.registers.lookup(registerId, { guestCode: code }))).toMatchObject({ code: "NOT_FOUND" });
    }));

  it("keeps a guest scan right after a lookup apart from the lookup's scan", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.b, w.guest);
      const { code } = await w.guest.client.guest.code();
      const reg = loc(w.a, 0);
      const customer = await w.cashierA.client.registers.lookup(reg.registerId, { guestCode: code });
      const lookupScans = (await w.cashierA.client.registers.scans(reg.registerId)).items.filter((s) => s.customer.id === customer.id).map((s) => s.id);
      expect(lookupScans).toHaveLength(1);
      // A lookup has no device, so the guest's own scan within 60 seconds is a new scan, not a repeat of it.
      const own = await w.guest.client.guest.scan({ registerCode: reg.registerCode });
      expect(own.customer.id).toBe(customer.id);
      expect(lookupScans).not.toContain(own.scan.id);
      expect(await scansOf(reg.registerId, customer.id)).toBe(2);
    }));

  it("finds a guest by the Pass code of a Wallet pass only in its business, until the pass is voided", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const [provider] = await walletProviders();
      if (!provider) return ctx.skip("Wallet passes are off on this server: /meta has no walletProviders");
      const cid = await scanIn(w.a, w.guest);
      const code = await passCodeOf(await addWalletPass(w.guest, cid, w.a.programId, provider));
      expect(code).toHaveLength(26);
      const reg = loc(w.a, 0);
      const before = await scansOf(reg.registerId, cid);
      const found = await w.cashierA.client.registers.lookup(reg.registerId, { guestCode: code });
      expect(found.id).toBe(cid);
      expect(await scansOf(reg.registerId, cid)).toBe(before + 1);
      // A typed code may differ in case and carry spaces around it.
      const otherCase = code === code.toUpperCase() ? code.toLowerCase() : code.toUpperCase();
      expect((await w.cashierA.client.registers.lookup(reg.registerId, { guestCode: ` ${otherCase} ` })).id).toBe(cid);
      expect(await scansOf(reg.registerId, cid)).toBe(before + 2);

      await scanIn(w.b, w.guest);
      expect(await refusal(ctx, () => w.ownerB.client.registers.lookup(loc(w.b, 0).registerId, { guestCode: code }))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => w.cashierA.client.registers.lookup(reg.registerId, { guestCode: "z".repeat(26) }))).toMatchObject({ code: "NOT_FOUND" });
      await w.guest.client.guest.deleteData();
      expect(await refusal(ctx, () => w.cashierA.client.registers.lookup(reg.registerId, { guestCode: code }))).toMatchObject({ code: "NOT_FOUND" });
    }));

  it("joins a second device by an Install link", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await scanIn(w.a, w.guest);
      await accrue(cid, 2);
      const link = await w.guest.client.guest.createInstallLink();
      expect(link.manifestUrl).toMatch(/^\/api\/v1\/manifest\/[^/]+$/);
      const token = link.manifestUrl.split("/").pop() ?? "";

      const res = await fetch(`${serverUrl}${link.manifestUrl}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toMatch(/^application\/manifest\+json/);
      const manifest = (await res.json()) as { start_url?: string };
      expect(manifest.start_url).toContain(token);

      const phone = new Actor("phone");
      await scanIn(w.b, phone);
      const claimed = await phone.client.guest.claimInstall({ token });
      expect(claimed.cards.map((c) => c.business.id).sort()).toEqual([w.a.businessId, w.b.businessId].sort());
      expect(await stampsIn(phone)).toBe(2);
      expect((await w.guest.client.guest.cards()).cards).toHaveLength(2);
      expect(await refusal(ctx, () => new Actor("tablet").client.guest.claimInstall({ token }))).toMatchObject({ code: "UNAUTHENTICATED" });
    }));

  it("recovers cards by email and merges balances per business", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const email = freshEmail("guest");
      const oldCid = await scanIn(w.a, w.guest);
      await accrue(oldCid, 2);
      await w.guest.client.guest.recovery.requestEmail({ email });
      await w.guest.client.guest.recovery.verifyEmail({ token: (await lastEmail(email, "guest-recovery")).token });
      const recovery = await w.guest.client.guest.recovery.get();
      expect(recovery.email).toBeDefined();
      expect(recovery.email).not.toBe(email);

      const phone = new Actor("phone");
      const newCid = await scanIn(w.a, phone);
      await accrue(newCid, 1);
      await phone.client.guest.recovery.requestEmail({ email });
      const merged = await phone.client.guest.recovery.verifyEmail({ token: (await lastEmail(email, "guest-recovery")).token });
      expect(merged.cards).toHaveLength(1);
      expect(await stampsIn(phone)).toBe(3);
      expect(await stampsIn(w.guest)).toBe(3);

      const kept = merged.cards[0]?.customer.id ?? "";
      const ops = (await w.ownerA.client.entities.list("operation", { filter: [{ field: "customerId", op: "eq", value: kept }] })).items;
      expect(ops.filter((o) => (o as { kind: string }).kind === "accrual")).toHaveLength(2);
    }));

  it("recovers cards with a passkey", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await scanIn(w.a, w.guest);
      await accrue(cid, 2);
      const authenticator = new SoftAuthenticator(origin);
      const reg = await w.guest.client.guest.recovery.passkeyRegisterOptions();
      await w.guest.client.guest.recovery.passkeyRegisterVerify({ challengeId: reg.challengeId, credential: authenticator.create(reg.options) });
      expect((await w.guest.client.guest.recovery.get()).passkeys).toHaveLength(1);

      const phone = new Actor("phone");
      const login = await phone.client.guest.recovery.passkeyLoginOptions();
      const restored = await phone.client.guest.recovery.passkeyLoginVerify({ challengeId: login.challengeId, credential: authenticator.get(login.options) });
      expect(restored.cards.map((c) => c.customer.id)).toEqual([cid]);
      expect(await stampsIn(phone)).toBe(2);
    }));

  it("deletes the guest's data but keeps Operations for the business", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await scanIn(w.a, w.guest);
      const { operation } = await accrue(cid, 1);
      await w.guest.client.guest.deleteData();
      expect(await refusal(ctx, () => w.guest.client.guest.cards())).toMatchObject({ code: "UNAUTHENTICATED" });
      expect(await refusal(ctx, () => w.ownerA.client.entities.get("customer", cid))).toMatchObject({ code: "NOT_FOUND" });
      expect(await w.ownerA.client.entities.get("operation", operation.id)).toMatchObject({ id: operation.id, amount: 1 });
    }));

  it("answers a replayed data deletion with the stored result", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest);
      const saved = new Map(w.guest.jar);
      const lost = (key: string) => {
        // The first response was lost: the device still holds its old cookie.
        const retry = w.guest.with({ idempotencyKey: key });
        retry.jar.clear();
        for (const [k, v] of saved) retry.jar.set(k, v);
        return retry;
      };
      await w.guest.with({ idempotencyKey: "delete-replay-0001" }).client.guest.deleteData();

      const replay = lost("delete-replay-0001");
      await replay.client.guest.deleteData();
      expect(replay.jar.get("ncf_device")).toBe("");

      expect(await refusal(ctx, () => lost("delete-other-0002").client.guest.deleteData())).toMatchObject({ code: "UNAUTHENTICATED" });
    }));
});

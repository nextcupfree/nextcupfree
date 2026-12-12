import { beforeEach, describe, expect, it } from "vitest";
import type { Schemas } from "@nextcupfree/sdk";
import {
  Actor, admin, advance, apiUrl, freshEmail, lastEmail, loc, origin, protocolError, refusal, skipIfNotImplemented, staff, world, type World,
} from "../support.ts";
import { SoftAuthenticator } from "../webauthn.ts";

/** Signs a new business up through the email link; returns its Owner and address. */
async function signUp(name = "Новая кофейня"): Promise<{ owner: Actor; email: string; businessId: string; staffId: string }> {
  const email = freshEmail("owner");
  const owner = new Actor("owner");
  await owner.client.auth.signUp({ email, businessName: name });
  const session = await owner.client.auth.verifyEmailLink({ token: (await lastEmail(email, "sign-up")).token });
  return { owner, email, businessId: session.business.id, staffId: session.staff.id };
}

const tokenOf = (url: string) => new URL(url, origin).pathname.split("/").pop() ?? "";

describe("staff sign-in", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  it("signs a business up with an Owner on the free plan", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const email = freshEmail("anna");
      const owner = new Actor("owner");
      await owner.client.auth.signUp({ email, businessName: "Кофейня у дома", locale: "ru" });
      expect(owner.has("ncf_staff")).toBe(false);
      const mail = await lastEmail(email, "sign-up");
      const session = await owner.client.auth.verifyEmailLink({ token: mail.token });
      expect(session.staff).toMatchObject({ role: "owner", email });
      expect(session.business).toMatchObject({ name: "Кофейня у дома", plan: { quotas: { "locations.max": 1 } } });
      expect(await owner.client.auth.session()).toMatchObject({ staff: { id: session.staff.id }, business: { id: session.business.id } });
    }));

  it("answers 202 for unknown addresses and invalid invites without sending mail", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const email = freshEmail("nobody");
      expect(await admin.client.auth.emailLink({ email })).toBeUndefined();
      expect(await admin.client.auth.acceptInvite({ token: "x".repeat(32), email, displayName: "Никто" })).toBeUndefined();
      expect((await admin.client.testSupport.emails({ to: email })).items).toEqual([]);
    }));

  it("signs an existing staff member in by an email link", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { email, staffId } = await signUp();
      const laptop = new Actor("laptop");
      await laptop.client.auth.emailLink({ email });
      const session = await laptop.client.auth.verifyEmailLink({ token: (await lastEmail(email, "sign-in")).token });
      expect(session.staff.id).toBe(staffId);
    }));

  it("uses each link once and for 15 minutes", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { email } = await signUp();
      const a = new Actor("a");
      await a.client.auth.emailLink({ email });
      const token = (await lastEmail(email, "sign-in")).token;
      await a.client.auth.verifyEmailLink({ token });
      expect(await refusal(ctx, () => new Actor("b").client.auth.verifyEmailLink({ token }))).toMatchObject({ code: "UNAUTHENTICATED", status: 401 });

      await a.client.auth.emailLink({ email });
      const late = (await lastEmail(email, "sign-in")).token;
      await advance(15 * 60 + 1);
      expect(await refusal(ctx, () => a.client.auth.verifyEmailLink({ token: late }))).toMatchObject({ code: "UNAUTHENTICATED" });
    }));

  it("lets the Owner invite a Cashier to chosen locations", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const locationId = loc(w.a, 1).locationId;
      expect(await refusal(ctx, () => w.cashierA.client.commands.staffInvite({ role: "cashier" }))).toMatchObject({ code: "FORBIDDEN" });
      const invite = await w.ownerA.client.commands.staffInvite({ role: "cashier", locationIds: [locationId] });
      expect(Date.parse(invite.expiresAt) - Date.now()).toBeGreaterThan(6 * 24 * 3600 * 1000);

      const email = freshEmail("cashier");
      const newbie = new Actor("newbie");
      await newbie.client.auth.acceptInvite({ token: tokenOf(invite.inviteUrl), email, displayName: "Борис" });
      const session = await newbie.client.auth.verifyEmailLink({ token: (await lastEmail(email, "invite")).token });
      expect(session.staff).toMatchObject({ role: "cashier", displayName: "Борис", locationIds: [locationId] });
      expect(session.business.id).toBe(w.a.businessId);
      const registers = (await newbie.client.entities.list("register")).items as Array<{ id: string }>;
      expect(registers.map((r) => r.id)).toEqual([loc(w.a, 1).registerId]);
    }));

  it("ends the session on logout", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { owner } = await signUp();
      await owner.client.auth.logout();
      expect(await refusal(ctx, () => owner.client.auth.session())).toMatchObject({ code: "UNAUTHENTICATED" });
    }));

  it("refuses the session without a cookie", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      expect(await refusal(ctx, () => new Actor("anonymous").client.auth.session())).toMatchObject({ code: "UNAUTHENTICATED", status: 401 });
    }));

  it("signs an existing staff member in when they sign up again", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { email, staffId, businessId } = await signUp();
      const again = new Actor("again");
      expect(await again.client.auth.signUp({ email, businessName: "Вторая кофейня" })).toBeUndefined();
      const newest = (await admin.client.testSupport.emails({ to: email })).items[0];
      if (!newest) throw new Error("no email after the second sign-up");
      const session = await again.client.auth.verifyEmailLink({ token: newest.token ?? "" });
      expect(session.staff.id).toBe(staffId);
      expect(session.business.id).toBe(businessId);
    }));

  it("uses an invite once and lets the Owner invite another Owner", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const invite = await w.ownerA.client.commands.staffInvite({ role: "owner" });
      const token = tokenOf(invite.inviteUrl);
      const email = freshEmail("partner");
      const partner = new Actor("partner");
      await partner.client.auth.acceptInvite({ token, email, displayName: "Вера" });
      const session = await partner.client.auth.verifyEmailLink({ token: (await lastEmail(email, "invite")).token });
      expect(session.staff).toMatchObject({ role: "owner", displayName: "Вера", email });
      expect(session.staff.locationIds).toBeUndefined();
      expect(session.business.id).toBe(w.a.businessId);

      const late = freshEmail("late");
      expect(await new Actor("late").client.auth.acceptInvite({ token, email: late, displayName: "Поздний" })).toBeUndefined();
      expect((await admin.client.testSupport.emails({ to: late })).items).toEqual([]);
    }));

  it("expires an invite after 7 days", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const invite = await w.ownerA.client.commands.staffInvite({ role: "cashier" });
      await advance(7 * 24 * 3600 + 1);
      const email = freshEmail("slow");
      expect(await new Actor("slow").client.auth.acceptInvite({ token: tokenOf(invite.inviteUrl), email, displayName: "Медленный" })).toBeUndefined();
      expect((await admin.client.testSupport.emails({ to: email })).items).toEqual([]);
    }));

  it("invites only to locations of the business", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const foreign = loc(w.b, 0).locationId;
      expect(await refusal(ctx, () => w.ownerA.client.commands.staffInvite({ role: "cashier", locationIds: [] }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "locationIds" },
      });
      expect(await refusal(ctx, () => w.ownerA.client.commands.staffInvite({ role: "cashier", locationIds: [foreign] }))).toMatchObject({
        code: "NOT_FOUND",
        status: 404,
      });
    }));

  it("ends only the current session on logout", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { owner, email, staffId } = await signUp();
      const laptop = new Actor("laptop");
      await laptop.client.auth.emailLink({ email });
      await laptop.client.auth.verifyEmailLink({ token: (await lastEmail(email, "sign-in")).token });
      await owner.client.auth.logout();
      expect(await refusal(ctx, () => owner.client.auth.session())).toMatchObject({ code: "UNAUTHENTICATED" });
      expect(await laptop.client.auth.session()).toMatchObject({ staff: { id: staffId } });
    }));

  it("ends the sessions of a deleted Cashier", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cashierId = (await w.cashierA.client.auth.session()).staff.id;
      await w.ownerA.client.entities.delete("staff", cashierId);
      expect(await refusal(ctx, () => w.cashierA.client.auth.session())).toMatchObject({ code: "UNAUTHENTICATED" });
    }));

  it("signs in with a passkey", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { owner, staffId } = await signUp();
      const authenticator = new SoftAuthenticator(origin);
      const reg = await owner.client.auth.passkeyRegisterOptions();
      const passkey = await owner.client.auth.passkeyRegisterVerify({ challengeId: reg.challengeId, credential: authenticator.create(reg.options), name: "Ноутбук" });
      expect(passkey).toMatchObject({ name: "Ноутбук" });

      const laptop = new Actor("laptop");
      const login = await laptop.client.auth.passkeyLoginOptions();
      const session = await laptop.client.auth.passkeyLoginVerify({ challengeId: login.challengeId, credential: authenticator.get(login.options) });
      expect(session.staff.id).toBe(staffId);
      expect(await laptop.client.auth.session()).toMatchObject({ staff: { id: staffId } });

      const again = await laptop.client.auth.passkeyLoginOptions();
      const credential = authenticator.get(again.options);
      await laptop.client.auth.passkeyLoginVerify({ challengeId: again.challengeId, credential });
      expect(await refusal(ctx, () => laptop.client.auth.passkeyLoginVerify({ challengeId: again.challengeId, credential }))).toMatchObject({
        code: "VALIDATION_FAILED",
      });
    }));

  it("refuses a passkey nobody registered", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const stranger = new SoftAuthenticator(origin);
      const reg = await (await signUp()).owner.client.auth.passkeyRegisterOptions();
      stranger.create(reg.options);
      const laptop = new Actor("laptop");
      const login = await laptop.client.auth.passkeyLoginOptions();
      expect(await refusal(ctx, () => laptop.client.auth.passkeyLoginVerify({ challengeId: login.challengeId, credential: stranger.get(login.options) }))).toMatchObject({
        code: "UNAUTHENTICATED",
      });
    }));
});

describe("staff locale", () => {
  let w: World;
  let ownerId: string;
  let cashierId: string;
  beforeEach(async () => {
    w = await world();
    ownerId = (await w.ownerA.client.auth.session()).staff.id;
    cashierId = (await w.cashierA.client.auth.session()).staff.id;
  });

  const staffOf = async (actor: Actor, id: string) => (await actor.client.entities.get("staff", id)) as Schemas["StaffMember"];
  const patch = (actor: Actor, id: string, body: Record<string, unknown>) => actor.client.entities.update("staff", id, body as never);

  it("gives a signed-up Owner the locale of the sign-up, ru without one", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const email = freshEmail("kk-owner");
      const owner = new Actor("owner");
      await owner.client.auth.signUp({ email, businessName: "Қала кофесі", locale: "kk" });
      const session = await owner.client.auth.verifyEmailLink({ token: (await lastEmail(email, "sign-up")).token });
      expect(session.staff).toMatchObject({ role: "owner", email, locale: "kk" });
      expect((await owner.client.auth.session()).staff.locale).toBe("kk");
      expect((await staffOf(owner, session.staff.id)).locale).toBe("kk");

      const plain = freshEmail("plain-owner");
      const other = new Actor("other");
      await other.client.auth.signUp({ email: plain, businessName: "Кофейня" });
      expect((await other.client.auth.verifyEmailLink({ token: (await lastEmail(plain, "sign-up")).token })).staff.locale).toBe("ru");
    }));

  it("refuses a sign-up locale that is not a Locale", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const err = await refusal(ctx, () => new Actor("owner").client.auth.signUp({ email: freshEmail("fr"), businessName: "Café", locale: "fr" as never }));
      expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "locale" } });
    }));

  it("lets the Owner and a Cashier change their own locale", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      expect(await patch(w.ownerA, ownerId, { locale: "de" })).toMatchObject({ id: ownerId, locale: "de" });
      expect((await w.ownerA.client.auth.session()).staff.locale).toBe("de");
      expect(await patch(w.cashierA, cashierId, { locale: "uz" })).toMatchObject({ id: cashierId, role: "cashier", locale: "uz" });
      expect((await w.cashierA.client.auth.session()).staff.locale).toBe("uz");
      expect((await staffOf(w.ownerA, cashierId)).locale).toBe("uz");
      // The Owner may still change their own other fields together with the locale.
      expect(await patch(w.ownerA, ownerId, { locale: "kk", displayName: "Айгерим" })).toMatchObject({ locale: "kk", displayName: "Айгерим" });
    }));

  it("refuses a Cashier's patch of anything but the locale, before checking the value", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const before = await staffOf(w.cashierA, cashierId);
      expect(await refusal(ctx, () => patch(w.cashierA, cashierId, { displayName: "Касса" }))).toMatchObject({ code: "FORBIDDEN", status: 403 });
      expect(await refusal(ctx, () => patch(w.cashierA, cashierId, { locale: "de", displayName: "Касса" }))).toMatchObject({ code: "FORBIDDEN" });
      expect(await refusal(ctx, () => patch(w.cashierA, cashierId, { locale: "fr", role: "owner" }))).toMatchObject({ code: "FORBIDDEN" });
      expect(await staffOf(w.cashierA, cashierId)).toEqual(before);
    }));

  it("refuses a value that is not a Locale with the field, before the staff member is looked up", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const owner = await staffOf(w.ownerA, ownerId);
      const cashier = await staffOf(w.ownerA, cashierId);
      for (const [actor, id] of [
        [w.ownerA, ownerId],
        [w.cashierA, cashierId],
        [w.ownerA, cashierId],
        [w.ownerA, "stf_unknown"],
      ] as const) {
        for (const locale of ["fr", "RU", "", 1]) {
          expect(await refusal(ctx, () => patch(actor, id, { locale }))).toMatchObject({ code: "VALIDATION_FAILED", status: 400, details: { field: "locale" } });
        }
      }
      expect(await staffOf(w.ownerA, ownerId)).toEqual(owner);
      expect(await staffOf(w.ownerA, cashierId)).toEqual(cashier);
    }));

  it("answers NOT_FOUND for an unknown or foreign staff member", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      expect(await refusal(ctx, () => patch(w.ownerA, "stf_unknown", { locale: "de" }))).toMatchObject({ code: "NOT_FOUND", status: 404 });
      expect(await refusal(ctx, () => patch(w.cashierA, "stf_unknown", { locale: "de" }))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => patch(w.ownerB, cashierId, { locale: "de" }))).toMatchObject({ code: "NOT_FOUND" });
    }));

  it("refuses another staff member's locale, also from the Owner, and changes nothing of that patch", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const before = await staffOf(w.ownerA, cashierId);
      expect(await refusal(ctx, () => patch(w.ownerA, cashierId, { locale: "de" }))).toMatchObject({ code: "FORBIDDEN", status: 403 });
      expect(await refusal(ctx, () => patch(w.ownerA, cashierId, { locale: "de", displayName: "Новое имя", locationIds: [loc(w.a, 1).locationId] }))).toMatchObject({
        code: "FORBIDDEN",
      });
      expect(await staffOf(w.ownerA, cashierId)).toEqual(before);
      const owner = await staffOf(w.ownerA, ownerId);
      expect(await refusal(ctx, () => patch(w.cashierA, ownerId, { locale: owner.locale === "de" ? "en" : "de" }))).toMatchObject({ code: "FORBIDDEN" });
      expect(await staffOf(w.ownerA, ownerId)).toEqual(owner);
      // Without `locale` the Owner still changes other staff members.
      expect(await patch(w.ownerA, cashierId, { displayName: "Касса 2" })).toMatchObject({ displayName: "Касса 2", locale: before.locale });
    }));

  it("gives an invited staff member the locale of the inviting Owner", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await patch(w.ownerA, ownerId, { locale: "uz" });
      const invite = await w.ownerA.client.commands.staffInvite({ role: "cashier" });
      const email = freshEmail("uz-cashier");
      const newbie = new Actor("newbie");
      await newbie.client.auth.acceptInvite({ token: tokenOf(invite.inviteUrl), email, displayName: "Dilnoza" });
      const session = await newbie.client.auth.verifyEmailLink({ token: (await lastEmail(email, "invite")).token });
      expect(session.staff).toMatchObject({ role: "cashier", displayName: "Dilnoza", locale: "uz" });
      expect((await staffOf(w.ownerA, session.staff.id)).locale).toBe("uz");
    }));
});

describe("staff session lifetime", () => {
  const day = 86400;

  it("sets the session cookie for 30 days", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await world();
      const res = await fetch(`${apiUrl}/_test/staff-sessions`, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ businessId: w.a.businessId, role: "owner" }),
      });
      expect(res.status).toBe(200);
      const cookie = res.headers.getSetCookie().find((c) => c.startsWith("ncf_staff="));
      expect(cookie).toMatch(/;\s*Max-Age=2592000(;|$)/i);
    }));

  it("ends a session 30 days after sign-in even when it is used every day", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await world();
      const owner = await staff("owner", w.a.businessId, "owner");
      for (let i = 0; i < 29; i++) {
        await advance(day);
        expect((await owner.client.auth.session()).business.id).toBe(w.a.businessId);
      }
      await advance(day - 60);
      expect((await owner.client.auth.session()).business.id).toBe(w.a.businessId);
      await advance(60);
      expect((await protocolError(() => owner.client.auth.session())).code).toBe("UNAUTHENTICATED");
      const again = await staff("owner", w.a.businessId, "owner");
      expect((await again.client.auth.session()).business.id).toBe(w.a.businessId);
    }));
});

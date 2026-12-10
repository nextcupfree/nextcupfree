import { beforeEach, describe, expect, it } from "vitest";
import {
  Actor, admin, advance, freshEmail, freshSubject, guestSocial, lastEmail, refusal, scanIn, skipIfNotImplemented, socialCallback, socialProviders,
  socialReturn, staffSocial, startGuestSocial, startStaffSocial, throughReturn, world, type SocialAccount, type World,
} from "../support.ts";

type Ctx = { skip: (note?: string) => never };

/** Skips when the server enables no Social provider (or not the ones the tests use). */
async function needProviders(ctx: Ctx, ...wanted: string[]) {
  const enabled = await socialProviders();
  const missing = wanted.filter((p) => !enabled.includes(p));
  if (missing.length > 0) ctx.skip(`Social providers not enabled: ${missing.join(", ")}`);
}

const reasonOf = (err: { details: Record<string, unknown> }) => ({ field: err.details["field"], reason: err.details["reason"] });

/** Signs a new business up through the email link; returns its Owner and address. */
async function signUp(name = "Новая кофейня"): Promise<{ owner: Actor; email: string; staffId: string }> {
  const email = freshEmail("owner");
  const owner = new Actor("owner");
  await owner.client.auth.signUp({ email, businessName: name });
  const session = await owner.client.auth.verifyEmailLink({ token: (await lastEmail(email, "sign-up")).token });
  return { owner, email, staffId: session.staff.id };
}

describe("social sign-in: staff", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  it("links an account and signs in with it in another browser", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "yandex");
      const { owner, staffId } = await signUp();
      const account = { subject: freshSubject("ya") };
      const linked = await staffSocial(owner, "yandex", account, { intent: "link" });
      expect(linked.outcome).toBe("linked");
      expect(linked.identities?.map((i) => i.provider)).toEqual(["yandex"]);
      expect((await owner.client.auth.social.list()).identities.map((i) => i.provider)).toEqual(["yandex"]);

      const laptop = new Actor("laptop");
      const signedIn = await staffSocial(laptop, "yandex", account, { intent: "signIn" });
      expect(signedIn.outcome).toBe("signedIn");
      expect(signedIn.session?.staff.id).toBe(staffId);
      expect(await laptop.client.auth.session()).toMatchObject({ staff: { id: staffId } });
    }));

  it("refuses to sign in with an account that is not linked or belongs to a deleted Cashier", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "vk");
      const stranger = new Actor("stranger");
      const err = await refusal(ctx, () => staffSocial(stranger, "vk", { subject: freshSubject("vk") }, { intent: "signIn" }));
      expect(err.code).toBe("VALIDATION_FAILED");
      expect(reasonOf(err)).toEqual({ field: "provider", reason: "notLinked" });
      expect(stranger.has("ncf_staff")).toBe(false);

      const account = { subject: freshSubject("vk") };
      await staffSocial(w.cashierA, "vk", account, { intent: "link" });
      const cashierId = (await w.cashierA.client.auth.session()).staff.id;
      await w.ownerA.client.entities.delete("staff", cashierId);
      const again = await refusal(ctx, () => staffSocial(new Actor("later"), "vk", account, { intent: "signIn" }));
      expect(reasonOf(again)).toEqual({ field: "provider", reason: "notLinked" });
    }));

  it("keeps one account per provider and one Staff member per account", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "yandex");
      const account = { subject: freshSubject("ya") };
      await staffSocial(w.ownerA, "yandex", account, { intent: "link" });
      const again = await staffSocial(w.ownerA, "yandex", account, { intent: "link" });
      expect(again.outcome).toBe("linked");
      expect((await w.ownerA.client.auth.social.list()).identities).toHaveLength(1);

      const other = await refusal(ctx, () => staffSocial(w.ownerA, "yandex", { subject: freshSubject("ya") }, { intent: "link" }));
      expect(reasonOf(other)).toEqual({ field: "provider", reason: "alreadyLinked" });
      const elsewhere = await refusal(ctx, () => staffSocial(w.ownerB, "yandex", account, { intent: "link" }));
      expect(reasonOf(elsewhere)).toEqual({ field: "provider", reason: "linkedElsewhere" });
      expect((await w.ownerB.client.auth.social.list()).identities).toEqual([]);
    }));

  it("links only for the Staff member who started it", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "yandex");
      expect(await refusal(ctx, () => new Actor("anonymous").client.auth.social.start("yandex", { intent: "link" }))).toMatchObject({ code: "UNAUTHENTICATED" });
      const state = await startStaffSocial(w.ownerA, "yandex", { intent: "link" });
      // Another Staff member's browser that holds the same binding cookie.
      const intruder = w.ownerB.with({});
      intruder.jar.set("ncf_social", w.ownerA.jar.get("ncf_social") ?? "");
      const err = await refusal(ctx, async () => intruder.client.auth.social.complete(await socialCallback(state, { subject: freshSubject("ya") })));
      expect(reasonOf(err)).toEqual({ field: "state", reason: "invalid" });
    }));

  it("signs a business up with a verified provider email and signs in with the account later", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "yandex");
      const email = freshEmail("ya-owner");
      const account = { subject: freshSubject("ya"), email };
      const owner = new Actor("owner");
      const out = await staffSocial(owner, "yandex", account, { intent: "signUp", businessName: "Кофейня через Яндекс", locale: "uz" });
      expect(out.outcome).toBe("signedIn");
      expect(out.session?.staff).toMatchObject({ role: "owner", email, locale: "uz" });
      expect(out.session?.business).toMatchObject({ name: "Кофейня через Яндекс" });
      expect((await owner.client.auth.social.list()).identities.map((i) => i.provider)).toEqual(["yandex"]);

      const later = await staffSocial(new Actor("laptop"), "yandex", account, { intent: "signIn" });
      expect(later.session?.staff.id).toBe(out.session?.staff.id);
    }));

  it("refuses a sign-up whose provider email belongs to a Staff member", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "yandex");
      const { email } = await signUp();
      const err = await refusal(ctx, () =>
        staffSocial(new Actor("owner"), "yandex", { subject: freshSubject("ya"), email }, { intent: "signUp", businessName: "Вторая кофейня" }),
      );
      expect(reasonOf(err)).toEqual({ field: "email", reason: "taken" });
    }));

  it("continues a sign-up by email when the typed email differs or the provider has none", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "vk", "telegram");
      const typed = freshEmail("typed");
      const vk = { subject: freshSubject("vk"), email: freshEmail("vk") };
      const owner = new Actor("owner");
      const out = await staffSocial(owner, "vk", vk, { intent: "signUp", businessName: "Кофейня VK", email: typed, locale: "de" });
      expect(out).toMatchObject({ outcome: "checkEmail" });
      expect(owner.has("ncf_staff")).toBe(false);
      const session = await owner.client.auth.verifyEmailLink({ token: (await lastEmail(typed, "sign-up")).token });
      expect(session.staff).toMatchObject({ role: "owner", email: typed, locale: "de" });
      const viaVk = await staffSocial(new Actor("laptop"), "vk", vk, { intent: "signIn" });
      expect(viaVk.session?.staff.id).toBe(session.staff.id);

      const tgEmail = freshEmail("tg");
      const tg = { subject: freshSubject("tg") };
      const tgOwner = new Actor("tg-owner");
      expect(await staffSocial(tgOwner, "telegram", tg, { intent: "signUp", businessName: "Кофейня TG", email: tgEmail })).toMatchObject({ outcome: "checkEmail" });
      const tgSession = await tgOwner.client.auth.verifyEmailLink({ token: (await lastEmail(tgEmail, "sign-up")).token });
      const viaTg = await staffSocial(new Actor("tg-laptop"), "telegram", tg, { intent: "signIn" });
      expect(viaTg.session?.staff.id).toBe(tgSession.staff.id);
    }));

  it("requires an email for a sign-up without a verified provider email and a business name for every sign-up", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "yandex", "telegram");
      const atStart = await refusal(ctx, () => new Actor("owner").client.auth.social.start("telegram", { intent: "signUp", businessName: "Кофейня" }));
      expect(atStart.code).toBe("VALIDATION_FAILED");
      expect(reasonOf(atStart)).toEqual({ field: "email", reason: "required" });

      const noName = await refusal(ctx, () => new Actor("owner").client.auth.social.start("yandex", { intent: "signUp" }));
      expect(noName).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "businessName" } });

      const unverified = { subject: freshSubject("ya"), email: freshEmail("ya"), emailVerified: false };
      const err = await refusal(ctx, () => staffSocial(new Actor("owner"), "yandex", unverified, { intent: "signUp", businessName: "Кофейня" }));
      expect(reasonOf(err)).toEqual({ field: "email", reason: "required" });
      const none = await refusal(ctx, () => staffSocial(new Actor("owner"), "yandex", { subject: freshSubject("ya") }, { intent: "signUp", businessName: "Кофейня" }));
      expect(reasonOf(none)).toEqual({ field: "email", reason: "required" });
    }));

  it("refuses a sign-up with an account linked to a Staff member", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "yandex");
      const account = { subject: freshSubject("ya"), email: freshEmail("ya") };
      await staffSocial(w.ownerA, "yandex", account, { intent: "link" });
      const err = await refusal(ctx, () => staffSocial(new Actor("owner"), "yandex", account, { intent: "signUp", businessName: "Кофейня" }));
      expect(reasonOf(err)).toEqual({ field: "provider", reason: "linkedElsewhere" });
    }));

  it("unlinks an account", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "telegram");
      const account = { subject: freshSubject("tg") };
      await staffSocial(w.ownerA, "telegram", account, { intent: "link" });
      await w.ownerA.client.auth.social.unlink("telegram");
      await w.ownerA.client.auth.social.unlink("telegram");
      expect((await w.ownerA.client.auth.social.list()).identities).toEqual([]);
      const err = await refusal(ctx, () => staffSocial(new Actor("laptop"), "telegram", account, { intent: "signIn" }));
      expect(reasonOf(err)).toEqual({ field: "provider", reason: "notLinked" });
    }));
});

describe("social sign-in: states", () => {
  beforeEach(async () => {
    await world();
  });

  it("uses a state once, in the browser that started it and for 10 minutes", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "yandex");
      const { owner } = await signUp();
      const account = { subject: freshSubject("ya") };
      await staffSocial(owner, "yandex", account, { intent: "link" });

      const browser = new Actor("browser");
      const state = await startStaffSocial(browser, "yandex", { intent: "signIn" });
      expect(browser.has("ncf_social")).toBe(true);
      const callback = await socialCallback(state, account);
      const other = await refusal(ctx, () => new Actor("other").client.auth.social.complete(callback));
      expect(reasonOf(other)).toEqual({ field: "state", reason: "invalid" });
      // The failed attempt took the state.
      expect(reasonOf(await refusal(ctx, () => browser.client.auth.social.complete(callback)))).toEqual({ field: "state", reason: "invalid" });

      const fresh = new Actor("fresh");
      const used = await startStaffSocial(fresh, "yandex", { intent: "signIn" });
      const usedCallback = await socialCallback(used, account);
      const first = await fresh.with({ idempotencyKey: "social-replay-0001" }).client.auth.social.complete(usedCallback);
      expect(first.outcome).toBe("signedIn");
      // The answer was lost: the browser retries with the same key and has no session cookie yet.
      expect(await fresh.with({ idempotencyKey: "social-replay-0001" }).client.auth.social.complete(usedCallback)).toEqual(first);
      expect(reasonOf(await refusal(ctx, () => fresh.client.auth.social.complete(usedCallback)))).toEqual({ field: "state", reason: "invalid" });

      const slow = new Actor("slow");
      const late = await startStaffSocial(slow, "yandex", { intent: "signIn" });
      const lateCallback = await socialCallback(late, account);
      await advance(601);
      expect(reasonOf(await refusal(ctx, () => slow.client.auth.social.complete(lateCallback)))).toEqual({ field: "state", reason: "invalid" });
    }));

  it("rejects parameters the provider did not issue", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "vk");
      const browser = new Actor("browser");
      const state = await startStaffSocial(browser, "vk", { intent: "signIn" });
      const err = await refusal(ctx, () => browser.client.auth.social.complete({ state, params: { code: "not-issued-by-the-provider" } }));
      expect(reasonOf(err)).toEqual({ field: "params", reason: "providerRejected" });
    }));

  it("answers NOT_FOUND for a provider that is not enabled", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "yandex");
      expect(await refusal(ctx, () => new Actor("x").client.auth.social.start("myspace", { intent: "signIn" }))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => new Actor("x").client.guest.recovery.social.start("myspace"))).toMatchObject({ code: "NOT_FOUND" });
    }));

  it("keeps staff and guest states apart", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "yandex");
      const browser = new Actor("browser");
      const staffState = await startStaffSocial(browser, "yandex", { intent: "signIn" });
      const err = await refusal(ctx, async () => browser.client.guest.recovery.social.complete(await socialCallback(staffState, { subject: freshSubject("ya") })));
      expect(reasonOf(err)).toEqual({ field: "state", reason: "invalid" });
      const guestState = await startGuestSocial(browser, "yandex");
      const err2 = await refusal(ctx, async () => browser.client.auth.social.complete(await socialCallback(guestState, { subject: freshSubject("ya") })));
      expect(reasonOf(err2)).toEqual({ field: "state", reason: "invalid" });
    }));

  it("lists only well-formed provider ids in the metadata", async () => {
    for (const p of await socialProviders()) expect(p).toMatch(/^[a-z][a-z0-9-]{1,31}$/);
  });
});

describe("social sign-in: guest «Привязать кабинет»", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  const accrue = (cid: string, amount: number) =>
    w.ownerA.client.commands.accrualCreate({ customerId: cid, programId: w.a.programId, counter: "stamps", amount });
  const stampsIn = async (guest: Actor) => {
    const card = (await guest.client.guest.cards()).cards.find((c) => c.business.id === w.a.businessId);
    return card?.customer.balances[w.a.programId]?.["stamps"];
  };

  it("links an account on the card and recovers the cards on a new phone", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "telegram");
      const cid = await scanIn(w.a, w.guest);
      await accrue(cid, 2);
      const account: SocialAccount = { subject: freshSubject("tg") };
      const linked = await guestSocial(w.guest, "telegram", account, `/c/${w.a.businessId}`);
      expect(linked).toMatchObject({ outcome: "linked", returnTo: `/c/${w.a.businessId}` });
      expect(linked.cards.map((c) => c.customer.id)).toEqual([cid]);
      expect((await w.guest.client.guest.recovery.get()).social.map((s) => s.provider)).toEqual(["telegram"]);
      expect((await guestSocial(w.guest, "telegram", account)).outcome).toBe("linked");
      expect((await w.guest.client.guest.recovery.get()).social).toHaveLength(1);

      const phone = new Actor("phone");
      const restored = await guestSocial(phone, "telegram", account);
      expect(restored.outcome).toBe("joined");
      expect(phone.has("ncf_device")).toBe(true);
      expect(restored.cards.map((c) => c.customer.id)).toEqual([cid]);
      expect(await stampsIn(phone)).toBe(2);
    }));

  it("merges the cards of a phone that already has its own", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "yandex");
      const oldCid = await scanIn(w.a, w.guest);
      await accrue(oldCid, 2);
      const account = { subject: freshSubject("ya") };
      await guestSocial(w.guest, "yandex", account);

      const phone = new Actor("phone");
      const newCid = await scanIn(w.a, phone);
      await accrue(newCid, 1);
      const merged = await guestSocial(phone, "yandex", account);
      expect(merged.outcome).toBe("joined");
      expect(merged.cards).toHaveLength(1);
      expect(await stampsIn(phone)).toBe(3);
      expect(await stampsIn(w.guest)).toBe(3);
    }));

  it("refuses an account that is not linked on a browser without cards", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "vk");
      const phone = new Actor("phone");
      const err = await refusal(ctx, () => guestSocial(phone, "vk", { subject: freshSubject("vk") }));
      expect(err.code).toBe("VALIDATION_FAILED");
      expect(reasonOf(err)).toEqual({ field: "provider", reason: "notLinked" });
      expect(phone.has("ncf_device")).toBe(false);
    }));

  it("keeps one account of each provider per guest", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "telegram");
      await scanIn(w.a, w.guest);
      await guestSocial(w.guest, "telegram", { subject: freshSubject("tg") });
      const err = await refusal(ctx, () => guestSocial(w.guest, "telegram", { subject: freshSubject("tg") }));
      expect(reasonOf(err)).toEqual({ field: "provider", reason: "alreadyLinked" });
    }));

  it("completes only on the device that started it and returns only to app paths", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "telegram");
      await scanIn(w.a, w.guest);
      const state = await startGuestSocial(w.guest, "telegram");
      const phone = new Actor("phone");
      await scanIn(w.a, phone);
      phone.jar.set("ncf_social", w.guest.jar.get("ncf_social") ?? "");
      const err = await refusal(ctx, async () => phone.client.guest.recovery.social.complete(await socialCallback(state, { subject: freshSubject("tg") })));
      expect(reasonOf(err)).toEqual({ field: "state", reason: "invalid" });

      const bad = await refusal(ctx, () => w.guest.client.guest.recovery.social.start("telegram", { returnTo: "//evil.example/" }));
      expect(bad).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "returnTo" } });
    }));

  it("unlinks an account and forgets it with the guest's data", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "telegram", "yandex");
      await scanIn(w.a, w.guest);
      const tg = { subject: freshSubject("tg") };
      const ya = { subject: freshSubject("ya") };
      await guestSocial(w.guest, "telegram", tg);
      await guestSocial(w.guest, "yandex", ya);
      await w.guest.client.guest.recovery.social.unlink("telegram");
      expect((await w.guest.client.guest.recovery.get()).social.map((s) => s.provider)).toEqual(["yandex"]);
      expect(reasonOf(await refusal(ctx, () => guestSocial(new Actor("phone"), "telegram", tg)))).toEqual({ field: "provider", reason: "notLinked" });

      await w.guest.client.guest.deleteData();
      expect(reasonOf(await refusal(ctx, () => guestSocial(new Actor("phone2"), "yandex", ya)))).toEqual({ field: "provider", reason: "notLinked" });
    }));

  it("moves accounts to the recovered guest, which keeps its own per provider", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "telegram", "yandex");
      await scanIn(w.a, w.guest);
      const tgOld = { subject: freshSubject("tg-old") };
      await guestSocial(w.guest, "telegram", tgOld);

      const phone = new Actor("phone");
      await scanIn(w.a, phone);
      const tgNew = { subject: freshSubject("tg-new") };
      const yaNew = { subject: freshSubject("ya-new") };
      await guestSocial(phone, "telegram", tgNew);
      await guestSocial(phone, "yandex", yaNew);

      expect((await guestSocial(phone, "telegram", tgOld)).outcome).toBe("joined");
      expect((await w.guest.client.guest.recovery.get()).social.map((s) => s.provider).sort()).toEqual(["telegram", "yandex"]);
      expect(reasonOf(await refusal(ctx, () => guestSocial(new Actor("x"), "telegram", tgNew)))).toEqual({ field: "provider", reason: "notLinked" });
      expect((await guestSocial(new Actor("y"), "yandex", yaNew)).outcome).toBe("joined");
    }));

  it("does not let the test extension authorize a state it did not issue", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "telegram");
      expect(await refusal(ctx, () => admin.client.testSupport.socialAuthorize({ state: "x".repeat(43), subject: "nobody" }))).toMatchObject({ code: "NOT_FOUND" });
    }));
});

describe("social sign-in: Google and Apple", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  it("signs a business up with Google's verified email and continues by email when another one is typed", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "google");
      const email = freshEmail("google-owner");
      const account = { subject: freshSubject("g"), email };
      const owner = new Actor("owner");
      const out = await staffSocial(owner, "google", account, { intent: "signUp", businessName: "Кофейня через Google", locale: "en" });
      expect(out.outcome).toBe("signedIn");
      expect(out.session?.staff).toMatchObject({ role: "owner", email, locale: "en" });
      expect((await owner.client.auth.social.list()).identities.map((i) => i.provider)).toEqual(["google"]);
      const later = await staffSocial(new Actor("laptop"), "google", account, { intent: "signIn" });
      expect(later.session?.staff.id).toBe(out.session?.staff.id);

      const typed = freshEmail("typed");
      const other = new Actor("other");
      const viaTyped = await staffSocial(other, "google", { subject: freshSubject("g"), email: freshEmail("g") }, { intent: "signUp", businessName: "Кофейня", email: typed });
      expect(viaTyped).toMatchObject({ outcome: "checkEmail" });
      expect(other.has("ncf_staff")).toBe(false);
      expect((await lastEmail(typed, "sign-up")).token).toBeTruthy();
    }));

  it("signs a business up with Apple's email through the form return and signs in with it later", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "apple");
      const email = freshEmail("apple-owner");
      const account = { subject: freshSubject("apple"), email };
      const owner = new Actor("owner");
      const out = await staffSocial(owner, "apple", account, { intent: "signUp", businessName: "Кофейня через Apple" });
      expect(out.outcome).toBe("signedIn");
      expect(out.session?.staff).toMatchObject({ role: "owner", email });
      expect((await owner.client.auth.social.list()).identities.map((i) => i.provider)).toEqual(["apple"]);
      const later = await staffSocial(new Actor("laptop"), "apple", account, { intent: "signIn" });
      expect(later.session?.staff.id).toBe(out.session?.staff.id);
    }));

  it("links Apple on the card through the form return and recovers the cards with it", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "apple");
      const cid = await scanIn(w.a, w.guest);
      const account: SocialAccount = { subject: freshSubject("apple") };
      expect(await guestSocial(w.guest, "apple", account, `/c/${w.a.businessId}`)).toMatchObject({ outcome: "linked", returnTo: `/c/${w.a.businessId}` });
      const phone = new Actor("phone");
      const restored = await guestSocial(phone, "apple", account);
      expect(restored.outcome).toBe("joined");
      expect(restored.cards.map((c) => c.customer.id)).toEqual([cid]);
    }));

  it("sends the form answer back to the app with only state, code and error", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "apple");
      const browser = new Actor("browser");
      const state = await startStaffSocial(browser, "apple", { intent: "signIn" });
      const cb = await socialCallback(state, { subject: freshSubject("apple") });
      expect(cb.params["code"]).toBeTruthy();
      const fields = { ...cb.params, state, user: JSON.stringify({ name: { firstName: "Иван" }, email: "ivan@example.com" }), id_token: "x.y.z", foo: "bar" };
      for (const [app, method] of [["staff", "POST"], ["guest", "POST"], ["staff", "GET"]] as const) {
        const back = await socialReturn("apple", app, fields, { method });
        expect(back.status, `${method} ${app}`).toBe(303);
        expect(back.location?.pathname).toBe("/social/apple");
        expect([...(back.location?.searchParams.keys() ?? [])].sort()).toEqual(["code", "state"]);
        expect(back.location?.searchParams.get("state")).toBe(state);
      }
      // What the app gets completes the sign-in as usual (here: the account is not linked).
      const err = await refusal(ctx, async () => browser.client.auth.social.complete(await throughReturn("apple", "staff", cb)));
      expect(reasonOf(err)).toEqual({ field: "provider", reason: "notLinked" });
    }));

  it("sends the guest and the staff member back to different apps", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "apple");
      const guest = await socialReturn("apple", "guest", { state: "s".repeat(43), code: "c" });
      const staff = await socialReturn("apple", "staff", { state: "s".repeat(43), code: "c" });
      expect(guest.status).toBe(303);
      expect(staff.status).toBe(303);
      expect(guest.location?.origin).not.toBe(staff.location?.origin);
      expect(guest.location?.pathname).toBe("/social/apple");
      expect(staff.location?.pathname).toBe("/social/apple");
    }));

  it("passes the provider's refusal on to complete, which refuses it", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "apple");
      const browser = new Actor("browser");
      const state = await startStaffSocial(browser, "apple", { intent: "signIn" });
      const back = await socialReturn("apple", "staff", { state, error: "user_cancelled_authorize" });
      expect(back.status).toBe(303);
      expect(back.location?.searchParams.get("error")).toBe("user_cancelled_authorize");
      const err = await refusal(ctx, () => browser.client.auth.social.complete({ state, params: { error: "user_cancelled_authorize" } }));
      expect(reasonOf(err)).toEqual({ field: "params", reason: "providerRejected" });
    }));

  it("answers NOT_FOUND for a provider that does not answer with a form, an unknown provider or app", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "apple", "google");
      const fields = { state: "s".repeat(43), code: "c" };
      for (const [provider, app] of [["google", "staff"], ["myspace", "guest"], ["apple", "cashier"]] as const) {
        const back = await socialReturn(provider, app, fields);
        expect(back.status, `${provider} ${app}`).toBe(404);
        expect(back.error?.code).toBe("NOT_FOUND");
        expect(back.location).toBeNull();
      }
    }));

  it("refuses fields over 4096 characters and bodies over 16 KB", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "apple");
      const long = await socialReturn("apple", "staff", { state: "s".repeat(43), code: "c".repeat(4097) });
      expect(long.status).toBe(400);
      expect(long.error?.code).toBe("VALIDATION_FAILED");
      const big = await socialReturn("apple", "staff", {}, { body: `state=${"s".repeat(43)}&user=${"u".repeat(17 * 1024)}` });
      expect(big.status).toBe(400);
      expect(big.error?.code).toBe("VALIDATION_FAILED");
    }));

  it("takes the provider's Origin only on the return path", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await needProviders(ctx, "apple");
      expect((await socialReturn("apple", "staff", { state: "s".repeat(43) }, { origin: "https://evil.example" })).status).toBe(303);
      expect((await socialReturn("apple", "staff", { state: "s".repeat(43) }, { origin: null })).status).toBe(303);
      const elsewhere = new Actor("apple-page", { origin: "https://appleid.apple.com" });
      expect(await refusal(ctx, () => elsewhere.client.auth.social.start("apple", { intent: "signIn" }))).toMatchObject({ code: "FORBIDDEN" });
    }));
});

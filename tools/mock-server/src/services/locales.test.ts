// Where the mock takes the language of a text from (docs/protocol.md «Языки»): the Owner's locale for
// the business's texts, the recipient's or the sign-up's for staff emails, Accept-Language for recovery.
import { describe, expect, it } from "vitest";
import { App } from "../app.ts";
import { loadConfig } from "../platform/config.ts";
import type { StaffCaller } from "./access.ts";
import { acceptInvite, emailLink, invite, signUp, verifyEmailLink } from "./auth.ts";
import { updateEntity } from "./entities.ts";
import { businessLocale } from "./locales.ts";
import { requestRecoveryEmail } from "./recovery.ts";
import { createStaffSession, createTestBusiness } from "./test-support.ts";

function setup() {
  const app = new App(loadConfig({}));
  const { businessId } = createTestBusiness(app, { name: "A" });
  const caller = (role: "owner" | "cashier"): StaffCaller => {
    const { staff } = createStaffSession(app, { businessId, role }, false);
    return { staff, business: app.store.businesses.get(businessId)!, viewer: role };
  };
  const tick = () => app.clock.setOffset(app.clock.offsetSeconds + 1);
  const lastEmail = () => app.store.emails[0]!;
  return { app, businessId, caller, tick, lastEmail };
}

describe("businessLocale", () => {
  it("is the locale of the earliest Owner, and follows their change", () => {
    const { app, businessId, caller, tick } = setup();
    expect(businessLocale(app, businessId, "test")).toBe("ru");
    const cashier = caller("cashier");
    updateEntity(app, cashier, "staff", cashier.staff.id, { locale: "de" });
    tick();
    const first = caller("owner");
    tick();
    const second = caller("owner");
    updateEntity(app, second, "staff", second.staff.id, { locale: "en" });
    expect(businessLocale(app, businessId, "test")).toBe("ru");
    updateEntity(app, first, "staff", first.staff.id, { locale: "kk" });
    expect(businessLocale(app, businessId, "test")).toBe("kk");
    // The earliest Owner made a Cashier: the next Owner's locale.
    updateEntity(app, second, "staff", first.staff.id, { role: "cashier" });
    expect(businessLocale(app, businessId, "test")).toBe("en");
  });
});

describe("email locales", () => {
  it("writes the sign-up email and the new Owner in the sign-up locale, sign-in in the recipient's", () => {
    const { app, lastEmail } = setup();
    signUp(app, { email: "kk@example.test", businessName: "Қала", locale: "kk" });
    expect(lastEmail()).toMatchObject({ kind: "sign-up", locale: "kk" });
    const { session } = verifyEmailLink(app, lastEmail().token!, false);
    expect(session.staff.locale).toBe("kk");
    emailLink(app, { email: "kk@example.test" });
    expect(lastEmail()).toMatchObject({ kind: "sign-in", locale: "kk" });
    signUp(app, { email: "kk@example.test", businessName: "Again", locale: "de" });
    expect(lastEmail()).toMatchObject({ kind: "sign-in", locale: "kk" });
    signUp(app, { email: "plain@example.test", businessName: "Plain" });
    expect(lastEmail()).toMatchObject({ kind: "sign-up", locale: "ru" });
  });

  it("writes the invite email in the inviting Owner's locale and gives it to the new staff member", () => {
    const { app, caller, lastEmail } = setup();
    const owner = caller("owner");
    updateEntity(app, owner, "staff", owner.staff.id, { locale: "uz" });
    const token = new URL(invite(app, owner, { role: "cashier" }).inviteUrl).pathname.split("/").pop()!;
    acceptInvite(app, { token, email: "new@example.test", displayName: "Dilnoza" });
    expect(lastEmail()).toMatchObject({ kind: "invite", locale: "uz" });
    expect(verifyEmailLink(app, lastEmail().token!, false).session.staff.locale).toBe("uz");
  });

  it("writes the recovery email in the language of Accept-Language", () => {
    const { app, lastEmail } = setup();
    const cases = [["uz-Latn-UZ, ru;q=0.8", "uz"], ["de-AT", "de"], [undefined, "ru"], ["@@", "ru"]] as const;
    for (const [i, [header, locale]] of cases.entries()) {
      const id = `gst_${i}`;
      app.store.guests.set(id, { id, email: `${id}@example.test`, passkeys: [], createdAt: app.clock.now() });
      requestRecoveryEmail(app, undefined, { email: `${id}@example.test` }, header);
      expect(lastEmail()).toMatchObject({ kind: "guest-recovery", locale });
      expect(lastEmail().text).toContain("/recover?token=");
    }
  });
});

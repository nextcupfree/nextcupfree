// Mock-only paths of partners that the conformance suite cannot reach: a recovery merge at the partner and
// the join limit per IP address (docs/protocol.md «Партнёры»).
import { describe, expect, it } from "vitest";
import { App } from "../app.ts";
import { loadConfig } from "../platform/config.ts";
import type { CustomerRec, S } from "../store/store.ts";
import type { GuestCaller, StaffCaller } from "./access.ts";
import { accrue } from "./accrual.ts";
import { acceptInvite, createInvite, joinPartner, previewInvite, updatePartner } from "./partners.ts";
import { mergeGuests } from "./recovery.ts";
import { createStaffSession, createTestBusiness } from "./test-support.ts";

function setup() {
  const app = new App(loadConfig({}));
  const a = createTestBusiness(app, { name: "A" });
  const b = createTestBusiness(app, { name: "B" });
  const owner = (businessId: string): StaffCaller => {
    const { staff } = createStaffSession(app, { businessId, role: "owner" }, false);
    return { staff, business: app.store.businesses.get(businessId)!, viewer: "owner" };
  };
  const ownerA = owner(a.businessId);
  const ownerB = owner(b.businessId);
  const guest = (id: string): GuestCaller => {
    const now = app.clock.now();
    const g = { id, passkeys: [], createdAt: now };
    app.store.guests.set(id, g);
    const device = { id: `dev-${id}`, token: `dev-${id}`, guestId: id, createdAt: now };
    app.store.devices.set(device.token, device);
    return { guest: g, device };
  };
  const customer = (guestId: string, businessId: string, createdAt = app.clock.now()): CustomerRec => {
    const c: CustomerRec = { id: `cus_${guestId}_${businessId}`, businessId, guestId, marker: "a", attrs: {}, balances: {}, balanceChangedAt: {}, createdAt, lastSeenAt: createdAt };
    app.store.customers.set(c.id, c);
    return c;
  };
  const partner = acceptInvite(app, ownerB, inviteOf(createInvite(app, ownerA)).token);
  updatePartner(app, ownerB, partner.id, { myOffer: { text: "Пекарня", bonus: { programId: b.programId, counter: "stamps", amount: 2 } } });
  const accrueB = (customerId: string) => accrue(app, ownerB, { customerId, programId: b.programId, counter: "stamps", amount: 1 });
  return { app, a, b, ownerA, ownerB, partner, guest, customer, accrueB };
}

const inviteOf = (reply: { body?: unknown }) => reply.body as S["PartnerInvite"];

describe("partner invite replay", () => {
  it("keeps the invite and its expiry and rotates the token while it is open", () => {
    const { app, ownerA, ownerB } = setup();
    const reply = createInvite(app, ownerA);
    const first = inviteOf(reply);
    app.clock.setOffset(60);
    const again = inviteOf(reply.replay!());
    expect(again.expiresAt).toBe(first.expiresAt);
    expect(again.token).not.toBe(first.token);
    expect(() => previewInvite(app, ownerB, first.token)).toThrow();
    expect(previewInvite(app, ownerB, again.token).expiresAt).toBe(first.expiresAt);
  });

  it("issues a new invite once the recorded one was replaced", () => {
    const { app, ownerA, ownerB } = setup();
    const reply = createInvite(app, ownerA);
    const first = inviteOf(reply);
    const other = inviteOf(createInvite(app, ownerA));
    app.clock.setOffset(60);
    const again = inviteOf(reply.replay!());
    expect([first.token, other.token]).not.toContain(again.token);
    expect(Date.parse(again.expiresAt)).toBeGreaterThan(Date.parse(first.expiresAt));
    expect(() => previewInvite(app, ownerB, other.token)).toThrow();
  });
});

describe("a recovery merge at the partner", () => {
  it("ends the pending bonus of a joined card merged into an older card, without an Operation", () => {
    const { app, a, b, partner, guest, customer, accrueB } = setup();
    const older = guest("older");
    const olderB = customer("older", b.businessId, 0);
    const joining = guest("joining");
    const atA = customer("joining", a.businessId);
    const joined = joinPartner(app, joining, partner.id, { customerId: atA.id }, "127.0.0.1");
    expect(joined.businessId).toBe(b.businessId);
    mergeGuests(app, joining.guest.id, older.guest.id);
    expect(app.store.customerOf(older.guest.id, b.businessId)?.id).toBe(olderB.id);
    const r = accrueB(olderB.id);
    expect((r.bonuses ?? []).filter((o) => o.kind === "partner")).toEqual([]);
  });

  it("ends the pending bonus of a joined card that survives a merge with an older card", () => {
    const { app, a, b, partner, guest, customer, accrueB } = setup();
    const older = guest("older");
    customer("older", b.businessId, 0);
    const joining = guest("joining");
    const atA = customer("joining", a.businessId);
    joinPartner(app, joining, partner.id, { customerId: atA.id }, "127.0.0.1");
    const survivor = app.store.customerOf(joining.guest.id, b.businessId)!;
    mergeGuests(app, older.guest.id, joining.guest.id);
    expect(app.store.customerOf(joining.guest.id, b.businessId)?.id).toBe(survivor.id);
    expect((accrueB(survivor.id).bonuses ?? []).filter((o) => o.kind === "partner")).toEqual([]);
  });

  it("keeps the bonus of a joined card when the other guest has no card at the partner", () => {
    const { app, a, b, partner, guest, customer, accrueB } = setup();
    const other = guest("other");
    customer("other", a.businessId, 0);
    const joining = guest("joining");
    const atA = customer("joining", a.businessId);
    joinPartner(app, joining, partner.id, { customerId: atA.id }, "127.0.0.1");
    mergeGuests(app, joining.guest.id, other.guest.id);
    const moved = app.store.customerOf(other.guest.id, b.businessId)!;
    expect((accrueB(moved.id).bonuses ?? []).filter((o) => o.kind === "partner").map((o) => o.amount)).toEqual([2]);
  });
});

describe("joinPartner", () => {
  it("is limited per IP address", () => {
    const { app, a, partner, guest, customer } = setup();
    const joining = guest("joining");
    const atA = customer("joining", a.businessId);
    let limited: unknown;
    for (let i = 0; i < 100 && !limited; i++) {
      try {
        joinPartner(app, joining, partner.id, { customerId: atA.id }, "203.0.113.7");
      } catch (err) {
        limited = err;
      }
    }
    expect(limited).toMatchObject({ code: "RATE_LIMITED" });
    expect(joinPartner(app, joining, partner.id, { customerId: atA.id }, "203.0.113.8").businessId).toBeDefined();
  });
});

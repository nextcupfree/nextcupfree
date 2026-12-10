import { describe, expect, it } from "vitest";
import { createClient } from "../index.ts";
import type { GuestPartnerOffer, Partner, PartnerInvite, PartnerJoined, PartnerOffer, PartnerPatch } from "../index.ts";
import { fakeFetch, header, json } from "../transport/test-helpers.ts";

const base = "http://s/api/v1";
const business = { id: "biz_2", name: "Пекарня", branding: false };

describe("partner invites", () => {
  it("creates an invite, previews it and accepts it with a reusable key", async () => {
    const invite: PartnerInvite = { url: "http://admin/partners/accept?token=t1", token: "t1", expiresAt: "2026-12-17T10:00:00Z" };
    const partner = { id: "prt_1", business, stats: { joined: 0, firstPurchases: 0 }, sent: 0, createdAt: "2026-12-10T10:00:00Z" } as Partner;
    const f = fakeFetch([json(200, invite), json(200, { business, expiresAt: invite.expiresAt }), json(200, partner)]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    expect(await c.partners.createInvite({ idempotencyKey: "inv-1" })).toEqual(invite);
    expect(f.calls[0]?.url).toBe(`${base}/commands/partnerInvite.create`);
    expect(header(f.calls[0]!, "Idempotency-Key")).toBe("inv-1");
    expect((await c.partners.previewInvite("t1")).business.name).toBe("Пекарня");
    expect(f.calls[1]?.url).toBe(`${base}/partner-invites/t1`);
    expect(await c.partners.acceptInvite("t1", { idempotencyKey: "acc-1" })).toEqual(partner);
    expect(JSON.parse(String(f.calls[2]?.init.body))).toEqual({ token: "t1" });
    expect(header(f.calls[2]!, "Idempotency-Key")).toBe("acc-1");
  });

  it("surfaces the quota of the other side", async () => {
    const details = { quota: "partners.max", side: "partner" };
    const f = fakeFetch([json(422, { error: { code: "QUOTA_EXCEEDED", message: "x", details } })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    await expect(c.partners.acceptInvite("t1")).rejects.toMatchObject({ code: "QUOTA_EXCEEDED", details });
  });
});

describe("guest partner offers", () => {
  it("joins a partner with an Idempotency-Key and returns the cards", async () => {
    const joined: PartnerJoined = { businessId: "biz_2", cards: [] };
    const f = fakeFetch([json(200, joined)]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    expect(await c.guest.joinPartner("prt_1", { customerId: "cus_1" }, { idempotencyKey: "join-1" })).toEqual(joined);
    expect(f.calls[0]?.url).toBe(`${base}/guest/partner-offers/prt_1/join`);
    expect(JSON.parse(String(f.calls[0]?.init.body))).toEqual({ customerId: "cus_1" });
    expect(header(f.calls[0]!, "Idempotency-Key")).toBe("join-1");
  });
});

describe("partner types", () => {
  it("exports the Partner shapes", () => {
    const offer: PartnerOffer = { text: "+2 отметки с первой покупкой", bonus: { programId: "prg_1", counter: "stamps", amount: 2 } };
    const patch: PartnerPatch = { myOffer: null };
    const guest: GuestPartnerOffer = { partnerId: "prt_1", business, text: offer.text, bonus: { amount: 2, counter: "stamps" }, hasCard: false };
    expect([offer.text, patch.myOffer, guest.hasCard]).toEqual([offer.text, null, false]);
  });
});

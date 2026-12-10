// Partners: Partner invites, the Owner-only `partner` kind, offers on guest cards, joining a partner and the
// Partner bonus (docs/protocol.md «Партнёры», ADR-0015).
import type { AccrualResult, GuestCard, Partner, PartnerOffer, Survey } from "@nextcupfree/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import {
  Actor,
  advance,
  exampleProgram,
  joinPartnerAs,
  listen,
  loc,
  operationsOf,
  otherBusiness,
  partnerInviteToken,
  partnerPair,
  protocolError,
  query,
  refusal,
  scanIn,
  serverNow,
  setPartnerOffer,
  settle,
  skipIfNotImplemented,
  staff,
  world,
  type World,
} from "../support.ts";

const day = 86_400;
// One welcome Stamp, the cheapest (and only) reward costs 6: a Partner bonus may be at most 4.
const program = () => exampleProgram({ welcome: 1 });
const offerB: PartnerOffer = { text: "Пекарня через дорогу: +2 отметки с первой покупкой", address: "ул. Ленина, 5" };

describe("partners", () => {
  let w: World;
  beforeEach(async () => {
    w = await world(program());
  });

  const get = async (owner: Actor, id: string) => (await owner.client.entities.get("partner", id)) as Partner;
  const list = async (owner: Actor) => (await owner.client.entities.list("partner")).items as Partner[];
  const cardAt = async (guest: Actor, businessId: string): Promise<GuestCard | undefined> =>
    (await guest.client.guest.cards()).cards.find((c) => c.business.id === businessId);
  const withBonus = (amount = 2): PartnerOffer => ({ ...offerB, bonus: { programId: w.b.programId, counter: "stamps", amount } });
  /** A–B started by A's invite, with B's offer; returns the Partnership id. */
  const pairWithOffer = async (offer: PartnerOffer | null = offerB) => {
    const { id } = await partnerPair(w.ownerA, w.ownerB);
    if (offer) await setPartnerOffer(w.ownerB, id, offer);
    return id;
  };
  const accrueB = (customerId: string, amount = 1, registerId?: string) =>
    w.ownerB.client.commands.accrualCreate({ customerId, programId: w.b.programId, counter: "stamps", amount, ...(registerId ? { registerId } : {}) });
  const partnerBonuses = (r: AccrualResult) => (r.bonuses ?? []).filter((o) => o.kind === "partner");
  const customersOfB = async () => (await w.ownerB.client.entities.list("customer")).items as Array<{ id: string }>;

  describe("Partner invite", () => {
    it("is a one-time link to the admin app for 7 days that another Owner previews", async (ctx) => {
      const before = (await serverNow()).getTime();
      const invite = await skipIfNotImplemented(ctx, () => w.ownerA.client.partners.createInvite());
      const url = new URL(invite.url);
      expect(url.pathname).toBe("/partners/accept");
      expect(partnerInviteToken(invite.url)).toBe(invite.token);
      const expiresAt = Date.parse(invite.expiresAt);
      expect(expiresAt).toBeGreaterThanOrEqual(before + 7 * day * 1000 - 1000);
      expect(expiresAt).toBeLessThanOrEqual(before + 7 * day * 1000 + 60_000);
      const preview = await w.ownerB.client.partners.previewInvite(invite.token);
      expect(preview).toMatchObject({ business: { id: w.a.businessId, name: "Кофейня A" }, expiresAt: invite.expiresAt });
      expect(await w.ownerA.client.partners.previewInvite(invite.token)).toEqual(preview);
      expect(await w.ownerB.client.partners.previewInvite(invite.token)).toEqual(preview);
    });

    it("is for Owners only", async (ctx) => {
      const invite = await skipIfNotImplemented(ctx, () => w.ownerA.client.partners.createInvite());
      const cashierB = await staff("cashierB", w.b.businessId, "cashier");
      expect(await refusal(ctx, () => w.cashierA.client.partners.createInvite())).toMatchObject({ code: "FORBIDDEN" });
      expect(await refusal(ctx, () => cashierB.client.partners.previewInvite(invite.token))).toMatchObject({ code: "FORBIDDEN" });
      expect(await refusal(ctx, () => cashierB.client.partners.acceptInvite(invite.token))).toMatchObject({ code: "FORBIDDEN" });
      expect(await refusal(ctx, () => new Actor("anonymous").client.partners.previewInvite(invite.token))).toMatchObject({ code: "UNAUTHENTICATED" });
      await w.ownerB.client.partners.acceptInvite(invite.token);
    });

    it("previews an unknown token as NOT_FOUND", async (ctx) => {
      await skipIfNotImplemented(ctx, () => w.ownerA.client.partners.createInvite());
      for (const token of ["x".repeat(32), "unknown-token-0123456789"]) {
        expect(await refusal(ctx, () => w.ownerB.client.partners.previewInvite(token)), token).toMatchObject({ code: "NOT_FOUND" });
        expect(await refusal(ctx, () => w.ownerB.client.partners.acceptInvite(token)), token).toMatchObject({
          code: "VALIDATION_FAILED",
          details: { field: "token", reason: "unknown" },
        });
      }
    });

    it("is replaced by a new invite", async (ctx) => {
      const first = await skipIfNotImplemented(ctx, () => w.ownerA.client.partners.createInvite());
      const second = await w.ownerA.client.partners.createInvite();
      expect(second.token).not.toBe(first.token);
      expect(await refusal(ctx, () => w.ownerB.client.partners.previewInvite(first.token))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => w.ownerB.client.partners.acceptInvite(first.token))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "token", reason: "unknown" },
      });
      expect((await w.ownerB.client.partners.acceptInvite(second.token)).business.id).toBe(w.a.businessId);
    });

    it("expires after 7 days", async (ctx) => {
      const invite = await skipIfNotImplemented(ctx, () => w.ownerA.client.partners.createInvite());
      await advance(7 * day - 60);
      const ownerB = await staff("ownerB-later", w.b.businessId, "owner");
      await ownerB.client.partners.previewInvite(invite.token);
      await advance(120);
      const ownerB2 = await staff("ownerB-expired", w.b.businessId, "owner");
      expect(await refusal(ctx, () => ownerB2.client.partners.previewInvite(invite.token))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => ownerB2.client.partners.acceptInvite(invite.token))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "token", reason: "unknown" },
      });
    });

    it("works once", async (ctx) => {
      const invite = await skipIfNotImplemented(ctx, () => w.ownerA.client.partners.createInvite());
      await w.ownerB.client.partners.acceptInvite(invite.token);
      const c = await otherBusiness("Пекарня C");
      expect(await refusal(ctx, () => c.owner.client.partners.previewInvite(invite.token))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => c.owner.client.partners.acceptInvite(invite.token))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "token", reason: "unknown" },
      });
    });

    it("refuses the own invite and a second Partnership of a pair, and stays open after a refusal", async (ctx) => {
      const own = await skipIfNotImplemented(ctx, () => w.ownerA.client.partners.createInvite());
      expect(await refusal(ctx, () => w.ownerA.client.partners.acceptInvite(own.token))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "token", reason: "own" },
      });
      await w.ownerB.client.partners.acceptInvite(own.token);
      const again = await w.ownerA.client.partners.createInvite();
      expect(await refusal(ctx, () => w.ownerB.client.partners.acceptInvite(again.token))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "token", reason: "exists" },
      });
      const back = await w.ownerB.client.partners.createInvite();
      expect(await refusal(ctx, () => w.ownerA.client.partners.acceptInvite(back.token))).toMatchObject({ details: { reason: "exists" } });
      await w.ownerB.client.partners.previewInvite(again.token);
      expect(await list(w.ownerA)).toHaveLength(1);
    });

    it("keeps one live invite with the same expiry when a create is replayed", async (ctx) => {
      const key = `partner-invite-${crypto.randomUUID()}`;
      const first = await skipIfNotImplemented(ctx, () => w.ownerA.client.partners.createInvite({ idempotencyKey: key }));
      await advance(60);
      const replay = await w.ownerA.client.partners.createInvite({ idempotencyKey: key });
      expect(replay.expiresAt).toBe(first.expiresAt);
      expect(partnerInviteToken(replay.url)).toBe(replay.token);

      // A server that keeps only token hashes rotates the token; the old one must stop working.
      if (replay.token !== first.token) {
        expect(await refusal(ctx, () => w.ownerB.client.partners.previewInvite(first.token))).toMatchObject({ code: "NOT_FOUND" });
      }
      expect((await w.ownerB.client.partners.previewInvite(replay.token)).expiresAt).toBe(first.expiresAt);
      expect((await w.ownerB.client.partners.acceptInvite(replay.token)).business.id).toBe(w.a.businessId);
    });

    it("issues a new invite when a create is replayed after the invite was accepted", async (ctx) => {
      const key = `partner-invite-${crypto.randomUUID()}`;
      const first = await skipIfNotImplemented(ctx, () => w.ownerA.client.partners.createInvite({ idempotencyKey: key }));
      await w.ownerB.client.partners.acceptInvite(first.token);
      await advance(60);
      const replay = await w.ownerA.client.partners.createInvite({ idempotencyKey: key });
      expect(replay.token).not.toBe(first.token);
      expect(Date.parse(replay.expiresAt)).toBeGreaterThan(Date.parse(first.expiresAt));
      const c = await otherBusiness("Пекарня C");
      expect((await c.owner.client.partners.acceptInvite(replay.token)).business.id).toBe(w.a.businessId);
    });

    it("issues a new invite when a create is replayed after the invite was replaced", async (ctx) => {
      const key = `partner-invite-${crypto.randomUUID()}`;
      const first = await skipIfNotImplemented(ctx, () => w.ownerA.client.partners.createInvite({ idempotencyKey: key }));
      const other = await w.ownerA.client.partners.createInvite();
      const replay = await w.ownerA.client.partners.createInvite({ idempotencyKey: key });
      expect([first.token, other.token]).not.toContain(replay.token);
      expect(await refusal(ctx, () => w.ownerB.client.partners.previewInvite(other.token))).toMatchObject({ code: "NOT_FOUND" });
      expect((await w.ownerB.client.partners.acceptInvite(replay.token)).business.id).toBe(w.a.businessId);
    });

    it("replays an accept with the same Idempotency-Key", async (ctx) => {
      const invite = await skipIfNotImplemented(ctx, () => w.ownerA.client.partners.createInvite());
      const key = `partner-accept-${crypto.randomUUID()}`;
      const first = await w.ownerB.client.partners.acceptInvite(invite.token, { idempotencyKey: key });
      expect(await w.ownerB.client.partners.acceptInvite(invite.token, { idempotencyKey: key })).toEqual(first);
      expect(await list(w.ownerB)).toHaveLength(1);
    });
  });

  describe("quota partners.max", () => {
    it("allows 2 Partnerships on the free plan, checking the accepting side first, then the inviting side", async (ctx) => {
      await skipIfNotImplemented(ctx, () => partnerPair(w.ownerA, w.ownerB));
      const c = await otherBusiness("Пекарня C");
      const d = await otherBusiness("Пекарня D");
      const ac = await partnerPair(w.ownerA, c.owner);
      expect((await w.ownerA.client.auth.session()).business.plan.quotas["partners.max"]).toBe(2);

      const fromA = await w.ownerA.client.partners.createInvite();
      const inviter = await refusal(ctx, () => d.owner.client.partners.acceptInvite(fromA.token));
      expect(inviter).toMatchObject({ code: "QUOTA_EXCEEDED", details: { quota: "partners.max", side: "partner" } });
      expect(inviter.details).not.toHaveProperty("limit");

      const fromD = await d.owner.client.partners.createInvite();
      const acceptor = await refusal(ctx, () => w.ownerA.client.partners.acceptInvite(fromD.token));
      expect(acceptor).toMatchObject({ code: "QUOTA_EXCEEDED", details: { quota: "partners.max", limit: 2 } });
      expect(acceptor.details).not.toHaveProperty("side");

      // Ending a Partnership frees room; the refused invites stayed open.
      await w.ownerA.client.entities.delete("partner", ac.id);
      expect((await w.ownerA.client.partners.acceptInvite(fromD.token)).business.id).toBe(d.business.businessId);
      expect(await refusal(ctx, () => d.owner.client.partners.acceptInvite(fromA.token))).toMatchObject({ details: { reason: "exists" } });
    });

    it("allows 10 on the trial plan; after a downgrade the Partnerships over the quota keep working", async (ctx) => {
      await skipIfNotImplemented(ctx, () => partnerPair(w.ownerA, w.ownerB));
      const trial = await w.ownerA.client.commands.startTrial();
      expect(trial.plan.quotas["partners.max"]).toBe(10);
      const c = await otherBusiness("Пекарня C");
      const d = await otherBusiness("Пекарня D");
      await partnerPair(w.ownerA, c.owner);
      const ad = await partnerPair(w.ownerA, d.owner);
      await setPartnerOffer(d.owner, ad.id, offerB);

      await advance(14 * day + 60);
      const ownerA = await staff("ownerA-free", w.a.businessId, "owner");
      expect((await ownerA.client.auth.session()).business.plan.quotas["partners.max"]).toBe(2);
      expect(await list(ownerA)).toHaveLength(3);
      const customerId = await scanIn(w.a, w.guest);
      expect((await cardAt(w.guest, w.a.businessId))?.partnerOffers?.map((o) => o.partnerId)).toEqual([ad.id]);
      expect((await joinPartnerAs(w.guest, ad.id, customerId)).joined.businessId).toBe(d.business.businessId);
      const e = await otherBusiness("Пекарня E");
      const fromE = await e.owner.client.partners.createInvite();
      expect(await refusal(ctx, () => ownerA.client.partners.acceptInvite(fromE.token))).toMatchObject({
        code: "QUOTA_EXCEEDED",
        details: { quota: "partners.max", limit: 2 },
      });
    });
  });

  describe("the partner kind", () => {
    it("shows one Partnership to both Owners with the same id and mirrored offers", async (ctx) => {
      const before = (await serverNow()).getTime();
      const pair = await skipIfNotImplemented(ctx, () => partnerPair(w.ownerA, w.ownerB));
      expect(pair.id).toMatch(/^prt_/);
      expect(pair.inviterView.id).toBe(pair.id);
      expect(pair.acceptorView).toMatchObject({ business: { id: w.a.businessId, name: "Кофейня A" }, stats: { joined: 0, firstPurchases: 0 }, sent: 0 });
      expect(pair.inviterView).toMatchObject({ business: { id: w.b.businessId, name: "Кофейня B" }, stats: { joined: 0, firstPurchases: 0 }, sent: 0 });
      expect(Date.parse(pair.acceptorView.createdAt)).toBeGreaterThanOrEqual(before - 1000);
      expect(pair.inviterView.createdAt).toBe(pair.acceptorView.createdAt);
      for (const v of [pair.inviterView, pair.acceptorView]) {
        expect(v).not.toHaveProperty("myOffer");
        expect(v).not.toHaveProperty("theirOffer");
        expect(v).not.toHaveProperty("attrs");
      }

      const mine = await setPartnerOffer(w.ownerB, pair.id, { ...withBonus(), text: "  Пекарня через дорогу  " });
      expect(mine.myOffer).toEqual({ ...withBonus(), text: "Пекарня через дорогу" });
      expect(mine).not.toHaveProperty("theirOffer");
      const theirs = await get(w.ownerA, pair.id);
      expect(theirs.theirOffer).toEqual({ text: "Пекарня через дорогу", address: offerB.address, bonus: { amount: 2, counter: "stamps" } });
      expect(theirs.theirOffer?.bonus).not.toHaveProperty("programId");
      expect(theirs).not.toHaveProperty("myOffer");

      await setPartnerOffer(w.ownerA, pair.id, { text: "Кофейня: скидка на второй кофе" });
      expect((await get(w.ownerB, pair.id)).theirOffer).toEqual({ text: "Кофейня: скидка на второй кофе" });
      expect(await setPartnerOffer(w.ownerB, pair.id, null)).not.toHaveProperty("myOffer");
      expect(await get(w.ownerA, pair.id)).not.toHaveProperty("theirOffer");
    });

    it("lists Partnerships oldest first", async (ctx) => {
      const first = await skipIfNotImplemented(ctx, () => partnerPair(w.ownerA, w.ownerB));
      await advance(60);
      const c = await otherBusiness("Пекарня C");
      const second = await partnerPair(c.owner, w.ownerA);
      expect((await list(w.ownerA)).map((p) => p.id)).toEqual([first.id, second.id]);
      expect((await list(w.ownerB)).map((p) => p.id)).toEqual([first.id]);
      expect((await list(c.owner)).map((p) => p.id)).toEqual([second.id]);
    });

    it("is for the Owner only: Cashiers and other businesses cannot read it", async (ctx) => {
      const { id } = await skipIfNotImplemented(ctx, () => partnerPair(w.ownerA, w.ownerB));
      expect((await protocolError(() => w.cashierA.client.entities.list("partner"))).code).toBe("FORBIDDEN");
      expect((await protocolError(() => w.cashierA.client.entities.get("partner", id))).code).toBe("FORBIDDEN");
      expect((await protocolError(() => setPartnerOffer(w.cashierA, id, offerB))).code).toBe("FORBIDDEN");
      expect((await protocolError(() => w.cashierA.client.entities.delete("partner", id))).code).toBe("FORBIDDEN");
      const c = await otherBusiness("Пекарня C");
      expect(await list(c.owner)).toEqual([]);
      expect((await protocolError(() => get(c.owner, id))).code).toBe("NOT_FOUND");
      expect((await protocolError(() => setPartnerOffer(c.owner, id, offerB))).code).toBe("NOT_FOUND");
      expect((await protocolError(() => c.owner.client.entities.delete("partner", id))).code).toBe("NOT_FOUND");
      expect((await protocolError(() => w.ownerA.client.entities.create("partner", { attrs: {} } as never))).code).toBe("FORBIDDEN");
    });

    it("validates the offer", async (ctx) => {
      const { id } = await skipIfNotImplemented(ctx, () => partnerPair(w.ownerA, w.ownerB));
      const bonus = (b: Record<string, unknown>) => ({ text: "Пекарня", bonus: { programId: w.b.programId, counter: "stamps", amount: 2, ...b } });
      const cases: Array<[unknown, Record<string, unknown>]> = [
        [{ text: "Пекарня\u0007" }, { field: "myOffer.text" }],
        [{ text: "Пекарня", address: "ул.\nЛенина" }, { field: "myOffer.address" }],
        [bonus({ programId: w.a.programId }), { field: "myOffer.bonus.programId" }],
        [bonus({ programId: "prg_0000000000000000000000000" }), { field: "myOffer.bonus.programId" }],
        [bonus({ counter: "coffee" }), { field: "myOffer.bonus.counter" }],
        [bonus({ amount: 5 }), { field: "myOffer.bonus.amount", reason: "tooLarge" }],
      ];
      for (const [offer, details] of cases) {
        expect(await refusal(ctx, () => setPartnerOffer(w.ownerB, id, offer as never)), JSON.stringify(offer)).toMatchObject({ code: "VALIDATION_FAILED", details });
      }
      for (const offer of [{ text: "" }, { text: "я".repeat(141) }, { text: "Пекарня", address: "я".repeat(121) }, bonus({ amount: 0 }), bonus({ amount: 1001 })]) {
        expect(await refusal(ctx, () => setPartnerOffer(w.ownerB, id, offer as never)), JSON.stringify(offer)).toMatchObject({ code: "VALIDATION_FAILED" });
      }
      expect(await get(w.ownerB, id)).not.toHaveProperty("myOffer");
      expect((await setPartnerOffer(w.ownerB, id, bonus({ amount: 4 }) as never)).myOffer?.bonus?.amount).toBe(4);
      expect((await setPartnerOffer(w.ownerB, id, { text: "Пекарня", bonus: null } as never)).myOffer).toEqual({ text: "Пекарня" });
    });

    it("ends for both sides with DELETE: offers leave the cards and joining is refused", async (ctx) => {
      const id = await skipIfNotImplemented(ctx, () => pairWithOffer());
      await setPartnerOffer(w.ownerA, id, { text: "Кофейня" });
      const customerId = await scanIn(w.a, w.guest);
      expect((await cardAt(w.guest, w.a.businessId))?.partnerOffers).toHaveLength(1);
      await w.ownerB.client.entities.delete("partner", id);
      expect((await protocolError(() => get(w.ownerA, id))).code).toBe("NOT_FOUND");
      expect((await protocolError(() => get(w.ownerB, id))).code).toBe("NOT_FOUND");
      expect(await list(w.ownerA)).toEqual([]);
      expect((await cardAt(w.guest, w.a.businessId))?.partnerOffers ?? []).toEqual([]);
      expect(await refusal(ctx, () => joinPartnerAs(w.guest, id, customerId))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "partnerId", reason: "unknown" },
      });
      // A new Partnership of the pair starts its counters from zero, with a new id.
      const again = await partnerPair(w.ownerB, w.ownerA);
      expect(again.id).not.toBe(id);
      expect(again.acceptorView).toMatchObject({ stats: { joined: 0, firstPurchases: 0 }, sent: 0 });
    });
  });

  describe("offers on the guest card", () => {
    it("lists the offers of the partners in the order the Partnerships started", async (ctx) => {
      const ab = await skipIfNotImplemented(ctx, () => pairWithOffer(withBonus()));
      await advance(60);
      const c = await otherBusiness("Пекарня C");
      const ac = await partnerPair(c.owner, w.ownerA);
      await setPartnerOffer(w.ownerA, ab, { text: "Кофейня A" }); // A's own offer is not shown to A's guests
      await scanIn(w.a, w.guest);
      const offerOfB = {
        partnerId: ab,
        business: expect.objectContaining({ id: w.b.businessId, name: "Кофейня B" }),
        text: offerB.text,
        address: offerB.address,
        bonus: { amount: 2, counter: "stamps" },
        hasCard: false,
      };
      // C has no offer yet, so it is not listed.
      expect((await cardAt(w.guest, w.a.businessId))?.partnerOffers).toEqual([offerOfB]);
      await setPartnerOffer(c.owner, ac.id, { text: "Пекарня C: круассан в подарок" });
      expect((await cardAt(w.guest, w.a.businessId))?.partnerOffers).toEqual([
        offerOfB,
        { partnerId: ac.id, business: expect.objectContaining({ id: c.business.businessId, name: "Пекарня C" }), text: "Пекарня C: круассан в подарок", hasCard: false },
      ]);
      // B's guests see A's offer.
      const other = new Actor("guest of B");
      await scanIn(w.b, other);
      expect((await cardAt(other, w.b.businessId))?.partnerOffers).toEqual([
        { partnerId: ab, business: expect.objectContaining({ id: w.a.businessId }), text: "Кофейня A", hasCard: false },
      ]);
    });

    it("has no offers without a partner offer", async (ctx) => {
      await skipIfNotImplemented(ctx, () => pairWithOffer(null));
      await scanIn(w.a, w.guest);
      expect((await cardAt(w.guest, w.a.businessId))?.partnerOffers ?? []).toEqual([]);
    });

    it("shows the offer without the bonus when the bonus program is no longer active, and stores no bonus", async (ctx) => {
      const id = await skipIfNotImplemented(ctx, () => pairWithOffer(withBonus()));
      await w.ownerB.client.entities.delete("program", w.b.programId);
      const customerId = await scanIn(w.a, w.guest);
      const [offer] = (await cardAt(w.guest, w.a.businessId))?.partnerOffers ?? [];
      expect(offer).toMatchObject({ partnerId: id, text: offerB.text });
      expect(offer).not.toHaveProperty("bonus");
      const { card } = await joinPartnerAs(w.guest, id, customerId);
      await w.ownerB.client.entities.update("program", w.b.programId, { active: true });
      const r = await accrueB(card.customer.id);
      expect(partnerBonuses(r)).toEqual([]);
      expect(await get(w.ownerB, id)).toMatchObject({ stats: { joined: 1, firstPurchases: 1 } });
    });
  });

  describe("joining a partner", () => {
    it("creates a Customer at the partner with welcome Stamps and counts the join", async (ctx) => {
      const id = await skipIfNotImplemented(ctx, () => pairWithOffer());
      const customerA = await scanIn(w.a, w.guest);
      const { joined, card } = await joinPartnerAs(w.guest, id, customerA);
      expect(joined.businessId).toBe(w.b.businessId);
      expect(joined.cards.map((c) => c.business.id).sort()).toEqual([w.a.businessId, w.b.businessId].sort());
      expect(card.customer.id).not.toBe(customerA);
      expect(card.customer.balances[w.b.programId]?.["stamps"]).toBe(1);
      const welcome = (await operationsOf(w.ownerB, card.customer.id)).filter((o) => o.kind === "welcome");
      expect(welcome).toHaveLength(1);
      expect(welcome[0]).not.toHaveProperty("registerId");
      expect((await cardAt(w.guest, w.a.businessId))?.partnerOffers?.[0]).toMatchObject({ partnerId: id, hasCard: true });
      expect(await get(w.ownerB, id)).toMatchObject({ stats: { joined: 1, firstPurchases: 0 }, sent: 0 });
      expect(await get(w.ownerA, id)).toMatchObject({ stats: { joined: 0, firstPurchases: 0 }, sent: 1 });
      expect((await customersOfB()).map((c) => c.id)).toEqual([card.customer.id]);
    });

    it("answers the same for a guest who has a card at the partner, and changes nothing", async (ctx) => {
      const id = await skipIfNotImplemented(ctx, () => pairWithOffer(withBonus()));
      const customerA = await scanIn(w.a, w.guest);
      const customerB = await scanIn(w.b, w.guest);
      expect((await cardAt(w.guest, w.a.businessId))?.partnerOffers?.[0]?.hasCard).toBe(true);
      const { joined, card } = await joinPartnerAs(w.guest, id, customerA);
      expect(joined.businessId).toBe(w.b.businessId);
      expect(card.customer.id).toBe(customerB);
      expect((await customersOfB()).map((c) => c.id)).toEqual([customerB]);
      expect(await get(w.ownerB, id)).toMatchObject({ stats: { joined: 0, firstPurchases: 0 }, sent: 0 });
      expect(partnerBonuses(await accrueB(customerB))).toEqual([]);
      expect((await get(w.ownerB, id)).stats.firstPurchases).toBe(0);
    });

    it("replays a join with the same Idempotency-Key", async (ctx) => {
      const id = await skipIfNotImplemented(ctx, () => pairWithOffer());
      const customerA = await scanIn(w.a, w.guest);
      const key = `partner-join-${crypto.randomUUID()}`;
      const first = await joinPartnerAs(w.guest, id, customerA, key);
      const second = await joinPartnerAs(w.guest, id, customerA, key);
      expect(second.joined).toEqual(first.joined);
      expect(await customersOfB()).toHaveLength(1);
      expect((await get(w.ownerB, id)).stats.joined).toBe(1);
    });

    it("refuses a foreign Customer, an unknown Partnership, a business that is not a side and a partner without an offer", async (ctx) => {
      const id = await skipIfNotImplemented(ctx, () => pairWithOffer(null));
      const customerA = await scanIn(w.a, w.guest);
      const unknown = { code: "VALIDATION_FAILED", details: { field: "partnerId", reason: "unknown" } };
      expect(await refusal(ctx, () => joinPartnerAs(w.guest, id, customerA))).toMatchObject(unknown);
      await setPartnerOffer(w.ownerB, id, offerB);

      const stranger = new Actor("stranger");
      await scanIn(w.a, stranger);
      expect(await refusal(ctx, () => joinPartnerAs(stranger, id, customerA))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => joinPartnerAs(w.guest, id, "cus_0000000000000000000000000"))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => joinPartnerAs(w.guest, "prt_0000000000000000000000000", customerA))).toMatchObject(unknown);

      const c = await otherBusiness("Пекарня C");
      const customerC = await scanIn(c.business, w.guest);
      expect(await refusal(ctx, () => joinPartnerAs(w.guest, id, customerC))).toMatchObject(unknown);
      expect(await customersOfB()).toEqual([]);
      expect((await get(w.ownerB, id)).stats.joined).toBe(0);
    });

    it("refuses a guest of the partner when the business has no offer", async (ctx) => {
      const id = await skipIfNotImplemented(ctx, () => pairWithOffer());
      const guestB = new Actor("guest of B");
      const customerB = await scanIn(w.b, guestB);
      expect(await refusal(ctx, () => joinPartnerAs(guestB, id, customerB))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "partnerId", reason: "unknown" },
      });
      await setPartnerOffer(w.ownerA, id, { text: "Кофейня A" });
      expect((await joinPartnerAs(guestB, id, customerB)).joined.businessId).toBe(w.a.businessId);
      expect(await get(w.ownerA, id)).toMatchObject({ stats: { joined: 1 }, sent: 0 });
      expect(await get(w.ownerB, id)).toMatchObject({ stats: { joined: 0 }, sent: 1 });
    });
  });

  describe("Partner bonus", () => {
    it("is written once with the first staff accrual in its program and counts the first purchase", async (ctx) => {
      const id = await skipIfNotImplemented(ctx, () => pairWithOffer(withBonus()));
      const customerA = await scanIn(w.a, w.guest);
      const { card } = await joinPartnerAs(w.guest, id, customerA);
      const registerId = loc(w.b, 0).registerId;
      const first = await accrueB(card.customer.id, 1, registerId);
      const [bonus] = partnerBonuses(first);
      expect(bonus).toMatchObject({ kind: "partner", amount: 2, counter: "stamps", programId: w.b.programId, customerId: card.customer.id, registerId });
      expect(bonus?.staffId).toBe(first.operation.staffId);
      expect((await cardAt(w.guest, w.b.businessId))?.customer.balances[w.b.programId]?.["stamps"]).toBe(4);
      expect(await get(w.ownerB, id)).toMatchObject({ stats: { joined: 1, firstPurchases: 1 } });

      const second = await accrueB(card.customer.id);
      expect(partnerBonuses(second)).toEqual([]);
      expect((await get(w.ownerB, id)).stats.firstPurchases).toBe(1);
      expect((await operationsOf(w.ownerB, card.customer.id)).filter((o) => o.kind === "partner")).toHaveLength(1);
    });

    it("counts a first purchase without a bonus", async (ctx) => {
      const id = await skipIfNotImplemented(ctx, () => pairWithOffer());
      const customerA = await scanIn(w.a, w.guest);
      const { card } = await joinPartnerAs(w.guest, id, customerA);
      expect(partnerBonuses(await accrueB(card.customer.id))).toEqual([]);
      expect(await get(w.ownerB, id)).toMatchObject({ stats: { joined: 1, firstPurchases: 1 } });
      expect(await get(w.ownerA, id)).toMatchObject({ stats: { joined: 0, firstPurchases: 0 }, sent: 1 });
    });

    it("is cut to the room left without carry-over and given even when cut", async (ctx) => {
      const id = await skipIfNotImplemented(ctx, () => pairWithOffer(withBonus(4)));
      const customerA = await scanIn(w.a, w.guest);
      const { card } = await joinPartnerAs(w.guest, id, customerA);
      const r = await accrueB(card.customer.id, 3); // 1 welcome + 3 = 4, room 2 under the reward of 6
      expect(partnerBonuses(r).map((o) => o.amount)).toEqual([2]);
      expect((await cardAt(w.guest, w.b.businessId))?.customer.balances[w.b.programId]?.["stamps"]).toBe(6);
      await w.ownerB.client.commands.operationAdjust({ customerId: card.customer.id, programId: w.b.programId, counter: "stamps", amount: -6, reason: "conformance" });
      expect(partnerBonuses(await accrueB(card.customer.id, 1))).toEqual([]);
    });

    it("comes after the referral and before the survey bonus", async (ctx) => {
      w = await world(program(), { planB: { features: ["surveys"] } });
      const id = await skipIfNotImplemented(ctx, () => pairWithOffer(withBonus()));
      const survey = (await w.ownerB.client.entities.create("survey", {
        title: "Как вам у нас?",
        questions: [{ id: "taste", kind: "rating", text: "Вкус" }],
        reward: { programId: w.b.programId, counter: "stamps", amount: 1 },
      })) as Survey;
      await w.ownerB.client.entities.update("survey", survey.id, { status: "active" } as never);
      const customerA = await scanIn(w.a, w.guest);
      const { card } = await joinPartnerAs(w.guest, id, customerA);
      await w.guest.client.guest.answerSurvey(card.customer.id, { surveyId: survey.id, answers: [{ questionId: "taste", rating: 5 }] });
      const r = await accrueB(card.customer.id);
      expect((r.bonuses ?? []).map((o) => o.kind)).toEqual(["partner", "survey"]);
    });

    it("waits for an accrual in its program and stays after the Partnership ends, which then no longer counts it", async (ctx) => {
      const id = await skipIfNotImplemented(ctx, () => pairWithOffer(withBonus()));
      const customerA = await scanIn(w.a, w.guest);
      const { card } = await joinPartnerAs(w.guest, id, customerA);
      await w.ownerB.client.entities.delete("partner", id);
      expect((await w.ownerA.client.entities.list("partner")).items).toEqual([]);
      expect(partnerBonuses(await accrueB(card.customer.id)).map((o) => o.amount)).toEqual([2]);
    });

    it("keeps the counters when the guest deletes their data", async (ctx) => {
      const id = await skipIfNotImplemented(ctx, () => pairWithOffer(withBonus()));
      const customerA = await scanIn(w.a, w.guest);
      const { card } = await joinPartnerAs(w.guest, id, customerA);
      await accrueB(card.customer.id);
      await w.guest.client.guest.deleteData();
      expect(await customersOfB()).toEqual([]);
      expect(await get(w.ownerB, id)).toMatchObject({ stats: { joined: 1, firstPurchases: 1 } });
      expect((await get(w.ownerA, id)).sent).toBe(1);
    });
  });

  describe("what crosses businesses", () => {
    it("never shows a Customer id of one business to the other", async (ctx) => {
      const id = await skipIfNotImplemented(ctx, () => pairWithOffer(withBonus()));
      await setPartnerOffer(w.ownerA, id, { text: "Кофейня A" });
      const registerA = loc(w.a, 0).registerId;
      const registerB = loc(w.b, 0).registerId;
      const streamA = listen(w.ownerA, registerA);
      const streamB = listen(w.ownerB, registerB);
      await settle();
      const customerA = await scanIn(w.a, w.guest);
      const { card } = await joinPartnerAs(w.guest, id, customerA);
      const customerB = card.customer.id;
      await w.guest.client.guest.scan({ registerCode: loc(w.b, 0).registerCode });
      await accrueB(customerB, 1, registerB);
      await w.ownerA.client.commands.accrualCreate({ customerId: customerA, programId: w.a.programId, counter: "stamps", amount: 1, registerId: registerA });
      await settle();
      await streamA.stop();
      await streamB.stop();
      const guestA = await cardAt(w.guest, w.a.businessId);
      const guestB = await cardAt(w.guest, w.b.businessId);

      const seenByA = [
        await list(w.ownerA),
        await w.ownerA.client.entities.list("customer"),
        await w.ownerA.client.entities.list("operation"),
        (await query(w.ownerA, { dataset: "operations" })).rows,
        (await query(w.ownerA, { dataset: "customers" })).rows,
        (await query(w.ownerA, { dataset: "scans" })).rows,
        streamA.events,
        guestA?.partnerOffers,
      ];
      const seenByB = [
        await list(w.ownerB),
        await w.ownerB.client.entities.list("customer"),
        await w.ownerB.client.entities.list("operation"),
        (await query(w.ownerB, { dataset: "operations" })).rows,
        (await query(w.ownerB, { dataset: "customers" })).rows,
        (await query(w.ownerB, { dataset: "scans" })).rows,
        streamB.events,
        guestB?.partnerOffers,
      ];
      expect(JSON.stringify(seenByB)).toContain(customerB);
      expect(JSON.stringify(seenByA)).toContain(customerA);
      for (const [i, seen] of seenByA.entries()) expect(JSON.stringify(seen ?? null), `A ${i}`).not.toContain(customerB);
      for (const [i, seen] of seenByB.entries()) expect(JSON.stringify(seen ?? null), `B ${i}`).not.toContain(customerA);
      for (const offer of [...(guestA?.partnerOffers ?? []), ...(guestB?.partnerOffers ?? [])]) {
        expect(Object.keys(offer).sort()).toEqual(expect.arrayContaining(["business", "hasCard", "partnerId", "text"]));
        expect(JSON.stringify(offer)).not.toMatch(/cus_|prg_/);
      }
      for (const p of [...(await list(w.ownerA)), ...(await list(w.ownerB))]) {
        expect(Object.keys(p).sort()).toEqual(expect.arrayContaining(["business", "createdAt", "id", "sent", "stats"]));
        expect(JSON.stringify(p.theirOffer ?? {})).not.toContain("prg_");
        expect(JSON.stringify(p)).not.toMatch(/cus_/);
      }
    });
  });
});

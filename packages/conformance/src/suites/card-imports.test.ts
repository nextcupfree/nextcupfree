import type { CardImport, CardImportLink, CardImportRow } from "@nextcupfree/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import {
  Actor,
  advance,
  claimToken,
  exampleProgram,
  freshEmail,
  instant,
  lastEmail,
  protocolError,
  query,
  refusal,
  scanIn,
  skipIfNotImplemented,
  staff,
  world,
  type World,
  type WorldOptions,
} from "../support.ts";

const day = 86_400;
const ttlSeconds = 90 * day;
/** Real time passes between requests on top of the test clock. */
const slackMs = 5_000;

/** `later` is `seconds` after `earlier`, give or take the real time between the requests. */
function expectAfter(earlier: string, later: string, seconds: number): void {
  const gap = instant(later) - instant(earlier) - seconds * 1000;
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(slackMs);
}

describe("card imports", () => {
  let w: World;
  const setup = async (program = exampleProgram(), opts: WorldOptions = {}) => {
    w = await world(program, opts);
  };
  beforeEach(() => setup());

  const create = (rows: CardImportRow[], actor = w.ownerA, programId = w.a.programId, counter = "stamps") =>
    actor.client.commands.cardImportCreate({ programId, counter, rows });
  const createOne = async (amount = 4, label = "Карта 101") => {
    const { cardImports } = await create([{ label, amount }]);
    const link = cardImports[0];
    if (!link) throw new Error("no card import in the response");
    return link;
  };
  /** Moves the clock; a staff session does not outlive a long jump, so the Owner signs in again. */
  const later = async (seconds: number) => {
    await advance(seconds);
    w.ownerA = await staff("ownerA-later", w.a.businessId, "owner");
  };
  const claim = (guest: Actor, token: string) => guest.client.guest.claimCardImport({ token });
  const stampsIn = async (guest: Actor, programId = w.a.programId) => {
    const card = (await guest.client.guest.cards()).cards.find((c) => c.programs.some((p) => p.id === programId));
    return card?.customer.balances[programId]?.["stamps"] ?? 0;
  };
  const get = async (id: string, actor = w.ownerA) => (await actor.client.entities.get("card-import", id)) as CardImport;
  const importOps = async (customerId: string) =>
    (await w.ownerA.client.entities.list("operation", { filter: [{ field: "customerId", op: "eq", value: customerId }] })).items.filter(
      (o) => (o as { kind: string }).kind === "import",
    );
  const tokenRefusal = async (ctx: { skip: (note?: string) => never }, guest: Actor, token: string) => {
    const err = await refusal(ctx, () => claim(guest, token));
    expect(err).toMatchObject({ code: "VALIDATION_FAILED", status: 400, details: { field: "token" } });
    return err.details["reason"];
  };

  describe("cardImport.create", () => {
    it("creates waiting Card imports with 90-day Claim links in row order", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { cardImports } = await create([{ label: "  Карта 101  ", amount: 4 }, { label: "Анна", amount: 2 }, { amount: 5 }]);
        expect(cardImports.map((c) => [c.label, c.amount, c.status])).toEqual([
          ["Карта 101", 4, "waiting"],
          ["Анна", 2, "waiting"],
          [undefined, 5, "waiting"],
        ]);
        for (const c of cardImports) {
          expect(c).toMatchObject({ programId: w.a.programId, counter: "stamps" });
          expect(c.id).toMatch(/^cim_/);
          expect(new URL(c.claimUrl ?? "").pathname).toBe("/claim");
          expect(instant(c.expiresAt) - instant(c.createdAt)).toBe(ttlSeconds * 1000);
          expect(c.claimedAt).toBeUndefined();
          expect(c.customerId).toBeUndefined();
        }
        expect(new Set(cardImports.map(claimToken)).size).toBe(3);
        // The link is never shown again.
        const read = await get(cardImports[0]?.id ?? "");
        expect(read).toMatchObject({ id: cardImports[0]?.id, label: "Карта 101", amount: 4, status: "waiting" });
        expect((read as CardImportLink).claimUrl).toBeUndefined();
      }));

    it("is Owner only and runs on the free plan", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        expect((await w.ownerA.client.auth.session()).business.plan.id).toBe("free");
        expect(await refusal(ctx, () => create([{ amount: 0 }], w.cashierA))).toMatchObject({ code: "FORBIDDEN", status: 403 });
        expect(await refusal(ctx, () => create([{ amount: 1 }], w.guest))).toMatchObject({ code: "UNAUTHENTICATED" });
        expect((await create([{ amount: 1 }])).cardImports).toHaveLength(1);
      }));

    it("checks programId, counter, rows and every row in this order", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const field = async (fn: () => Promise<unknown>) => {
          const err = await refusal(ctx, fn);
          expect(err.code).toBe("VALIDATION_FAILED");
          return err.details["field"];
        };
        expect(await field(() => create([], w.ownerA, w.b.programId, "nope"))).toBe("programId");
        expect(await field(() => create([], w.ownerA, w.a.programId, "nope"))).toBe("counter");
        expect(await field(() => create([]))).toBe("rows");
        expect(await field(() => create(Array.from({ length: 1001 }, () => ({ amount: 1 }))))).toBe("rows");
        expect(await field(() => create([{ amount: 1 }, { amount: 0 }, { label: "x".repeat(81), amount: 1 }]))).toBe("rows.1.amount");
        expect(await field(() => create([{ amount: 1 }, { label: ` ${"x".repeat(81)} `, amount: 1 }, { amount: 0 }]))).toBe("rows.1.label");
        // Nothing was created by the refused requests.
        expect((await w.ownerA.client.entities.list("card-import")).items).toHaveLength(0);
        await w.ownerA.client.entities.delete("program", w.a.programId);
        expect(await field(() => create([{ amount: 1 }]))).toBe("programId");
      }));

    it("limits the amount to the dearest reward without carry-over", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const err = await refusal(ctx, () => create([{ amount: 6 }, { amount: 7 }]));
        expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "rows.1.amount", limit: 6 } });
        expect((await create([{ amount: 6 }])).cardImports[0]?.amount).toBe(6);
      }));

    it("allows up to 10000 with carry-over", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup(exampleProgram({ carryOver: true }));
        expect((await create([{ amount: 10_000 }])).cardImports[0]?.amount).toBe(10_000);
        const err = await refusal(ctx, () => create([{ amount: 10_001 }]));
        expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "rows.0.amount", limit: 10_000 } });
      }));

    it("accepts 1000 rows", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { cardImports } = await create(Array.from({ length: 1000 }, (_, i) => ({ label: `Карта ${i}`, amount: 1 })));
        expect(cardImports).toHaveLength(1000);
        expect(cardImports[999]?.label).toBe("Карта 999");
      }));

    it("counts only waiting Card imports toward cardImports.max", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup(exampleProgram(), { planA: { quotas: { "cardImports.max": 3 } } });
        const { cardImports } = await create([{ amount: 1 }, { amount: 1 }]);
        expect(await refusal(ctx, () => create([{ amount: 1 }, { amount: 1 }]))).toMatchObject({
          code: "QUOTA_EXCEEDED",
          status: 422,
          details: { quota: "cardImports.max", limit: 3 },
        });
        // A wrong row is reported before the quota.
        expect(await refusal(ctx, () => create([{ amount: 1 }, { amount: 0 }]))).toMatchObject({ details: { field: "rows.1.amount" } });
        // A claimed one and an expired one no longer count.
        await claim(w.guest, claimToken(cardImports[0] as CardImportLink));
        await later(ttlSeconds);
        expect((await create([{ amount: 1 }, { amount: 1 }, { amount: 1 }])).cardImports).toHaveLength(3);
      }));

    it("keeps the ids on a replay and replaces the tokens of waiting Card imports", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const owner = w.ownerA.with({ idempotencyKey: "card-import-replay-0001" });
        const rows = [{ label: "Карта 1", amount: 1 }, { label: "Карта 2", amount: 2 }];
        const first = (await create(rows, owner)).cardImports;
        await claim(w.guest, claimToken(first[0] as CardImportLink));
        const again = (await create(rows, owner)).cardImports;
        expect(again.map((c) => c.id)).toEqual(first.map((c) => c.id));
        expect(again.map((c) => c.expiresAt)).toEqual(first.map((c) => c.expiresAt));
        expect(again[0]).toMatchObject({ status: "claimed" });
        expect(again[0]?.claimUrl).toBeUndefined();
        const oldToken = claimToken(first[1] as CardImportLink);
        const newToken = claimToken(again[1] as CardImportLink);
        expect(newToken).not.toBe(oldToken);
        const other = new Actor("other");
        expect(await tokenRefusal(ctx, other, oldToken)).toBe("unknown");
        await claim(other, newToken);
        expect(await stampsIn(other)).toBe(2);
        expect((await w.ownerA.client.entities.list("card-import")).items).toHaveLength(2);
      }));
  });

  describe("claim", () => {
    it("creates a guest, a device and a Customer for a device without a cookie", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const link = await createOne(4);
        const res = await claim(w.guest, claimToken(link));
        expect(w.guest.has("ncf_device")).toBe(true);
        expect(res.businessId).toBe(w.a.businessId);
        expect(res.cards).toHaveLength(1);
        const customer = res.cards[0]?.customer;
        expect(customer?.balances[w.a.programId]?.["stamps"]).toBe(4);
        expect(customer?.marker).toBeTruthy();
        const read = await get(link.id);
        expect(read).toMatchObject({ status: "claimed", customerId: customer?.id });
        expect(read.claimedAt).toBeDefined();
        const ops = await importOps(customer?.id ?? "");
        expect(ops).toHaveLength(1);
        const op = ops[0] as { amount: number; staffId?: string; registerId?: string; counter: string; programId: string };
        expect(op).toMatchObject({ amount: 4, counter: "stamps", programId: w.a.programId });
        expect(op.staffId).toBeDefined();
        expect(op.registerId).toBeUndefined();
      }));

    it("gives no Welcome Stamps to a Customer created by a claim", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup(exampleProgram({ welcome: 1 }));
        await scanIn(w.b, w.guest); // a guest with a card in another business only
        const res = await claim(w.guest, claimToken(await createOne(3)));
        expect(res.cards).toHaveLength(2);
        expect(await stampsIn(w.guest)).toBe(3);
        const cid = res.cards.find((c) => c.business.id === w.a.businessId)?.customer.id ?? "";
        const kinds = (await w.ownerA.client.entities.list("operation", { filter: [{ field: "customerId", op: "eq", value: cid }] })).items.map(
          (o) => (o as { kind: string }).kind,
        );
        expect(kinds).toEqual(["import"]);
        // A later scan does not create the Customer again, so no Welcome Stamps either.
        expect(await scanIn(w.a, w.guest)).toBe(cid);
        expect(await stampsIn(w.guest)).toBe(3);
      }));

    it("adds the Stamps to the existing Customer without program limits", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const cid = await scanIn(w.a, w.guest);
        await w.ownerA.client.commands.accrualCreate({ customerId: cid, programId: w.a.programId, counter: "stamps", amount: 3 });
        // 3 + 6 is above maxPerOperation (3), maxPerDay (5) and the reward cost (6, no carry-over).
        const res = await claim(w.guest, claimToken(await createOne(6)));
        expect(res.cards).toHaveLength(1);
        expect(res.cards[0]?.customer.id).toBe(cid);
        expect(await stampsIn(w.guest)).toBe(9);
        expect(await importOps(cid)).toHaveLength(1);
      }));

    it("answers the same guest again without a second Operation", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const token = claimToken(await createOne(4));
        const first = await claim(w.guest, token);
        const again = await claim(w.guest, token);
        expect(again.businessId).toBe(w.a.businessId);
        expect(again.cards.map((c) => c.customer.id)).toEqual(first.cards.map((c) => c.customer.id));
        expect(await stampsIn(w.guest)).toBe(4);
        expect(await importOps(first.cards[0]?.customer.id ?? "")).toHaveLength(1);
      }));

    it("refuses a link taken by another guest", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const token = claimToken(await createOne(4));
        await claim(w.guest, token);
        const other = new Actor("other");
        await scanIn(w.a, other);
        expect(await tokenRefusal(ctx, other, token)).toBe("used");
        expect(await stampsIn(other)).toBe(0);
      }));

    it("lets exactly one of two guests take a link at the same time", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const token = claimToken(await createOne(4));
        const guests = [new Actor("one"), new Actor("two")];
        const results = await Promise.allSettled(guests.map((g) => claim(g, token)));
        if (results.some((r) => r.status === "rejected" && (r.reason as { code?: string }).code === "NOT_IMPLEMENTED")) {
          return ctx.skip("not implemented by the server: claimCardImport");
        }
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const loser = results.find((r) => r.status === "rejected");
        expect(loser?.status === "rejected" ? loser.reason : undefined).toMatchObject({ code: "VALIDATION_FAILED", details: { reason: "used" } });
      }));

    it("expires a link exactly at expiresAt, and a new link revives it", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { cardImports } = await create([{ amount: 1 }, { amount: 2 }]);
        const [early, late] = cardImports as [CardImportLink, CardImportLink];
        await advance(ttlSeconds - 1);
        await claim(new Actor("early"), claimToken(early));
        await later(1);
        const guest = new Actor("late");
        expect(await tokenRefusal(ctx, guest, claimToken(late))).toBe("expired");
        expect(await get(late.id)).toMatchObject({ status: "expired" });
        expect((await w.ownerA.client.entities.list("card-import", { filter: [{ field: "status", op: "eq", value: "expired" }] })).items).toHaveLength(1);

        const relinked = await w.ownerA.client.commands.cardImportLink({ cardImportId: late.id });
        expect(relinked.status).toBe("waiting");
        expectAfter(late.expiresAt, relinked.expiresAt, ttlSeconds);
        await claim(guest, claimToken(relinked));
        expect(await stampsIn(guest)).toBe(2);
      }));

    it("refuses an unknown token and the token of a deleted Card import", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        expect(await tokenRefusal(ctx, w.guest, "x".repeat(43))).toBe("unknown");
        const link = await createOne(4);
        await w.ownerA.client.entities.delete("card-import", link.id);
        expect(await tokenRefusal(ctx, w.guest, claimToken(link))).toBe("unknown");
        expect(await refusal(ctx, () => get(link.id))).toMatchObject({ code: "NOT_FOUND" });
      }));

    it("refuses while the Program is off and keeps the link working", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const link = await createOne(4);
        await w.ownerA.client.entities.update("program", w.a.programId, { active: false });
        expect(await tokenRefusal(ctx, w.guest, claimToken(link))).toBe("program");
        expect(await get(link.id)).toMatchObject({ status: "waiting" });
        await w.ownerA.client.entities.update("program", w.a.programId, { active: true });
        await claim(w.guest, claimToken(link));
        expect(await stampsIn(w.guest)).toBe(4);
      }));
  });

  describe("cardImport.link", () => {
    it("replaces the link of a waiting Card import", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const link = await createOne(4);
        await advance(day);
        const relinked = await w.ownerA.client.commands.cardImportLink({ cardImportId: link.id });
        expect(relinked).toMatchObject({ id: link.id, status: "waiting", amount: 4, label: "Карта 101" });
        expectAfter(link.expiresAt, relinked.expiresAt, day);
        expect(await tokenRefusal(ctx, w.guest, claimToken(link))).toBe("unknown");
        await claim(w.guest, claimToken(relinked));
        expect(await stampsIn(w.guest)).toBe(4);
      }));

    it("keeps expiresAt on a replay and replaces the token again", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const link = await createOne(4);
        const owner = w.ownerA.with({ idempotencyKey: "card-import-link-0001" });
        const first = await owner.client.commands.cardImportLink({ cardImportId: link.id });
        await advance(60);
        const again = await owner.client.commands.cardImportLink({ cardImportId: link.id });
        expect(again.expiresAt).toBe(first.expiresAt);
        expect(claimToken(again)).not.toBe(claimToken(first));
        expect(await tokenRefusal(ctx, w.guest, claimToken(first))).toBe("unknown");
        await claim(w.guest, claimToken(again));
      }));

    it("refuses a claimed Card import, another business and a Cashier", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const link = await createOne(4);
        await claim(w.guest, claimToken(link));
        expect(await refusal(ctx, () => w.ownerA.client.commands.cardImportLink({ cardImportId: link.id }))).toMatchObject({
          code: "VALIDATION_FAILED",
          details: { field: "status" },
        });
        expect(await refusal(ctx, () => w.ownerB.client.commands.cardImportLink({ cardImportId: link.id }))).toMatchObject({ code: "NOT_FOUND" });
        expect(await refusal(ctx, () => w.cashierA.client.commands.cardImportLink({ cardImportId: link.id }))).toMatchObject({ code: "FORBIDDEN" });
      }));
  });

  describe("entities", () => {
    it("lets only the Owner of the business read and delete Card imports", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const link = await createOne(4);
        expect(await refusal(ctx, () => w.cashierA.client.entities.list("card-import"))).toMatchObject({ code: "FORBIDDEN" });
        expect(await refusal(ctx, () => w.cashierA.client.entities.get("card-import", link.id))).toMatchObject({ code: "FORBIDDEN" });
        expect(await refusal(ctx, () => w.ownerB.client.entities.get("card-import", link.id))).toMatchObject({ code: "NOT_FOUND" });
        expect((await w.ownerB.client.entities.list("card-import")).items).toHaveLength(0);
        expect(await refusal(ctx, () => w.ownerA.client.entities.create("card-import", { attrs: {} } as never))).toMatchObject({ code: "FORBIDDEN" });
        expect(await refusal(ctx, () => w.ownerA.client.entities.update("card-import", link.id, { amount: 9 } as never))).toMatchObject({
          code: "FORBIDDEN",
        });
        expect(await refusal(ctx, () => w.ownerB.client.entities.delete("card-import", link.id))).toMatchObject({ code: "NOT_FOUND" });
        expect(await refusal(ctx, () => w.cashierA.client.entities.delete("card-import", link.id))).toMatchObject({ code: "FORBIDDEN" });
      }));

    it("filters by status, program and label", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { cardImports } = await create([{ label: "Карта 101", amount: 1 }, { label: "Анна", amount: 2 }, { label: "Карта 102", amount: 3 }]);
        await claim(w.guest, claimToken(cardImports[1] as CardImportLink));
        const list = async (filter: unknown[]) =>
          ((await w.ownerA.client.entities.list("card-import", { filter: filter as never })).items as CardImport[]).map((c) => c.label).sort();
        expect(await list([{ field: "status", op: "eq", value: "waiting" }])).toEqual(["Карта 101", "Карта 102"]);
        expect(await list([{ field: "status", op: "eq", value: "claimed" }])).toEqual(["Анна"]);
        expect(await list([{ field: "label", op: "contains", value: "Карта" }])).toEqual(["Карта 101", "Карта 102"]);
        expect(await list([{ field: "programId", op: "eq", value: w.a.programId }])).toHaveLength(3);
      }));

    it("deletes a claimed Card import and keeps its Operation", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const link = await createOne(4);
        const res = await claim(w.guest, claimToken(link));
        await w.ownerA.client.entities.delete("card-import", link.id);
        expect(await importOps(res.cards[0]?.customer.id ?? "")).toHaveLength(1);
        expect(await stampsIn(w.guest)).toBe(4);
      }));
  });

  describe("other parts of the protocol", () => {
    it("shows the effective Customer after a recovery merge", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const link = await createOne(4);
        await claim(w.guest, claimToken(link));
        const email = freshEmail("guest");
        await w.guest.client.guest.recovery.requestEmail({ email });
        await w.guest.client.guest.recovery.verifyEmail({ token: (await lastEmail(email, "guest-recovery")).token });

        const phone = new Actor("phone");
        await scanIn(w.a, phone);
        await phone.client.guest.recovery.requestEmail({ email });
        const merged = await phone.client.guest.recovery.verifyEmail({ token: (await lastEmail(email, "guest-recovery")).token });
        const kept = merged.cards[0]?.customer.id;
        expect(await stampsIn(phone)).toBe(4);
        expect((await get(link.id)).customerId).toBe(kept);
      }));

    it("counts the import Operation in reports", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await claim(w.guest, claimToken(await createOne(4)));
        await claim(new Actor("other"), claimToken(await createOne(2, "Анна")));
        const { objects } = await query(w.ownerA, {
          dataset: "operations",
          measures: ["count", "sum:amount"],
          filters: [{ field: "kind", op: "eq", value: "import" }],
        });
        expect(objects).toEqual([{ count: 2, "sum:amount": 6 }]);
      }));

    it("forgets the label and the Customer when the guest deletes the data", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const link = await createOne(4);
        await claim(w.guest, claimToken(link));
        await w.guest.client.guest.deleteData();
        const read = await get(link.id);
        expect(read.status).toBe("claimed");
        expect(read.label).toBeUndefined();
        expect(read.customerId).toBeUndefined();
      }));

    it("keeps a refused claim from creating a guest", async (ctx) => {
      const guest = new Actor("stranger");
      const err = await protocolError(() => claim(guest, "x".repeat(43)));
      if (err.code === "NOT_IMPLEMENTED") return ctx.skip("not implemented by the server: claimCardImport");
      expect(err.code).toBe("VALIDATION_FAILED");
      expect(guest.has("ncf_device")).toBe(false);
    });
  });
});

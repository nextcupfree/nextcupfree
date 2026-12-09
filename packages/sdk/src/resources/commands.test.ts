import { describe, expect, it } from "vitest";
import { createClient, ProtocolError } from "../index.ts";
import { fakeFetch, header, json } from "../transport/test-helpers.ts";

const base = "http://s/api/v1";

const business = {
  id: "biz_1",
  name: "Кофейня",
  plan: { id: "trial", features: ["broadcasts", "reminders"], quotas: {} },
  trial: { status: "active", endsAt: "2026-12-23T12:00:00Z" },
  paidPeriod: { status: "none" },
  createdAt: "2026-12-01T00:00:00Z",
};

describe("commands.startTrial", () => {
  it("posts without a body, sends the given key and returns the Business", async () => {
    const f = fakeFetch([json(200, business)]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const out = await c.commands.startTrial({ idempotencyKey: "key-1" });
    expect(f.calls[0]?.url).toBe(`${base}/commands/trial.start`);
    expect(f.calls[0]?.init.body).toBeUndefined();
    expect(header(f.calls[0], "Idempotency-Key")).toBe("key-1");
    expect(out.trial).toEqual({ status: "active", endsAt: "2026-12-23T12:00:00Z" });
    expect(out.plan.id).toBe("trial");
  });

  it("surfaces a used Trial as VALIDATION_FAILED with the reason", async () => {
    const f = fakeFetch([json(400, { error: { code: "VALIDATION_FAILED", message: "x", details: { field: "trial", reason: "used" } } })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const err = await c.commands.startTrial().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProtocolError);
    expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "trial", reason: "used" } });
  });
});

const cardImport = {
  id: "cim_1",
  programId: "prg_1",
  counter: "stamps",
  amount: 4,
  label: "Карта 101",
  status: "waiting",
  expiresAt: "2027-03-09T10:00:00Z",
  createdAt: "2026-12-09T10:00:00Z",
  claimUrl: "http://g/claim?token=abc",
};

describe("commands.cardImportCreate", () => {
  it("posts the rows with the given key and returns the Card imports with links", async () => {
    const f = fakeFetch([json(200, { cardImports: [cardImport] })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const input = { programId: "prg_1", counter: "stamps", rows: [{ label: "Карта 101", amount: 4 }] };
    const out = await c.commands.cardImportCreate(input, { idempotencyKey: "key-2" });
    expect(f.calls[0]?.url).toBe(`${base}/commands/cardImport.create`);
    expect(JSON.parse(String(f.calls[0]?.init.body))).toEqual(input);
    expect(header(f.calls[0], "Idempotency-Key")).toBe("key-2");
    expect(out.cardImports[0]?.claimUrl).toBe("http://g/claim?token=abc");
  });

  it("keeps the row path of a refused amount", async () => {
    const details = { field: "rows.3.amount", limit: 6 };
    const f = fakeFetch([json(400, { error: { code: "VALIDATION_FAILED", message: "x", details } })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const err = await c.commands.cardImportCreate({ programId: "prg_1", counter: "stamps", rows: [] }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProtocolError);
    expect(err).toMatchObject({ code: "VALIDATION_FAILED", details });
  });
});

describe("commands.cardImportLink", () => {
  it("asks for a new Claim link of one Card import", async () => {
    const f = fakeFetch([json(200, cardImport)]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const out = await c.commands.cardImportLink({ cardImportId: "cim_1" }, { idempotencyKey: "key-3" });
    expect(f.calls[0]?.url).toBe(`${base}/commands/cardImport.link`);
    expect(JSON.parse(String(f.calls[0]?.init.body))).toEqual({ cardImportId: "cim_1" });
    expect(header(f.calls[0], "Idempotency-Key")).toBe("key-3");
    expect(out.status).toBe("waiting");
  });
});

describe("guest.claimCardImport", () => {
  it("posts the token and returns the business and the cards", async () => {
    const f = fakeFetch([json(200, { businessId: "biz_1", cards: [] })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const out = await c.guest.claimCardImport({ token: "t".repeat(16) });
    expect(f.calls[0]?.url).toBe(`${base}/guest/card-imports/claim`);
    expect(JSON.parse(String(f.calls[0]?.init.body))).toEqual({ token: "t".repeat(16) });
    expect(out.businessId).toBe("biz_1");
  });

  it("surfaces the reason of a refused token", async () => {
    const details = { field: "token", reason: "expired" };
    const f = fakeFetch([json(400, { error: { code: "VALIDATION_FAILED", message: "x", details } })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const err = await c.guest.claimCardImport({ token: "t".repeat(16) }).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "VALIDATION_FAILED", details });
  });
});

const planPayment = {
  id: "pay_1",
  offerId: "month",
  days: 30,
  price: { amount: 99000, currency: "RUB" },
  status: "pending",
  confirmationUrl: "https://pay.example/checkout/1",
  staffId: "stf_1",
  createdAt: "2026-12-09T10:00:00Z",
};

describe("commands.createPlanPayment", () => {
  it("posts the offer with the given key and returns the pending Plan payment", async () => {
    const f = fakeFetch([json(200, planPayment)]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const out = await c.commands.createPlanPayment({ offerId: "month" }, { idempotencyKey: "key-4" });
    expect(f.calls[0]?.url).toBe(`${base}/commands/planPayment.create`);
    expect(JSON.parse(String(f.calls[0]?.init.body))).toEqual({ offerId: "month" });
    expect(header(f.calls[0], "Idempotency-Key")).toBe("key-4");
    expect(out.status).toBe("pending");
    expect(out.confirmationUrl).toBe("https://pay.example/checkout/1");
  });

  it("keeps the reason of a refused payment", async () => {
    const details = { field: "plan", reason: "tooFarAhead", limit: 365 };
    const f = fakeFetch([json(400, { error: { code: "VALIDATION_FAILED", message: "x", details } })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const err = await c.commands.createPlanPayment({ offerId: "year" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProtocolError);
    expect(err).toMatchObject({ code: "VALIDATION_FAILED", details });
  });
});

describe("testSupport.settlePlanPayment", () => {
  it("posts the provider outcome of a Plan payment", async () => {
    const f = fakeFetch([json(200, { ...planPayment, status: "succeeded", paidFrom: "2026-12-09T10:00:00Z", paidUntil: "2027-01-08T10:00:00Z" })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const out = await c.testSupport.settlePlanPayment("pay_1", "succeeded");
    expect(f.calls[0]?.url).toBe(`${base}/_test/plan-payments/pay_1/settle`);
    expect(JSON.parse(String(f.calls[0]?.init.body))).toEqual({ result: "succeeded" });
    expect(out.paidUntil).toBe("2027-01-08T10:00:00Z");
  });
});

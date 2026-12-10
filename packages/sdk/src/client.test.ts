import { describe, expect, it } from "vitest";
import { createClient } from "./index.ts";
import { fakeFetch, header, json, sse } from "./transport/test-helpers.ts";

describe("createClient", () => {
  it("maps resources to protocol paths", async () => {
    const f = fakeFetch([
      json(200, { protocol: "0.1.0-beta.1", supports: "x" }),
      json(200, { items: [] }),
      sse(["id: 1\nevent: scan.created\ndata: {}\n\n"]),
    ]);
    const c = createClient({ baseUrl: "http://s/api/v1", fetch: f.fetch });
    expect((await c.meta()).protocol).toBe("0.1.0-beta.1");
    await c.registers.scans("reg_1", { since: "t" });
    for await (const ev of c.registers.events("reg_1")) {
      expect(ev.type).toBe("scan.created");
      break;
    }
    expect(f.calls.map((x) => x.url)).toEqual([
      "http://s/api/v1/meta",
      "http://s/api/v1/registers/reg_1/scans?since=t",
      "http://s/api/v1/registers/reg_1/events",
    ]);
  });

  it("passes a command's Idempotency-Key through", async () => {
    const f = fakeFetch([json(200, {}), json(200, {})]);
    const c = createClient({ baseUrl: "http://s/api/v1", fetch: f.fetch });
    await c.commands.accrualCreate({ customerId: "cus_1", programId: "prg_1", counter: "stamps", amount: 1 }, { idempotencyKey: "key-1" });
    await c.commands.accrualCreate({ customerId: "cus_1", programId: "prg_1", counter: "stamps", amount: 1 });
    expect(header(f.calls[0], "Idempotency-Key")).toBe("key-1");
    expect(header(f.calls[1], "Idempotency-Key")).not.toBe("key-1");
  });

  it("passes an entity mutation's Idempotency-Key through", async () => {
    const f = fakeFetch([json(201, {}), json(200, {}), json(200, {}), new Response(null, { status: 204 })]);
    const c = createClient({ baseUrl: "http://s/api/v1", fetch: f.fetch });
    await c.entities.create("x-report", { attrs: {} }, { idempotencyKey: "k1" });
    await c.entities.update("location", "loc_1", { name: "A" }, { idempotencyKey: "k2" });
    await c.entities.patchAttrs("x-report", "ent_1", { scope: "owner", patch: {} }, { idempotencyKey: "k3" });
    await c.entities.delete("x-report", "ent_1", { idempotencyKey: "k4" });
    expect(f.calls.map((x) => header(x, "Idempotency-Key"))).toEqual(["k1", "k2", "k3", "k4"]);
  });

  it("sends Accept-Language from a fixed locale on every request", async () => {
    const f = fakeFetch([json(200, {}), new Response(null, { status: 202 }), sse(["id: 1\nevent: scan.created\ndata: {}\n\n"])]);
    const c = createClient({ baseUrl: "http://s/api/v1", fetch: f.fetch, locale: "kk" });
    await c.meta();
    await c.guest.recovery.requestEmail({ email: "a@b.example" });
    for await (const ev of c.registers.events("reg_1")) {
      expect(ev.type).toBe("scan.created");
      break;
    }
    expect(f.calls.map((x) => header(x, "Accept-Language"))).toEqual(["kk", "kk", "kk"]);
  });

  it("reads the locale getter on each request, so the app changes language without a new client", async () => {
    const f = fakeFetch([json(200, {}), json(200, {}), json(200, {})]);
    let locale: "ru" | "uz" | undefined = "uz";
    const c = createClient({ baseUrl: "http://s/api/v1", fetch: f.fetch, locale: () => locale });
    await c.meta();
    locale = "ru";
    await c.meta();
    locale = undefined;
    await c.meta();
    expect(f.calls.map((x) => header(x, "Accept-Language"))).toEqual(["uz", "ru", null]);
  });

  it("sends no Accept-Language without a locale", async () => {
    const f = fakeFetch([json(200, {})]);
    await createClient({ baseUrl: "http://s/api/v1", fetch: f.fetch }).meta();
    expect(header(f.calls[0], "Accept-Language")).toBeNull();
  });
});

import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { handlers } from "../routes/index.ts";
import { Contract } from "./contract.ts";
import { notImplementedOperations, readRaw } from "./router.ts";

describe("route coverage", () => {
  const contract = Contract.load();

  it("has a handler or an explicit NOT_IMPLEMENTED for every operation of the contract", () => {
    const missing = contract.routes.map((r) => r.operationId).filter((id) => !handlers[id] && !notImplementedOperations.has(id));
    expect(missing).toEqual([]);
  });

  it("implements nothing outside the contract", () => {
    const known = new Set(contract.routes.map((r) => r.operationId));
    expect(Object.keys(handlers).filter((id) => !known.has(id as never))).toEqual([]);
  });

  it("matches paths with dots and parameters", () => {
    expect(contract.match("POST", "/commands/accrual.create")?.route.operationId).toBe("accrualCreate");
    expect(contract.match("POST", "/commands/accrualXcreate")).toBeUndefined();
    expect(contract.match("POST", "/guest/redemptions/rdm_1/confirm")?.params).toEqual({ redemptionId: "rdm_1" });
  });
});

describe("request bodies", () => {
  const contract = Contract.load();
  const route = (id: string) => contract.routes.find((r) => r.operationId === id);

  it("takes image uploads as raw bodies of the declared types", () => {
    expect(route("uploadImage")).toMatchObject({ rawTypes: ["image/png", "image/jpeg", "image/webp"], bodyRequired: true });
    expect(route("uploadImage")?.validateBody).toBeUndefined();
    expect(route("guestScan")).toMatchObject({ rawTypes: [], bodyRequired: true });
  });

  it("lets an optional JSON body be absent", () => {
    expect(route("createInstallLink")).toMatchObject({ bodyRequired: false });
    expect(route("createInstallLink")?.validateBody).toBeDefined();
  });

  it("reads a raw body up to one byte over the limit and no further", async () => {
    const chunks = [Buffer.alloc(100, 1), Buffer.alloc(100, 2), Buffer.alloc(100, 3)];
    const read = await readRaw(Readable.from(chunks), 150);
    expect(read.length).toBe(151);
    expect(read[0]).toBe(1);
    expect(read[150]).toBe(2);
    expect((await readRaw(Readable.from([Buffer.alloc(10, 7)]), 150)).length).toBe(10);
    expect((await readRaw(Readable.from([]), 150)).length).toBe(0);
  });
});

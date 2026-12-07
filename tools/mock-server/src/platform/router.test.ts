import { describe, expect, it } from "vitest";
import { handlers } from "../routes/index.ts";
import { Contract } from "./contract.ts";
import { notImplementedOperations } from "./router.ts";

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

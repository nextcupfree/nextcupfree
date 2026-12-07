import { describe, expect, it } from "vitest";
import { assertCanWrite, checkScopeSize, mergePatch, visibleAttrs } from "./attrs.ts";

describe("attrs", () => {
  const attrs = { client: { nickname: "Аня" }, staff: { note: "без сахара" }, owner: { segment: "vip" }, public: { color: "#6B3E26" } };

  it("shows each viewer only its scopes", () => {
    expect(visibleAttrs(attrs, "guest")).toEqual({ client: attrs.client, public: attrs.public });
    expect(visibleAttrs(attrs, "cashier")).toEqual({ client: attrs.client, staff: attrs.staff, public: attrs.public });
    expect(visibleAttrs(attrs, "owner")).toEqual(attrs);
    expect(visibleAttrs({ owner: {} }, "owner")).toEqual({});
  });

  it("enforces write rights per scope", () => {
    expect(() => assertCanWrite("guest", "client")).not.toThrow();
    expect(() => assertCanWrite("guest", "public")).toThrow(/may not write/);
    expect(() => assertCanWrite("cashier", "staff")).not.toThrow();
    expect(() => assertCanWrite("cashier", "owner")).toThrow();
    expect(() => assertCanWrite("owner", "client")).toThrow();
    for (const scope of ["staff", "owner", "public"] as const) expect(() => assertCanWrite("owner", scope)).not.toThrow();
  });

  it("applies JSON Merge Patch", () => {
    const target = { a: 1, nested: { x: 1, y: 2 }, list: [1, 2] };
    expect(mergePatch(target, { a: null, nested: { y: null, z: 3 }, list: [3], b: "new" })).toEqual({ nested: { x: 1, z: 3 }, list: [3], b: "new" });
    expect(target).toEqual({ a: 1, nested: { x: 1, y: 2 }, list: [1, 2] });
  });

  it("checks the scope size against attrs.maxBytes", () => {
    expect(() => checkScopeSize({ text: "x".repeat(100) }, 4096)).not.toThrow();
    expect(() => checkScopeSize({ text: "я".repeat(2100) }, 4096)).toThrow(expect.objectContaining({ code: "QUOTA_EXCEEDED", details: { quota: "attrs.maxBytes", limit: 4096 } }));
  });
});

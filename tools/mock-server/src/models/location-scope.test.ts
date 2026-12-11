import { describe, expect, it } from "vitest";
import { Failure } from "../platform/errors.ts";
import { locationScopeChange } from "./location-scope.ts";

describe("locationScopeChange", () => {
  it("keeps the Locations when the field is absent", () => {
    expect(locationScopeChange({ displayName: "Касса" })).toEqual({ kind: "keep" });
  });

  it("returns to all Locations on null", () => {
    expect(locationScopeChange({ locationIds: null })).toEqual({ kind: "all" });
  });

  it("replaces the Locations with a list", () => {
    expect(locationScopeChange({ locationIds: ["loc_a", "loc_b"] })).toEqual({ kind: "list", ids: ["loc_a", "loc_b"] });
  });

  it("refuses an empty list", () => {
    let err: unknown;
    try {
      locationScopeChange({ locationIds: [] });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(Failure);
    expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "locationIds" } });
  });
});

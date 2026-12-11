import { describe, expect, it } from "vitest";
import { scopeBody, scopePatch } from "./LocationScope.tsx";

describe("scopePatch", () => {
  it("sends null to go back to all Locations from a restriction", () => {
    expect(scopePatch(undefined, ["loc_1"])).toEqual({ locationIds: null });
  });

  it("sends nothing when the scope stays all Locations", () => {
    expect(scopePatch(undefined, undefined)).toEqual({});
  });

  it("sends the chosen Locations", () => {
    expect(scopePatch(["loc_2"], undefined)).toEqual({ locationIds: ["loc_2"] });
    expect(scopePatch(["loc_1", "loc_2"], ["loc_1"])).toEqual({ locationIds: ["loc_1", "loc_2"] });
  });
});

describe("scopeBody", () => {
  it("leaves the field out for all Locations", () => {
    expect(scopeBody(undefined)).toEqual({});
    expect(scopeBody(["loc_1"])).toEqual({ locationIds: ["loc_1"] });
  });
});

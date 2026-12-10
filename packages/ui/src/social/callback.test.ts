import { describe, expect, it } from "vitest";
import { readCallbackParams } from "./callback.ts";

const state = "s".repeat(32);

describe("readCallbackParams", () => {
  it("splits the state from the other query parameters", () => {
    expect(readCallbackParams(`?state=${state}&code=abc&device_id=d1`)).toEqual({
      state,
      params: { code: "abc", device_id: "d1" },
    });
  });

  it("passes provider error parameters through for the server to judge", () => {
    expect(readCallbackParams(`?error=access_denied&error_description=User%20denied&state=${state}`)).toEqual({
      state,
      params: { error: "access_denied", error_description: "User denied" },
    });
  });

  it("returns null without a state", () => {
    expect(readCallbackParams("?code=abc")).toBeNull();
    expect(readCallbackParams("")).toBeNull();
    expect(readCallbackParams("?state=")).toBeNull();
  });

  it("returns null when the URL cannot be a provider callback", () => {
    expect(readCallbackParams(`?state=${"s".repeat(257)}&code=a`)).toBeNull();
    const many = Array.from({ length: 21 }, (_, i) => `p${i}=v`).join("&");
    expect(readCallbackParams(`?state=${state}&${many}`)).toBeNull();
    expect(readCallbackParams(`?state=${state}&code=${"x".repeat(4097)}`)).toBeNull();
  });

  it("ignores the fragment", () => {
    expect(readCallbackParams(`?state=${state}&code=a#tgAuthResult=x`)).toEqual({ state, params: { code: "a" } });
  });
});

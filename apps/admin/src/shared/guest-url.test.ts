import { describe, expect, it } from "vitest";
import { guestScanUrl } from "./guest-url.ts";

describe("guestScanUrl", () => {
  it("joins the guest app and the Register code", () => {
    expect(guestScanUrl("AB12CD34EF", "https://nextcupfree.com")).toBe("https://nextcupfree.com/q/AB12CD34EF");
    expect(guestScanUrl("AB12CD34EF", "https://nextcupfree.com//")).toBe("https://nextcupfree.com/q/AB12CD34EF");
  });

  it("encodes the code", () => {
    expect(guestScanUrl("a b/c", "http://x")).toBe("http://x/q/a%20b%2Fc");
  });

  it("uses the build's guest app by default", () => {
    expect(guestScanUrl("X")).toBe("https://guest.test/q/X");
  });
});

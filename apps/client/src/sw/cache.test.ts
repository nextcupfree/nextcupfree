import { describe, expect, it } from "vitest";
import { cacheStrategy } from "./cache.ts";

const origin = "https://nextcupfree.com";
const get = (url: string, mode = "cors") => ({ method: "GET", mode, url });

describe("cacheStrategy", () => {
  it.each([
    [get("https://nextcupfree.com/cards/bus_1", "navigate"), "network-first-shell"],
    [get("https://nextcupfree.com/assets/index-abc.js"), "cache-first"],
    [get("https://nextcupfree.com/api/v1/guest/cards"), "network-only"],
    [get("https://nextcupfree.com/api/v1/manifest/tok", "navigate"), "network-only"],
    [get("https://nextcupfree.com/_dev/push", "navigate"), "network-only"],
    [{ method: "POST", mode: "cors", url: "https://nextcupfree.com/assets/x.js" }, "network-only"],
    [get("https://example.com/assets/x.js"), "network-only"],
    [get("https://nextcupfree.com/icons/icon-192.png"), "network-only"],
  ])("%o → %s", (request, expected) => {
    expect(cacheStrategy(request, origin)).toBe(expected);
  });
});

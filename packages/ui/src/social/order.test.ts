import { describe, expect, it } from "vitest";
import { orderProviders } from "./order.ts";

describe("orderProviders", () => {
  it("puts Yandex ID and VK ID first in Russian", () => {
    expect(orderProviders(["telegram", "yandex", "vk"], "ru")).toEqual(["yandex", "vk", "telegram"]);
  });

  it("puts Telegram first in English", () => {
    expect(orderProviders(["vk", "yandex", "telegram"], "en")).toEqual(["telegram", "yandex", "vk"]);
  });

  it("keeps only the providers the server lists", () => {
    expect(orderProviders(["vk"], "en")).toEqual(["vk"]);
    expect(orderProviders([], "ru")).toEqual([]);
    expect(orderProviders(undefined, "ru")).toEqual([]);
  });

  it("drops providers the app does not know and duplicates", () => {
    expect(orderProviders(["myspace", "vk", "vk"], "ru")).toEqual(["vk"]);
  });

  it("puts Google and Apple last in Russian and first in English", () => {
    const all = ["telegram", "yandex", "vk", "google", "apple"];
    expect(orderProviders(all, "ru")).toEqual(["yandex", "vk", "telegram", "google", "apple"]);
    expect(orderProviders(all, "en")).toEqual(["google", "apple", "telegram", "yandex", "vk"]);
    expect(orderProviders(["apple", "vk"], "en")).toEqual(["apple", "vk"]);
  });

  it.each([
    ["ru", ["yandex", "vk", "telegram", "google", "apple"]],
    ["kk", ["yandex", "vk", "telegram", "google", "apple"]],
    ["uz", ["yandex", "vk", "telegram", "google", "apple"]],
    ["en", ["google", "apple", "telegram", "yandex", "vk"]],
    ["de", ["google", "apple", "telegram", "yandex", "vk"]],
  ] as const)("orders every provider for %s", (locale, expected) => {
    expect(orderProviders(["telegram", "yandex", "vk", "google", "apple"], locale)).toEqual(expected);
  });
});

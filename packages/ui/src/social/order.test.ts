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
    expect(orderProviders(["google", "vk", "vk"], "ru")).toEqual(["vk"]);
  });
});

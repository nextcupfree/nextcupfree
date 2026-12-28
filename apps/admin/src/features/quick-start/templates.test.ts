import { assetPacks } from "@nextcupfree/assets";
import { stamps } from "@nextcupfree/mechanics";
import { locales } from "@nextcupfree/ui";
import { describe, expect, it } from "vitest";
import { quickStartMessages } from "./messages.ts";
import { templateConfig, templateIds, templates } from "./templates.ts";

describe("Program templates", () => {
  it.each(templateIds)("%s is a valid stamps Program with an existing Asset pack", (id) => {
    const config = templateConfig(id, { title: "Reward", cost: templates[id].cost });
    expect(stamps.validateConfig(config)).toEqual({});
    expect(Object.values(assetPacks).map((pack) => pack.id)).toContain(config.assetPack);
  });

  it.each(locales)("have a Reward title in %s, except “other”", (locale) => {
    for (const id of ["coffee", "bakery", "salon"] as const) expect(quickStartMessages[locale][`reward.${id}`]).toMatch(/\S/);
  });

  it("keeps the welcome Stamp below a cheap Reward", () => {
    const config = templateConfig("coffee", { title: "Reward", cost: 1 });
    expect(config.welcome).toBe(0);
    expect(stamps.validateConfig(config)).toEqual({});
  });
});

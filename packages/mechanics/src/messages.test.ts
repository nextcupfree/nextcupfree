import { checkBundles } from "@nextcupfree/ui";
import { describe, expect, it } from "vitest";
import { mechanicsMessages } from "./messages.ts";

describe("mechanicsMessages", () => {
  it("has the same placeholders as Russian in every language and no empty strings", () => {
    expect(checkBundles({ mechanicsMessages })).toEqual([]);
  });
});

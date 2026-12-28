import { checkBundles } from "@nextcupfree/ui";
import { expect, it } from "vitest";
import { demoMessages } from "./demo/messages.ts";

it("every message bundle is complete in all UI languages", () => {
  expect(checkBundles({ demoMessages })).toEqual([]);
});

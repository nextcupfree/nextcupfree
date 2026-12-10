// Every message bundle of the admin app is complete in all UI languages.
import { checkBundles, type MessageBundle, type Messages } from "@nextcupfree/ui";
import { describe, expect, it } from "vitest";

const modules = import.meta.glob<Record<string, unknown>>(["./**/messages.ts", "./**/*-messages.ts"], { eager: true });

function bundlesOf(found: Record<string, Record<string, unknown>>): Record<string, MessageBundle<Messages>> {
  const bundles: Record<string, MessageBundle<Messages>> = {};
  for (const [path, exports] of Object.entries(found)) {
    for (const [name, value] of Object.entries(exports)) {
      if (typeof value === "object" && value !== null && "ru" in value) bundles[`${path}#${name}`] = value as MessageBundle<Messages>;
    }
  }
  return bundles;
}

describe("message bundles", () => {
  const bundles = bundlesOf(modules);

  it("finds the bundles", () => {
    expect(Object.keys(bundles).length).toBeGreaterThanOrEqual(23);
  });

  it("have every key and placeholder in every language", () => {
    expect(checkBundles(bundles)).toEqual([]);
  });
});

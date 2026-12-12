import { checkBundles, type MessageBundle, type Messages } from "@nextcupfree/ui";
import { describe, expect, it } from "vitest";

// Every message bundle of the app: `messages.ts` files and the consent texts kept next to their code.
const modules = import.meta.glob<Record<string, unknown>>(["./**/messages.ts", "./features/card/birthday.ts", "./features/card/guest-name.ts", "./features/card/survey.ts", "./features/push/consent.ts"], {
  eager: true,
});

const isBundle = (value: unknown): value is MessageBundle<Messages> => typeof value === "object" && value !== null && "ru" in value && "en" in value;

const bundles = Object.fromEntries(
  Object.entries(modules).flatMap(([path, exports]) =>
    Object.entries(exports)
      .filter((entry): entry is [string, MessageBundle<Messages>] => isBundle(entry[1]))
      .map(([name, bundle]) => [`${path}#${name}`, bundle] as const),
  ),
);

describe("message bundles", () => {
  it("finds the bundles", () => {
    expect(Object.keys(bundles).length).toBeGreaterThanOrEqual(16);
  });

  it("have every language with the placeholders of Russian and no empty texts", () => {
    expect(checkBundles(bundles)).toEqual([]);
  });
});

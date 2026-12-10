import { describe, expect, it } from "vitest";
import * as ui from "../index.ts";
import { socialMessages } from "../social/messages.ts";
import { checkBundles } from "./consistency.ts";
import { coreMessages } from "./core-messages.ts";
import { defineMessages, type MessageBundle, type Messages } from "./messages.ts";

const good = defineMessages({
  ru: {
    hello: "Привет, {name}! Вы в «{place}»",
    stamps: { one: "{count} отметка", few: "{count} отметки", many: "{count} отметок", other: "{count} отметки" },
  },
  en: {
    hello: "Hello, {name}! You are at “{place}”",
    stamps: { one: "One stamp", other: "{count} stamps" },
  },
  kk: {
    hello: "Сәлем, {name}! Сіз «{place}» ішіндесіз",
    stamps: { one: "{count} белгі", other: "{count} белгі" },
  },
  uz: {
    hello: "Salom, {name}! Siz «{place}»dasiz",
    stamps: "{count} ta belgi",
  },
  de: {
    hello: "Sie sind bei „{place}“, {name}!",
    stamps: { one: "{count} Stempel", other: "{count} Stempel" },
  },
});

/** A bundle with a mistake the type checker cannot see (as plain JS or a cast would allow). */
function broken(patch: Partial<Record<keyof typeof good, Partial<Messages>>>): MessageBundle<Messages> {
  const copy: Record<string, Messages> = {};
  for (const [locale, messages] of Object.entries(good)) copy[locale] = { ...messages, ...patch[locale as keyof typeof good] };
  return copy as unknown as MessageBundle<Messages>;
}

describe("checkBundles", () => {
  it("is part of the package API for the apps' tests", () => {
    expect(ui.checkBundles).toBe(checkBundles);
  });

  it("accepts bundles with the same placeholders in any order, plural or not", () => {
    expect(checkBundles({ good })).toEqual([]);
  });

  it("accepts the bundles of this package", () => {
    expect(checkBundles({ coreMessages, socialMessages })).toEqual([]);
  });

  it("reports a missing placeholder with the bundle, language and key", () => {
    expect(checkBundles({ greetings: broken({ de: { hello: "Hallo, {name}!" } }) })).toEqual([
      "greetings de.hello: placeholders {name} differ from ru {name}, {place}",
    ]);
  });

  it("reports an extra or misspelled placeholder", () => {
    expect(checkBundles({ greetings: broken({ kk: { hello: "Сәлем, {nam}! «{place}»" } }) })).toEqual([
      "greetings kk.hello: placeholders {nam}, {place} differ from ru {name}, {place}",
    ]);
  });

  it("reports empty strings and empty plural forms", () => {
    expect(
      checkBundles({
        greetings: broken({ uz: { hello: "  " }, de: { stamps: { one: "", other: "{count} Stempel" } } }),
      }),
    ).toEqual(["greetings uz.hello: empty", "greetings de.stamps: empty"]);
  });

  it("reports missing and extra keys", () => {
    const bundle = broken({ de: { extra: "x" } }) as unknown as Record<string, Record<string, unknown>>;
    delete bundle["kk"]?.["hello"];
    expect(checkBundles({ greetings: bundle as unknown as MessageBundle<Messages> })).toEqual([
      "greetings kk.hello: missing",
      "greetings de.extra: not in ru",
    ]);
  });

  it("reports a missing language", () => {
    const { uz: _, ...bundle } = good;
    expect(checkBundles({ greetings: bundle as unknown as MessageBundle<Messages> })).toEqual(["greetings uz: missing"]);
  });
});

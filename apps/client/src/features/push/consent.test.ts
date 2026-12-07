import { describe, expect, it } from "vitest";
import { consentMessages, marketingConsentVersion } from "./consent.ts";

describe("Marketing consent text", () => {
  // Released wording is immutable: changing it requires a new version (advertising law, art. 18).
  it("keeps the marketing-v1 texts unchanged", () => {
    expect(marketingConsentVersion).toBe("marketing-v1");
    expect(consentMessages.ru["consent.marketing-v1"]).toBe("Согласен получать акции и новости от «{business}»");
    expect(consentMessages.en["consent.marketing-v1"]).toBe("I agree to receive offers and news from “{business}”");
  });
});

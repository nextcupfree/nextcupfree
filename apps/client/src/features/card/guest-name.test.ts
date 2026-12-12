import { describe, expect, it } from "vitest";
import { customer } from "../../test-utils.tsx";
import { guestNameConsentVersion, guestNameOf, guestNamePatch, hasNameConsent, isNameTooLong, normalizeGuestName } from "./guest-name.ts";

const named = (client: Record<string, unknown>) => customer({ attrs: { client } });

describe("guest name", () => {
  it("is stored without spaces around it and with single spaces inside", () => {
    expect(normalizeGuestName("  Анна   Мария\t")).toBe("Анна Мария");
    expect(normalizeGuestName("   ")).toBe("");
  });

  it("is up to 40 characters, counted as characters", () => {
    expect(isNameTooLong("я".repeat(40))).toBe(false);
    expect(isNameTooLong("я".repeat(41))).toBe(true);
    expect(isNameTooLong("🦊".repeat(40))).toBe(false);
    expect(isNameTooLong(`  ${"я".repeat(40)}  `)).toBe(false);
  });

  it("is read only from a string", () => {
    expect(guestNameOf(named({ name: " Аня " }))).toBe("Аня");
    for (const name of [undefined, null, 7, {}, ["Аня"], "  "]) expect(guestNameOf(named({ name }))).toBeUndefined();
    expect(guestNameOf(customer())).toBeUndefined();
  });

  it("goes with the consent version and time; an empty name removes both", () => {
    const at = new Date("2026-12-12T10:00:00Z");
    expect(guestNamePatch(" Аня ", at)).toEqual({ name: "Аня", nameConsent: { textVersion: "guest-name-v1", at: "2026-12-12T10:00:00.000Z" } });
    expect(guestNamePatch("Аня", undefined)).toEqual({ name: "Аня" });
    expect(guestNamePatch("  ", at)).toEqual({ name: null, nameConsent: null });
  });

  it("knows a stored consent of the current version", () => {
    expect(hasNameConsent(named({ nameConsent: { textVersion: guestNameConsentVersion, at: "x" } }))).toBe(true);
    expect(hasNameConsent(named({ nameConsent: { textVersion: "guest-name-v0" } }))).toBe(false);
    for (const nameConsent of [undefined, null, "guest-name-v1", 1]) expect(hasNameConsent(named({ nameConsent }))).toBe(false);
  });

  it("the consent text version is stable", () => {
    expect(guestNameConsentVersion).toBe("guest-name-v1");
  });
});

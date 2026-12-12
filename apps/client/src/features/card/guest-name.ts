// The guest's name for one business (docs/protocol.md «Имя гостя»): `attrs.client.name` with the consent
// next to it. The Cashier sees it at the register. The name is never logged.
import { defineMessages } from "@nextcupfree/ui";
import type { Customer } from "../../shared/types.ts";

/**
 * Version of the name consent wording stored as `nameConsent.textVersion`. The texts of a released
 * version must never change: new wording → new version.
 */
export const guestNameConsentVersion = "guest-name-v1";

export const guestNameConsentMessages = defineMessages({
  ru: { "consent.guest-name-v1": "Согласен на обработку имени, чтобы сотрудники «{business}» видели его на кассе" },
  en: { "consent.guest-name-v1": "I agree to the processing of my name so that the staff of “{business}” see it at the register" },
  kk: { "consent.guest-name-v1": "«{business}» қызметкерлері кассада көруі үшін атымды өңдеуге келісемін" },
  uz: { "consent.guest-name-v1": "“{business}” xodimlari kassada koʻrishi uchun ismimni qayta ishlashga roziman" },
  de: { "consent.guest-name-v1": "Ich willige in die Verarbeitung meines Namens ein, damit die Mitarbeitenden von „{business}“ ihn an der Kasse sehen" },
});

export const guestNameConsentKey = `consent.${guestNameConsentVersion}` as const;

export const guestNameMax = 40;

/** The name as it is stored: no spaces around it, single spaces inside. */
export function normalizeGuestName(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function isNameTooLong(value: string): boolean {
  return [...normalizeGuestName(value)].length > guestNameMax;
}

/** The stored name; attrs are free-form, so anything but a non-empty string is no name. */
export function guestNameOf(customer: Customer): string | undefined {
  const value = customer.attrs?.client?.["name"];
  return typeof value === "string" ? normalizeGuestName(value) || undefined : undefined;
}

/** Whether the guest has agreed to the current wording. */
export function hasNameConsent(customer: Customer): boolean {
  const value = customer.attrs?.client?.["nameConsent"];
  return typeof value === "object" && value !== null && (value as { textVersion?: unknown }).textVersion === guestNameConsentVersion;
}

/**
 * The Merge Patch of the `client` scope: the name, with the consent when it was given now (`consentAt`);
 * an empty name removes the name and its consent.
 */
export function guestNamePatch(value: string, consentAt: Date | undefined): Record<string, unknown> {
  const name = normalizeGuestName(value);
  if (name === "") return { name: null, nameConsent: null };
  return consentAt ? { name, nameConsent: { textVersion: guestNameConsentVersion, at: consentAt.toISOString() } } : { name };
}

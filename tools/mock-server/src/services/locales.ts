// Where the language of a text comes from (docs/protocol.md «Языки»). Logs the choice per text at DEBUG:
// kind, locale and source only, never addresses or tokens.
import type { App } from "../app.ts";
import type { Locale } from "../models/locale.ts";
import { logger } from "../platform/log.ts";
import type { StaffRec } from "../store/store.ts";

const log = logger("locale");

/** Where a text's locale came from. */
export type LocaleSource = "owner" | "recipient" | "sign-up" | "inviter" | "accept-language";

/** Records the locale chosen for one text. */
export function chosenLocale(kind: string, locale: Locale, source: LocaleSource): Locale {
  log.debug("text locale", { kind, locale, source });
  return locale;
}

/** The earliest active Owner of a business (by `createdAt`, then insertion order). */
export function earliestOwner(app: App, businessId: string): StaffRec | undefined {
  let first: StaffRec | undefined;
  for (const s of app.store.staff.values()) {
    if (s.businessId !== businessId || s.role !== "owner") continue;
    if (!first || s.createdAt < first.createdAt) first = s;
  }
  return first;
}

/** The Owner's locale: the language of the texts the server writes for the business (`ru` without an Owner). */
export function businessLocale(app: App, businessId: string, kind: string): Locale {
  return chosenLocale(kind, earliestOwner(app, businessId)?.locale ?? "ru", "owner");
}

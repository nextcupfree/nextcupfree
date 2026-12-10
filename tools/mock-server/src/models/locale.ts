// Locales of the texts the server writes (docs/protocol.md «Языки») and the `Accept-Language` match.
import type { S } from "../store/store.ts";

export type Locale = S["Locale"];

/** Every protocol locale; `ru` is the default. */
export const locales = ["ru", "en", "kk", "uz", "de"] as const satisfies readonly Locale[];

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (locales as readonly string[]).includes(v);
}

/** BCP 47 tag for `Intl` (dates, numbers); `uz` texts are Latin script. */
export const intlTag: Record<Locale, string> = { ru: "ru-RU", en: "en-GB", kk: "kk-KZ", uz: "uz-Latn-UZ", de: "de-DE" };

const tagRe = /^(?:\*|[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*)$/;
const qRe = /^[qQ]\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/;

/**
 * The locale of an `Accept-Language` header: the supported tag with the highest q-value, list order
 * breaking ties; `q=0` and `*` are skipped; a tag matches by its first subtag, any case
 * (`uz-Cyrl` → `uz` too). No supported tag, a malformed header or none → `ru`.
 */
export function preferredLocale(header: string | undefined): Locale {
  if (header === undefined) return "ru";
  let best: { locale: Locale; q: number } | undefined;
  for (const raw of header.split(",")) {
    const entry = raw.trim();
    if (entry === "") continue;
    const [tagPart = "", ...params] = entry.split(";").map((p) => p.trim());
    if (!tagRe.test(tagPart) || params.length > 1) return "ru";
    let q = 1;
    if (params.length === 1) {
      const m = qRe.exec(params[0] ?? "");
      if (!m?.[1]) return "ru";
      q = Number(m[1]);
    }
    if (tagPart === "*" || q === 0) continue;
    const primary = (tagPart.split("-")[0] ?? "").toLowerCase();
    if (isLocale(primary) && (best === undefined || q > best.q)) best = { locale: primary, q };
  }
  return best?.locale ?? "ru";
}

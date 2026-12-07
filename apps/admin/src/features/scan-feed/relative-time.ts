// "2 minutes ago" for the Scan feed.
import type { Locale } from "@nextcupfree/ui";

export function relativeTime(iso: string, now: number, locale: Locale): string {
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const seconds = Math.round((Date.parse(iso) - now) / 1000);
  if (Math.abs(seconds) < 60) return format.format(0, "minute");
  return format.format(Math.round(seconds / 60), "minute");
}

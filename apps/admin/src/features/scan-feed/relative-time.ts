// "2 minutes ago" for the Scan feed.
import { formatRelativeMinutes, type Locale } from "@nextcupfree/ui";

export function relativeTime(iso: string, now: number, locale: Locale): string {
  const seconds = Math.round((Date.parse(iso) - now) / 1000);
  if (Math.abs(seconds) < 60) return formatRelativeMinutes(0, locale);
  return formatRelativeMinutes(Math.round(seconds / 60), locale);
}

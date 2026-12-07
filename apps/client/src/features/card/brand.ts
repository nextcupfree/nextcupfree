// Business branding from `attrs.public` (owner-set, public data).
import type { PublicBusiness } from "../../shared/types.ts";

function publicAttr(business: PublicBusiness, name: string): unknown {
  return business.attrs?.public?.[name];
}

/** `attrs.public.brandColor` when it is a string; `ThemeScope` checks validity and contrast. */
export function brandColor(business: PublicBusiness): string | undefined {
  const value = publicAttr(business, "brandColor");
  return typeof value === "string" ? value : undefined;
}

/** `attrs.public.logoUrl` only when it is a same-origin path (the CSP allows images from 'self' only). */
export function logoUrl(business: PublicBusiness): string | undefined {
  const value = publicAttr(business, "logoUrl");
  if (typeof value !== "string") return undefined;
  return value.startsWith("/") && !value.startsWith("//") ? value : undefined;
}

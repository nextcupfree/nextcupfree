/** Latitude and longitude of a Location (Apple Wallet shows the pass near it). */
export type Coordinates = { lat: number; lng: number };

const number = String.raw`-?\d{1,3}(?:\.\d+)?`;
const pair = new RegExp(String.raw`^(${number})\s*(?:,\s*|\s+)(${number})$`);

/**
 * Reads coordinates as Yandex Maps and Google Maps copy them:
 * "55.755864, 37.617698" or "55.755864 37.617698". An empty field is null;
 * anything else, or a value out of range, is "invalid".
 */
export function parseCoordinates(text: string): Coordinates | null | "invalid" {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const match = pair.exec(trimmed);
  if (!match) return "invalid";
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return "invalid";
  return { lat, lng };
}

/** The field text of stored coordinates. */
export function formatCoordinates(c: Coordinates | undefined): string {
  return c ? `${c.lat}, ${c.lng}` : "";
}

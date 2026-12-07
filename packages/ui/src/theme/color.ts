export type Rgb = { r: number; g: number; b: number };

const hexPattern = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Parses `#rgb` or `#rrggbb`; anything else is `null`. */
export function parseHexColor(input: string): Rgb | null {
  const value = input.trim();
  if (!hexPattern.test(value)) return null;
  const digits = value.length === 4 ? [...value.slice(1)].map((d) => d + d).join("") : value.slice(1);
  return {
    r: Number.parseInt(digits.slice(0, 2), 16),
    g: Number.parseInt(digits.slice(2, 4), 16),
    b: Number.parseInt(digits.slice(4, 6), 16),
  };
}

function toHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.x relative luminance. */
export function relativeLuminance(color: Rgb): number {
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

function contrastOf(a: Rgb, b: Rgb): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** WCAG 2.x contrast ratio of two hex colors (1–21). Throws on an invalid color. */
export function contrastRatio(a: string, b: string): number {
  const first = parseHexColor(a);
  const second = parseHexColor(b);
  if (!first || !second) throw new TypeError(`Invalid hex color: ${first ? b : a}`);
  return contrastOf(first, second);
}

export type AccentPalette = { accent: string; onAccent: string };

const white: Rgb = { r: 255, g: 255, b: 255 };
const black: Rgb = { r: 0, g: 0, b: 0 };
/** Minimum non-text contrast (WCAG 1.4.11) of the accent against the light surface. */
const minSurfaceContrast = 3;

/**
 * Turns a brand color into an accent palette, or `null` when the color is
 * invalid or too light to be seen on the light surface (`#FFFFFF`).
 * `onAccent` is black or white, whichever contrasts more with the accent.
 */
export function accentPalette(input: string): AccentPalette | null {
  const accent = parseHexColor(input);
  if (!accent) return null;
  if (contrastOf(accent, white) < minSurfaceContrast) return null;
  const onAccent = contrastOf(accent, white) >= contrastOf(accent, black) ? white : black;
  return { accent: toHex(accent), onAccent: toHex(onAccent) };
}

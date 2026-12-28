// Guest marker: an emoji and a two-digit number, e.g. "🦊 47". Stable per Customer.
import { randomInt } from "#runtime";

const emojis = ["🦊", "🐻", "🐼", "🐨", "🐯", "🦁", "🐸", "🐵", "🐧", "🦉", "🐙", "🦋", "🐢", "🦄", "🐝", "🐳", "🦔", "🐰", "🐱", "🐶", "🦒", "🦓", "🐘", "🦩"];

/** Picks a marker not in `taken` (markers in the register's 30-minute feed) when possible. */
export function pickMarker(taken: ReadonlySet<string>): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    const marker = `${emojis[randomInt(0, emojis.length)]} ${randomInt(10, 100)}`;
    if (!taken.has(marker)) return marker;
  }
  return `${emojis[randomInt(0, emojis.length)]} ${randomInt(10, 100)}`;
}

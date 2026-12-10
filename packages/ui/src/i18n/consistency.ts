import { locales } from "./locale.ts";
import type { Message, MessageBundle, Messages } from "./messages.ts";

const placeholderPattern = /\{(\w+)\}/g;

/** The texts of a message: the string itself, or every plural form given. */
function textsOf(message: Message): string[] {
  return typeof message === "string" ? [message] : Object.values(message).filter((form): form is string => typeof form === "string");
}

/** The `{name}` placeholders of every form of a message, sorted and listed once. */
function placeholdersOf(message: Message): string[] {
  const names = new Set<string>();
  for (const text of textsOf(message)) for (const match of text.matchAll(placeholderPattern)) names.add(match[1] ?? "");
  return [...names].sort();
}

const listed = (names: readonly string[]) => (names.length > 0 ? names.map((name) => `{${name}}`).join(", ") : "none");

/**
 * Checks message bundles beyond what the type checker sees: every language
 * has the keys of Russian and no others, no text is empty or blank, and
 * every message has the same `{param}` placeholders as in Russian (in any
 * order; for plural messages, across all forms). Returns the problems, one
 * line each (`<bundle> <locale>.<key>: <problem>`); an empty list means the
 * bundles are fine. The apps run it over their own bundles in a test.
 */
export function checkBundles(bundles: Readonly<Record<string, MessageBundle<Messages>>>): string[] {
  const problems: string[] = [];
  for (const [name, bundle] of Object.entries(bundles)) {
    const russian: Readonly<Record<string, Message>> = bundle.ru;
    for (const locale of locales) {
      const messages = (bundle as Partial<Record<string, Readonly<Record<string, Message | undefined>>>>)[locale];
      if (!messages) {
        problems.push(`${name} ${locale}: missing`);
        continue;
      }
      for (const [key, source] of Object.entries(russian)) {
        const message = messages[key];
        if (message === undefined) {
          problems.push(`${name} ${locale}.${key}: missing`);
        } else if (textsOf(message).some((text) => text.trim() === "")) {
          problems.push(`${name} ${locale}.${key}: empty`);
        } else if (locale !== "ru") {
          const expected = placeholdersOf(source);
          const actual = placeholdersOf(message);
          if (actual.join() !== expected.join()) {
            problems.push(`${name} ${locale}.${key}: placeholders ${listed(actual)} differ from ru ${listed(expected)}`);
          }
        }
      }
      for (const key of Object.keys(messages)) {
        if (!Object.hasOwn(russian, key)) problems.push(`${name} ${locale}.${key}: not in ru`);
      }
    }
  }
  return problems;
}

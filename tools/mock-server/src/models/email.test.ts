import { describe, expect, it } from "vitest";
import type { EmailKind } from "../store/store.ts";
import { emailTexts } from "./email.ts";
import { locales } from "./locale.ts";

const kinds: EmailKind[] = ["sign-in", "sign-up", "invite", "guest-recovery"];
const link = "https://admin.example/sign-in?token=t0k";

describe("emailTexts", () => {
  it.each(kinds)("writes %s in every locale with the link", (kind) => {
    const ru = emailTexts(kind, "ru", link);
    for (const locale of locales) {
      const t = emailTexts(kind, locale, link);
      expect(t.subject.trim(), `${kind} ${locale}`).not.toBe("");
      expect(t.text.trim(), `${kind} ${locale}`).not.toBe("");
      expect(t.text, `${kind} ${locale}`).toContain(link);
      if (locale !== "ru") {
        expect(t.subject, `${kind} ${locale}`).not.toBe(ru.subject);
        expect(t.text, `${kind} ${locale}`).not.toBe(ru.text);
      }
    }
  });

  it("writes different texts for different kinds", () => {
    for (const locale of locales) expect(new Set(kinds.map((k) => emailTexts(k, locale, link).subject)).size).toBe(kinds.length);
  });
});

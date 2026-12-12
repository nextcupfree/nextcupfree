import { describe, expect, it } from "vitest";
import type { LinkEmailKind } from "../store/store.ts";
import { emailTexts, lowRatingTexts } from "./email.ts";
import { feedbackReasons } from "./feedback.ts";
import { locales } from "./locale.ts";

const kinds: LinkEmailKind[] = ["sign-in", "sign-up", "invite", "guest-recovery"];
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

describe("lowRatingTexts", () => {
  const list = "https://admin.example/feedback?rating=low&status=unread";

  it("tells about one rating with its Location and reasons", () => {
    const t = lowRatingTexts("ru", { count: 1, rating: 2, location: "Центр", reasons: ["speed", "price"] }, list);
    expect(t.text).toContain("2 из 5");
    expect(t.text).toContain("Точка: Центр");
    expect(t.text).toContain("Что не понравилось: скорость, цена\n");
    expect(t.text).toContain(list);
    const bare = lowRatingTexts("ru", { count: 1, rating: 1, reasons: [] }, list).text;
    expect(bare).not.toContain("Точка");
    expect(bare).not.toContain("Что не понравилось");
  });

  it("gives only the number of several, in every locale", () => {
    const subjects = locales.map((l) => {
      const t = lowRatingTexts(l, { count: 17 }, list);
      expect(t.text).toContain("17");
      expect(lowRatingTexts(l, { count: 1, rating: 3, reasons: feedbackReasons }, list).text).not.toContain("undefined");
      return t.subject;
    });
    expect(new Set(subjects).size).toBe(locales.length);
  });
});

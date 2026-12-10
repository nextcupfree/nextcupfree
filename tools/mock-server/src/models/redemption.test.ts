import { describe, expect, it } from "vitest";
import type { RedemptionRec } from "../store/store.ts";
import { locales } from "./locale.ts";
import { confirmTexts, isDue, redemptionTtlMs } from "./redemption.ts";

describe("isDue", () => {
  const t0 = Date.parse("2026-12-07T12:00:00Z");
  const r = (status: RedemptionRec["status"]): RedemptionRec => ({
    id: "rdm_1", businessId: "b", customerId: "c", programId: "p", kind: "reward", rewardId: "r", counter: "stamps", cost: 6,
    status, requestedAt: t0, expiresAt: t0 + redemptionTtlMs,
  });

  it("expires a pending redemption after 5 minutes only", () => {
    expect(isDue(r("pending"), t0 + redemptionTtlMs - 1)).toBe(false);
    expect(isDue(r("pending"), t0 + redemptionTtlMs)).toBe(true);
    expect(isDue(r("confirmed"), t0 + 10 * redemptionTtlMs)).toBe(false);
    expect(isDue(r("cancelled"), t0 + 10 * redemptionTtlMs)).toBe(false);
  });
});

describe("confirmTexts", () => {
  it("asks to confirm a Reward by its title in every locale (the title is the Owner's and stays as written)", () => {
    const ru = confirmTexts("ru", { kind: "reward", rewardTitle: "Капучино" });
    expect(ru).toEqual({ title: "Подтвердите списание", body: "Капучино" });
    for (const locale of locales) {
      const t = confirmTexts(locale, { kind: "reward", rewardTitle: "Капучино" });
      expect(t.body).toBe("Капучино");
      expect(t.title.trim(), locale).not.toBe("");
      if (locale !== "ru") expect(t.title, locale).not.toBe(ru.title);
    }
  });

  it("describes a discount with the locale's decimal separator", () => {
    const want: Record<(typeof locales)[number], string> = { ru: "500,99", en: "500.99", kk: "500,99", uz: "500,99", de: "500,99" };
    const ru = confirmTexts("ru", { kind: "discount", cost: 150, receiptAmount: 50_099 });
    expect(ru.body).toBe("Скидка 150 ₽ баллами на чек 500,99 ₽");
    for (const locale of locales) {
      const t = confirmTexts(locale, { kind: "discount", cost: 150, receiptAmount: 50_099 });
      expect(t.body, locale).toContain(want[locale]);
      expect(t.body, locale).toContain("150");
      if (locale !== "ru") {
        expect(t.title, locale).not.toBe(ru.title);
        expect(t.body, locale).not.toBe(ru.body);
      }
    }
  });

  it("writes whole rubles without a fraction and without grouping", () => {
    for (const locale of locales) {
      const body = confirmTexts(locale, { kind: "discount", cost: 30, receiptAmount: 150_000 }).body;
      expect(body, locale).toMatch(/1500(?![.,]\d)/);
    }
  });
});

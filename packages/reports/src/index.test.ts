import { describe, expect, it } from "vitest";
import { allDefinitions, layout, reportDefinitions, textFor, type LocalizedText } from "./index.ts";

describe("report definitions", () => {
  it("loads the definitions next to package.json", () => {
    expect(allDefinitions.map((d) => d.id)).toContain("customers");
    expect(allDefinitions.every((d) => d.title.ru && d.title.en)).toBe(true);
  });

  it.each(["ru", "en", "kk", "uz", "de"] as const)("titles and describes every built-in report in %s", (locale) => {
    for (const d of allDefinitions) {
      expect(d.title[locale]?.trim(), d.id).toBeTruthy();
      if (d.description) expect(d.description[locale]?.trim(), d.id).toBeTruthy();
    }
  });

  it("has unique ids", () => {
    const ids = allDefinitions.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("lays out every definition exactly once", () => {
    expect([...layout].sort()).toEqual(allDefinitions.map((d) => d.id).sort());
    expect(new Set(layout).size).toBe(layout.length);
    expect(reportDefinitions.map((d) => d.id)).toEqual(layout);
  });

  it("counts the Reminders sent in the last 30 days after the subscribers", () => {
    const d = allDefinitions.find((x) => x.id === "reminders-sent");
    expect(d?.query).toEqual({
      dataset: "notifications",
      measures: ["count"],
      filters: [
        { field: "kind", op: "in", value: ["reminder.almostThere", "reminder.rewardWaiting", "reminder.winBack", "reminder.expiring"] },
        { field: "createdAt", op: "gte", value: "-30d" },
      ],
    });
    expect(d?.view).toEqual({ type: "number", y: "count" });
    expect(layout.indexOf("reminders-sent")).toBe(layout.indexOf("subscribers") + 1);
  });

  it("adds points and bills after the stamps, only for points Programs", () => {
    const at = layout.indexOf("stamps");
    expect(layout.slice(at + 1, at + 4)).toEqual(["points", "receipts", "average-receipt"]);
    const points = allDefinitions.find((d) => d.id === "points");
    expect(points?.mechanic).toBe("points");
    expect(points?.query.filters).toContainEqual({ field: "counter", op: "eq", value: "points" });
    for (const id of ["receipts", "average-receipt"]) {
      const d = allDefinitions.find((x) => x.id === id);
      expect(d?.mechanic, id).toBe("points");
      expect(d?.view.format, id).toBe("money");
      expect(d?.query.filters, id).toContainEqual({ field: "receiptAmount", op: "exists" });
    }
    expect(allDefinitions.find((d) => d.id === "average-receipt")?.query.measures).toEqual(["avg:receiptAmount"]);
    for (const id of ["stamps", "stamps-by-cashier"]) expect(allDefinitions.find((d) => d.id === id)?.mechanic, id).toBe("stamps");
  });

  it("adds the Feedback cards before the top guests, only the breakdowns paid", () => {
    const ids = ["feedback-rating", "feedback-low-share", "feedback-by-rating", "feedback-rating-trend", "feedback-by-location", "feedback-by-cashier"];
    const at = layout.indexOf("top-guests");
    expect(layout.slice(at - 6, at)).toEqual(ids);
    for (const id of ids) {
      const d = allDefinitions.find((x) => x.id === id);
      expect(d?.query.dataset, id).toBe("feedback");
      expect(d?.requiresFeature, id).toBe(id.startsWith("feedback-by-") && id !== "feedback-by-rating" ? "reports.builder" : undefined);
      expect(d?.view.format, id).toBe(d?.query.measures?.[0] === "avg:rating" ? "rating" : undefined);
    }
    const share = allDefinitions.find((x) => x.id === "feedback-low-share");
    expect(share?.query.filters).toEqual([...(share?.denominator?.filters ?? []), { field: "rating", op: "lte", value: 3 }]);
  });

  it("gives every ratio a denominator and leaves the time zone to the app", () => {
    for (const d of allDefinitions) {
      if (d.view.type === "ratio") expect(d.denominator, d.id).toBeDefined();
      expect(d.query.timeZone, d.id).toBeUndefined();
      expect(d.denominator?.timeZone, d.id).toBeUndefined();
    }
  });

  it("adds the paid breakdowns by Location and Cashier after the busiest days", () => {
    const ids = ["visits-by-location", "guests-by-location", "stamps-by-cashier", "redemptions-by-cashier"];
    const at = layout.indexOf("busiest-days");
    expect(layout.slice(at + 1, at + 5)).toEqual(ids);
    for (const id of ids) {
      const d = allDefinitions.find((x) => x.id === id);
      expect(d?.requiresFeature, id).toBe("reports.builder");
      expect(d?.view.type, id).toBe("bar");
      expect(d?.query.filters, id).toContainEqual({ field: "createdAt", op: "gte", value: "-30d" });
    }
    expect(allDefinitions.find((x) => x.id === "guests-by-location")?.query).toMatchObject({
      dataset: "scans",
      measures: ["countDistinct:customerId"],
      dimensions: ["locationId"],
    });
    expect(allDefinitions.find((x) => x.id === "stamps-by-cashier")?.query).toMatchObject({ dataset: "operations", measures: ["sum:amount"], dimensions: ["staffId"] });
  });
});

describe("textFor", () => {
  const full: LocalizedText = { ru: "Клиенты", en: "Customers", kk: "Клиенттер", uz: "Mijozlar", de: "Kunden" };
  // Third-party reports may have only the two required languages.
  const twoLanguages: LocalizedText = { ru: "Клиенты", en: "Customers" };

  it("picks the text in the UI language", () => {
    expect(textFor(full, "ru")).toBe("Клиенты");
    expect(textFor(full, "kk")).toBe("Клиенттер");
    expect(textFor(full, "uz")).toBe("Mijozlar");
    expect(textFor(full, "de")).toBe("Kunden");
  });

  it("falls back to English when the language is missing", () => {
    expect(textFor(twoLanguages, "kk")).toBe("Customers");
    expect(textFor(twoLanguages, "uz")).toBe("Customers");
    expect(textFor(twoLanguages, "de")).toBe("Customers");
    expect(textFor({ ...twoLanguages, de: "" }, "de")).toBe("Customers");
    expect(textFor(twoLanguages, "ru")).toBe("Клиенты");
  });
});

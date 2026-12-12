import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { stubChromeIntl } from "../testing.ts";
import { I18nProvider, useFormatters, useT } from "./I18nProvider.tsx";
import { defineMessages } from "./messages.ts";
import type { Locale } from "./locale.ts";

const bundle = defineMessages({ ru: { title: "Карта" }, en: { title: "Card" }, kk: { title: "Карта" }, uz: { title: "Karta" }, de: { title: "Karte" } });

function Title() {
  const t = useT(bundle);
  const { formatNumber } = useFormatters();
  return (
    <p>
      {t("title")} {formatNumber(1234.5)}
    </p>
  );
}

const ui = (locale: Locale) => (
  <I18nProvider locale={locale}>
    <Title />
  </I18nProvider>
);

function Formats() {
  const f = useFormatters();
  const texts = [
    f.formatDate("2026-03-07T09:05:00Z", "dateTime", "UTC"),
    f.formatNumber(12_345.6),
    f.formatNumber(0.46, { style: "percent" }),
    f.formatWeekday(1),
    f.formatRelativeMinutes(-5),
    f.formatMonth(3),
    f.formatMonthDay({ month: 3, day: 16 }),
    f.formatMonthDayRange({ start: { month: 3, day: 9 }, end: { month: 3, day: 23 } }),
  ];
  return <p data-testid="formats">{texts.join(" | ")}</p>;
}

describe("useFormatters", () => {
  let restore = () => {};
  afterEach(() => restore());

  it.each([
    ["kk", "2026 ж. 07 нау., 09:05 | 12 345,6 | 46% | дүйсенбі | 5 минут бұрын | Наурыз | 16 наурыз | 9–23 наурыз"],
    ["uz", "7-mar, 2026, 09:05 | 12 345,6 | 46% | dushanba | 5 daqiqa oldin | Mart | 16-mart | 9–23-mart"],
  ] as const)("formats in %s without the browser's data", (locale, text) => {
    restore = stubChromeIntl();
    render(
      <I18nProvider locale={locale}>
        <Formats />
      </I18nProvider>,
    );
    expect(screen.getByTestId("formats").textContent?.replace(/\s/g, " ")).toBe(text);
  });
});

describe("I18nProvider", () => {
  it("switches the language on rerender", () => {
    const { rerender } = render(ui("ru"));
    expect(screen.getByText(/Карта/).textContent).toBe("Карта 1 234,5");
    rerender(ui("en"));
    expect(screen.getByText(/Card/).textContent).toBe("Card 1,234.5");
  });

  it("throws a clear error outside the provider", () => {
    expect(() => render(<Title />)).toThrow("useT() must be used inside <I18nProvider>");
  });
});

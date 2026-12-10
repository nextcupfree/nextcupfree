import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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

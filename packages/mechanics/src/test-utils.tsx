import { I18nProvider, type Locale } from "@nextcupfree/ui";
import { render } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import type { ProgramLike } from "./types.ts";

/** Renders inside `I18nProvider`; test-only helper. */
export function renderWithI18n(ui: ReactElement, locale: Locale = "en") {
  const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider locale={locale}>{children}</I18nProvider>;
  return render(ui, { wrapper });
}

/** The program example from docs/protocol.md ("Пример программы"). */
export function protocolExampleProgram(): ProgramLike {
  return {
    mechanic: "stamps",
    assetPack: "coffee-classic",
    counters: {
      stamps: { maxPerOperation: 3, maxPerDay: 5, cooldownMinutes: 0, welcome: 1, carryOver: false },
    },
    rewards: [{ id: "free-coffee", counter: "stamps", cost: 6, attrs: { public: { title: "Бесплатный кофе" } } }],
  };
}

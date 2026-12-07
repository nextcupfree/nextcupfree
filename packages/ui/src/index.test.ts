import { describe, expect, it } from "vitest";
import * as ui from "./index.ts";

describe("public API", () => {
  it("exports the i18n, theme and component entry points", () => {
    for (const name of ["I18nProvider", "useT", "defineMessages", "detectLocale", "coreMessages", "errorMessageKey", "ThemeScope", "accentPalette", "Button", "NumberField", "Switch", "LanguageSwitcher", "GuestMarker", "QrCode", "QrScanner"]) {
      expect(ui, name).toHaveProperty(name);
    }
  });
});

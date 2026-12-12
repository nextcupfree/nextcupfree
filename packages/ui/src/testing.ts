// Test helpers for this package and the apps (`@nextcupfree/ui/testing`); never import them in app code.

const missing = /^(kk|uz)\b/;

function refuse(locales: unknown): void {
  for (const tag of Array.isArray(locales) ? locales : [locales]) {
    if (missing.test(String(tag))) throw new Error(`Chrome has no date and number data for "${String(tag)}": use the formatters of @nextcupfree/ui`);
  }
}

/**
 * Makes `Intl` as blind to Kazakh and Uzbek as Chrome is. Node knows both languages, so a test passes there
 * even when guests would see «2026 M03 7». Chrome writes such text silently; the stub throws instead.
 * `Intl.PluralRules` stays: Chrome has the plural rules. Returns a function that restores `Intl`.
 */
export function stubChromeIntl(): () => void {
  const real = globalThis.Intl;
  const blind = <C extends new (...args: never[]) => object>(constructor: C): C =>
    new Proxy(constructor, {
      construct(target, args, newTarget) {
        refuse(args[0]);
        return Reflect.construct(target, args, newTarget) as object;
      },
    });
  globalThis.Intl = Object.create(real, {
    NumberFormat: { value: blind(real.NumberFormat) },
    DateTimeFormat: { value: blind(real.DateTimeFormat) },
    RelativeTimeFormat: { value: blind(real.RelativeTimeFormat) },
  }) as typeof Intl;
  return () => {
    globalThis.Intl = real;
  };
}

# @nextcupfree/ui

Shared React components, design tokens and RU/EN i18n for both apps. Presentational only: components get data through props and never import the SDK or any other workspace package.

See [docs/architecture.md](../../docs/architecture.md).

## Setup

```tsx
import { I18nProvider, ThemeScope, detectLocale, type Locale } from "@nextcupfree/ui";

function Root() {
  const [locale, setLocale] = useState<Locale>(() => detectLocale(navigator.languages));
  return (
    <I18nProvider locale={locale} onLocaleChange={setLocale /* and persist it */}>
      <ThemeScope accentColor={brandColor /* optional */}>
        <App />
      </ThemeScope>
    </I18nProvider>
  );
}
```

## i18n

- Every module keeps its own strings: `defineMessages({ ru, en })`. The Russian set defines the keys; a missing or extra English key is a type error.
- `{name}` placeholders; numbers are formatted for the locale.
- Plurals: `{ one, few, many, other }` selected by the `count` param via `Intl.PluralRules` (`other` is the fallback).
- `useT(bundle)` returns `t(key, params?)`; `useLocale()` gives the language and a setter; `useFormatters()` formats numbers and dates.
- Dates and numbers go only through `useFormatters()` or, outside React, `formatDate`, `formatNumber`, `formatWeekday`, `formatRelativeMinutes`… with a `locale`. A date takes a style, not `Intl` options: `dateTime` (default), `shortDateTime`, `date`, `longDate`, `dayMonth`, `monthYear`, then an optional time zone. A new style needs a Kazakh and an Uzbek pattern in `format.ts`.
- Why: Chrome has no Kazakh and Uzbek data and writes «2026 M03 7» and «12,345.6» without an error, so these languages use our own names. `pnpm lint` refuses `Intl` with a UI language elsewhere (`scripts/check-intl.ts`).
- Node knows both languages and hides the problem: in tests of kk and uz call `stubChromeIntl()` from `@nextcupfree/ui/testing`, which makes `Intl` throw for them.
- `coreMessages` holds common actions and a message for every protocol error code; `errorMessageKey(error.code)` maps a code (or `"NETWORK"`) to its key, unknown codes to a generic message.

## Theme

- `tokens.css` defines `--ncf-*` custom properties (colors, spacing, radius, type, `--ncf-touch-target`) with light and dark schemes (`prefers-color-scheme`, or `colorScheme` on `ThemeScope`).
- `ThemeScope accentColor` applies a brand color (e.g. `attrs.public.brandColor`) only when it is a valid hex color with at least 3:1 contrast on white; otherwise the default accent stays. The on-accent text color (black or white) is chosen automatically. Whether a business may use its brand color is the app's decision.
- Styles are set through the React `style` prop (CSSOM), which the CSP allows; there are no inline `<style>` elements.

## Components

`Button`, `Card`, `Stack`, `Notice`, `Spinner`, `Field`, `TextField`, `NumberField`, `Switch`, `GuestMarker`, `LanguageSwitcher`.

QR: `QrCode` renders a value as inline SVG (dark on light in both schemes, via `uqr`); `QrScanner` shows the rear camera and calls `onResult` once per distinct decoded text (native `BarcodeDetector`, `jsqr` where it is missing, e.g. iOS Safari) and `onError("permission-denied" | "no-camera" | "unsupported")`. Class names use the `ncf-` prefix; touch targets are at least 44 px; form fields wire `aria-invalid` and `aria-describedby` to hints and errors.

## Scripts

`pnpm --filter @nextcupfree/ui test` · `pnpm --filter @nextcupfree/ui typecheck`

// Public API of @nextcupfree/ui. Importing it loads the design tokens (tokens.css).
import "./theme/tokens.css";

export * from "./i18n/index.ts";
export { coreMessages, errorMessageKey, type CoreMessageKey } from "./i18n/core-messages.ts";
export * from "./theme/index.ts";

export { Button, type ButtonProps, type ButtonVariant } from "./components/Button/Button.tsx";
export { Card, type CardProps } from "./components/Card/Card.tsx";
export { Field, type FieldControlProps, type FieldProps } from "./components/Field/Field.tsx";
export { GuestMarker, type GuestMarkerProps } from "./components/GuestMarker/GuestMarker.tsx";
export { LanguageSwitcher } from "./components/LanguageSwitcher/LanguageSwitcher.tsx";
export { Notice, type NoticeProps, type NoticeTone } from "./components/Notice/Notice.tsx";
export { QrCode, type QrCodeProps } from "./components/QrCode/QrCode.tsx";
export { QrScanner, type QrScannerError, type QrScannerProps } from "./components/QrScanner/QrScanner.tsx";
export { NumberField, type NumberFieldProps } from "./components/NumberField/NumberField.tsx";
export { Spinner, type SpinnerProps } from "./components/Spinner/Spinner.tsx";
export { Stack, type StackProps } from "./components/Stack/Stack.tsx";
export { Switch, type SwitchProps } from "./components/Switch/Switch.tsx";
export { TextField, type TextFieldProps } from "./components/TextField/TextField.tsx";

export { readCallbackParams, type SocialCallback } from "./social/callback.ts";
export { socialMessages, socialProviderLabel } from "./social/messages.ts";
export { isSocialProvider, orderProviders, socialProviders, type SocialProvider } from "./social/order.ts";
export { SocialButtons, type SocialButtonsProps } from "./social/SocialButtons.tsx";

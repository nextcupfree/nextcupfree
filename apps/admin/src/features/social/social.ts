// Social sign-in of Staff: start at a provider, read the outcome, explain refusals.
import { ProtocolError, type Schemas } from "@nextcupfree/sdk";
import { isSocialProvider, socialProviderLabel, type Locale, type SocialProvider } from "@nextcupfree/ui";
import { useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { errorCode } from "../../shared/errors.ts";
import { leaveTo } from "../../shared/leave.ts";

export type StartInput = Schemas["SocialStaffStartInput"];

/** Providers that report no verified email: a sign-up through them needs the typed one. */
export const withoutEmail: ReadonlySet<string> = new Set(["telegram", "vk"]);

export function providerName(provider: string, locale: Locale): string {
  return isSocialProvider(provider) ? socialProviderLabel(provider, locale) : provider;
}

export type Refusal = "notLinked" | "linkedElsewhere" | "alreadyLinked" | "emailTaken" | "emailRequired" | "expired" | "failed";

/** Why `complete` refused; null for errors worth retrying. */
export function refusalOf(error: unknown): Refusal | null {
  if (!(error instanceof ProtocolError)) return null;
  if (error.code === "NOT_FOUND") return "failed";
  if (error.code !== "VALIDATION_FAILED") return null;
  const { field, reason } = error.details;
  if (field === "provider" && (reason === "notLinked" || reason === "linkedElsewhere" || reason === "alreadyLinked")) return reason;
  if (field === "email" && reason === "taken") return "emailTaken";
  if (field === "email" && reason === "required") return "emailRequired";
  if (field === "state") return "expired";
  return "failed";
}

/** Location state the callback page leaves on «Account» after `linked`. */
export function linkedProviderOf(state: unknown): string | null {
  if (typeof state !== "object" || state === null) return null;
  const value = (state as { socialLinked?: unknown }).socialLinked;
  return typeof value === "string" ? value : null;
}

/** Starts sign-in, sign-up or linking: the browser leaves for the provider and comes back to `/social/<provider>`. */
export function useStartSocial() {
  const sdk = useSdk();
  const [busy, setBusy] = useState<SocialProvider | null>(null);
  const [error, setError] = useState<unknown>(null);
  const begin = async (provider: SocialProvider, input: StartInput) => {
    setBusy(provider);
    setError(null);
    try {
      const { authorizeUrl } = await sdk.auth.social.start(provider, input);
      leaveTo(authorizeUrl);
      // The page is leaving: keep the button busy.
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] social start failed", errorCode(cause));
      setError(cause);
      setBusy(null);
    }
  };
  return { busy, error, start: (provider: SocialProvider, input: StartInput) => void begin(provider, input) };
}

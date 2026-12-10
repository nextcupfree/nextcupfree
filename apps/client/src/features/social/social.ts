// Social sign-in of guests: start at a provider, read the outcome, explain refusals.
import { ProtocolError, type Client } from "@nextcupfree/sdk";
import { isSocialProvider, socialProviderLabel, type Locale, type SocialProvider } from "@nextcupfree/ui";
import { useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { errorCode } from "../../shared/errors.ts";
import { leaveTo } from "../../shared/leave.ts";

/** The provider's name for texts; an id this app does not know is shown as is. */
export function providerName(provider: string, locale: Locale): string {
  return isSocialProvider(provider) ? socialProviderLabel(provider, locale) : provider;
}

/** Why `complete` refused, in the words the guest sees; null for errors worth retrying. */
export type Refusal = "notLinked" | "alreadyLinked" | "expired" | "failed";

export function refusalOf(error: unknown): Refusal | null {
  if (!(error instanceof ProtocolError)) return null;
  if (error.code === "NOT_FOUND") return "failed";
  if (error.code !== "VALIDATION_FAILED") return null;
  const { field, reason } = error.details;
  if (field === "provider" && reason === "notLinked") return "notLinked";
  if (field === "provider" && reason === "alreadyLinked") return "alreadyLinked";
  if (field === "state") return "expired";
  return "failed";
}

/** Location state the callback page leaves for the page it returns to. */
export type SocialReturn = { social: { outcome: "linked" | "joined"; provider: string } };

export function socialReturnOf(state: unknown): SocialReturn["social"] | null {
  if (typeof state !== "object" || state === null) return null;
  const social = (state as Partial<SocialReturn>).social;
  return social && (social.outcome === "linked" || social.outcome === "joined") ? social : null;
}

/** A path of this app only: the server checks `returnTo` too, this keeps the router in the app. */
export function appPath(value: string | undefined): string {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") ? value : "/";
}

async function start(sdk: Client, provider: SocialProvider, returnTo: string): Promise<void> {
  const { authorizeUrl } = await sdk.guest.recovery.social.start(provider, { returnTo });
  leaveTo(authorizeUrl);
}

/** Starts «Привязать кабинет»: the browser leaves for the provider and comes back to `returnTo`. */
export function useStartSocial(returnTo: string) {
  const sdk = useSdk();
  const [busy, setBusy] = useState<SocialProvider | null>(null);
  const [error, setError] = useState<unknown>(null);
  const begin = async (provider: SocialProvider) => {
    setBusy(provider);
    setError(null);
    try {
      await start(sdk, provider, returnTo);
      // The page is leaving: keep the button busy.
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[social] start failed", errorCode(cause));
      setError(cause);
      setBusy(null);
    }
  };
  return { busy, error, start: (provider: SocialProvider) => void begin(provider) };
}

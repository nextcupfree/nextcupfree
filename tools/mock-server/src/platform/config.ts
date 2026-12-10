// Runtime settings from environment variables.
import { defaultPlanOffers, parsePlanOffers } from "../models/plan.ts";
import type { S } from "../store/store.ts";

export type Config = {
  /** Port to listen on; 0 picks a free port. */
  port: number;
  host: string;
  /** Extra allowed `Origin` values; the mock's own origin is always allowed. */
  origins: string[];
  /** Serve `/api/v1/_test/*` and the dev panel. */
  testSupport: boolean;
  /** Guest app origin: allowed `Origin`, base of the dev panel links (notification taps, recovery emails). */
  guestAppUrl: string;
  /** Admin app origin: allowed `Origin`, base of staff invite links and of the emails dev panel links. */
  adminAppUrl: string;
  /** What the Owner can prepay online (`/meta` `planOffers`); empty = online payment off. */
  planOffers: S["PlanOffer"][];
  /** Enabled Social providers (`/meta` `socialProviders`), all simulated; empty = Social sign-in off. */
  socialProviders: string[];
  /** Enabled Wallet providers (`/meta` `walletProviders`), simulated; empty = Wallet passes off. */
  walletProviders: S["WalletProviderId"][];
};

const providerId = /^[a-z][a-z0-9-]{1,31}$/;

/** `MOCK_SOCIAL_PROVIDERS`: comma-separated provider ids, `off` or empty for none. */
export function parseSocialProviders(value: string): string[] {
  const v = value.trim();
  if (v === "" || v === "off") return [];
  const ids = v.split(",").map((s) => s.trim()).filter(Boolean);
  for (const id of ids) if (!providerId.test(id)) throw new Error(`MOCK_SOCIAL_PROVIDERS: bad provider id ${JSON.stringify(id)}`);
  return [...new Set(ids)];
}

const walletProviderIds: readonly S["WalletProviderId"][] = ["apple", "google"];

/** `MOCK_WALLET_PROVIDERS`: comma-separated `apple`, `google`; `off` or empty for none. */
export function parseWalletProviders(value: string): S["WalletProviderId"][] {
  const v = value.trim();
  if (v === "" || v === "off") return [];
  const out: S["WalletProviderId"][] = [];
  for (const raw of v.split(",")) {
    const id = raw.trim();
    if (id === "") continue;
    const known = walletProviderIds.find((p) => p === id);
    if (!known) throw new Error(`MOCK_WALLET_PROVIDERS: unknown provider ${JSON.stringify(id)}`);
    if (!out.includes(known)) out.push(known);
  }
  return out;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env["PORT"] ?? "4010");
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`PORT must be 0..65535, got ${env["PORT"]}`);
  return {
    port,
    host: env["HOST"] ?? "127.0.0.1",
    origins: (env["MOCK_ORIGINS"] ?? "")
      .split(",")
      .map((s) => s.trim().replace(/\/+$/, ""))
      .filter(Boolean),
    testSupport: env["MOCK_TEST_SUPPORT"] !== "0",
    guestAppUrl: (env["MOCK_GUEST_APP_URL"] ?? "http://localhost:5173").replace(/\/+$/, ""),
    adminAppUrl: (env["MOCK_ADMIN_APP_URL"] ?? "http://localhost:5174").replace(/\/+$/, ""),
    planOffers: parsePlanOffers(env["MOCK_PLAN_OFFERS"] ?? defaultPlanOffers),
    socialProviders: parseSocialProviders(env["MOCK_SOCIAL_PROVIDERS"] ?? "telegram,yandex,vk,google,apple"),
    walletProviders: parseWalletProviders(env["MOCK_WALLET_PROVIDERS"] ?? "apple,google"),
  };
}

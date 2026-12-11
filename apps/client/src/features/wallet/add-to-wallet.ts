import type { WalletProviderId } from "../../shared/types.ts";
import { isAppleWalletPlatform, isIos, type PlatformEnv } from "../../shared/platform.ts";

/**
 * Providers to offer on this device, in display order: Apple where Apple Wallet opens a pass
 * (iPhone, iPad, Mac), Google everywhere except iPhone and iPad. Only providers the server enables.
 */
export function walletProvidersFor(env: PlatformEnv, enabled: readonly WalletProviderId[]): WalletProviderId[] {
  const fits: WalletProviderId[] = [];
  if (isAppleWalletPlatform(env)) fits.push("apple");
  if (!isIos(env)) fits.push("google");
  return fits.filter((provider) => enabled.includes(provider));
}

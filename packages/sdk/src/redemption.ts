import type { DiscountRedemption, Redemption } from "./resources/types.ts";

/** Tells a Points discount from a Redemption of a Reward. */
export function isDiscount(redemption: Redemption): redemption is Redemption & DiscountRedemption {
  return redemption.kind === "discount";
}

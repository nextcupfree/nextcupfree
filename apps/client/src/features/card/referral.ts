import type { GuestCard, Program } from "../../shared/types.ts";

/** The first active program of the card with referrals (shown to guests only while the plan has them). */
export function referralProgramOf(card: GuestCard): (Program & { referral: NonNullable<Program["referral"]> }) | undefined {
  return card.programs.find((p): p is Program & { referral: NonNullable<Program["referral"]> } => p.active && p.referral !== undefined);
}

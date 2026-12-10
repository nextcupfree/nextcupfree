// Partner offers on the card (docs/protocol.md «Партнёры»): the bonus units, the refusals that end an
// offer and the guest's choice to hide the block, kept on this device only (the server does not know it).
import { formatUnits, pointsCounter, points, stampsCounter, stamps } from "@nextcupfree/mechanics";
import { ProtocolError } from "@nextcupfree/sdk";
import type { Locale } from "@nextcupfree/ui";

export const partnersHiddenPrefix = "ncf.partners.hidden.";

export function partnersHiddenKey(businessId: string): string {
  return `${partnersHiddenPrefix}${businessId}`;
}

function storage(): Storage | undefined {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
}

/** True when the guest hid the partners block of this business on this device. */
export function partnersHidden(businessId: string, store: Pick<Storage, "getItem"> | undefined = storage()): boolean {
  try {
    return store?.getItem(partnersHiddenKey(businessId)) === "1";
  } catch {
    return false;
  }
}

export function hidePartners(businessId: string, store: Pick<Storage, "setItem"> | undefined = storage()): void {
  try {
    store?.setItem(partnersHiddenKey(businessId), "1");
  } catch {
    // Private mode: the block is hidden for this visit only.
  }
}

/** Business ids whose partners block is hidden on this device. */
export function hiddenPartnerBlocks(store: Storage | undefined = storage()): string[] {
  if (!store) return [];
  try {
    const ids: string[] = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (key?.startsWith(partnersHiddenPrefix)) ids.push(key.slice(partnersHiddenPrefix.length));
    }
    return ids;
  } catch {
    return [];
  }
}

/** Shows every hidden partners block again. */
export function showAllPartners(store: Storage | undefined = storage()): void {
  try {
    for (const id of hiddenPartnerBlocks(store)) store?.removeItem(partnersHiddenKey(id));
  } catch {
    // Storage disabled: nothing was hidden.
  }
}

// The offer names only the partner's counter, not its program: its units follow the built-in counter names.
const mechanicOfCounter: Readonly<Record<string, string>> = { [stampsCounter]: stamps.type, [pointsCounter]: points.type };

/** «2 отметки» for a Partner bonus; a plain number for a counter of another mechanic. */
export function partnerBonusUnits(locale: Locale, bonus: { amount: number; counter: string }): string {
  const mechanic = Object.hasOwn(mechanicOfCounter, bonus.counter) ? mechanicOfCounter[bonus.counter] : undefined;
  return mechanic ? formatUnits(locale, { mechanic }, bonus.amount) : new Intl.NumberFormat(locale).format(bonus.amount);
}

/**
 * Refusals after which the offer cannot be taken from this card: the partnership ended or the partner
 * removed its offer (`VALIDATION_FAILED`), or the Customer is gone (`NOT_FOUND`). The cards are refreshed then.
 */
export function endsOffer(error: unknown): boolean {
  return error instanceof ProtocolError && (error.code === "VALIDATION_FAILED" || error.code === "NOT_FOUND");
}

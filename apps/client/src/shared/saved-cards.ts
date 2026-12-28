// The last known cards, kept on this Device to be shown without a connection. Only what the read-only
// card needs: never the guest's name, birthday, consents, Surveys, Partner offers or Redemptions.
// The key starts with `ncf.`, so «Delete my data» erases it with the app's other keys.
import type { Customer, GuestCard, Program, PublicBusiness } from "./types.ts";

export const savedCardsKey = "ncf.cards";
const formatVersion = 1;

export type SavedCard = {
  business: PublicBusiness;
  customer: Pick<Customer, "id" | "marker" | "balances" | "balanceExpiresAt" | "tiers" | "lastSeenAt">;
  programs: Program[];
  /** When the server last confirmed the balances (ms). */
  updatedAt: number;
};

/** By business id. */
export type SavedCards = Record<string, SavedCard>;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function storage(): Store | undefined {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
}

/** The fields are listed one by one, so a new protocol field is not saved by accident. */
export function toSavedCard({ business, customer, programs }: GuestCard, updatedAt: number): SavedCard {
  const brandColor = business.attrs?.public?.["brandColor"];
  return {
    business: {
      id: business.id,
      name: business.name,
      branding: business.branding,
      ...(business.logoImageId ? { logoImageId: business.logoImageId } : {}),
      ...(brandColor === undefined ? {} : { attrs: { public: { brandColor } } }),
    },
    customer: {
      id: customer.id,
      marker: customer.marker,
      balances: customer.balances,
      ...(customer.balanceExpiresAt ? { balanceExpiresAt: customer.balanceExpiresAt } : {}),
      ...(customer.tiers ? { tiers: customer.tiers } : {}),
      ...(customer.lastSeenAt ? { lastSeenAt: customer.lastSeenAt } : {}),
    },
    programs,
    updatedAt,
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSavedCard(value: unknown): value is SavedCard {
  if (!isObject(value)) return false;
  const { business, customer, programs, updatedAt } = value;
  return (
    isObject(business) &&
    typeof business["id"] === "string" &&
    typeof business["name"] === "string" &&
    isObject(customer) &&
    typeof customer["id"] === "string" &&
    typeof customer["marker"] === "string" &&
    isObject(customer["balances"]) &&
    Array.isArray(programs) &&
    programs.every((program) => isObject(program) && typeof program["id"] === "string" && typeof program["mechanic"] === "string") &&
    typeof updatedAt === "number" &&
    Number.isFinite(updatedAt)
  );
}

/** The saved cards; none when the storage is off, damaged or written by another version. */
export function readSavedCards(store: Store | undefined = storage()): SavedCards {
  try {
    const value: unknown = JSON.parse(store?.getItem(savedCardsKey) ?? "null");
    if (!isObject(value) || value["version"] !== formatVersion || !Array.isArray(value["cards"])) return {};
    return Object.fromEntries(value["cards"].filter(isSavedCard).map((card) => [card.business.id, card]));
  } catch {
    return {};
  }
}

/** Replaces the saved cards; an empty set leaves nothing in the storage. */
export function writeSavedCards(cards: SavedCards, store: Store | undefined = storage()): void {
  const list = Object.values(cards);
  if (list.length === 0) return clearSavedCards(store);
  try {
    store?.setItem(savedCardsKey, JSON.stringify({ version: formatVersion, cards: list }));
  } catch {
    // Storage full or off: the previous copy stays and is shown with its own, older time.
  }
}

export function clearSavedCards(store: Store | undefined = storage()): void {
  try {
    store?.removeItem(savedCardsKey);
  } catch {
    // Storage disabled: nothing was saved.
  }
}

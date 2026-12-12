// The guest's cards across businesses, kept fresh by `GET /guest/cards`, scans and guest events.
import { createContext, useCallback, useContext, useMemo, useReducer, type ReactNode } from "react";
import { useSdk } from "../app/sdk-context.tsx";
import { isNoGuest } from "./errors.ts";
import type { Customer, GuestBirthday, GuestCard, GuestScanResult, Redemption } from "./types.ts";

export type CardsStatus = "idle" | "loading" | "ready" | "error";

export type CardsState = {
  status: CardsStatus;
  error: unknown;
  /** By business id. */
  cards: Record<string, GuestCard>;
  /** Latest Redemption per Customer id, from guest events or a confirmation. */
  redemptions: Record<string, Redemption>;
  /** Time (ms) of the latest Accrual (not welcome Stamps) per Customer id seen in this session. */
  accruals: Record<string, number>;
};

export type CardsAction =
  | { type: "loading" }
  | { type: "failed"; error: unknown }
  | { type: "loaded"; cards: readonly GuestCard[] }
  | { type: "scanned"; result: GuestScanResult }
  | { type: "customer"; customer: Customer }
  | { type: "customerAttrs"; customerId: string; attrs: NonNullable<Customer["attrs"]> }
  | { type: "redemption"; redemption: Redemption }
  | { type: "accrued"; customerId: string; at: number }
  | { type: "surveyRewarded"; customerId: string; programId: string }
  | { type: "birthday"; businessId: string; birthday: GuestBirthday | undefined }
  | { type: "removed" };

export const initialCardsState: CardsState = { status: "idle", error: null, cards: {}, redemptions: {}, accruals: {} };

/** Events and scans may bring a Customer without `attrs`: the known ones (the guest's name) stay. */
function keepingAttrs(customer: Customer, previous: Customer | undefined): Customer {
  if (customer.attrs !== undefined || previous?.attrs === undefined || previous.id !== customer.id) return customer;
  return { ...customer, attrs: previous.attrs };
}

function withCustomer(cards: Record<string, GuestCard>, customer: Customer): Record<string, GuestCard> {
  const entry = Object.entries(cards).find(([, card]) => card.customer.id === customer.id);
  if (!entry) return cards;
  const [businessId, card] = entry;
  return { ...cards, [businessId]: { ...card, customer: keepingAttrs(customer, card.customer) } };
}

function withoutPendingReferral(cards: Record<string, GuestCard>, customerId: string): Record<string, GuestCard> {
  const entry = Object.entries(cards).find(([, card]) => card.customer.id === customerId && card.referral !== undefined);
  if (!entry) return cards;
  const [businessId, { referral: _settled, ...card }] = entry;
  return { ...cards, [businessId]: card };
}

export function cardsReducer(state: CardsState, action: CardsAction): CardsState {
  switch (action.type) {
    case "loading":
      return { ...state, status: "loading", error: null };
    case "failed":
      return { ...state, status: "error", error: action.error };
    case "loaded":
      return { ...state, status: "ready", error: null, cards: Object.fromEntries(action.cards.map((card) => [card.business.id, card])) };
    case "scanned": {
      const { business, customer, programs } = action.result;
      const previous = state.cards[business.id];
      const card: GuestCard = {
        business,
        customer: keepingAttrs(customer, previous?.customer),
        programs,
        marketingConsent: previous?.marketingConsent ?? false,
        ...(previous?.birthday ? { birthday: previous.birthday } : {}),
        ...(previous?.survey ? { survey: previous.survey } : {}),
        ...(previous?.surveyReward ? { surveyReward: previous.surveyReward } : {}),
        ...(previous?.partnerOffers ? { partnerOffers: previous.partnerOffers } : {}),
      };
      return { ...state, cards: { ...state.cards, [business.id]: card } };
    }
    case "customer":
      return { ...state, cards: withCustomer(state.cards, action.customer) };
    case "customerAttrs": {
      const entry = Object.entries(state.cards).find(([, card]) => card.customer.id === action.customerId);
      return entry ? { ...state, cards: withCustomer(state.cards, { ...entry[1].customer, attrs: action.attrs }) } : state;
    }
    case "redemption":
      return { ...state, redemptions: { ...state.redemptions, [action.redemption.customerId]: action.redemption } };
    case "accrued":
      // A staff accrual settles a pending referral of the friend (the server wrote or skipped the bonus).
      return { ...state, cards: withoutPendingReferral(state.cards, action.customerId), accruals: { ...state.accruals, [action.customerId]: action.at } };
    case "surveyRewarded": {
      // The server wrote the Survey reward with a staff accrual in its program.
      const entry = Object.entries(state.cards).find(([, card]) => card.customer.id === action.customerId && card.surveyReward?.programId === action.programId);
      if (!entry) return state;
      const [businessId, { surveyReward: _given, ...card }] = entry;
      return { ...state, cards: { ...state.cards, [businessId]: card } };
    }
    case "birthday": {
      const previous = state.cards[action.businessId];
      if (!previous) return state;
      const { birthday: _old, ...rest } = previous;
      const card: GuestCard = action.birthday ? { ...rest, birthday: action.birthday } : rest;
      return { ...state, cards: { ...state.cards, [action.businessId]: card } };
    }
    case "removed":
      return { ...initialCardsState, status: "ready" };
  }
}

type CardsContextValue = {
  state: CardsState;
  dispatch: (action: CardsAction) => void;
  refresh: () => Promise<void>;
};

const CardsContext = createContext<CardsContextValue | null>(null);

export function CardsProvider({ children, initial = initialCardsState }: { children: ReactNode; initial?: CardsState }) {
  const sdk = useSdk();
  const [state, dispatch] = useReducer(cardsReducer, initial);

  const refresh = useCallback(async () => {
    dispatch({ type: "loading" });
    try {
      const { cards } = await sdk.guest.cards();
      dispatch({ type: "loaded", cards });
    } catch (error) {
      // No cookie yet: a guest without cards, not an error.
      if (isNoGuest(error)) dispatch({ type: "loaded", cards: [] });
      else dispatch({ type: "failed", error });
    }
  }, [sdk]);

  const value = useMemo(() => ({ state, dispatch, refresh }), [state, refresh]);
  return <CardsContext.Provider value={value}>{children}</CardsContext.Provider>;
}

function useCardsContext(): CardsContextValue {
  const value = useContext(CardsContext);
  if (!value) throw new Error("cards hooks must be used inside <CardsProvider>");
  return value;
}

export function useCards(): CardsState {
  return useCardsContext().state;
}

export function useCard(businessId: string | undefined): GuestCard | undefined {
  const { cards } = useCards();
  return businessId === undefined ? undefined : cards[businessId];
}

export function useCardsActions(): Pick<CardsContextValue, "dispatch" | "refresh"> {
  const { dispatch, refresh } = useCardsContext();
  return useMemo(() => ({ dispatch, refresh }), [dispatch, refresh]);
}

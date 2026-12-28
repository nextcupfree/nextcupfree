// The guest's cards across businesses, kept fresh by `GET /guest/cards`, scans and guest events.
// Without a connection the last known cards saved on this Device stand in (`saved-cards.ts`).
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from "react";
import { useSdk } from "../app/sdk-context.tsx";
import { describeError, isNoGuest } from "./errors.ts";
import { clearSavedCards, readSavedCards, savedCardsKey, toSavedCard, writeSavedCards, type SavedCard, type SavedCards } from "./saved-cards.ts";
import type { Customer, GuestBirthday, GuestCard, GuestScanResult, Redemption } from "./types.ts";

/** How long a request for the cards may take before the saved ones are shown. */
export const slowAnswerMs = 2_000;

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
  /** When the server last confirmed the balances (ms), by business id. */
  updatedAt: Record<string, number>;
  /** All cards of the guest are here, not only the scanned ones. */
  complete: boolean;
  /** No connection or no answer yet: what is shown may be out of date and must say so. */
  stale: boolean;
  /** While `stale`: the cards saved on this Device, by business id. */
  saved: SavedCards;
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
  | { type: "stale"; saved: SavedCards }
  | { type: "removed" };

export const initialCardsState: CardsState = { status: "idle", error: null, cards: {}, redemptions: {}, accruals: {}, updatedAt: {}, complete: false, stale: false, saved: {} };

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
      // A refusal is an answer: the connection is there, so the saved cards must not hide the error.
      return { ...state, status: "error", error: action.error, ...(describeError(action.error).retryable ? {} : { stale: false, saved: {} }) };
    case "loaded":
      return {
        ...state,
        status: "ready",
        error: null,
        cards: Object.fromEntries(action.cards.map((card) => [card.business.id, card])),
        complete: true,
        stale: false,
        saved: {},
      };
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
    case "stale":
      return { ...state, stale: true, saved: action.saved };
    case "removed":
      return { ...initialCardsState, status: "ready", complete: true };
  }
}

/** `cardsReducer` plus the time of every change of the balances: only the server's answers and events bring new ones. */
export function timedReducer(state: CardsState, { action, at }: { action: CardsAction; at: number }): CardsState {
  const next = cardsReducer(state, action);
  if (next.cards === state.cards) return next;
  const updatedAt = Object.fromEntries(
    Object.entries(next.cards).map(([businessId, card]) => {
      const same = state.cards[businessId]?.customer.balances === card.customer.balances;
      return [businessId, same ? (state.updatedAt[businessId] ?? at) : at];
    }),
  );
  return { ...next, updatedAt };
}

type CardsContextValue = {
  state: CardsState;
  dispatch: (action: CardsAction) => void;
  refresh: () => Promise<void>;
};

const CardsContext = createContext<CardsContextValue | null>(null);

export type CardsProviderProps = {
  children: ReactNode;
  initial?: CardsState;
  /** Save the cards on this Device and show them without a connection. The live demo turns it off. */
  offline?: boolean;
};

export function CardsProvider({ children, initial = initialCardsState, offline = true }: CardsProviderProps) {
  const sdk = useSdk();
  const [state, send] = useReducer(timedReducer, initial);
  // Requests may overlap and outlive a deletion: `sent` numbers them, `applied` is the newest one shown.
  const requests = useRef({ sent: 0, applied: 0 });

  const dispatch = useCallback((action: CardsAction) => {
    if (action.type === "removed") {
      // Answers still on their way belong to the deleted guest.
      requests.current.applied = requests.current.sent;
      clearSavedCards();
    }
    send({ action, at: Date.now() });
  }, []);

  const showSaved = useCallback(() => {
    if (offline) dispatch({ type: "stale", saved: readSavedCards() });
  }, [offline, dispatch]);

  const refresh = useCallback(async () => {
    const request = ++requests.current.sent;
    const outdated = () => request <= requests.current.applied;
    const latest = () => request === requests.current.sent && !outdated();
    const loaded = (cards: readonly GuestCard[]) => {
      if (outdated()) return;
      requests.current.applied = request;
      dispatch({ type: "loaded", cards });
    };
    dispatch({ type: "loading" });
    if (!navigator.onLine) showSaved();
    const slow = setTimeout(() => {
      if (latest()) showSaved();
    }, slowAnswerMs);
    try {
      const { cards } = await sdk.guest.cards();
      loaded(cards);
    } catch (error) {
      // No cookie yet: a guest without cards, not an error.
      if (isNoGuest(error)) loaded([]);
      else if (latest()) {
        dispatch({ type: "failed", error });
        if (describeError(error).retryable) showSaved();
      }
    } finally {
      clearTimeout(slow);
    }
  }, [sdk, dispatch, showSaved]);

  // Saves every confirmed change. Until all cards are loaded, the scanned ones join those saved before.
  const { cards, updatedAt, complete, stale } = state;
  useEffect(() => {
    if (!offline) return;
    const live = Object.fromEntries(Object.entries(cards).map(([id, card]) => [id, toSavedCard(card, updatedAt[id] ?? Date.now())]));
    if (complete) writeSavedCards(live);
    else if (Object.keys(live).length > 0) writeSavedCards({ ...readSavedCards(), ...live });
  }, [offline, cards, updatedAt, complete]);

  useEffect(() => {
    if (!offline) return undefined;
    window.addEventListener("offline", showSaved);
    return () => window.removeEventListener("offline", showSaved);
  }, [offline, showSaved]);

  // The connection or the guest is back: ask again.
  useEffect(() => {
    if (!stale) return undefined;
    const retry = () => {
      if (document.visibilityState !== "hidden") void refresh();
    };
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [stale, refresh]);

  // Another open tab erased the saved cards: the guest deleted their data there or is not known any more.
  useEffect(() => {
    if (!offline) return undefined;
    const onStorage = (event: StorageEvent) => {
      if (event.key === savedCardsKey && event.newValue === null) dispatch({ type: "removed" });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [offline, dispatch]);

  const value = useMemo(() => ({ state, dispatch, refresh }), [state, dispatch, refresh]);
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

/** The saved copy of a card, only while the connection is missing and the card itself is not loaded. */
export function useSavedCard(businessId: string | undefined): SavedCard | undefined {
  const { cards, saved, stale } = useCards();
  return stale && businessId !== undefined && !cards[businessId] ? saved[businessId] : undefined;
}

export function useCardsActions(): Pick<CardsContextValue, "dispatch" | "refresh"> {
  const { dispatch, refresh } = useCardsContext();
  return useMemo(() => ({ dispatch, refresh }), [dispatch, refresh]);
}

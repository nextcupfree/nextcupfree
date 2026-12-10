// State of one Register page: the Scan feed, the latest known Customers and their Redemptions.
import type { Customer, FeedScan, Redemption, RegisterEvent } from "../../shared/types.ts";
import { withBalance } from "./customer-update.ts";

/** The feed shows the last 30 minutes (docs/protocol.md "Касса"). */
export const feedWindowMs = 30 * 60_000;

export type FeedState = {
  /** Newest first, unique by scan id. */
  scans: FeedScan[];
  /** Latest known state of every Customer seen on this page, by id. */
  customers: Record<string, Customer>;
  /** Latest Redemption per Customer and Program (`redemptionKey`), any status. */
  redemptions: Record<string, Redemption>;
  /** The live event stream: running, or stopped after a fatal error. */
  /** `lost`: the stream ended with a protocol error and is not retried. */
  connection: "connecting" | "live" | "reconnecting" | "lost";
};

export type FeedAction =
  | { type: "loaded"; scans: FeedScan[]; pending: Redemption[] }
  | { type: "scanCreated"; scan: FeedScan }
  | { type: "customer"; customer: Customer }
  /** A new balance from a command result, applied to the latest copy of the Customer (events may have changed the rest). */
  | { type: "balance"; customer: Customer; programId: string; counter: string; balance: number }
  | { type: "redemption"; redemption: Redemption; customer?: Customer }
  | { type: "prune"; now: number }
  | { type: "connection"; connection: FeedState["connection"] };

export const initialFeedState: FeedState = { scans: [], customers: {}, redemptions: {}, connection: "connecting" };

export function redemptionKey(customerId: string, programId: string): string {
  return `${customerId}:${programId}`;
}

const byNewest = (a: FeedScan, b: FeedScan) => Date.parse(b.scannedAt) - Date.parse(a.scannedAt);

function upsertScan(scans: FeedScan[], scan: FeedScan): FeedScan[] {
  // A repeated scan within 60 s comes again with the same id and a new `scannedAt`: move it to the top.
  return [scan, ...scans.filter((s) => s.id !== scan.id)].sort(byNewest);
}

function withCustomer(customers: Record<string, Customer>, customer: Customer): Record<string, Customer> {
  return { ...customers, [customer.id]: customer };
}

/**
 * Whether `next` should replace `current`: a later Redemption (by request time) wins; for the same
 * Redemption a final status (confirmed, expired, cancelled) is never taken back by a replayed
 * `pending` (events are delivered at least once) or a stale snapshot.
 */
function replaces(current: Redemption | undefined, next: Redemption): boolean {
  if (!current) return true;
  if (current.id === next.id) return current.status === "pending" || next.status !== "pending";
  return Date.parse(next.requestedAt) >= Date.parse(current.requestedAt);
}

export function feedReducer(state: FeedState, action: FeedAction): FeedState {
  switch (action.type) {
    case "loaded": {
      let scans = state.scans;
      let customers = state.customers;
      for (const scan of action.scans) {
        const known = scans.find((s) => s.id === scan.id);
        if (known && Date.parse(known.scannedAt) > Date.parse(scan.scannedAt)) continue;
        scans = upsertScan(scans, scan);
        // The snapshot is fresher than what the page saw before it was hidden.
        customers = withCustomer(customers, scan.customer);
      }
      let redemptions = state.redemptions;
      for (const redemption of action.pending) {
        const key = redemptionKey(redemption.customerId, redemption.programId);
        if (replaces(redemptions[key], redemption)) redemptions = { ...redemptions, [key]: redemption };
      }
      return { ...state, scans, customers, redemptions };
    }
    case "scanCreated":
      return { ...state, scans: upsertScan(state.scans, action.scan), customers: withCustomer(state.customers, action.scan.customer) };
    case "customer":
      return { ...state, customers: withCustomer(state.customers, action.customer) };
    case "balance": {
      const latest = state.customers[action.customer.id] ?? action.customer;
      return { ...state, customers: withCustomer(state.customers, withBalance(latest, action.programId, action.counter, action.balance)) };
    }
    case "redemption": {
      const key = redemptionKey(action.redemption.customerId, action.redemption.programId);
      const customers = action.customer ? withCustomer(state.customers, action.customer) : state.customers;
      if (!replaces(state.redemptions[key], action.redemption)) return { ...state, customers };
      return { ...state, customers, redemptions: { ...state.redemptions, [key]: action.redemption } };
    }
    case "prune": {
      const scans = state.scans.filter((s) => action.now - Date.parse(s.scannedAt) <= feedWindowMs);
      return scans.length === state.scans.length ? state : { ...state, scans };
    }
    case "connection":
      return state.connection === action.connection ? state : { ...state, connection: action.connection };
  }
}

/** Store actions of one live Register event. */
export function eventActions(event: RegisterEvent): FeedAction[] {
  switch (event.type) {
    case "scan.created":
      return [{ type: "scanCreated", scan: event.data }];
    case "accrual.created":
    case "customer.pushReady":
      return [{ type: "customer", customer: event.data.customer }];
    case "redemption.requested":
    case "redemption.confirmed":
    case "redemption.expired":
      return [{ type: "redemption", redemption: event.data.redemption, customer: event.data.customer }];
  }
}

// Scan feed of one Register: the last 30 minutes from the server, then live events.
import { ProtocolError } from "@nextcupfree/sdk";
import { useCallback, useEffect, useReducer, useState, type Dispatch } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { forgetRegister } from "../../shared/current-register.ts";
import { listAll } from "../../shared/entities.ts";
import { errorCode } from "../../shared/errors.ts";
import type { Redemption } from "../../shared/types.ts";
import { eventActions, feedReducer, initialFeedState, type FeedAction, type FeedState } from "./feed-store.ts";

const pruneEveryMs = 30_000;
/** The Register is gone or not this Staff member's: the device should stop opening it. */
const lostRegisterCodes = new Set(["FORBIDDEN", "NOT_FOUND"]);

export type RegisterFeed = {
  state: FeedState;
  dispatch: Dispatch<FeedAction>;
  /** Error of the last snapshot load, if it failed. */
  loadError: unknown;
  reload: () => void;
};

function useVisible(): boolean {
  const [visible, setVisible] = useState(() => typeof document === "undefined" || document.visibilityState !== "hidden");
  useEffect(() => {
    const update = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return visible;
}

export function useRegisterFeed(registerId: string): RegisterFeed {
  const sdk = useSdk();
  const visible = useVisible();
  const [state, dispatch] = useReducer(feedReducer, initialFeedState);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  // Snapshot: on open, on retry and whenever the page becomes visible again (events may have been missed).
  useEffect(() => {
    if (!visible) return undefined;
    let active = true;
    const filter = [
      { field: "registerId", op: "eq" as const, value: registerId },
      { field: "status", op: "eq" as const, value: "pending" },
    ];
    Promise.all([sdk.registers.scans(registerId), listAll<Redemption>(sdk, "redemption", { filter, max: 200 })]).then(
      ([feed, pending]) => {
        if (!active) return;
        setLoadError(null);
        dispatch({ type: "loaded", scans: feed.items, pending: pending.items });
      },
      (error: unknown) => {
        if (import.meta.env.DEV) console.warn("[admin] scan feed failed", errorCode(error));
        if (error instanceof ProtocolError && lostRegisterCodes.has(error.code)) forgetRegister();
        if (active) setLoadError(error);
      },
    );
    return () => {
      active = false;
    };
  }, [sdk, registerId, visible, attempt]);

  // Live events while the page is visible; the SDK reconnects with Last-Event-ID and drops duplicates.
  useEffect(() => {
    if (!visible) return undefined;
    const controller = new AbortController();
    dispatch({ type: "connection", connection: "connecting" });
    const onConnection = (state: "open" | "reconnecting") => {
      if (controller.signal.aborted) return;
      if (import.meta.env.DEV) console.info("[admin] register events", state);
      dispatch({ type: "connection", connection: state === "open" ? "live" : "reconnecting" });
    };
    const run = async () => {
      try {
        for await (const event of sdk.registers.events(registerId, { signal: controller.signal, onConnection })) {
          for (const action of eventActions(event)) dispatch(action);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        // Fatal (4xx/501): network errors are retried inside the SDK; do not loop here.
        if (import.meta.env.DEV) console.info("[admin] register events stopped", errorCode(error));
        dispatch({ type: "connection", connection: "lost" });
      }
    };
    void run();
    return () => controller.abort();
  }, [sdk, registerId, visible, attempt]);

  useEffect(() => {
    const timer = setInterval(() => dispatch({ type: "prune", now: Date.now() }), pruneEveryMs);
    return () => clearInterval(timer);
  }, []);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, dispatch, loadError, reload };
}

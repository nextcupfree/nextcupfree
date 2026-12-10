// Unread Feedback for the menu badge. There is no staff event stream, so the count is polled:
// every minute while the tab is visible, on window focus and right after the Owner reads Feedback.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { errorCode } from "../../shared/errors.ts";
import type { QueryFilter } from "../../shared/types.ts";

export const unreadPollMs = 60_000;
/** One page is enough: above 99 the badge says "99+". */
const unreadLimit = 100;
const unreadFilter: QueryFilter[] = [{ field: "readAt", op: "exists", value: false }];

export type UnreadFeedback = {
  /** Unread Feedback, up to 100; `undefined` until the first answer or when disabled. */
  count: number | undefined;
  /** Asks the server again (a request already running is followed by one more). */
  refresh: () => void;
};

/** The badge text: nothing for 0, "99+" above 99. */
export function unreadBadge(count: number | undefined): string | undefined {
  if (!count) return undefined;
  return count > 99 ? "99+" : String(count);
}

/** The unread count of an Owner (`enabled`); a Cashier may not read Feedback and sends no request. */
export function useUnreadFeedback(enabled: boolean): UnreadFeedback {
  const sdk = useSdk();
  const [count, setCount] = useState<number | undefined>(undefined);
  const running = useRef(false);
  const again = useRef(false);
  // Answers of an earlier `enabled` or client are dropped.
  const generation = useRef(0);

  const refresh = useCallback(() => {
    if (!enabled) return;
    const started = generation.current;
    const load = () => {
      running.current = true;
      sdk.entities
        .list("feedback", { filter: unreadFilter, limit: unreadLimit })
        .then(
          (page) => {
            if (generation.current === started) setCount(page.items.length);
          },
          (error: unknown) => {
            // The badge keeps its last count; the next poll tries again.
            if (import.meta.env.DEV) console.warn("[admin] unread feedback failed", errorCode(error));
          },
        )
        .finally(() => {
          running.current = false;
          if (again.current && generation.current === started) {
            again.current = false;
            load();
          }
        });
    };
    if (running.current) again.current = true;
    else load();
  }, [sdk, enabled]);

  useEffect(() => {
    if (!enabled) {
      setCount(undefined);
      return;
    }
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      timer ??= setInterval(refresh, unreadPollMs);
    };
    const stop = () => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        refresh();
        start();
      } else {
        stop();
      }
    };
    refresh();
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", refresh);
    return () => {
      generation.current += 1;
      running.current = false;
      again.current = false;
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", refresh);
    };
  }, [enabled, refresh]);

  return useMemo(() => ({ count, refresh }), [count, refresh]);
}

const UnreadFeedbackContext = createContext<UnreadFeedback>({ count: undefined, refresh: () => {} });

/** Shares the Layout's count with the Feedback page, so reading Feedback updates the badge. */
export function UnreadFeedbackProvider({ value, children }: { value: UnreadFeedback; children: ReactNode }) {
  return <UnreadFeedbackContext.Provider value={value}>{children}</UnreadFeedbackContext.Provider>;
}

export function useUnreadFeedbackContext(): UnreadFeedback {
  return useContext(UnreadFeedbackContext);
}

// One Idempotency-Key per intended mutation: a repeat after an unknown outcome (network error,
// server error, rate limit) reuses it, so the server never applies the same action twice.
import { useCallback, useMemo, useRef } from "react";
import { describeError } from "./errors.ts";

export type IdempotencyKeys = {
  /** The key for this intent: the pending one if the same intent failed retryably, else a new one. */
  keyFor: (intent: unknown) => string;
  /** Call after the attempt: success or a definite refusal frees the key, a retryable failure keeps it. */
  settle: (error?: unknown) => void;
};

export function useIdempotencyKeys(newKey: () => string = () => crypto.randomUUID()): IdempotencyKeys {
  const pending = useRef<{ intent: string; key: string } | null>(null);
  const keyFor = useCallback(
    (intent: unknown) => {
      const serialized = JSON.stringify(intent);
      if (pending.current?.intent === serialized) return pending.current.key;
      const key = newKey();
      pending.current = { intent: serialized, key };
      return key;
    },
    [newKey],
  );
  const settle = useCallback((error?: unknown) => {
    if (error === undefined || !describeError(error).retryable) pending.current = null;
  }, []);
  return useMemo(() => ({ keyFor, settle }), [keyFor, settle]);
}

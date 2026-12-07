// One mutation at a time per form: busy flag, last error, dev-only log by protocol code.
import { useCallback, useState } from "react";
import { errorCode } from "../../shared/errors.ts";

export function useAction(): { busy: boolean; error: unknown; clear: () => void; run: <T>(call: () => Promise<T>) => Promise<T | undefined> } {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = useCallback(async <T>(call: () => Promise<T>) => {
    setBusy(true);
    setError(null);
    try {
      return await call();
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] setup failed", errorCode(cause));
      setError(cause);
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  const clear = useCallback(() => setError(null), []);
  return { busy, error, clear, run };
}

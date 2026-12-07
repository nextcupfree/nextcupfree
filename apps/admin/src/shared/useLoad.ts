// Loads data once per dependency change, with loading/error state and a retry.
import { useCallback, useEffect, useState } from "react";
import { errorCode } from "./errors.ts";

export type LoadState<T> = { status: "loading" } | { status: "error"; error: unknown } | { status: "ready"; data: T };

export function useLoad<T>(load: () => Promise<T>, label: string): { state: LoadState<T>; reload: () => void; setData: (update: (data: T) => T) => void } {
  const [state, setState] = useState<LoadState<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState((current) => (current.status === "ready" ? current : { status: "loading" }));
    load().then(
      (data) => active && setState({ status: "ready", data }),
      (error: unknown) => {
        if (import.meta.env.DEV) console.warn(`[admin] ${label} failed`, errorCode(error));
        if (active) setState({ status: "error", error });
      },
    );
    return () => {
      active = false;
    };
  }, [load, label, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const setData = useCallback((update: (data: T) => T) => setState((current) => (current.status === "ready" ? { status: "ready", data: update(current.data) } : current)), []);
  return { state, reload, setData };
}

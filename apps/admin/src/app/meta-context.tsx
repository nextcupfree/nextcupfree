// Mirrors apps/client/src/app/meta-context.tsx; keep behavior in sync.
import { isProtocolSupported } from "@nextcupfree/sdk";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { errorCode } from "../shared/errors.ts";
import type { Meta } from "@nextcupfree/sdk";
import { protocolUnsupportedEvent } from "./protocol-watch.ts";
import { useSdk } from "./sdk-context.tsx";

export type MetaState = {
  /** `null` until `GET /meta` succeeds. */
  meta: Meta | null;
  /** False when this build's protocol version is outside the server's `supports`. */
  supported: boolean;
};

const MetaContext = createContext<MetaState>({ meta: null, supported: true });

/** Loads `GET /meta` once (again after the device comes back online if it failed). */
export function MetaProvider({ children }: { children: ReactNode }) {
  const sdk = useSdk();
  const [state, setState] = useState<MetaState>({ meta: null, supported: true });

  useEffect(() => {
    let cancelled = false;
    let loaded = false;
    const load = async () => {
      if (loaded) return;
      try {
        const meta = await sdk.meta();
        if (cancelled) return;
        loaded = true;
        // Never lifts an earlier PROTOCOL_UNSUPPORTED answer from another request.
        setState((current) => ({ meta, supported: current.supported && isProtocolSupported(meta.supports) }));
      } catch (error) {
        if (import.meta.env.DEV) console.warn("[admin] meta failed", errorCode(error));
      }
    };
    // Any request may learn that this build is too old, not only `GET /meta`.
    const unsupported = () => setState((current) => (current.supported ? { ...current, supported: false } : current));
    void load();
    window.addEventListener("online", load);
    window.addEventListener(protocolUnsupportedEvent, unsupported);
    return () => {
      cancelled = true;
      window.removeEventListener("online", load);
      window.removeEventListener(protocolUnsupportedEvent, unsupported);
    };
  }, [sdk]);

  return <MetaContext.Provider value={state}>{children}</MetaContext.Provider>;
}

export function useMeta(): MetaState {
  return useContext(MetaContext);
}

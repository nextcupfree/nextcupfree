// The signed-in Staff member and Business (`GET /auth/session`), shared by every page.
import { ProtocolError } from "@nextcupfree/sdk";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { forgetRegister } from "../shared/current-register.ts";
import { errorCode } from "../shared/errors.ts";
import type { Business, Session, StaffMember } from "../shared/types.ts";
import { unauthenticatedEvent } from "./protocol-watch.ts";
import { useSdk } from "./sdk-context.tsx";

export type SessionState =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "error"; error: unknown }
  | { status: "signed-in"; staff: StaffMember; business: Business };

export type SessionContextValue = {
  state: SessionState;
  /** After a successful sign-in (email link or passkey). */
  signedIn: (session: Session) => void;
  /** Reload staff and business (e.g. after renaming the Business). */
  refresh: () => Promise<void>;
  /** `POST /auth/logout`; the device forgets its Register. */
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

function isAnonymous(error: unknown): boolean {
  return error instanceof ProtocolError && error.code === "UNAUTHENTICATED";
}

export function SessionProvider({ children, initial }: { children: ReactNode; initial?: Session | null }) {
  const sdk = useSdk();
  const [state, setState] = useState<SessionState>(() => {
    if (initial === undefined) return { status: "loading" };
    return initial ? { status: "signed-in", ...initial } : { status: "anonymous" };
  });

  // Every sign-in, sign-out or lost session starts a new generation: a `GET /auth/session`
  // answer from an older generation (e.g. the startup check) must not overwrite it.
  const generation = useRef(0);
  const apply = useCallback((next: SessionState) => {
    generation.current += 1;
    setState(next);
  }, []);

  const refresh = useCallback(async () => {
    const started = generation.current;
    try {
      const session = await sdk.auth.session();
      if (generation.current === started) setState({ status: "signed-in", ...session });
    } catch (error) {
      if (import.meta.env.DEV) console.info("[admin] session", errorCode(error));
      if (generation.current === started) setState(isAnonymous(error) ? { status: "anonymous" } : { status: "error", error });
    }
  }, [sdk]);

  useEffect(() => {
    if (initial === undefined) void refresh();
  }, [initial, refresh]);

  useEffect(() => {
    const lost = () => apply({ status: "anonymous" });
    window.addEventListener(unauthenticatedEvent, lost);
    return () => window.removeEventListener(unauthenticatedEvent, lost);
  }, [apply]);

  const signedIn = useCallback((session: Session) => apply({ status: "signed-in", ...session }), [apply]);

  const signOut = useCallback(async () => {
    try {
      await sdk.auth.logout();
    } catch (error) {
      // The session may already be gone; the device signs out either way.
      if (import.meta.env.DEV) console.warn("[admin] logout failed", errorCode(error));
    }
    forgetRegister();
    apply({ status: "anonymous" });
  }, [sdk, apply]);

  const value = useMemo(() => ({ state, signedIn, refresh, signOut }), [state, signedIn, refresh, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession() must be used inside <SessionProvider>");
  return value;
}

/** Staff member and Business of a signed-in page (inside `RequireSession`). */
export function useSignedIn(): { staff: StaffMember; business: Business } {
  const { state } = useSession();
  if (state.status !== "signed-in") throw new Error("useSignedIn() must be used on a signed-in page");
  return { staff: state.staff, business: state.business };
}

export function useIsOwner(): boolean {
  const { state } = useSession();
  return state.status === "signed-in" && state.staff.role === "owner";
}

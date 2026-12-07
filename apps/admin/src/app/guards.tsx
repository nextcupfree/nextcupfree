// Route guards: signed-in pages and Owner-only pages.
import { Spinner } from "@nextcupfree/ui";
import { Navigate, Outlet } from "react-router";
import { ErrorNotice } from "../shared/ErrorNotice.tsx";
import { useSession } from "./session.tsx";

/** Pages for a signed-in Staff member; anonymous visitors go to sign-in. */
export function RequireSession() {
  const { state, refresh } = useSession();
  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={() => void refresh()} />;
  if (state.status === "anonymous") return <Navigate to="/sign-in" replace />;
  return <Outlet />;
}

/** Owner-only pages; a Cashier is sent to the Register picker. */
export function RequireOwner() {
  const { state } = useSession();
  if (state.status === "signed-in" && state.staff.role !== "owner") return <Navigate to="/registers" replace />;
  return <Outlet />;
}

/** Public pages (sign-in, sign-up) skip straight to the app for a signed-in Staff member. */
export function RedirectSignedIn() {
  const { state } = useSession();
  if (state.status === "loading") return <Spinner />;
  if (state.status === "signed-in") return <Navigate to="/" replace />;
  return <Outlet />;
}

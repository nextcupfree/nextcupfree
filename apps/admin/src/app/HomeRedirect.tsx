// `/`: a page opened before sign-in (e.g. a Partner invite), else the remembered Register, else the
// Quick start for a new Owner, else the Register picker.
import { Spinner } from "@nextcupfree/ui";
import { useEffect, useState } from "react";
import { Navigate } from "react-router";
import { rememberedRegister } from "../shared/current-register.ts";
import { errorCode } from "../shared/errors.ts";
import { forgetReturnPath, returnPath } from "../shared/return-path.ts";
import { useSdk } from "./sdk-context.tsx";
import { useSignedIn } from "./session.tsx";

export function HomeRedirect() {
  const sdk = useSdk();
  const { staff } = useSignedIn();
  const remembered = rememberedRegister();
  const owner = staff.role === "owner";
  const [back] = useState(() => returnPath());
  const [target, setTarget] = useState<string | null>(() => {
    if (back) return back;
    if (remembered) return `/registers/${encodeURIComponent(remembered)}`;
    return owner ? null : "/registers";
  });

  // Used once: the next sign-in opens the app as usual.
  useEffect(() => {
    if (back) forgetReturnPath();
  }, [back]);

  useEffect(() => {
    if (target !== null) return;
    let cancelled = false;
    sdk.entities.list("location", { limit: 1 }).then(
      (page) => !cancelled && setTarget(page.items.length === 0 ? "/quick-start" : "/registers"),
      (error: unknown) => {
        if (import.meta.env.DEV) console.warn("[admin] locations failed", errorCode(error));
        if (!cancelled) setTarget("/registers");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [sdk, target]);

  return target === null ? <Spinner /> : <Navigate to={target} replace />;
}

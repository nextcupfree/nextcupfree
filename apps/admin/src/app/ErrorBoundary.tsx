// Mirrors apps/client/src/app/ErrorBoundary.tsx; keep behavior in sync.
import { Button, Stack, useT } from "@nextcupfree/ui";
import { useEffect } from "react";
import { useRouteError } from "react-router";
import { appMessages } from "./messages.ts";

/** Router `errorElement`: a crash in a page never leaves a blank screen. */
export function ErrorBoundary() {
  const t = useT(appMessages);
  const error = useRouteError();
  useEffect(() => {
    if (import.meta.env.DEV) console.warn("[admin] page crashed", error instanceof Error ? error.name : typeof error);
  }, [error]);
  return (
    <Stack gap={3} align="start" className="ncf-app__main">
      <h1>{t("crash.title")}</h1>
      <Button onClick={() => window.location.reload()}>{t("crash.reload")}</Button>
    </Stack>
  );
}

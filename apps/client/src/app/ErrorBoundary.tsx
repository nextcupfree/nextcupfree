import { Button, Stack, useT } from "@nextcupfree/ui";
import { useEffect } from "react";
import { useRouteError } from "react-router";
import { appMessages } from "./messages.ts";

/** What browsers say when the code of a lazy page cannot be downloaded (Chrome, Firefox, Safari). */
const loadFailure = /dynamically imported module|Importing a module script failed/i;

function isLoadFailure(error: unknown): boolean {
  return error instanceof Error && loadFailure.test(error.message);
}

/** Router `errorElement`: a crash in a page never leaves a blank screen. */
export function ErrorBoundary() {
  const t = useT(appMessages);
  const error = useRouteError();
  const notLoaded = isLoadFailure(error);
  useEffect(() => {
    if (import.meta.env.DEV) console.warn("[client] page crashed", error instanceof Error ? error.name : typeof error);
  }, [error]);
  return (
    <Stack gap={3} align="start" className="ncf-app__main">
      <h1>{t(notLoaded ? "crash.loadTitle" : "crash.title")}</h1>
      {notLoaded ? <p>{t("crash.loadText")}</p> : null}
      <Button onClick={() => window.location.reload()}>{t("crash.reload")}</Button>
    </Stack>
  );
}

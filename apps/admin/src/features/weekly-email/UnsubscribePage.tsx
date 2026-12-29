import { Button, Notice, Stack, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession } from "../../app/session.tsx";
import { protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { weeklyEmailMessages } from "./messages.ts";

type Result = { status: "ready" | "busy" | "done" | "unknown" } | { status: "failed"; error: unknown };

/**
 * `/unsubscribe?token=…` — the link of a Weekly email; works without signing in. Opening it changes
 * nothing (mail services open links on their own): only the button does.
 */
export function UnsubscribePage() {
  const t = useT(weeklyEmailMessages);
  const sdk = useSdk();
  const { state, refresh } = useSession();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [result, setResult] = useState<Result>({ status: token === "" ? "unknown" : "ready" });

  const unsubscribe = async () => {
    setResult({ status: "busy" });
    try {
      await sdk.auth.unsubscribeWeeklyEmail({ token });
    } catch (error) {
      const known = protocolCode(error);
      if (import.meta.env.DEV && known !== "NOT_FOUND") console.warn("[admin] unsubscribe failed", errorCode(error));
      setResult(known === "NOT_FOUND" || known === "VALIDATION_FAILED" ? { status: "unknown" } : { status: "failed", error });
      return;
    }
    setResult({ status: "done" });
    // The switch in Account shows the session's copy of the setting.
    if (state.status === "signed-in") void refresh();
  };

  return (
    <Stack gap={3}>
      <h1>{t("title")}</h1>
      {result.status === "done" ? (
        <>
          <Notice tone="success">{t("done")}</Notice>
          <p>
            {t("again")} <Link to="/account">{t("toAccount")}</Link>
          </p>
        </>
      ) : result.status === "unknown" ? (
        <Notice tone="warning">
          {t("unknown")} <Link to="/account">{t("toAccount")}</Link>
        </Notice>
      ) : (
        <>
          <p>{t("text")}</p>
          {result.status === "failed" ? <ErrorNotice error={result.error} /> : null}
          <div>
            <Button loading={result.status === "busy"} onClick={() => void unsubscribe()}>
              {t("submit")}
            </Button>
          </div>
        </>
      )}
    </Stack>
  );
}

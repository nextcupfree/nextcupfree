import { Notice, Spinner, Stack, useT } from "@nextcupfree/ui";
import { Link } from "react-router";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { bagCodeMessages } from "./messages.ts";
import { useBagCode } from "./useBagCode.ts";

/** `/bag?code=…` — a Bag code from a delivery or takeaway bag: one Stamp without a Cashier. */
export function BagCodePage() {
  const t = useT(bagCodeMessages);
  const { state, retry } = useBagCode();
  return (
    <Stack gap={3}>
      <h1>{t("bag.title")}</h1>
      {state.status === "working" ? <Spinner label={t("bag.working")} /> : null}
      {state.status === "failed" && state.reason === "error" ? <ErrorNotice error={state.error} onRetry={retry} /> : null}
      {state.status === "failed" && state.reason !== "error" ? <Notice tone="warning">{t(`bag.${state.reason}`)}</Notice> : null}
      {state.status === "failed" ? <Link to="/">{t("bag.home")}</Link> : null}
    </Stack>
  );
}

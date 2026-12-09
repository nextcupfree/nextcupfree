import { Notice, Spinner, Stack, useT } from "@nextcupfree/ui";
import { Link } from "react-router";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { claimMessages } from "./messages.ts";
import { useClaimCardImport } from "./useClaimCardImport.ts";

/** `/claim?token=…` — a Claim link from the business: the Stamps of an old card go onto the guest's card. */
export function ClaimPage() {
  const t = useT(claimMessages);
  const state = useClaimCardImport();
  return (
    <Stack gap={3}>
      <h1>{t("claim.title")}</h1>
      {state.status === "working" ? <Spinner label={t("claim.working")} /> : null}
      {state.status === "failed" && state.reason === "error" ? <ErrorNotice error={state.error} /> : null}
      {state.status === "failed" && state.reason !== "error" ? (
        <Notice tone="warning">{t(state.reason === "expired" ? "claim.expired" : state.reason === "program" ? "claim.program" : "claim.invalid")}</Notice>
      ) : null}
      {state.status === "failed" ? <Link to="/">{t("claim.home")}</Link> : null}
    </Stack>
  );
}

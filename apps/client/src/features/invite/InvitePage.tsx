import { Notice, Spinner, Stack, useT } from "@nextcupfree/ui";
import { Link } from "react-router";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { inviteMessages } from "./messages.ts";
import { useAcceptReferral } from "./useAcceptReferral.ts";

const reasonKey = {
  unknown: "invite.unknown",
  program: "invite.program",
  own: "invite.own",
  customer: "invite.customer",
} as const;

/** `/invite?code=…` — a friend's Referral link: the guest gets a card of the business with a pending bonus. */
export function InvitePage() {
  const t = useT(inviteMessages);
  const state = useAcceptReferral();
  return (
    <Stack gap={3}>
      <h1>{t("invite.title")}</h1>
      {state.status === "working" ? <Spinner label={t("invite.working")} /> : null}
      {state.status === "failed" && state.reason === "error" ? <ErrorNotice error={state.error} /> : null}
      {state.status === "failed" && state.reason !== "error" ? <Notice tone="warning">{t(reasonKey[state.reason])}</Notice> : null}
      {state.status === "failed" ? <Link to="/">{t("invite.home")}</Link> : null}
    </Stack>
  );
}

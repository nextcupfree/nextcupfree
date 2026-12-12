import { Stack, Switch, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession, useSignedIn } from "../../app/session.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { feedbackMessages } from "./messages.ts";

/** The signed-in Owner's own setting (`StaffPatch.lowRatingEmails`); without an address there is nothing to send. */
export function LowRatingEmails() {
  const t = useT(feedbackMessages);
  const sdk = useSdk();
  const { signedIn } = useSession();
  const { staff, business } = useSignedIn();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);
  if (staff.lowRatingEmails === undefined || !staff.email) return null;

  const change = async (lowRatingEmails: boolean) => {
    setBusy(true);
    setFailed(null);
    try {
      await sdk.entities.update("staff", staff.id, { lowRatingEmails });
      signedIn({ business, staff: { ...staff, lowRatingEmails } });
    } catch (error) {
      if (import.meta.env.DEV) console.warn("[admin] low rating emails failed", errorCode(error));
      setFailed(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack gap={2}>
      <Switch
        label={t("emails.label")}
        hint={t("emails.hint", { email: staff.email })}
        checked={staff.lowRatingEmails}
        disabled={busy}
        onChange={(checked) => void change(checked)}
      />
      {failed ? <ErrorNotice error={failed} /> : null}
    </Stack>
  );
}

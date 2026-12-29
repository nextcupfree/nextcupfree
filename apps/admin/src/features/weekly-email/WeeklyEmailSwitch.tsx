import { Stack, Switch, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession, useSignedIn } from "../../app/session.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { weeklyEmailMessages } from "./messages.ts";

/** The signed-in Owner's own setting (`StaffPatch.weeklyEmails`); without an address there is nothing to send. */
export function WeeklyEmailSwitch() {
  const t = useT(weeklyEmailMessages);
  const sdk = useSdk();
  const { signedIn } = useSession();
  const { staff, business } = useSignedIn();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);
  if (staff.weeklyEmails === undefined || !staff.email) return null;

  const change = async (weeklyEmails: boolean) => {
    setBusy(true);
    setFailed(null);
    try {
      await sdk.entities.update("staff", staff.id, { weeklyEmails });
      signedIn({ business, staff: { ...staff, weeklyEmails } });
    } catch (error) {
      if (import.meta.env.DEV) console.warn("[admin] weekly email setting failed", errorCode(error));
      setFailed(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack gap={2}>
      <Switch
        label={t("switch.label")}
        hint={t("switch.hint", { email: staff.email })}
        checked={staff.weeklyEmails}
        disabled={busy}
        onChange={(checked) => void change(checked)}
      />
      {failed ? <ErrorNotice error={failed} /> : null}
    </Stack>
  );
}

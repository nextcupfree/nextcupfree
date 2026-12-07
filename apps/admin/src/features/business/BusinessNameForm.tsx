import { Button, Card, Notice, Stack, TextField, useT } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession, useSignedIn } from "../../app/session.tsx";
import type { Business } from "../../shared/types.ts";
import { businessMessages } from "./messages.ts";
import { SetupError, useFieldError } from "./setup-errors.tsx";
import { useAction } from "./useAction.ts";

/** Business name; the new name goes straight into the session (header, print page). */
export function BusinessNameForm() {
  const t = useT(businessMessages);
  const sdk = useSdk();
  const { staff, business } = useSignedIn();
  const { signedIn } = useSession();
  const [name, setName] = useState(business.name);
  const [saved, setSaved] = useState(false);
  const action = useAction();
  const fieldError = useFieldError(action.error);
  const empty = name.trim() === "";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaved(false);
    if (empty) return;
    const updated = await action.run(() => sdk.entities.update("business", business.id, { name: name.trim() }));
    if (!updated) return;
    signedIn({ staff, business: { ...business, ...(updated as Business) } });
    setSaved(true);
  };

  return (
    <Card>
      <form onSubmit={(event) => void submit(event)} noValidate aria-label={t("business.title")}>
        <Stack gap={2}>
          <h2>{t("business.title")}</h2>
          <TextField label={t("business.name")} value={name} onChange={setName} maxLength={120} required error={empty ? t("field.required") : fieldError("name")} />
          {action.error ? <SetupError error={action.error} /> : null}
          {saved ? <Notice tone="success">{t("business.saved")}</Notice> : null}
          <div>
            <Button type="submit" loading={action.busy} disabled={empty || name.trim() === business.name}>
              {t("business.save")}
            </Button>
          </div>
        </Stack>
      </form>
    </Card>
  );
}

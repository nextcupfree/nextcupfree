import { Button, Notice, Stack, useT } from "@nextcupfree/ui";
import { authMessages } from "./messages.ts";

/** Same answer for known and unknown addresses: the server always says 202. */
export function CheckEmail({ email, onAgain }: { email: string; onAgain: () => void }) {
  const t = useT(authMessages);
  return (
    <Stack gap={3} align="start">
      <Notice tone="success" title={t("checkEmail.title")}>
        {t("checkEmail.text", { email })}
      </Notice>
      <Button variant="ghost" onClick={onAgain}>
        {t("checkEmail.again")}
      </Button>
    </Stack>
  );
}

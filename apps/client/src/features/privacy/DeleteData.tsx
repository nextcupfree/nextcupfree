import { Button, Card, Notice, Stack, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCards, useCardsActions } from "../../shared/cards-store.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { PacksLost } from "../packs/index.ts";
import { deleteGuestData } from "./delete-data.ts";
import { privacyMessages } from "./messages.ts";

export type DeletedState = { deleted: true };

/** Two-step "Delete my data" (152-FZ): explains what is erased, then asks once more. */
export function DeleteData() {
  const t = useT(privacyMessages);
  const sdk = useSdk();
  const navigate = useNavigate();
  const { dispatch } = useCardsActions();
  const { status, cards, complete, stale, saved } = useCards();
  // Paid servings are lost with the data: the guest decides after the cards arrive, or knows that they did not.
  const waiting = !complete && !stale && status !== "error";
  const known = Object.values({ ...saved, ...cards });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const erase = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteGuestData(sdk);
      dispatch({ type: "removed" });
      void navigate("/", { replace: true, state: { deleted: true } satisfies DeletedState });
    } catch (cause) {
      setError(cause);
      setBusy(false);
    }
  };

  return (
    <section>
      <Card>
        <Stack gap={3} align="start">
          <h2>{t("delete.title")}</h2>
          <p className="ncf-muted">{t("delete.why")}</p>
          {confirming ? (
            <Notice tone="warning">
              <Stack gap={2} align="start">
                <PacksLost cards={known} unknown={!complete && !waiting} />
                <span>{t("delete.confirm")}</span>
                <Stack direction="row" gap={2} wrap>
                  <Button variant="danger" loading={busy || waiting} onClick={() => void erase()}>
                    {t("delete.yes")}
                  </Button>
                  <Button variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>
                    {t("delete.no")}
                  </Button>
                </Stack>
              </Stack>
            </Notice>
          ) : (
            <Button variant="danger" onClick={() => setConfirming(true)}>
              {t("delete.start")}
            </Button>
          )}
          {error ? <ErrorNotice error={error} /> : null}
        </Stack>
      </Card>
    </section>
  );
}

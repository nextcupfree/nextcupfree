import { Button, Notice, Stack, useT } from "@nextcupfree/ui";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import type { GuestCard } from "../../shared/types.ts";
import { packsMessages } from "./messages.ts";
import { PackHistory } from "./PackHistory.tsx";
import { PackList } from "./PackList.tsx";

/** True once the server says that the guest has no way to get the cards back on another phone. */
function useNoRecovery(enabled: boolean): boolean {
  const sdk = useSdk();
  const [none, setNone] = useState(false);
  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    sdk.guest.recovery.get().then(
      ({ email, passkeys, social }) => active && setNone(!email && passkeys.length === 0 && social.length === 0),
      // Offline or no answer: the advice can wait.
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [sdk, enabled]);
  return none;
}

/** Prepaid packs of the card: what is left, the history of write-offs and the advice to set up card recovery. */
export function PacksBlock({ card }: { card: GuestCard }) {
  const t = useT(packsMessages);
  const [history, setHistory] = useState(false);
  // A pack that has just run out stays with 0 left until the cards are loaded again.
  const packs = card.customer.packs ?? [];
  const noRecovery = useNoRecovery(packs.some((p) => p.left > 0));
  if (packs.length === 0) return null;
  return (
    <section className="ncf-packs" aria-label={t("packs.title")}>
      <Stack gap={3}>
        <h2 className="ncf-packs__title">{t("packs.title")}</h2>
        <PackList packs={packs} />
        <p className="ncf-muted">{t("packs.how")}</p>
        {noRecovery ? (
          <Notice tone="warning">
            {t("packs.recovery")} <Link to="/settings#recovery">{t("packs.recoveryLink")}</Link>
          </Notice>
        ) : null}
        <div>
          <Button variant="ghost" aria-expanded={history} onClick={() => setHistory((open) => !open)}>
            {t("packs.history")}
          </Button>
        </div>
        {history ? <PackHistory customerId={card.customer.id} version={packs.map((p) => `${p.id}:${p.left}:${p.status}`).join()} /> : null}
      </Stack>
    </section>
  );
}

import { resolveMechanic } from "@nextcupfree/mechanics";
import { Card, GuestMarker, Notice, Spinner, Stack, useT } from "@nextcupfree/ui";
import { useEffect, useMemo } from "react";
import { Link, useLocation } from "react-router";
import { hasCamera } from "../../shared/camera.ts";
import { useCards, useCardsActions } from "../../shared/cards-store.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { InstallAppButton, useClaimInstall } from "../install/index.ts";
import { RestoreWithAccount, SocialNotice } from "../social/index.ts";
import { sharedMessages } from "../../shared/messages.ts";
import { OfflineNotice } from "../../shared/OfflineNotice.tsx";
import type { SavedCard } from "../../shared/saved-cards.ts";
import type { GuestCard } from "../../shared/types.ts";
import { myCardsMessages } from "./messages.ts";
import { useRecoveryNudge } from "./useRecoveryNudge.ts";
import "./my-cards.css";

/** A card of the list: loaded, or the copy saved on this Device while there is no connection. */
type ListedCard = Pick<GuestCard, "business" | "programs"> & { customer: SavedCard["customer"] & { pushReady?: boolean } };

function byLastSeen(a: ListedCard, b: ListedCard): number {
  return (b.customer.lastSeenAt ?? "").localeCompare(a.customer.lastSeenAt ?? "");
}

/** `/` — all cards of this guest across businesses. */
export function MyCardsPage() {
  const t = useT(myCardsMessages);
  const tShared = useT(sharedMessages);
  const { status, error, cards, saved, stale, updatedAt } = useCards();
  const { refresh } = useCardsActions();
  const loaded = useMemo(() => Object.values(cards), [cards]);
  const list = useMemo(() => Object.values<ListedCard>(stale ? { ...saved, ...cards } : cards).sort(byLastSeen), [cards, saved, stale]);
  // One notice for the whole list: the oldest balance decides.
  const times = list.map(({ business }) => updatedAt[business.id] ?? saved[business.id]?.updatedAt).filter((time) => time !== undefined);
  const nudge = useRecoveryNudge(loaded);
  const claim = useClaimInstall();
  const deleted = (useLocation().state as { deleted?: boolean } | null)?.deleted === true;

  // Wait for an Install link claim: a cards request sent before it would see no guest.
  useEffect(() => {
    if (claim !== "claiming") void refresh();
  }, [claim, refresh]);

  return (
    <Stack gap={4}>
      <h1>{t("myCards.title")}</h1>
      {deleted ? <Notice tone="success">{t("myCards.deleted")}</Notice> : null}
      <SocialNotice />
      <OfflineNotice updatedAt={times.length > 0 ? Math.min(...times) : undefined} />
      {claim === "claiming" ? <Spinner label={t("myCards.claiming")} /> : null}
      {claim === "failed" ? <Notice tone="warning">{t("myCards.claimFailed")}</Notice> : null}
      {nudge ? (
        <Notice tone="warning">
          {t("myCards.saveNudge")} <Link to="/settings#recovery">{t("myCards.saveLink")}</Link>
        </Notice>
      ) : null}
      {status === "error" && list.length === 0 ? <ErrorNotice error={error} onRetry={() => void refresh()} /> : null}
      {status === "loading" && list.length === 0 ? <Spinner /> : null}
      {status === "ready" && list.length === 0 ? (
        <Stack gap={3} align="start">
          <p>{t("myCards.empty")}</p>
          <Link to="/settings#recovery">{t("myCards.restore")}</Link>
          <RestoreWithAccount />
        </Stack>
      ) : null}
      <ul className="ncf-my-cards">
        {list.map((card) => (
          <li key={card.business.id}>
            <Link className="ncf-my-cards__link" to={`/cards/${encodeURIComponent(card.business.id)}`}>
              <Card>
                <Stack gap={2}>
                  <Stack direction="row" justify="between" align="center">
                    <strong>{card.business.name}</strong>
                    <GuestMarker marker={card.customer.marker} />
                  </Stack>
                  {card.programs
                    .filter((program) => program.active)
                    .map((program) => {
                      const { AdminView } = resolveMechanic(program.mechanic);
                      return (
                        <AdminView
                          key={program.id}
                          program={program}
                          balances={card.customer.balances[program.id] ?? {}}
                          balanceExpiresAt={card.customer.balanceExpiresAt?.[program.id]}
                        />
                      );
                    })}
                  {card.customer.pushReady ? <span className="ncf-muted">🔔 {t("myCards.pushReady")}</span> : null}
                </Stack>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
      <InstallAppButton />
      {hasCamera() ? (
        <Link className="ncf-my-cards__scan" to="/scan">
          {tShared("scan.open")}
        </Link>
      ) : null}
    </Stack>
  );
}

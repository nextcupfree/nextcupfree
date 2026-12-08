import { resolveMechanic } from "@nextcupfree/mechanics";
import { Card, GuestMarker, Notice, Spinner, Stack, ThemeScope, useT } from "@nextcupfree/ui";
import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import { useCard, useCards, useCardsActions } from "../../shared/cards-store.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { InstalledAppHint, InstallPanel } from "../install/index.ts";
import { PushPanel } from "../push/index.ts";
import { PendingRedemption } from "../redemption/index.ts";
import { GuestCodeButton } from "../../shared/GuestCode.tsx";
import type { GuestCard } from "../../shared/types.ts";
import { brandColor, logoUrl } from "./brand.ts";
import { localDate, promoOf, reviewLinkOf, reviewSnoozed, snoozeReview } from "./promo.ts";
import { PromoBanner } from "./PromoBanner.tsx";
import { ReviewPrompt } from "./ReviewPrompt.tsx";
import { cardMessages } from "./messages.ts";
import "./card.css";

function isJustScanned(state: unknown): boolean {
  return typeof state === "object" && state !== null && (state as { justScanned?: unknown }).justScanned === true;
}

/** `/cards/:businessId` — the guest's loyalty card in one Business. */
export function CardPage() {
  const t = useT(cardMessages);
  const { businessId } = useParams();
  const location = useLocation();
  const card = useCard(businessId);
  const { status, error } = useCards();
  const { refresh } = useCardsActions();

  useEffect(() => {
    if (!card && status === "idle") void refresh();
  }, [card, status, refresh]);

  if (card) return <CardView card={card} justScanned={isJustScanned(location.state)} />;
  if (status === "error") return <ErrorNotice error={error} onRetry={() => void refresh()} />;
  if (status !== "ready") return <Spinner label={t("card.loading")} />;
  return (
    <Stack gap={3}>
      <Notice>{t("card.notFound")}</Notice>
      <Link to="/">{t("card.home")}</Link>
    </Stack>
  );
}

function CardView({ card, justScanned }: { card: GuestCard; justScanned: boolean }) {
  const t = useT(cardMessages);
  const { business, customer, programs } = card;
  const logo = logoUrl(business);
  const promo = promoOf(business, localDate(new Date()));
  const review = useReviewPrompt(card);
  return (
    <ThemeScope accentColor={brandColor(business)} className="ncf-card-page">
      <Stack gap={4}>
        <header className="ncf-card-page__header">
          {logo ? <img className="ncf-card-page__logo" src={logo} alt="" /> : null}
          <h1>{business.name}</h1>
        </header>

        {promo ? <PromoBanner promo={promo} /> : null}

        {review ? <ReviewPrompt link={review.link} onDone={review.done} /> : null}

        <section className={`ncf-card-page__marker${justScanned ? " ncf-card-page__marker--scanned" : ""}`}>
          <GuestMarker marker={customer.marker} size="xl" />
          <p className="ncf-muted">{t("card.markerCaption")}</p>
        </section>

        <PendingRedemption card={card} />

        {programs
          .filter((program) => program.active)
          .map((program) => {
            const { GuestView } = resolveMechanic(program.mechanic);
            return (
              <Card key={program.id} padding="l">
                <GuestView program={program} balances={customer.balances[program.id] ?? {}} />
              </Card>
            );
          })}

        {customer.pushReady ? null : <Notice tone="info">{t("card.pushHint")}</Notice>}

        <PushPanel card={card} installPanel={<InstallPanel />} />

        <GuestCodeButton />

        {justScanned ? <InstalledAppHint /> : null}

        {justScanned ? (
          <p className="ncf-muted">
            {t("card.privacyNote")} <Link to="/privacy">{t("card.privacyLink")}</Link>
          </p>
        ) : null}
      </Stack>
    </ThemeScope>
  );
}

function storage(): Storage | undefined {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
}

/** The review prompt after an Accrual in this session, unless the guest closed or used it in the last 30 days. */
function useReviewPrompt(card: GuestCard) {
  const accruedAt = useCards().accruals[card.customer.id];
  const [doneAt, setDoneAt] = useState<number | undefined>(undefined);
  const link = reviewLinkOf(card.business);
  const store = storage();
  if (!link || accruedAt === undefined || doneAt !== undefined) return undefined;
  if (store && reviewSnoozed(store, card.business.id, Date.now())) return undefined;
  const done = () => {
    const now = Date.now();
    if (store) snoozeReview(store, card.business.id, now);
    setDoneAt(now);
  };
  return { link, done };
}

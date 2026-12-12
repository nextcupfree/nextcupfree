import { resolveMechanic } from "@nextcupfree/mechanics";
import { Card, GuestMarker, Notice, Spinner, Stack, ThemeScope, useT } from "@nextcupfree/ui";
import { useCallback, useEffect, useState, type SyntheticEvent } from "react";
import { Link, useLocation, useParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { hasCamera } from "../../shared/camera.ts";
import { useCard, useCards, useCardsActions } from "../../shared/cards-store.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { InstalledAppHint, InstallPanel } from "../install/index.ts";
import { PushPanel } from "../push/index.ts";
import { PendingRedemption } from "../redemption/index.ts";
import { LinkAccount, SocialNotice } from "../social/index.ts";
import { GuestCodeButton } from "../../shared/GuestCode.tsx";
import { sharedMessages } from "../../shared/messages.ts";
import { AddToWallet } from "../wallet/index.ts";
import type { CustomerTier, GuestCard, Program } from "../../shared/types.ts";
import { brandingOf, customImageSlot, type Branding, type ImageSlot } from "./brand.ts";
import { BirthdayBlock } from "./BirthdayBlock.tsx";
import { GuestDetails } from "./GuestDetails.tsx";
import { FeedbackPrompt } from "./FeedbackPrompt.tsx";
import { InviteFriend } from "./InviteFriend.tsx";
import { PartnerOffers } from "./PartnerOffers.tsx";
import { PendingReferral } from "./PendingReferral.tsx";
import { localDate, promoOf, reviewLinkOf, reviewSnoozed, snoozeReview } from "./promo.ts";
import { PromoBanner } from "./PromoBanner.tsx";
import { ReviewPrompt } from "./ReviewPrompt.tsx";
import { cardMessages } from "./messages.ts";
import { ServiceMark } from "./ServiceMark.tsx";
import { PendingSurveyReward, SurveyBlock } from "./SurveyBlock.tsx";
import { useBrandedHead } from "./useBrandedHead.ts";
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
  const tShared = useT(sharedMessages);
  const sdk = useSdk();
  const { business, customer, programs } = card;
  const branding = brandingOf(business, sdk.images.url);
  const logo = branding.logoSrc;
  useBrandedHead(business.name, business.branding, logo);
  const promo = promoOf(business, localDate(new Date()));
  const review = useReviewPrompt(card);
  const feedback = useFeedbackPrompt(card);
  return (
    <ThemeScope {...(branding.accentColor ? { accentColor: branding.accentColor } : {})} className="ncf-card-page">
      <Stack gap={4}>
        <header className="ncf-card-page__header">
          {logo ? <img className="ncf-card-page__logo" src={logo} alt="" /> : null}
          <h1>{business.name}</h1>
        </header>

        <SocialNotice />

        {promo ? <PromoBanner promo={promo} /> : null}

        {review ? <ReviewPrompt link={review.link} onDone={review.done} /> : null}

        {feedback.shown ? <FeedbackPrompt customerId={customer.id} onHide={feedback.hide} /> : null}

        <section className={`ncf-card-page__marker${justScanned ? " ncf-card-page__marker--scanned" : ""}`}>
          <GuestMarker marker={customer.marker} size="xl" />
          <p className="ncf-muted">{t("card.markerCaption")}</p>
        </section>

        <PendingRedemption card={card} />

        <PendingReferral card={card} />

        <PendingSurveyReward card={card} />

        {programs
          .filter((program) => program.active)
          .map((program) => (
            <ProgramCard
              key={program.id}
              program={program}
              balances={customer.balances[program.id] ?? {}}
              balanceExpiresAt={customer.balanceExpiresAt?.[program.id]}
              tier={customer.tiers?.[program.id]}
              branding={branding}
            />
          ))}

        <BirthdayBlock card={card} />

        <SurveyBlock card={card} />

        {customer.pushReady ? null : <Notice tone="info">{t("card.pushHint")}</Notice>}

        <PushPanel card={card} installPanel={<InstallPanel businessId={business.id} />} />

        <InviteFriend card={card} />

        <PartnerOffers key={business.id} card={card} />

        {hasCamera() ? (
          <Link className="ncf-button ncf-button--secondary ncf-button--m ncf-card-page__scan" to="/scan" state={{ businessId: business.id }}>
            {tShared("scan.open")}
          </Link>
        ) : null}

        <GuestCodeButton />

        <GuestDetails key={customer.id} card={card} />

        <AddToWallet card={card} />

        {justScanned ? <InstalledAppHint /> : null}

        {justScanned ? (
          <p className="ncf-muted">
            {t("card.privacyNote")} <Link to="/privacy">{t("card.privacyLink")}</Link>
          </p>
        ) : null}

        <LinkAccount returnTo={`/cards/${encodeURIComponent(business.id)}`} />

        {feedback.shown ? null : (
          <button type="button" className="ncf-feedback-open" onClick={feedback.open}>
            {t("feedback.open")}
          </button>
        )}

        {business.branding ? null : <ServiceMark />}
      </Stack>
    </ThemeScope>
  );
}

/**
 * One program with the business's pack. A custom image that fails to load
 * (React propagates the image's error event) falls back to the built-in one of its slot.
 */
type ProgramCardProps = {
  program: Program;
  balances: Record<string, number>;
  balanceExpiresAt: Record<string, string> | undefined;
  tier: CustomerTier | undefined;
  branding: Branding;
};

function ProgramCard({ program, balances, balanceExpiresAt, tier, branding }: ProgramCardProps) {
  const { GuestView } = resolveMechanic(program.mechanic);
  const [failed, setFailed] = useState<ReadonlySet<ImageSlot>>(() => new Set());
  const pack = branding.packFor(program, failed);
  const onError = useCallback(
    (event: SyntheticEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLImageElement)) return;
      const slot = customImageSlot(pack, target.getAttribute("src") ?? "");
      if (!slot) return;
      if (import.meta.env.DEV) console.warn("[card] custom image failed, using built-in", slot);
      setFailed((prev) => new Set(prev).add(slot));
    },
    [pack],
  );
  return (
    <Card padding="l">
      <div onError={onError}>
        <GuestView program={program} balances={balances} balanceExpiresAt={balanceExpiresAt} tier={tier} assetPack={pack} />
      </div>
    </Card>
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

/**
 * Feedback to the Owner: offered after an Accrual in this session (next to the review link) or opened
 * by «Написать владельцу»; hidden until the next Accrual once closed.
 */
function useFeedbackPrompt(card: GuestCard) {
  const accruedAt = useCards().accruals[card.customer.id];
  const [opened, setOpened] = useState(false);
  const [hiddenAt, setHiddenAt] = useState<number | undefined>(undefined);
  const offered = accruedAt !== undefined && (hiddenAt === undefined || accruedAt > hiddenAt);
  return {
    shown: opened || offered,
    open: () => setOpened(true),
    hide: () => {
      setOpened(false);
      setHiddenAt(Date.now());
    },
  };
}

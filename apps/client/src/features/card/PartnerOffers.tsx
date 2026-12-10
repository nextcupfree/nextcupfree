import { Button, Notice, Stack, useLocale, useT } from "@nextcupfree/ui";
import { useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCardsActions } from "../../shared/cards-store.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { describeError, errorCode } from "../../shared/errors.ts";
import type { GuestCard, GuestPartnerOffer } from "../../shared/types.ts";
import { brandingOf } from "./brand.ts";
import { cardMessages } from "./messages.ts";
import { endsOffer, hidePartners, partnerBonusUnits, partnersHidden } from "./partners.ts";

type Phase =
  | { status: "idle" }
  | { status: "joining"; partnerId: string }
  | { status: "gone" }
  | { status: "failed"; error: unknown; offer: GuestPartnerOffer };

/**
 * «Партнёры»: the offers of the business's partners. «Получить карту» takes a card at the partner by the
 * guest's own tap (one Idempotency-Key per attempt, reused on retry) and opens it; with a card there the
 * offer only opens it. The guest may hide the block for this business on this device.
 * Render it with `key={businessId}`: its state belongs to one card.
 */
export function PartnerOffers({ card }: { card: GuestCard }) {
  const t = useT(cardMessages);
  const sdk = useSdk();
  const navigate = useNavigate();
  const { dispatch, refresh } = useCardsActions();
  const headingId = useId();
  const businessId = card.business.id;
  const customerId = card.customer.id;
  const pendingKey = useRef<{ partnerId: string; key: string } | null>(null);
  const [hidden, setHidden] = useState(() => partnersHidden(businessId));
  const [justHidden, setJustHidden] = useState(false);
  const [phase, setPhase] = useState<Phase>({ status: "idle" });
  const offers = card.partnerOffers ?? [];

  if (hidden) return justHidden ? <p className="ncf-muted" role="status">{t("partners.hidden")}</p> : null;
  if (offers.length === 0 && phase.status !== "gone") return null;

  const open = (id: string) => void navigate(`/cards/${encodeURIComponent(id)}`);

  const join = async (offer: GuestPartnerOffer) => {
    const { partnerId } = offer;
    if (pendingKey.current?.partnerId !== partnerId) pendingKey.current = { partnerId, key: crypto.randomUUID() };
    setPhase({ status: "joining", partnerId });
    try {
      const joined = await sdk.guest.joinPartner(partnerId, { customerId }, { idempotencyKey: pendingKey.current.key });
      pendingKey.current = null;
      setPhase({ status: "idle" });
      dispatch({ type: "loaded", cards: joined.cards });
      open(joined.businessId);
    } catch (error) {
      if (!describeError(error).retryable) pendingKey.current = null;
      if (endsOffer(error)) {
        setPhase({ status: "gone" });
        void refresh();
        return;
      }
      if (import.meta.env.DEV) console.warn("[client/partners] join failed", errorCode(error));
      setPhase({ status: "failed", error, offer });
    }
  };

  const hide = () => {
    hidePartners(businessId);
    setJustHidden(true);
    setHidden(true);
  };

  const busy = phase.status === "joining";
  return (
    <section className="ncf-partners" aria-labelledby={headingId}>
      <Stack gap={3}>
        <h2 id={headingId} className="ncf-partners__title">
          {t("partners.title")}
        </h2>
        {offers.length > 0 ? (
          <ul className="ncf-partners__list">
            {offers.map((offer) => (
              <OfferItem
                key={offer.partnerId}
                offer={offer}
                joining={phase.status === "joining" && phase.partnerId === offer.partnerId}
                disabled={busy}
                onJoin={() => void join(offer)}
                onOpen={() => open(offer.business.id)}
              />
            ))}
          </ul>
        ) : null}
        {phase.status === "gone" ? <Notice tone="info">{t("partners.gone")}</Notice> : null}
        {phase.status === "failed" ? <ErrorNotice error={phase.error} onRetry={() => void join(phase.offer)} /> : null}
        {offers.length > 0 ? (
          <div className="ncf-partners__footer">
            <p className="ncf-muted">
              {t("partners.privacy")} <Link to="/privacy#partners">{t("partners.privacyLink")}</Link>
            </p>
            <Button variant="ghost" onClick={hide}>
              {t("partners.hide")}
            </Button>
          </div>
        ) : null}
      </Stack>
    </section>
  );
}

type OfferItemProps = {
  offer: GuestPartnerOffer;
  joining: boolean;
  disabled: boolean;
  onJoin: () => void;
  onOpen: () => void;
};

function OfferItem({ offer, joining, disabled, onJoin, onOpen }: OfferItemProps) {
  const t = useT(cardMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const [logoFailed, setLogoFailed] = useState(false);
  const logo = logoFailed ? undefined : brandingOf(offer.business, sdk.images.url).logoSrc;
  return (
    <li className="ncf-partners__offer">
      <Stack gap={2}>
        <div className="ncf-partners__head">
          {logo ? <img className="ncf-partners__logo" src={logo} alt="" onError={() => setLogoFailed(true)} /> : null}
          <h3 className="ncf-partners__name">{offer.business.name}</h3>
        </div>
        <p>{offer.text}</p>
        {offer.address ? <p className="ncf-muted">{offer.address}</p> : null}
        {offer.bonus ? <p className="ncf-partners__bonus">{t("partners.bonus", { units: partnerBonusUnits(locale, offer.bonus) })}</p> : null}
        {offer.hasCard ? (
          <Button variant="secondary" onClick={onOpen} disabled={disabled}>
            {t("partners.open")}
          </Button>
        ) : (
          <Button variant="secondary" onClick={onJoin} disabled={disabled} loading={joining}>
            {t("partners.join")}
          </Button>
        )}
      </Stack>
    </li>
  );
}

import { Button, Card, Notice, Spinner, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useCallback, useRef, useState } from "react";
import { useLocation } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { listAll } from "../../shared/entities.ts";
import { protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { PlanLock } from "../../shared/PlanLock.tsx";
import { quotaLimit } from "../../shared/quota.ts";
import type { Business, Partner, PartnerInvite, ProgramEntity, PublicPartnerOffer } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import type { PartnersNavigationState } from "./AcceptInvitePage.tsx";
import { partnersMessages } from "./messages.ts";
import { OfferForm } from "./OfferForm.tsx";
import { PartnerLogo } from "./PartnerLogo.tsx";
import "./partners.css";

type Loaded = { partners: Partner[]; programs: ProgramEntity[] };
type T = ReturnType<typeof useT<(typeof partnersMessages)["ru"]>>;

const isFreePlan = (business: Business) => business.plan.id === "free" || business.plan.id === undefined;

/** `/partners` (Owner): partnerships oldest first, both offers and counts, invite links and the quota. */
export function PartnersPage() {
  const t = useT(partnersMessages);
  const sdk = useSdk();
  const { business } = useSignedIn();
  const accepted = (useLocation().state as PartnersNavigationState)?.accepted;
  const load = useCallback(async (): Promise<Loaded> => {
    const [partners, programs] = await Promise.all([listAll<Partner>(sdk, "partner"), listAll<ProgramEntity>(sdk, "program")]);
    // A bonus goes to an active program; the program of a saved bonus stays listed to show it.
    const used = new Set(partners.items.flatMap((p) => (p.myOffer?.bonus ? [p.myOffer.bonus.programId] : [])));
    return { partners: partners.items, programs: programs.items.filter((p) => p.active || used.has(p.id)) };
  }, [sdk]);
  const { state, reload, setData } = useLoad(load, "partners");

  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  const { partners, programs } = state.data;
  const limit = quotaLimit(business, "partners.max");
  const full = limit !== undefined && partners.length >= limit;

  const replace = (next: Partner) => setData((d) => ({ ...d, partners: d.partners.map((p) => (p.id === next.id ? next : p)) }));
  const drop = (id: string) => setData((d) => ({ ...d, partners: d.partners.filter((p) => p.id !== id) }));

  return (
    <Stack gap={3}>
      <h1>{t("partners.title")}</h1>
      <p className="ncf-muted">{t("partners.intro")}</p>
      {accepted ? <Notice tone="success">{t("partners.accepted", { name: accepted })}</Notice> : null}
      {limit !== undefined ? <p>{t("partners.quota", { count: partners.length, limit })}</p> : null}
      <InviteSection locked={full} />
      {full && limit !== undefined ? (
        isFreePlan(business) ? (
          <PlanLock>{t("partners.lockedFree", { limit })}</PlanLock>
        ) : (
          <p className="ncf-muted">{t("partners.lockedPaid", { limit })}</p>
        )
      ) : null}
      {partners.length === 0 ? <p className="ncf-muted">{t("partners.empty")}</p> : null}
      <ul className="ncf-list">
        {partners.map((p) => (
          <li key={p.id}>
            <PartnerCard partner={p} programs={programs} onSaved={replace} onEnded={() => drop(p.id)} />
          </li>
        ))}
      </ul>
    </Stack>
  );
}

/** "Invite a partner" and the one-time link it creates. The link lives only in this component's state. */
function InviteSection({ locked }: { locked: boolean }) {
  const t = useT(partnersMessages);
  const sdk = useSdk();
  const keys = useIdempotencyKeys();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [invite, setInvite] = useState<PartnerInvite | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    const idempotencyKey = keys.keyFor("partnerInvite");
    try {
      setInvite(await sdk.partners.createInvite({ idempotencyKey }));
      keys.settle();
    } catch (cause) {
      keys.settle(cause);
      if (import.meta.env.DEV) console.warn("[admin] partner invite failed", errorCode(cause));
      setError(cause);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack gap={2}>
      <div>
        {locked ? (
          <Button disabled>{`${t("invite.create")} 🔒`}</Button>
        ) : (
          <Button loading={busy} onClick={() => void create()}>
            {t("invite.create")}
          </Button>
        )}
      </div>
      {error ? <ErrorNotice error={error} /> : null}
      {invite && !locked ? <InviteLink key={invite.token} invite={invite} /> : null}
    </Stack>
  );
}

function InviteLink({ invite }: { invite: PartnerInvite }) {
  const t = useT(partnersMessages);
  const { formatDate } = useFormatters();
  const input = useRef<HTMLInputElement>(null);
  const [copy, setCopy] = useState<"done" | "failed" | null>(null);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(invite.url);
      setCopy("done");
    } catch {
      input.current?.select();
      setCopy("failed");
    }
  };

  return (
    <Card>
      <section aria-label={t("invite.ready")}>
        <Stack gap={3}>
          <h2>{t("invite.ready")}</h2>
          <p className="ncf-muted">{t("invite.hint")}</p>
          <Stack direction="row" gap={2} align="end" wrap>
            <label className="ncf-field ncf-partner-invite__link">
              <span className="ncf-field__label">{t("invite.link")}</span>
              <input ref={input} className="ncf-input" readOnly value={invite.url} onFocus={(event) => event.currentTarget.select()} />
            </label>
            <Button variant="secondary" onClick={() => void copyLink()}>
              {t("invite.copy")}
            </Button>
          </Stack>
          {copy === "done" ? <Notice tone="success">{t("invite.copied")}</Notice> : null}
          {copy === "failed" ? <Notice tone="warning">{t("invite.copyFailed")}</Notice> : null}
          <p>{t("invite.expires", { date: formatDate(invite.expiresAt) })}</p>
        </Stack>
      </section>
    </Card>
  );
}

type PartnerCardProps = { partner: Partner; programs: ProgramEntity[]; onSaved: (partner: Partner) => void; onEnded: () => void };

/** One partnership from my side: the partner, both offers, counts, my offer form and the end. */
function PartnerCard({ partner, programs, onSaved, onEnded }: PartnerCardProps) {
  const t = useT(partnersMessages);
  const { formatDate } = useFormatters();
  const sdk = useSdk();
  const { confirm, dialog } = useConfirm();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const { business, myOffer, theirOffer, stats } = partner;

  const end = async () => {
    if (!(await confirm({ title: t("end.title", { name: business.name }), message: t("end.text"), confirmLabel: t("partners.end"), danger: true }))) return;
    setBusy(true);
    setError(null);
    try {
      await sdk.entities.delete("partner", partner.id);
      onEnded();
    } catch (cause) {
      // The partner has already ended it: it is gone for both sides.
      if (protocolCode(cause) === "NOT_FOUND") {
        onEnded();
        return;
      }
      if (import.meta.env.DEV) console.warn("[admin] partner end failed", errorCode(cause));
      setError(cause);
      setBusy(false);
    }
  };

  return (
    <Card>
      <section aria-label={business.name} className="ncf-partner">
        <Stack gap={3}>
          <Stack direction="row" gap={3} align="center">
            <PartnerLogo business={business} />
            <div>
              <h2>{business.name}</h2>
              <p className="ncf-muted">{t("partners.since", { date: formatDate(partner.createdAt) })}</p>
            </div>
          </Stack>
          <div className="ncf-partner__stats">
            <p>{t("partners.joined", { joined: stats.joined, firstPurchases: stats.firstPurchases })}</p>
            <p>{t("partners.sent", { sent: partner.sent })}</p>
          </div>
          <section aria-label={t("partners.theirOffer")} className="ncf-partner__offer">
            <h3>{t("partners.theirOffer")}</h3>
            {theirOffer ? <OfferView offer={theirOffer} t={t} /> : <p className="ncf-muted">{t("partners.theirNone")}</p>}
          </section>
          <section aria-label={t("partners.myOffer")} className="ncf-partner__offer">
            <h3>{t("partners.myOffer")}</h3>
            {editing ? (
              <OfferForm
                partner={partner}
                programs={programs}
                onSaved={(next) => {
                  setEditing(false);
                  onSaved(next);
                }}
                onCancel={() => setEditing(false)}
              />
            ) : (
              <Stack gap={2}>
                {myOffer ? <OfferView offer={myOffer} t={t} /> : <p className="ncf-muted">{t("partners.myNone")}</p>}
                <div>
                  <Button variant="secondary" onClick={() => setEditing(true)}>
                    {myOffer ? t("partners.edit") : t("partners.write")}
                  </Button>
                </div>
              </Stack>
            )}
          </section>
          {error ? <ErrorNotice error={error} /> : null}
          <div>
            <Button variant="ghost" disabled={busy} onClick={() => void end()}>
              {t("partners.end")}
            </Button>
          </div>
        </Stack>
      </section>
      {dialog}
    </Card>
  );
}

/** An offer as guests see it: text, address and the bonus line. */
function OfferView({ offer, t }: { offer: PublicPartnerOffer; t: T }) {
  return (
    <div className="ncf-partner__offer-text">
      <p>{offer.text}</p>
      {offer.address ? <p className="ncf-muted">{offer.address}</p> : null}
      {offer.bonus ? <p>{bonusLine(t, offer.bonus)}</p> : null}
    </div>
  );
}

function bonusLine(t: T, { amount, counter }: { amount: number; counter: string }): string {
  if (counter === "stamps") return t("bonus.stamps", { count: amount });
  if (counter === "points") return t("bonus.points", { count: amount });
  return t("bonus.other", { count: amount, counter });
}

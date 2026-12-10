import { Button, Notice, Stack, useLocale, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { useMeta } from "../../app/meta-context.tsx";
import { useSdk } from "../../app/sdk-context.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { leaveTo } from "../../shared/leave.ts";
import { formatPrice } from "../../shared/plan.ts";
import type { Business, PlanOffer } from "../../shared/types.ts";
import { planMessages } from "./messages.ts";
import { periodName } from "./offers.ts";

const refusals = { operatorPlan: "pay.refused.operatorPlan", tooFarAhead: "pay.refused.tooFarAhead", unknown: "pay.refused.unknown" } as const;

/**
 * The plan is set by the service operator: any plan other than free, trial and a paid one
 * from a Paid period. An operator plan cannot be paid online.
 */
function operatorPlan(business: Business): boolean {
  const id = business.plan.id ?? "free";
  if (id === "free" || id === "trial") return false;
  return !(id === "paid" && business.paidPeriod.status === "active");
}

/** Plan offers (`/meta.planOffers`) as payment buttons; the payment itself happens on the provider's page. */
export function PaymentSection({ business }: { business: Business }) {
  const t = useT(planMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const { meta } = useMeta();
  const keys = useIdempotencyKeys();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ offer: PlanOffer; error: unknown } | null>(null);
  const offers = meta?.planOffers ?? [];

  const payNow = async (offer: PlanOffer) => {
    setBusy(offer.id);
    setFailed(null);
    const intent = { command: "planPayment.create", offerId: offer.id };
    try {
      const payment = await sdk.commands.createPlanPayment({ offerId: offer.id }, { idempotencyKey: keys.keyFor(intent) });
      keys.settle();
      if (payment.confirmationUrl) {
        leaveTo(payment.confirmationUrl);
        return;
      }
      setBusy(null);
    } catch (cause) {
      keys.settle(cause);
      if (import.meta.env.DEV) console.warn("[admin] plan payment failed", errorCode(cause));
      setFailed({ offer, error: cause });
      setBusy(null);
    }
  };

  const pay = async (offer: PlanOffer) => {
    const ok = await confirm({ title: t("pay.confirmTitle"), message: t("pay.confirmText"), confirmLabel: t("pay.confirm") });
    if (ok) await payNow(offer);
  };

  const body = () => {
    if (offers.length === 0) return <p>{t("pay.operatorSetup")}</p>;
    if (operatorPlan(business)) return <p>{t("pay.operatorPlan")}</p>;
    const label = business.paidPeriod.status === "active" ? "pay.extend" : "pay.button";
    return (
      <>
        <p>{t("pay.text")}</p>
        <Stack direction="row" gap={2} wrap>
          {offers.map((offer) => (
            <Button key={offer.id} loading={busy === offer.id} disabled={busy !== null && busy !== offer.id} onClick={() => void pay(offer)}>
              {t(label, { period: periodName(offer, t), price: formatPrice(offer.price, locale) })}
            </Button>
          ))}
        </Stack>
      </>
    );
  };

  const reason = failed && protocolCode(failed.error) === "VALIDATION_FAILED" ? detailString(failed.error, "reason") : undefined;
  const refusal = reason && reason in refusals ? t(refusals[reason as keyof typeof refusals]) : undefined;

  return (
    <section aria-label={t("pay.title")}>
      <Stack gap={2} align="start">
        <h2>{t("pay.title")}</h2>
        {body()}
        {refusal ? (
          <Notice tone="warning">{refusal}</Notice>
        ) : failed ? (
          <ErrorNotice error={failed.error} onRetry={() => void payNow(failed.offer)} />
        ) : null}
        {dialog}
      </Stack>
    </section>
  );
}

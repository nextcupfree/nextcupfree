import { Button, Card, Notice, Spinner, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useCallback, useState } from "react";
import { useSearchParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession, useSignedIn } from "../../app/session.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { listAll } from "../../shared/entities.ts";
import { detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { brandingFeature, broadcastScheduled, broadcastSegments, broadcastsFeature, exportFeature, hasFeature, remindersFeature, reportsBuilder, trialDaysLeft } from "../../shared/plan.ts";
import { quotaLimit, type QuotaKey } from "../../shared/quota.ts";
import type { Business } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { planMessages } from "./messages.ts";
import { PaymentHistory } from "./PaymentHistory.tsx";
import { PaymentReturn } from "./PaymentReturn.tsx";
import { PaymentSection } from "./PaymentSection.tsx";
import "./plan.css";

const paidFeatures = [broadcastsFeature, broadcastSegments, broadcastScheduled, remindersFeature, reportsBuilder, exportFeature, brandingFeature] as const;
// `counts` mirrors the server's quota check: only active Programs count against `programs.max`.
const quotas: { key: QuotaKey; kind: string; counts?: (item: { active?: boolean }) => boolean }[] = [
  { key: "locations.max", kind: "location" },
  { key: "registers.max", kind: "register" },
  { key: "programs.max", kind: "program", counts: (p) => p.active === true },
  { key: "images.max", kind: "image" },
  { key: "partners.max", kind: "partner" },
];

type Usage = Record<QuotaKey, number>;

/**
 * `/plan` (Owner): the effective plan, the Trial, the Paid period and its payment, paid features
 * and quotas. The payment provider returns the Owner here with `?payment=<id>`.
 */
export function PlanPage() {
  const t = useT(planMessages);
  const { formatDate } = useFormatters();
  const sdk = useSdk();
  const { business } = useSignedIn();
  const [search, setSearch] = useSearchParams();
  // Kept after the query parameter is dropped, so the outcome stays on the page.
  const [returned] = useState(() => search.get("payment"));
  const [payments, setPayments] = useState(0);
  const paymentDone = useCallback(() => {
    setPayments((n) => n + 1);
    setSearch(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("payment");
        return next;
      },
      { replace: true },
    );
  }, [setSearch]);
  const load = useCallback(async (): Promise<Usage> => {
    const counts = await Promise.all(
      quotas.map(async (q) => {
        const { items } = await listAll<{ active?: boolean }>(sdk, q.kind);
        return q.counts ? items.filter(q.counts).length : items.length;
      }),
    );
    return Object.fromEntries(quotas.map((q, i) => [q.key, counts[i] ?? 0])) as Usage;
  }, [sdk]);
  const { state, reload } = useLoad(load, "plan usage");

  return (
    <Stack gap={3}>
      <h1>{t("plan.title")}</h1>
      {returned ? <PaymentReturn id={returned} onDone={paymentDone} /> : null}
      <Card>
        <Stack gap={2}>
          <strong>{planName(business, t, formatDate)}</strong>
          {business.paidPeriod.status === "ended" && business.paidPeriod.endsAt ? <p>{t("paid.ended", { date: formatDate(business.paidPeriod.endsAt) })}</p> : null}
          <TrialSection business={business} />
        </Stack>
      </Card>
      <Card>
        <PaymentSection business={business} />
      </Card>
      <PaymentHistory version={payments} />
      <section aria-label={t("features.title")}>
        <Stack gap={2}>
          <h2>{t("features.title")}</h2>
          <ul className="ncf-plan-list">
            {paidFeatures.map((feature) => (
              <li key={feature}>{`${hasFeature(business, feature) ? "✓" : "🔒"} ${t(`feature.${feature}`)}`}</li>
            ))}
          </ul>
        </Stack>
      </section>
      <section aria-label={t("quotas.title")}>
        <Stack gap={2}>
          <h2>{t("quotas.title")}</h2>
          {state.status === "loading" ? <Spinner /> : null}
          {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
          {state.status === "ready" ? (
            <ul className="ncf-plan-list">
              {quotas.map(({ key }) => {
                const limit = quotaLimit(business, key);
                const name = t(`quota.${key}`);
                const used = state.data[key];
                return <li key={key}>{limit === undefined ? t("quota.unlimited", { name, used }) : t("quota.limited", { name, used, limit })}</li>;
              })}
            </ul>
          ) : null}
        </Stack>
      </section>
    </Stack>
  );
}

function planName(business: Business, t: ReturnType<typeof useT<(typeof planMessages)["ru"]>>, formatDate: (value: string) => string): string {
  if (business.plan.id === "paid" && business.paidPeriod.status === "active" && business.paidPeriod.endsAt) {
    return t("plan.paidUntil", { date: formatDate(business.paidPeriod.endsAt) });
  }
  if (business.plan.id === "trial") return t("plan.trial");
  if (business.plan.id === "free" || business.plan.id === undefined) return t("plan.free");
  return t("plan.paid");
}

/** The Trial by its status: the start button, the days left, the end, or nothing on a paid plan. */
function TrialSection({ business }: { business: Business }) {
  const t = useT(planMessages);
  const { formatDate } = useFormatters();
  const sdk = useSdk();
  const { refresh } = useSession();
  const keys = useIdempotencyKeys();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const trial = business.trial;

  const startNow = async () => {
    setBusy(true);
    setError(null);
    const intent = "trial.start";
    try {
      await sdk.commands.startTrial({ idempotencyKey: keys.keyFor(intent) });
      keys.settle();
      await refresh();
    } catch (cause) {
      keys.settle(cause);
      if (import.meta.env.DEV) console.warn("[admin] trial start failed", errorCode(cause));
      setError(cause);
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    const ok = await confirm({ title: t("trial.confirmTitle"), message: t("trial.confirmText"), confirmLabel: t("trial.confirm") });
    if (ok) await startNow();
  };

  const reason = protocolCode(error) === "VALIDATION_FAILED" && detailString(error, "field") === "trial" ? detailString(error, "reason") : undefined;
  const refusal = reason === "used" ? t("trial.used") : reason === "paidPlan" ? t("trial.paidPlan") : undefined;
  const days = trialDaysLeft(trial, Date.now());

  return (
    <Stack gap={2} align="start">
      {trial.status === "available" ? (
        <>
          <p>{t("plan.freeText")}</p>
          <p>{t("trial.availableText")}</p>
          <Button loading={busy} onClick={() => void start()}>
            {t("trial.start")}
          </Button>
        </>
      ) : null}
      {trial.status === "active" && trial.endsAt && days !== undefined ? <p>{t("trial.active", { count: days, date: formatDate(trial.endsAt) })}</p> : null}
      {trial.status === "ended" && trial.endsAt ? <p>{t("trial.ended", { date: formatDate(trial.endsAt) })}</p> : null}
      {trial.status === "unavailable" && business.plan.id !== "free" && business.plan.id !== undefined ? <p>{t("trial.paid")}</p> : null}
      {refusal ? <Notice tone="warning">{refusal}</Notice> : error ? <ErrorNotice error={error} onRetry={() => void startNow()} /> : null}
      {dialog}
    </Stack>
  );
}

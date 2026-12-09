import { formatUnits } from "@nextcupfree/mechanics";
import { Button, Notice, Stack, useLocale, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { detailNumber, detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { formatRubles } from "../../shared/money.ts";
import { rewardTitle } from "../../shared/programs.ts";
import type { Customer, ProgramEntity, Redemption, Reward } from "../../shared/types.ts";
import { useNow } from "../../shared/useNow.ts";
import { countdown } from "./countdown.ts";
import { DiscountForm } from "./DiscountForm.tsx";
import { redemptionMessages } from "./messages.ts";

export type RedemptionBlockProps = {
  customer: Customer;
  program: ProgramEntity;
  registerId: string;
  /** Latest Redemption of this Customer in this Program (from the feed store), any status. */
  redemption: Redemption | undefined;
  /** A command answered with a new state of a Redemption. */
  onRedemption: (redemption: Redemption) => void;
  /** After a confirmed points discount: accrue points for the paid part of the bill (kopecks). */
  onAccrueRest?: ((receiptAmount: number) => void) | undefined;
};

/**
 * Rewards of the Program and the Redemption flow (docs/protocol.md "Последовательность списания"):
 * request → the guest confirms by tapping the notification → confirmed; or it expires / is cancelled.
 */
export function RedemptionBlock({ customer, program, registerId, redemption, onRedemption, onAccrueRest }: RedemptionBlockProps) {
  const t = useT(redemptionMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [resent, setResent] = useState(false);
  // The confirmed discount whose paid part was already sent to the bill form: offered once.
  const [restTaken, setRestTaken] = useState<string | null>(null);
  const title = (reward: Reward | undefined) => (reward && rewardTitle(reward)) ?? t("reward.fallback");
  const rewardOf = (r: Redemption) => program.rewards.find((reward) => reward.id === r.rewardId);
  const rubles = (kopecks: number) => formatRubles(kopecks, locale);
  // The counter whose points pay part of a bill (`spend`), if any.
  const spendCounter = Object.entries(program.counters).find(([, config]) => config.spend)?.[0];

  const run = async (label: string, call: () => Promise<{ redemption: Redemption }>) => {
    setBusy(true);
    setError(null);
    try {
      onRedemption((await call()).redemption);
      return true;
    } catch (cause) {
      if (import.meta.env.DEV) console.warn(`[admin] redemption ${label} failed`, errorCode(cause));
      setError(cause);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const request = (reward: Reward) => {
    setResent(false);
    void run("request", () => sdk.commands.redemptionRequest({ customerId: customer.id, programId: program.id, rewardId: reward.id, registerId }));
  };

  const requestDiscount = (counter: string, amount: number, receiptAmount: number) => {
    setResent(false);
    void run("request", () => sdk.commands.redemptionRequest({ customerId: customer.id, programId: program.id, counter, amount, receiptAmount, registerId }));
  };

  if (redemption?.status === "pending") {
    return (
      <Pending
        redemption={redemption}
        text={
          redemption.kind === "discount"
            ? t("pending.discount", { discount: redemption.cost, receipt: rubles(redemption.receiptAmount ?? 0) })
            : t("pending.text", { reward: title(rewardOf(redemption)) })
        }
        busy={busy}
        error={error}
        resent={resent}
        onResend={() => void run("resend", () => sdk.commands.redemptionResend({ redemptionId: redemption.id })).then((ok) => setResent(ok))}
        onCancel={() => void run("cancel", () => sdk.commands.redemptionCancel({ redemptionId: redemption.id }))}
      />
    );
  }

  const balances = customer.balances[program.id] ?? {};
  const paid = redemption?.kind === "discount" && redemption.receiptAmount !== undefined ? redemption.receiptAmount - redemption.cost * 100 : 0;
  const earns = program.counters[redemption?.counter ?? ""]?.earn !== undefined;
  return (
    <Stack gap={2}>
      {redemption?.status === "confirmed" && redemption.kind === "discount" ? (
        <Notice tone="success">
          <Stack gap={2}>
            <span>{t("confirmed.discount", { discount: redemption.cost })}</span>
            {onAccrueRest && earns && paid > 0 && restTaken !== redemption.id ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setRestTaken(redemption.id);
                  onAccrueRest(paid);
                }}
              >
                {t("discount.accrueRest", { paid: rubles(paid) })}
              </Button>
            ) : null}
          </Stack>
        </Notice>
      ) : null}
      {redemption?.status === "confirmed" && redemption.kind !== "discount" ? (
        <Notice tone="success">{t("confirmed", { reward: title(rewardOf(redemption)) })}</Notice>
      ) : null}
      {redemption?.status === "expired" ? <Notice tone="warning">{t("expired")}</Notice> : null}
      {redemption?.status === "cancelled" ? <Notice tone="info">{t("cancelled")}</Notice> : null}
      {program.rewards.map((reward) => {
        const missing = reward.cost - (balances[reward.counter] ?? 0);
        if (missing > 0) {
          return (
            <p key={reward.id} className="ncf-muted">
              {t("reward.needMore", { reward: title(reward), units: formatUnits(locale, program, missing) })}
            </p>
          );
        }
        return (
          <Stack key={reward.id} gap={1}>
            <Button variant="primary" fullWidth disabled={busy || !customer.pushReady} loading={busy} onClick={() => request(reward)}>
              {t("reward.redeem", { reward: title(reward) })}
            </Button>
            {customer.pushReady ? null : <p className="ncf-muted">{t("reward.needPush")}</p>}
          </Stack>
        );
      })}
      {spendCounter ? (
        <DiscountForm
          balance={balances[spendCounter] ?? 0}
          maxPercent={program.counters[spendCounter]?.spend?.maxPercent ?? 0}
          pushReady={customer.pushReady}
          busy={busy}
          onRequest={(amount, receiptAmount) => requestDiscount(spendCounter, amount, receiptAmount)}
        />
      ) : null}
      {error ? <RefusalNotice error={error} /> : null}
    </Stack>
  );
}

/** A refused request: the discount share by its reason, anything else as a protocol error. */
function RefusalNotice({ error }: { error: unknown }) {
  const t = useT(redemptionMessages);
  const allowed = detailNumber(error, "allowed");
  if (protocolCode(error) === "VALIDATION_FAILED" && detailString(error, "reason") === "overMaxPercent" && allowed !== undefined) {
    return <Notice tone="warning">{t("discount.overMax", { allowed })}</Notice>;
  }
  return <ErrorNotice error={error} />;
}

type PendingProps = {
  redemption: Redemption;
  /** What the guest is asked to confirm. */
  text: string;
  busy: boolean;
  error: unknown;
  resent: boolean;
  onResend: () => void;
  onCancel: () => void;
};

function Pending({ redemption, text, busy, error, resent, onResend, onCancel }: PendingProps) {
  const t = useT(redemptionMessages);
  const now = useNow(1000);
  if (Date.parse(redemption.expiresAt) <= now) return <Notice tone="warning">{t("expired")}</Notice>;
  return (
    <Notice tone="info" title={t("pending.title")}>
      <Stack gap={2}>
        <span>{text}</span>
        <strong aria-live="polite">{t("pending.countdown", { time: countdown(redemption.expiresAt, now) })}</strong>
        <Stack direction="row" gap={2} wrap>
          <Button variant="secondary" disabled={busy} onClick={onResend}>
            {t("pending.resend")}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={onCancel}>
            {t("pending.cancel")}
          </Button>
        </Stack>
        {resent ? <span>{t("pending.resent")}</span> : null}
        {error ? <ErrorNotice error={error} /> : null}
      </Stack>
    </Notice>
  );
}

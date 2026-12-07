import { Button, Notice, Stack, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { rewardTitle } from "../../shared/programs.ts";
import type { Customer, ProgramEntity, Redemption, Reward } from "../../shared/types.ts";
import { useNow } from "../../shared/useNow.ts";
import { countdown } from "./countdown.ts";
import { redemptionMessages } from "./messages.ts";

export type RedemptionBlockProps = {
  customer: Customer;
  program: ProgramEntity;
  registerId: string;
  /** Latest Redemption of this Customer in this Program (from the feed store), any status. */
  redemption: Redemption | undefined;
  /** A command answered with a new state of a Redemption. */
  onRedemption: (redemption: Redemption) => void;
};

/**
 * Rewards of the Program and the Redemption flow (docs/protocol.md "Последовательность списания"):
 * request → the guest confirms by tapping the notification → confirmed; or it expires / is cancelled.
 */
export function RedemptionBlock({ customer, program, registerId, redemption, onRedemption }: RedemptionBlockProps) {
  const t = useT(redemptionMessages);
  const sdk = useSdk();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [resent, setResent] = useState(false);
  const title = (reward: Reward | undefined) => (reward && rewardTitle(reward)) ?? t("reward.fallback");
  const rewardOf = (r: Redemption) => program.rewards.find((reward) => reward.id === r.rewardId);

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

  if (redemption?.status === "pending") {
    return (
      <Pending
        redemption={redemption}
        reward={title(rewardOf(redemption))}
        busy={busy}
        error={error}
        resent={resent}
        onResend={() => void run("resend", () => sdk.commands.redemptionResend({ redemptionId: redemption.id })).then((ok) => setResent(ok))}
        onCancel={() => void run("cancel", () => sdk.commands.redemptionCancel({ redemptionId: redemption.id }))}
      />
    );
  }

  const balances = customer.balances[program.id] ?? {};
  return (
    <Stack gap={2}>
      {redemption?.status === "confirmed" ? <Notice tone="success">{t("confirmed", { reward: title(rewardOf(redemption)) })}</Notice> : null}
      {redemption?.status === "expired" ? <Notice tone="warning">{t("expired")}</Notice> : null}
      {redemption?.status === "cancelled" ? <Notice tone="info">{t("cancelled")}</Notice> : null}
      {program.rewards.map((reward) => {
        const missing = reward.cost - (balances[reward.counter] ?? 0);
        if (missing > 0) {
          return (
            <p key={reward.id} className="ncf-muted">
              {t("reward.needMore", { reward: title(reward), count: missing })}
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
      {error ? <ErrorNotice error={error} /> : null}
    </Stack>
  );
}

type PendingProps = {
  redemption: Redemption;
  reward: string;
  busy: boolean;
  error: unknown;
  resent: boolean;
  onResend: () => void;
  onCancel: () => void;
};

function Pending({ redemption, reward, busy, error, resent, onResend, onCancel }: PendingProps) {
  const t = useT(redemptionMessages);
  const now = useNow(1000);
  if (Date.parse(redemption.expiresAt) <= now) return <Notice tone="warning">{t("expired")}</Notice>;
  return (
    <Notice tone="info" title={t("pending.title")}>
      <Stack gap={2}>
        <span>{t("pending.text", { reward })}</span>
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

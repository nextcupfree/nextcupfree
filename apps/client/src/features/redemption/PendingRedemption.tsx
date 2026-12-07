import { ProtocolError } from "@nextcupfree/sdk";
import { Button, Notice, Stack, useT } from "@nextcupfree/ui";
import { useEffect, useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCards, useCardsActions } from "../../shared/cards-store.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import type { GuestCard } from "../../shared/types.ts";
import { redemptionMessages } from "./messages.ts";
import { formatRemaining, rewardTitle } from "./reward.ts";

/** Pause between two "Send again" taps. */
export const resendCooldownMs = 15_000;
/** How long "The redemption was cancelled" stays on the card. */
export const endedNoticeMs = 8_000;

/** Banner on the card while a Redemption waits for the guest's tap on the notification. */
export function PendingRedemption({ card }: { card: GuestCard }) {
  const t = useT(redemptionMessages);
  const sdk = useSdk();
  const { cards, redemptions } = useCards();
  const { dispatch } = useCardsActions();
  const redemption = redemptions[card.customer.id];
  const [now, setNow] = useState(() => Date.now());
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [resent, setResent] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);

  const pending = redemption?.status === "pending";
  useEffect(() => {
    if (!pending) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pending]);

  // Cancelled or expired: a short notice. A confirmed one stays until closed (the guest shows it to the cashier).
  const endedKey = redemption && redemption.status !== "pending" && redemption.status !== "confirmed" ? `${redemption.id}:${redemption.status}` : null;
  useEffect(() => {
    if (!endedKey) return undefined;
    const timer = setTimeout(() => setDismissed(endedKey), endedNoticeMs);
    return () => clearTimeout(timer);
  }, [endedKey]);

  if (!redemption || dismissed === `${redemption.id}:${redemption.status}`) return null;
  const reward = rewardTitle(Object.values(cards), redemption) ?? t("redemption.rewardFallback");
  const dismiss = () => setDismissed(`${redemption.id}:${redemption.status}`);

  if (redemption.status === "confirmed") {
    return (
      <Notice tone="success">
        <Stack direction="row" gap={2} justify="between" align="center">
          <span>{t("redemption.confirmed", { reward })}</span>
          <Button variant="ghost" onClick={dismiss}>
            {t("redemption.dismiss")}
          </Button>
        </Stack>
      </Notice>
    );
  }
  if (redemption.status !== "pending") {
    return (
      <Notice>
        <Stack direction="row" gap={2} justify="between" align="center">
          <span>{t("redemption.ended")}</span>
          <Button variant="ghost" onClick={dismiss}>
            {t("redemption.dismiss")}
          </Button>
        </Stack>
      </Notice>
    );
  }

  const remaining = Date.parse(redemption.expiresAt) - now;
  const coolingDown = now < cooldownUntil;
  const resend = async () => {
    setError(null);
    setResent(false);
    setCooldownUntil(Date.now() + resendCooldownMs);
    try {
      const result = await sdk.commands.redemptionResend({ redemptionId: redemption.id });
      dispatch({ type: "redemption", redemption: result.redemption });
      setResent(true);
    } catch (cause) {
      setError(cause);
    }
  };

  return (
    <Notice tone="warning" title={t("redemption.pending", { cost: redemption.cost, reward })}>
      <Stack gap={2} align="start">
        <span>{t("redemption.timeLeft", { time: formatRemaining(remaining) })}</span>
        <Stack direction="row" gap={2} align="center" wrap>
          <span>{t("redemption.notArrived")}</span>
          <Button variant="secondary" disabled={coolingDown} onClick={() => void resend()}>
            {t("redemption.resend")}
          </Button>
        </Stack>
        {resent ? <span>{t("redemption.resent")}</span> : null}
        {error instanceof ProtocolError && error.code === "PUSH_REQUIRED" ? (
          <span>{t("redemption.pushRequired")}</span>
        ) : error ? (
          <ErrorNotice error={error} />
        ) : null}
      </Stack>
    </Notice>
  );
}

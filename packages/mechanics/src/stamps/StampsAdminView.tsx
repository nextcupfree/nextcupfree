import { useT } from "@nextcupfree/ui";
import { ExpiryLine } from "../ExpiryLine.tsx";
import { TierLine } from "../TierLine.tsx";
import { FallbackView } from "../fallback/FallbackViews.tsx";
import { mechanicsMessages } from "../messages.ts";
import type { ViewProps } from "../types.ts";
import { stampCard, stampsCounter } from "./card.ts";
import "./stamps.css";

/** Compact balance for the Customer card on the register page. */
export function StampsAdminView(props: ViewProps) {
  const t = useT(mechanicsMessages);
  const card = stampCard(props.program, props.balances[stampsCounter] ?? 0);
  if (!card) return <FallbackView {...props} />;

  const label = t("stamps.progress", { filled: card.filled, count: card.slots });
  return (
    <div className="ncf-stamps-admin">
      <div className="ncf-stamps-admin__summary">
        <span className="ncf-stamps-admin__count">{t("stamps.adminCount", { filled: card.filled, total: card.slots })}</span>
        {card.extra > 0 ? <span className="ncf-stamps-admin__extra">+{card.extra}</span> : null}
      </div>
      <progress className="ncf-stamps-admin__bar" value={card.filled} max={card.slots} aria-label={label} />
      {card.rewards
        .filter((reward) => reward.reached)
        .map((reward) => (
          <span key={reward.id} className="ncf-stamps-admin__badge">
            {t("stamps.rewardBadge", { reward: reward.title ?? t("stamps.rewardFallback") })}
          </span>
        ))}
      <ExpiryLine expiresAt={props.balanceExpiresAt?.[stampsCounter]} />
      <TierLine program={props.program} tier={props.tier} />
    </div>
  );
}

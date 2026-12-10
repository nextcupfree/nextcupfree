import { useT } from "@nextcupfree/ui";
import { ExpiryLine } from "../ExpiryLine.tsx";
import { TierLine } from "../TierLine.tsx";
import { FallbackView } from "../fallback/FallbackViews.tsx";
import { mechanicsMessages } from "../messages.ts";
import type { ViewProps } from "../types.ts";
import { pointsCard, pointsCounter } from "./card.ts";
import "./points.css";

/** Compact balance for the Customer card on the register page. */
export function PointsAdminView(props: ViewProps) {
  const t = useT(mechanicsMessages);
  const card = pointsCard(props.program, props.balances[pointsCounter] ?? 0);
  if (!card) return <FallbackView {...props} />;

  return (
    <div className="ncf-points-admin">
      <span className="ncf-points-admin__count">{t("units.points", { count: card.balance })}</span>
      {card.rewards
        .filter((reward) => reward.reached)
        .map((reward) => (
          <span key={reward.id} className="ncf-points-admin__badge">
            {t("stamps.rewardBadge", { reward: reward.title ?? t("stamps.rewardFallback") })}
          </span>
        ))}
      <ExpiryLine expiresAt={props.balanceExpiresAt?.[pointsCounter]} />
      <TierLine program={props.program} tier={props.tier} />
    </div>
  );
}

import { useT } from "@nextcupfree/ui";
import { ExpiryLine } from "../ExpiryLine.tsx";
import { HappyHoursLine } from "../HappyHoursLine.tsx";
import { TierLine } from "../TierLine.tsx";
import { FallbackView } from "../fallback/FallbackViews.tsx";
import { mechanicsMessages } from "../messages.ts";
import type { ViewProps } from "../types.ts";
import { pointsCard, pointsCounter } from "./card.ts";
import "./points.css";

/** The guest's card: the balance, the discount rate, the reward showcase and the expiry date. */
export function PointsGuestView(props: ViewProps) {
  const { program, balances, balanceExpiresAt } = props;
  const t = useT(mechanicsMessages);
  const card = pointsCard(program, balances[pointsCounter] ?? 0);
  if (!card) return <FallbackView {...props} />;

  return (
    <div className="ncf-points">
      <div className="ncf-points__balance">
        <p className="ncf-points__amount">{t("units.points", { count: card.balance })}</p>
        {card.discountPercent !== undefined ? <p className="ncf-points__rate">{t("points.rate")}</p> : null}
        <ExpiryLine expiresAt={balanceExpiresAt?.[pointsCounter]} />
        <TierLine program={program} tier={props.tier} />
        <HappyHoursLine program={program} {...(props.now !== undefined ? { now: props.now } : {})} />
      </div>
      {card.rewards.length > 0 ? (
        <ul className="ncf-points__showcase" aria-label={t("points.showcase")}>
          {card.rewards.map((reward) => {
            const title = reward.title ?? t("stamps.rewardFallback");
            return (
              <li key={reward.id} className={`ncf-points__reward${reward.reached ? " ncf-points__reward--reached" : ""}`}>
                <p>{reward.reached ? t("points.ready", { reward: title }) : t("points.toReward", { count: reward.missing, reward: title })}</p>
                <progress className="ncf-points__bar" value={Math.min(card.balance, reward.cost)} max={reward.cost} aria-label={title} />
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

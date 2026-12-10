import { resolveAssetPack } from "@nextcupfree/assets";
import { useT } from "@nextcupfree/ui";
import type { CSSProperties } from "react";
import { ExpiryLine } from "../ExpiryLine.tsx";
import { HappyHoursLine } from "../HappyHoursLine.tsx";
import { TierLine } from "../TierLine.tsx";
import { FallbackView } from "../fallback/FallbackViews.tsx";
import { mechanicsMessages } from "../messages.ts";
import type { ViewProps } from "../types.ts";
import { stampCard, stampsCounter, type StampCardReward } from "./card.ts";
import "./stamps.css";

function columns(slots: number): number {
  if (slots <= 5) return slots;
  return slots <= 10 ? 5 : 6;
}

/** The guest's card: a grid of Stamps with Reward icons at reward costs, and what is left to collect. */
export function StampsGuestView(props: ViewProps) {
  const { program, balances } = props;
  const t = useT(mechanicsMessages);
  const card = stampCard(program, balances[stampsCounter] ?? 0);
  if (!card) return <FallbackView {...props} />;

  const pack = props.assetPack ?? resolveAssetPack(program.assetPack);
  const rewardAt = new Map<number, StampCardReward>();
  for (const reward of card.rewards) if (!rewardAt.has(reward.cost)) rewardAt.set(reward.cost, reward);
  const title = (reward: StampCardReward) => reward.title ?? t("stamps.rewardFallback");

  const cells = Array.from({ length: card.slots }, (_, index) => {
    const position = index + 1;
    const filled = position <= card.filled;
    const reward = rewardAt.get(position);
    const classes = ["ncf-stamps__cell"];
    if (filled) classes.push("ncf-stamps__cell--filled");
    if (reward) classes.push(reward.reached ? "ncf-stamps__cell--reward-reached" : "ncf-stamps__cell--reward");
    const src = reward ? pack.reward : filled ? pack.stamp.filled : pack.stamp.empty;
    return <img key={position} className={classes.join(" ")} src={src} alt="" draggable={false} />;
  });

  return (
    <div className="ncf-stamps">
      <div
        className="ncf-stamps__grid"
        role="img"
        aria-label={t("stamps.progress", { filled: card.filled, count: card.slots })}
        style={{ "--ncf-stamps-columns": columns(card.slots) } as CSSProperties}
      >
        {cells}
      </div>
      <div className="ncf-stamps__status">
        {card.rewards
          .filter((reward) => reward.reached)
          .map((reward) => (
            <p key={reward.id} className="ncf-stamps__ready">
              {t("stamps.rewardReady", { reward: title(reward) })}
            </p>
          ))}
        {card.next ? (
          <p className="ncf-stamps__next">{t("stamps.toReward", { count: card.next.missing, reward: title(card.next.reward) })}</p>
        ) : null}
        {card.extra > 0 ? <p className="ncf-stamps__extra">{t("stamps.extra", { count: card.extra })}</p> : null}
        <ExpiryLine expiresAt={props.balanceExpiresAt?.[stampsCounter]} />
        <TierLine program={props.program} tier={props.tier} />
        <HappyHoursLine program={props.program} {...(props.now !== undefined ? { now: props.now } : {})} />
      </div>
    </div>
  );
}

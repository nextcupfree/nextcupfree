import { useLocale, useT } from "@nextcupfree/ui";
import { mechanicsMessages } from "./messages.ts";
import { formatRubles } from "./money.ts";
import type { ProgramLike, TierLike } from "./types.ts";
import "./tier.css";

/**
 * «Уровень «Серебро»: +50 % к начислениям» and «До «Золото» ещё 3 визита»: the Customer's loyalty tier;
 * nothing when the program has no tiers or the Customer's tier is unknown.
 */
export function TierLine({ program, tier, className }: { program: ProgramLike; tier: TierLike | undefined; className?: string }) {
  const t = useT(mechanicsMessages);
  const { locale } = useLocale();
  const tiers = program.tiers;
  if (!tiers || !tier) return null;
  const titleOf = (id: string) => {
    const title = tiers.levels.find((l) => l.id === id)?.attrs?.public?.["title"];
    return typeof title === "string" && title !== "" ? title : id;
  };
  const level = tier.level === null ? undefined : tiers.levels.find((l) => l.id === tier.level);
  const next = tier.next;
  const rest = next ? Math.max(0, next.threshold - tier.value) : 0;
  return (
    <div className={className ?? "ncf-tier"}>
      {level ? <p className="ncf-tier__level">{t("tier.level", { level: titleOf(level.id), percent: level.bonusPercent })}</p> : null}
      {next ? (
        <p className="ncf-tier__next">
          {tiers.basis === "visits"
            ? t("tier.toNextVisits", { count: rest, level: titleOf(next.level) })
            : t("tier.toNextReceipts", { amount: formatRubles(rest, locale), level: titleOf(next.level) })}
        </p>
      ) : null}
    </div>
  );
}

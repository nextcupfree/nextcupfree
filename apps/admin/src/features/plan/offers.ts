import type { useT } from "@nextcupfree/ui";
import { offerPeriod } from "../../shared/plan.ts";
import type { PlanOffer } from "../../shared/types.ts";
import type { planMessages } from "./messages.ts";

type T = ReturnType<typeof useT<(typeof planMessages)["ru"]>>;

/** «a month», «a year» or «7 days». */
export function periodName(offer: Pick<PlanOffer, "id" | "days">, t: T): string {
  const period = offerPeriod(offer);
  if (period === "month") return t("period.month");
  if (period === "year") return t("period.year");
  return t("period.days", { count: period });
}

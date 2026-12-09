import { Notice, useT } from "@nextcupfree/ui";
import { paidDaysLeft } from "../shared/plan.ts";
import { PlanLink } from "../shared/PlanLock.tsx";
import type { PaidPeriod } from "../shared/types.ts";
import { useNow } from "../shared/useNow.ts";
import { appMessages } from "./messages.ts";

const minuteMs = 60_000;
/** The banner shows in the last week of the Paid period. */
const warnDays = 7;

/** The Owner's reminder that the Paid period ends soon, with a link to `/plan`. */
export function PaidPeriodBanner({ paidPeriod }: { paidPeriod: PaidPeriod }) {
  const t = useT(appMessages);
  useNow(minuteMs);
  const days = paidDaysLeft(paidPeriod, Date.now());
  if (days === undefined || days > warnDays) return null;
  return (
    <Notice tone="info">
      {t("paid.ends", { count: days })} <PlanLink />
    </Notice>
  );
}

import { Notice, useT } from "@nextcupfree/ui";
import { trialDaysLeft } from "../shared/plan.ts";
import { PlanLink } from "../shared/PlanLock.tsx";
import type { Trial } from "../shared/types.ts";
import { useNow } from "../shared/useNow.ts";
import { appMessages } from "./messages.ts";

const minuteMs = 60_000;

/** The Owner's reminder of an active Trial: days left and a link to `/plan`. */
export function TrialBanner({ trial }: { trial: Trial }) {
  const t = useT(appMessages);
  // Re-render every minute; count from the time of this render, not of the last tick:
  // the Trial may have started after the tick (e.g. a moment ago on the Plan page).
  useNow(minuteMs);
  const days = trialDaysLeft(trial, Date.now());
  if (days === undefined) return null;
  return (
    <Notice tone="info">
      {t("trial.left", { count: days })} <PlanLink />
    </Notice>
  );
}

// A paid feature the plan does not have: the reason and a link to `/plan`.
import { Notice, useT } from "@nextcupfree/ui";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { planLockMessages } from "./plan-messages.ts";

/** The link to `/plan` («Подробнее о тарифе») next to a lock text. */
export function PlanLink() {
  const t = useT(planLockMessages);
  return <Link to="/plan">{t("plan.more")}</Link>;
}

/** «🔒 <text>» with the link to `/plan`. */
export function PlanLock({ children }: { children: ReactNode }) {
  return (
    <Notice tone="info">
      🔒 {children} <PlanLink />
    </Notice>
  );
}

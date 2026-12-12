import { useT } from "@nextcupfree/ui";
import { NavLink } from "react-router";
import { feedbackMessages } from "./messages.ts";

/** Links between the list and its statistics; the open page has `aria-current`. */
export function FeedbackTabs() {
  const t = useT(feedbackMessages);
  return (
    <nav className="ncf-feedback-tabs" aria-label={t("tabs.label")}>
      <NavLink to="/feedback" end>
        {t("tabs.list")}
      </NavLink>
      <NavLink to="/feedback/stats">{t("tabs.stats")}</NavLink>
    </nav>
  );
}

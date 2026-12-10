import { useT } from "@nextcupfree/ui";
import type { SurveyStatus } from "../../shared/types.ts";
import { surveysMessages } from "./messages.ts";

/** Survey status as a small label: the word carries the meaning, the colour only helps. */
export function SurveyStatusBadge({ status }: { status: SurveyStatus }) {
  const t = useT(surveysMessages);
  return <span className={`ncf-survey-status ncf-survey-status--${status}`}>{t(`status.${status}`)}</span>;
}

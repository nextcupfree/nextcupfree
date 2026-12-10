import { Button, Card, Spinner, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useCallback } from "react";
import { Link } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { hasFeature, surveysFeature } from "../../shared/plan.ts";
import { PlanLock } from "../../shared/PlanLock.tsx";
import type { Survey } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { surveysMessages } from "./messages.ts";
import { SurveyStatusBadge } from "./SurveyStatusBadge.tsx";
import "./surveys.css";

/** `/surveys` (Owner): newest first, with status and response counts. */
export function SurveysPage() {
  const t = useT(surveysMessages);
  const { formatDate } = useFormatters();
  const sdk = useSdk();
  const { business } = useSignedIn();
  const load = useCallback(async () => (await listAll<Survey>(sdk, "survey")).items, [sdk]);
  const { state, reload } = useLoad(load, "surveys");

  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  const surveys = state.data;
  const locked = !hasFeature(business, surveysFeature);

  return (
    <Stack gap={3}>
      <Stack direction="row" justify="between" align="center" wrap gap={2}>
        <h1>{t("surveys.title")}</h1>
        {locked ? (
          <Button disabled>{`${t("surveys.new")} 🔒`}</Button>
        ) : (
          <Link className="ncf-button ncf-button--primary ncf-button-link" to="/surveys/new">
            {t("surveys.new")}
          </Link>
        )}
      </Stack>
      {locked ? <PlanLock>{t("surveys.locked")}</PlanLock> : null}
      {surveys.length === 0 ? <p className="ncf-muted">{t("surveys.empty")}</p> : null}
      <ul className="ncf-list">
        {surveys.map((s) => (
          <li key={s.id}>
            <Card padding="none">
              <Link className="ncf-row-link ncf-survey-row" to={`/surveys/${encodeURIComponent(s.id)}`}>
                <span>{s.title}</span>
                <span className="ncf-muted ncf-survey-row__meta">
                  <SurveyStatusBadge status={s.status} />
                  <span>{t("surveys.responses", { count: s.responses })}</span>
                  <span>{formatDate(s.createdAt)}</span>
                </span>
              </Link>
            </Card>
          </li>
        ))}
      </ul>
    </Stack>
  );
}

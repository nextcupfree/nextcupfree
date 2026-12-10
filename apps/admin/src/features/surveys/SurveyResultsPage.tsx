import { Button, Card, Spinner, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useCallback, useId, useState } from "react";
import { Link, useParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import type { Survey, SurveyQuestion, SurveyResponse, SurveyResults } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { surveysMessages } from "./messages.ts";
import { SurveyStatusBadge } from "./SurveyStatusBadge.tsx";
import "./surveys.css";

const pageSize = 50;
type Page = { items: SurveyResponse[]; nextCursor: string | undefined };
type Loaded = { surveyId: string; survey: Survey; results: SurveyResults; page: Page };

/** `/surveys/:surveyId/results` (Owner): counts per option and rating, the average, text answers newest first. */
export function SurveyResultsPage() {
  const surveyId = useParams().surveyId ?? "";
  const sdk = useSdk();
  const listPage = useCallback(
    async (cursor?: string): Promise<Page> => {
      const page = await sdk.entities.list("survey-response", {
        filter: [{ field: "surveyId", op: "eq", value: surveyId }],
        limit: pageSize,
        ...(cursor ? { cursor } : {}),
      });
      return { items: page.items as SurveyResponse[], nextCursor: page.nextCursor };
    },
    [sdk, surveyId],
  );
  const load = useCallback(async (): Promise<Loaded> => {
    const [survey, results, page] = await Promise.all([
      sdk.entities.get("survey", surveyId).then((s) => s as Survey),
      sdk.surveys.results(surveyId),
      listPage(),
    ]);
    return { surveyId, survey, results, page };
  }, [sdk, surveyId, listPage]);
  const { state, reload } = useLoad(load, "survey results");
  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  if (state.data.surveyId !== surveyId) return <Spinner />;
  return <Results key={surveyId} {...state.data} more={listPage} />;
}

function Results({ survey, results, page, more }: Loaded & { more: (cursor: string) => Promise<Page> }) {
  const t = useT(surveysMessages);
  const [responses, setResponses] = useState(page.items);
  const [cursor, setCursor] = useState(page.nextCursor);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const loadMore = async () => {
    if (!cursor) return;
    setBusy(true);
    setError(null);
    try {
      const next = await more(cursor);
      setResponses((r) => [...r, ...next.items]);
      setCursor(next.nextCursor);
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] survey responses failed", errorCode(cause));
      setError(cause);
    } finally {
      setBusy(false);
    }
  };

  const byId = new Map(results.questions.map((q) => [q.questionId, q]));
  return (
    <Stack gap={3}>
      <Link to={`/surveys/${encodeURIComponent(survey.id)}`}>{t("results.back")}</Link>
      <Stack direction="row" gap={2} align="center" wrap>
        <h1>{survey.title}</h1>
        <SurveyStatusBadge status={survey.status} />
      </Stack>
      <Stack direction="row" gap={3} align="center" wrap>
        <span>{t("surveys.responses", { count: results.responses })}</span>
        {survey.status === "active" ? <Link to={`/broadcasts/new?survey=${encodeURIComponent(survey.id)}`}>{t("editor.invite")}</Link> : null}
      </Stack>
      {results.responses === 0 ? (
        <p className="ncf-muted">{t("results.empty")}</p>
      ) : (
        <Stack gap={3} className="ncf-survey-results">
          {survey.questions.map((q) => (
            <QuestionResult key={q.id} question={q} result={byId.get(q.id)} responses={responses} />
          ))}
          {error ? <ErrorNotice error={error} onRetry={() => void loadMore()} /> : null}
          {cursor ? (
            <div>
              <Button variant="secondary" loading={busy} onClick={() => void loadMore()}>
                {t("results.more")}
              </Button>
            </div>
          ) : null}
        </Stack>
      )}
    </Stack>
  );
}

type Row = { label: string; count: number };

function QuestionResult({ question: q, result, responses }: { question: SurveyQuestion; result: SurveyResults["questions"][number] | undefined; responses: SurveyResponse[] }) {
  const t = useT(surveysMessages);
  const { formatNumber, formatDate } = useFormatters();
  const headingId = useId();
  const answered = result?.answered ?? 0;
  const counts = result?.counts ?? [];
  const rows: Row[] =
    q.kind === "rating" ? [5, 4, 3, 2, 1].map((n) => ({ label: String(n), count: counts[n - 1] ?? 0 })) : (q.options ?? []).map((label, i) => ({ label, count: counts[i] ?? 0 }));
  const texts = q.kind === "text" ? responses.flatMap((r) => r.answers.filter((a) => a.questionId === q.id && a.text).map((a) => ({ id: r.id, text: a.text!, at: r.createdAt }))) : [];
  return (
    <Card>
      <section aria-labelledby={headingId}>
        <Stack gap={2}>
          <h2 id={headingId}>{q.text}</h2>
          {q.kind === "rating" && result?.average !== undefined ? <p>{t("results.average", { value: formatNumber(Math.round(result.average * 10) / 10) })}</p> : null}
          {q.kind === "text" ? (
            <>
              <p className="ncf-muted">{t("results.answered", { count: answered })}</p>
              <ul className="ncf-survey-texts">
                {texts.map((a) => (
                  <li key={a.id}>
                    <span className="ncf-survey-texts__text">{a.text}</span> <span className="ncf-muted">· {formatDate(a.at)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <ul className="ncf-survey-bars">
              {rows.map((row) => {
                const percent = answered > 0 ? Math.round((row.count / answered) * 100) : 0;
                return (
                  <li key={row.label} className="ncf-survey-bar">
                    <span>{t("results.row", { label: row.label, count: row.count, percent })}</span>
                    <span className="ncf-survey-bar__track" aria-hidden="true">
                      <span className="ncf-survey-bar__fill" style={{ width: `${percent}%`, display: "block" }} />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Stack>
      </section>
    </Card>
  );
}

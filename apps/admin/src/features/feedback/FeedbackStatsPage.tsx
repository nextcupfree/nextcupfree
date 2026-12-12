// `/feedback/stats` (Owner): Feedback of a period in blocks that load, fail and retry on their own.
import type { Client } from "@nextcupfree/sdk";
import { Card, Field, Spinner, Stack, useFormatters, useLocale, useT } from "@nextcupfree/ui";
import { useCallback, useId, useMemo, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { hasFeature, reportsBuilder } from "../../shared/plan.ts";
import { PlanLock } from "../../shared/PlanLock.tsx";
import type { Query } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { BarChart, DataTable, LineChart, reportTimeZone } from "../reports/index.ts";
import { FeedbackTabs } from "./FeedbackTabs.tsx";
import { feedbackPath, type FeedbackFilters, type RatingFilter } from "./filters.ts";
import { loadPlaces, type Places } from "./load-places.ts";
import { feedbackMessages } from "./messages.ts";
import { RatingTable } from "./RatingTable.tsx";
import {
  average,
  byDayPart,
  byWeekday,
  difference,
  foldHours,
  foldPlaces,
  foldRatings,
  foldReasons,
  foldTrend,
  highShare,
  hourQueries,
  isFew,
  lowQueries,
  lowShare,
  participation,
  participationQueries,
  periodGrain,
  placeQuery,
  ratingsQuery,
  readScope,
  reasonsQuery,
  relativeChange,
  statsPeriods,
  tallyOf,
  trendQuery,
  type ReasonCount,
  type StatsScope,
  type TrendPoint,
} from "./stats.ts";
import { useStatsFormat } from "./useStatsFormat.ts";
import "./feedback.css";

const ratingAxis = [1, 5] as const;

type BlockProps = { scope: StatsScope; timeZone: string };
type Run = (query: Query) => ReturnType<Client["reports"]["query"]>;

export function FeedbackStatsPage() {
  const t = useT(feedbackMessages);
  const sdk = useSdk();
  const { business } = useSignedIn();
  const paid = hasFeature(business, reportsBuilder);
  const [search, setSearch] = useSearchParams();
  const { period, locationId } = readScope(search);
  // The Location is a paid breakdown: without it the URL parameter does nothing.
  const scope = useMemo<StatsScope>(() => (paid && locationId ? { period, locationId } : { period }), [paid, period, locationId]);
  const load = useCallback(() => loadPlaces(sdk), [sdk]);
  const { state } = useLoad(load, "feedback names");
  const set = (name: string, value: string) =>
    setSearch(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === "") next.delete(name);
        else next.set(name, value);
        return next;
      },
      { replace: true },
    );

  return (
    <Stack gap={3}>
      <h1>{t("stats.title")}</h1>
      <FeedbackTabs />
      {state.status === "ready" ? (
        <>
          <Stack direction="row" gap={3} wrap className="ncf-feedback-filters">
            <Field label={t("stats.period")}>
              {(control) => (
                <select {...control} className="ncf-input" value={period} onChange={(event) => set("period", event.target.value)}>
                  {statsPeriods.map((p) => (
                    <option key={p} value={p}>
                      {t(`period.${p}`)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={paid ? t("filter.location") : `${t("filter.location")} 🔒`}>
              {(control) => (
                <select {...control} className="ncf-input" disabled={!paid} value={scope.locationId ?? ""} onChange={(event) => set("location", event.target.value)}>
                  <option value="">{t("filter.all")}</option>
                  {state.data.locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                  {scope.locationId && !state.data.locations.some((l) => l.id === scope.locationId) ? <option value={scope.locationId}>{t("filter.unknown")}</option> : null}
                </select>
              )}
            </Field>
          </Stack>
          <Blocks scope={scope} paid={paid} places={state.data} />
        </>
      ) : (
        <Spinner />
      )}
    </Stack>
  );
}

function Blocks({ scope, paid, places }: { scope: StatsScope; paid: boolean; places: Places }) {
  const t = useT(feedbackMessages);
  const props = { scope, timeZone: reportTimeZone(places.locations) };
  return (
    <div className="ncf-stats">
      <Summary {...props} />
      <Distribution {...props} />
      <LowRatings {...props} />
      <Trend {...props} />
      <Reasons {...props} />
      <Hours {...props} />
      {paid ? (
        <>
          <PlaceRatings {...props} field="locationId" places={places} />
          <PlaceRatings {...props} field="staffId" places={places} />
        </>
      ) : (
        (["stats.byLocation", "stats.byStaff"] as const).map((title) => (
          <Section key={title} title={t(title)}>
            <PlanLock>{t("stats.locked")}</PlanLock>
          </Section>
        ))
      )}
    </div>
  );
}

function Section({ title, wide = false, children }: { title: string; wide?: boolean; children: ReactNode }) {
  const headingId = useId();
  return (
    <div className={wide ? "ncf-stats__wide" : undefined}>
      <Card>
        <section aria-labelledby={headingId}>
          <Stack gap={2}>
            <h2 id={headingId}>{title}</h2>
            {children}
          </Stack>
        </section>
      </Card>
    </div>
  );
}

type BlockOf<T> = BlockProps & {
  title: string;
  /** Names the block in the development log. */
  name: string;
  wide?: boolean;
  /** Must be stable: it is called again for another scope only. */
  ask: (run: Run, scope: StatsScope, timeZone: string) => Promise<T>;
  children: (data: T) => ReactNode;
};

/** One block: its own requests, loading state, error and retry. */
function Block<T>({ scope, timeZone, title, name, wide, ask, children }: BlockOf<T>) {
  const sdk = useSdk();
  const load = useCallback(() => ask((query) => sdk.reports.query({ ...query, timeZone }), scope, timeZone), [sdk, ask, scope, timeZone]);
  const { state, reload } = useLoad(load, `feedback stats ${name}`, `${scope.period} ${scope.locationId ?? ""}`);
  return (
    <Section title={title} wide={wide ?? false}>
      {state.status === "loading" ? <Spinner /> : null}
      {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
      {state.status === "ready" ? children(state.data) : null}
    </Section>
  );
}

function Empty() {
  return <p className="ncf-muted">{useT(feedbackMessages)("stats.empty")}</p>;
}

async function askSummary(run: Run, scope: StatsScope) {
  const of = async (previous: boolean) => {
    const guests = participationQueries(scope, previous);
    const [ratings, rated, bought] = await Promise.all([run(ratingsQuery(scope, previous)), run(guests.rated), run(guests.bought)]);
    return { tally: tallyOf(foldRatings(ratings)), participation: participation(rated, bought) };
  };
  const [current, previous] = await Promise.all([of(false), of(true)]);
  return { current, previous };
}

function Summary(props: BlockProps) {
  const t = useT(feedbackMessages);
  const { number, rating, percent, ratingChange, percentChange, pointsChange } = useStatsFormat();
  const points = (now: number | null, before: number | null) => {
    const change = difference(now, before);
    return change === null ? null : t("stats.points", { value: pointsChange(change * 100) });
  };
  return (
    <Block {...props} name="summary" title={t("stats.summary")} wide ask={askSummary}>
      {({ current: { tally, participation: share }, previous }) => {
        const averageChange = difference(average(tally), average(previous.tally));
        const countChange = relativeChange(tally.count, previous.tally.count);
        return (
          <dl className="ncf-stats__tiles">
            <Tile
              label={t("stats.average")}
              value={rating(average(tally))}
              change={averageChange === null ? null : ratingChange(averageChange)}
              hint={isFew(tally) ? t("stats.few") : undefined}
            />
            <Tile label={t("stats.count")} value={number(tally.count)} change={countChange === null ? null : percentChange(countChange)} />
            <Tile label={t("stats.high")} value={percent(highShare(tally))} change={points(highShare(tally), highShare(previous.tally))} />
            <Tile label={t("stats.low")} value={percent(lowShare(tally))} change={points(lowShare(tally), lowShare(previous.tally))} />
            <Tile label={t("stats.participation")} value={percent(share)} change={points(share, previous.participation)} hint={t("stats.participationHint")} />
          </dl>
        );
      }}
    </Block>
  );
}

function Tile({ label, value, change, hint }: { label: string; value: string; change: string | null; hint?: string | undefined }) {
  const t = useT(feedbackMessages);
  return (
    <div>
      <dt>{label}</dt>
      <dd className="ncf-stats__value">{value}</dd>
      <dd className="ncf-muted">{t("stats.change", { change: change ?? "—" })}</dd>
      {hint ? <dd className="ncf-muted">{hint}</dd> : null}
    </div>
  );
}

const askRatings = async (run: Run, scope: StatsScope) => foldRatings(await run(ratingsQuery(scope)));

function Distribution(props: BlockProps) {
  const t = useT(feedbackMessages);
  const { number, percent } = useStatsFormat();
  return (
    <Block {...props} name="ratings" title={t("stats.distribution")} ask={askRatings}>
      {(counts) => {
        const total = counts.reduce((sum, n) => sum + n, 0);
        if (total === 0) return <Empty />;
        return (
          <ul className="ncf-stats__bars">
            {counts
              .map((count, i) => ({ count, stars: String(i + 1) as RatingFilter }))
              .reverse()
              .map(({ count, stars }) => (
                <li key={stars}>
                  <Link className="ncf-stats__bar-link" to={feedbackPath(listOf(props.scope, { rating: stars }))}>
                    <Bar label={t("feedback.rating", { rating: stars })} share={count / total} value={t("stats.countShare", { count: number(count), percent: percent(count / total) })} />
                  </Link>
                </li>
              ))}
          </ul>
        );
      }}
    </Block>
  );
}

/** Filters of the list that match a block: the chosen Location goes along. */
function listOf({ locationId }: StatsScope, filters: FeedbackFilters): FeedbackFilters {
  return { ...(locationId ? { location: locationId } : {}), ...filters };
}

function Bar({ label, share, value }: { label: string; share: number; value: string }) {
  return (
    <>
      <span>{label}</span>
      <span className="ncf-stats__track" aria-hidden="true">
        <span className="ncf-stats__fill" style={{ width: `${share * 100}%` }} />
      </span>
      <span className="ncf-stats__number">{value}</span>
    </>
  );
}

async function askLow(run: Run, scope: StatsScope) {
  const queries = lowQueries(scope);
  const [total, resolved] = await Promise.all([run(queries.total), run(queries.resolved)]);
  return { total: Number(total.rows[0]?.[0] ?? 0), resolved: Number(resolved.rows[0]?.[0] ?? 0) };
}

function LowRatings(props: BlockProps) {
  const t = useT(feedbackMessages);
  const { number } = useStatsFormat();
  return (
    <Block {...props} name="low" title={t("stats.lowTitle")} ask={askLow}>
      {({ total, resolved }) => {
        const open = Math.max(0, total - resolved);
        return (
          <>
            <dl className="ncf-stats__tiles ncf-stats__tiles--small">
              {([["stats.lowTotal", total], ["stats.lowResolved", resolved], ["stats.lowOpen", open]] as const).map(([label, value]) => (
                <div key={label}>
                  <dt>{t(label)}</dt>
                  <dd className="ncf-stats__value">{number(value)}</dd>
                </div>
              ))}
            </dl>
            {open > 0 ? <Link to={feedbackPath(listOf(props.scope, { rating: "low", status: "open" }))}>{t("stats.showOpen")}</Link> : null}
          </>
        );
      }}
    </Block>
  );
}

const askTrend = async (run: Run, scope: StatsScope, timeZone: string) => foldTrend(await run(trendQuery(scope)), scope, Date.now(), timeZone);

function Trend(props: BlockProps) {
  const t = useT(feedbackMessages);
  const { formatDate } = useFormatters();
  const { number, rating } = useStatsFormat();
  const grain = periodGrain(props.scope.period);
  // Bucket dates are calendar dates of the business: format them without another time zone.
  const dateOf = ({ date }: TrendPoint) => {
    if (grain === "month") return formatDate(date, { month: "long", year: "numeric", timeZone: "UTC" });
    const day = formatDate(date, { dateStyle: "medium", timeZone: "UTC" });
    return grain === "week" ? t("stats.weekOf", { date: day }) : day;
  };
  return (
    <Block {...props} name="trend" title={t("stats.trend")} wide ask={askTrend}>
      {(points) => {
        if (points.every((p) => p.count === 0)) return <Empty />;
        const dates = points.map(dateOf);
        const averages = points.map((p) => (p.average === null ? t("stats.noData") : rating(p.average)));
        const counts = points.map((p) => number(p.count));
        const hover = (values: string[]) => values.map((value, i) => `${dates[i]}: ${value}`);
        return (
          <div className="ncf-stats__columns">
            <Plot title={t("stats.trendAverage")} scale={["5", "1"]} dates={dates} values={averages}>
              <LineChart values={points.map((p) => p.average)} domain={ratingAxis} labels={hover(averages)} />
            </Plot>
            <Plot title={t("stats.trendCount")} scale={[number(Math.max(...points.map((p) => p.count))), "0"]} dates={dates} values={counts}>
              <BarChart values={points.map((p) => p.count)} labels={hover(counts)} />
            </Plot>
          </div>
        );
      }}
    </Block>
  );
}

type PlotProps = { title: string; scale: readonly [string, string]; dates: readonly string[]; values: readonly string[]; children: ReactNode };

/** A decorative chart with its axis ends, and the same numbers in a table for screen readers. */
function Plot({ title, scale, dates, values, children }: PlotProps) {
  const t = useT(feedbackMessages);
  return (
    <div>
      <h3>{title}</h3>
      <div className="ncf-stats__plot" aria-hidden="true">
        <div className="ncf-stats__scale">
          <span>{scale[0]}</span>
          <span>{scale[1]}</span>
        </div>
        {children}
      </div>
      <div className="ncf-stats__axis" aria-hidden="true">
        <span>{dates[0]}</span>
        <span>{dates.at(-1)}</span>
      </div>
      <DataTable columns={[t("stats.date"), title]} rows={dates.map((label, i) => ({ label, value: values[i]! }))} />
    </div>
  );
}

const askReasons = async (run: Run, scope: StatsScope) => foldReasons(await run(reasonsQuery(scope)));

function Reasons(props: BlockProps) {
  const t = useT(feedbackMessages);
  return (
    <Block {...props} name="reasons" title={t("stats.reasons")} wide ask={askReasons}>
      {({ praise, complaints }) => {
        if (praise.length + complaints.length === 0) return <p className="ncf-muted">{t("stats.noReasons")}</p>;
        const max = Math.max(...[...praise, ...complaints].map((r) => r.count));
        return (
          <div className="ncf-stats__columns">
            <ReasonBars title={t("stats.praise")} reasons={praise} max={max} />
            <ReasonBars title={t("stats.complaints")} reasons={complaints} max={max} />
          </div>
        );
      }}
    </Block>
  );
}

function ReasonBars({ title, reasons, max }: { title: string; reasons: readonly ReasonCount[]; max: number }) {
  const t = useT(feedbackMessages);
  const { number } = useStatsFormat();
  const headingId = useId();
  return (
    <div>
      <h3 id={headingId}>{title}</h3>
      {reasons.length === 0 ? (
        <p className="ncf-muted">—</p>
      ) : (
        <ul className="ncf-stats__bars" aria-labelledby={headingId}>
          {reasons.map(({ reason, count }) => (
            <li key={reason}>
              <Bar label={t(`reason.${reason}`)} share={count / max} value={number(count)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

async function askHours(run: Run, scope: StatsScope, timeZone: string) {
  const queries = hourQueries(scope);
  const [all, low] = await Promise.all([run(queries.all), run(queries.low)]);
  return foldHours(all, low, timeZone);
}

function Hours(props: BlockProps) {
  const t = useT(feedbackMessages);
  const { locale } = useLocale();
  // 1 January 2024 was a Monday.
  const dayName = (weekday: number) => new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(Date.UTC(2024, 0, weekday));
  return (
    <Block {...props} name="hours" title={t("stats.weekdays")} wide ask={askHours}>
      {(hours) =>
        hours.length === 0 ? (
          <Empty />
        ) : (
          <div className="ncf-stats__columns">
            <RatingTable header={t("stats.weekday")} rows={byWeekday(hours).map((d) => ({ ...d, key: String(d.weekday), label: dayName(d.weekday) }))} />
            <RatingTable header={t("stats.dayPart")} rows={byDayPart(hours).map((p) => ({ ...p, key: p.part, label: t(`part.${p.part}`) }))} />
          </div>
        )
      }
    </Block>
  );
}

const askLocations = async (run: Run, scope: StatsScope) => foldPlaces(await run(placeQuery("locationId", scope)));
const askStaff = async (run: Run, scope: StatsScope) => foldPlaces(await run(placeQuery("staffId", scope)));

function PlaceRatings({ field, places, ...props }: BlockProps & { field: "locationId" | "staffId"; places: Places }) {
  const t = useT(feedbackMessages);
  const byStaff = field === "staffId";
  const names = new Map(byStaff ? places.staff.map((s) => [s.id, s.displayName]) : places.locations.map((l) => [l.id, l.name]));
  const labelOf = (id: string | null) => {
    if (id === null) return t(byStaff ? "stats.noStaff" : "stats.noLocation");
    // An empty list means the names did not load, not that everyone was deleted.
    return names.get(id) ?? (names.size === 0 ? "—" : t("filter.unknown"));
  };
  return (
    <Block {...props} name={byStaff ? "cashiers" : "locations"} title={t(byStaff ? "stats.byStaff" : "stats.byLocation")} ask={byStaff ? askStaff : askLocations}>
      {(rows) =>
        rows.length === 0 ? (
          <Empty />
        ) : (
          <RatingTable
            header={t(byStaff ? "filter.staff" : "filter.location")}
            rows={rows.map((row) => ({
              ...row,
              key: row.id ?? "",
              label: labelOf(row.id),
              to: row.id === null ? undefined : feedbackPath(listOf(props.scope, byStaff ? { staff: row.id } : { location: row.id })),
            }))}
          />
        )
      }
    </Block>
  );
}

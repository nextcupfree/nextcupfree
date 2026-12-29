// `/reports` (Owner): the Statistics cards of packages/reports and the Saved reports, in the business
// time zone, with id categories named.
import { reportDefinitions } from "@nextcupfree/reports";
import { Spinner, Stack, useT } from "@nextcupfree/ui";
import { useCallback } from "react";
import { Link } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession } from "../../app/session.tsx";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { reportsBuilder } from "../../shared/plan.ts";
import type { Location, ProgramEntity } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { reportsMessages } from "./messages.ts";
import { loadNames, nameKindsOf } from "./names.ts";
import { ReportCard } from "./ReportCard.tsx";
import { SavedReports } from "./SavedReports.tsx";
import { reportTimeZone } from "./time-zone.ts";
import "./reports.css";

const noFeatures: readonly string[] = [];

export function ReportsPage() {
  const t = useT(reportsMessages);
  const sdk = useSdk();
  const { state: session } = useSession();
  const features = session.status === "signed-in" ? session.business.plan.features : noFeatures;
  const builder = features.includes(reportsBuilder);
  const load = useCallback(async () => {
    const [locations, programs] = await Promise.all([listAll<Location>(sdk, "location"), listAll<ProgramEntity>(sdk, "program")]);
    // A report of a mechanic only while an active Program uses it (points reports without points, and so on).
    const mechanics = new Set(programs.items.filter((p) => p.active).map((p) => p.mechanic));
    const definitions = reportDefinitions.filter((d) => !d.mechanic || mechanics.has(d.mechanic));
    // Names only for the cards that run: a locked card sends nothing.
    const open = definitions.filter((d) => !d.requiresFeature || features.includes(d.requiresFeature));
    const names = await loadNames(sdk, nameKindsOf(open.map((d) => d.view.x)), { location: locations.items });
    return { timeZone: reportTimeZone(locations.items), names, locations: locations.items, definitions };
  }, [sdk, features]);
  const { state, reload } = useLoad(load, "reports");

  return (
    <Stack gap={3}>
      <h1>{t("reports.title")}</h1>
      <Stack direction="row" gap={3} wrap>
        <Link to="/reports/builder">{builder ? t("reports.builderLink") : `${t("reports.builderLink")} 🔒`}</Link>
        <Link to="/reports/came-back">{t("reports.cameBackLink")}</Link>
        <Link to="/reports/accruals">{t("reports.accrualsLink")}</Link>
        <Link to="/feedback/stats">{t("reports.feedbackLink")}</Link>
      </Stack>
      {state.status === "loading" ? <Spinner /> : null}
      {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
      {state.status === "ready" ? (
        <>
          <div className="ncf-reports">
            {state.data.definitions.map((definition) => (
              <ReportCard key={definition.id} definition={definition} timeZone={state.data.timeZone} features={features} names={state.data.names} />
            ))}
          </div>
          <SavedReports timeZone={state.data.timeZone} features={features} names={state.data.names} locations={state.data.locations} />
        </>
      ) : null}
    </Stack>
  );
}

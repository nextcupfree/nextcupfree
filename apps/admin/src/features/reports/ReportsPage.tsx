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
import type { Location } from "../../shared/types.ts";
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
    const locations = (await listAll<Location>(sdk, "location")).items;
    // Names only for the cards that run: a locked card sends nothing.
    const open = reportDefinitions.filter((d) => !d.requiresFeature || features.includes(d.requiresFeature));
    const names = await loadNames(sdk, nameKindsOf(open.map((d) => d.view.x)), { location: locations });
    return { timeZone: reportTimeZone(locations), names, locations };
  }, [sdk, features]);
  const { state, reload } = useLoad(load, "reports");

  return (
    <Stack gap={3}>
      <h1>{t("reports.title")}</h1>
      <p>
        <Link to="/reports/builder">{builder ? t("reports.builderLink") : `${t("reports.builderLink")} 🔒`}</Link>
      </p>
      {state.status === "loading" ? <Spinner /> : null}
      {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
      {state.status === "ready" ? (
        <>
          <div className="ncf-reports">
            {reportDefinitions.map((definition) => (
              <ReportCard key={definition.id} definition={definition} timeZone={state.data.timeZone} features={features} names={state.data.names} />
            ))}
          </div>
          <SavedReports timeZone={state.data.timeZone} features={features} names={state.data.names} locations={state.data.locations} />
        </>
      ) : null}
    </Stack>
  );
}

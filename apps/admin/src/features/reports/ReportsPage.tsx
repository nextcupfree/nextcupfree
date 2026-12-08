// `/reports` (Owner): the basic Statistics cards of packages/reports, in the business time zone.
import { reportDefinitions } from "@nextcupfree/reports";
import { Spinner, Stack, useT } from "@nextcupfree/ui";
import { useCallback } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession } from "../../app/session.tsx";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import type { Location } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { reportsMessages } from "./messages.ts";
import { ReportCard } from "./ReportCard.tsx";
import { reportTimeZone } from "./time-zone.ts";
import "./reports.css";

const noFeatures: readonly string[] = [];

export function ReportsPage() {
  const t = useT(reportsMessages);
  const sdk = useSdk();
  const { state: session } = useSession();
  const features = session.status === "signed-in" ? session.business.plan.features : noFeatures;
  const load = useCallback(async () => reportTimeZone((await listAll<Location>(sdk, "location")).items), [sdk]);
  const { state, reload } = useLoad(load, "report time zone");

  return (
    <Stack gap={3}>
      <h1>{t("reports.title")}</h1>
      {state.status === "loading" ? <Spinner /> : null}
      {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
      {state.status === "ready" ? (
        <div className="ncf-reports">
          {reportDefinitions.map((definition) => (
            <ReportCard key={definition.id} definition={definition} timeZone={state.data} features={features} />
          ))}
        </div>
      ) : null}
    </Stack>
  );
}

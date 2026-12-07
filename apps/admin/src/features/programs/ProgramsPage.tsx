import { Card, Spinner, Stack, useT } from "@nextcupfree/ui";
import { useCallback } from "react";
import { Link } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { programLabel } from "../../shared/programs.ts";
import { quotaLeft, quotaLimit } from "../../shared/quota.ts";
import type { ProgramEntity } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { programsMessages } from "./messages.ts";
import "./programs.css";

/** `/programs` (Owner): Programs with their state; "New program" within the plan quota of active Programs. */
export function ProgramsPage() {
  const t = useT(programsMessages);
  const sdk = useSdk();
  const { business } = useSignedIn();
  const load = useCallback(async () => (await listAll<ProgramEntity>(sdk, "program")).items, [sdk]);
  const { state, reload } = useLoad(load, "programs");

  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  const programs = state.data;
  const active = programs.filter((p) => p.active).length;
  const locked = quotaLeft(business, "programs.max", active) === 0 ? quotaLimit(business, "programs.max") : undefined;

  return (
    <Stack gap={3}>
      <Stack direction="row" justify="between" align="center" wrap gap={2}>
        <h1>{t("programs.title")}</h1>
        <Link className="ncf-button ncf-button--primary ncf-button-link" to="/programs/new">
          {t("programs.new")}
        </Link>
      </Stack>
      {locked !== undefined ? <p className="ncf-muted">{t("programs.locked", { limit: locked })}</p> : null}
      {programs.length === 0 ? <p className="ncf-muted">{t("programs.empty")}</p> : null}
      <ul className="ncf-list">
        {programs.map((program) => (
          <li key={program.id}>
            <Card padding="none">
              <Link className="ncf-row-link ncf-program-row" to={`/programs/${encodeURIComponent(program.id)}`}>
                <span>{programLabel(program)}</span>
                <span className="ncf-muted">
                  {program.active ? t("programs.active") : t("programs.inactive")} ·{" "}
                  {program.locationIds ? t("programs.locations", { count: program.locationIds.length }) : t("programs.everywhere")}
                </span>
              </Link>
            </Card>
          </li>
        ))}
      </ul>
    </Stack>
  );
}

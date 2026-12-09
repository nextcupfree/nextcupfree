import { Button, Card, Spinner, Stack, useT } from "@nextcupfree/ui";
import { useCallback } from "react";
import { Link } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { broadcastSegments, broadcastsFeature, hasFeature } from "../../shared/plan.ts";
import { PlanLock } from "../../shared/PlanLock.tsx";
import type { Segment } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { segmentsMessages } from "./messages.ts";
import { hasConditions } from "./presets.ts";
import { SegmentRule } from "./SegmentRule.tsx";
import "./segments.css";

/** `/segments` (Owner): saved rules that pick broadcast recipients; a lock marks conditions not on the plan. */
export function SegmentsPage() {
  const t = useT(segmentsMessages);
  const sdk = useSdk();
  const { business } = useSignedIn();
  const load = useCallback(async () => (await listAll<Segment>(sdk, "segment")).items, [sdk]);
  const { state, reload } = useLoad(load, "segments");

  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  const segments = state.data;
  const paid = hasFeature(business, broadcastSegments);
  const locked = !hasFeature(business, broadcastsFeature);

  return (
    <Stack gap={3}>
      <Link to="/broadcasts">{t("segments.broadcasts")}</Link>
      <Stack direction="row" justify="between" align="center" wrap gap={2}>
        <h1>{t("segments.title")}</h1>
        {locked ? (
          <Button disabled>{`${t("segments.new")} 🔒`}</Button>
        ) : (
          <Link className="ncf-button ncf-button--primary ncf-button-link" to="/segments/new">
            {t("segments.new")}
          </Link>
        )}
      </Stack>
      {locked ? <PlanLock>{t("segments.lockedPlan")}</PlanLock> : null}
      {segments.length === 0 ? <p className="ncf-muted">{t("segments.empty")}</p> : null}
      <ul className="ncf-list">
        {segments.map((segment) => (
          <li key={segment.id}>
            <Card padding="none">
              <Link className="ncf-row-link ncf-segment-row" to={`/segments/${encodeURIComponent(segment.id)}`}>
                <span>{segment.name}</span>
                <span className="ncf-muted">
                  <SegmentRule query={segment.query} />
                  {!paid && hasConditions(segment.query) ? ` · ${t("segments.locked")}` : null}
                </span>
              </Link>
            </Card>
          </li>
        ))}
      </ul>
    </Stack>
  );
}

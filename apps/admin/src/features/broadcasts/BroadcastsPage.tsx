import { Button, Card, Spinner, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useCallback } from "react";
import { Link } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { broadcastsFeature, hasFeature } from "../../shared/plan.ts";
import { PlanLock } from "../../shared/PlanLock.tsx";
import type { Broadcast } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { broadcastsMessages } from "./messages.ts";
import { StatusBadge } from "./StatusBadge.tsx";
import "./broadcasts.css";

/** `/broadcasts` (Owner): newest first, with status and delivery counts; no live updates, hence "Reload". */
export function BroadcastsPage() {
  const t = useT(broadcastsMessages);
  const { formatDate } = useFormatters();
  const sdk = useSdk();
  const { business } = useSignedIn();
  const load = useCallback(async () => (await listAll<Broadcast>(sdk, "broadcast")).items.reverse(), [sdk]);
  const { state, reload } = useLoad(load, "broadcasts");

  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  const broadcasts = state.data;
  const locked = !hasFeature(business, broadcastsFeature);

  return (
    <Stack gap={3}>
      <Stack direction="row" justify="between" align="center" wrap gap={2}>
        <h1>{t("broadcasts.title")}</h1>
        <Stack direction="row" gap={2} wrap align="center">
          <Link to="/segments">{t("broadcasts.segments")}</Link>
          <Button variant="secondary" onClick={reload}>
            {t("broadcasts.reload")}
          </Button>
          {locked ? (
            <Button disabled>{`${t("broadcasts.new")} 🔒`}</Button>
          ) : (
            <Link className="ncf-button ncf-button--primary ncf-button-link" to="/broadcasts/new">
              {t("broadcasts.new")}
            </Link>
          )}
        </Stack>
      </Stack>
      {locked ? <PlanLock>{t("broadcasts.locked")}</PlanLock> : null}
      {broadcasts.length === 0 ? <p className="ncf-muted">{t("broadcasts.empty")}</p> : null}
      <ul className="ncf-list">
        {broadcasts.map((b) => (
          <li key={b.id}>
            <Card padding="none">
              <Link className="ncf-row-link ncf-broadcast-row" to={`/broadcasts/${encodeURIComponent(b.id)}`}>
                <span>{b.title}</span>
                <span className="ncf-muted ncf-broadcast-row__meta">
                  <StatusBadge status={b.status} />
                  {b.recipients !== undefined ? <span>{t("broadcasts.delivered", { delivered: b.delivered ?? 0, recipients: b.recipients })}</span> : null}
                  <span>{b.scheduledAt ? t("broadcasts.scheduled", { date: formatDate(b.scheduledAt) }) : formatDate(b.createdAt)}</span>
                </span>
              </Link>
            </Card>
          </li>
        ))}
      </ul>
    </Stack>
  );
}

import { Button, Notice, Spinner, Stack, useLocale, useT } from "@nextcupfree/ui";
import { useCallback, useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { listAll } from "../../shared/entities.ts";
import { detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { formatRubles } from "../../shared/money.ts";
import type { PackType } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { packsMessages } from "./messages.ts";
import { PackTypeForm } from "./PackTypeForm.tsx";

/** Pack types: the ones on sale first. */
export function PackTypes() {
  const t = useT(packsMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const load = useCallback(async () => (await listAll<PackType>(sdk, "pack-type")).items.sort((a, b) => Number(b.active) - Number(a.active)), [sdk]);
  const { state, reload } = useLoad(load, "pack types");
  const [editing, setEditing] = useState<PackType | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const toggle = async (type: PackType) => {
    setBusy(true);
    setError(null);
    try {
      await sdk.entities.update("pack-type", type.id, { active: !type.active });
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] pack type switch failed", protocolCode(cause));
      setError(cause);
    } finally {
      setBusy(false);
    }
    reload();
  };

  return (
    <section aria-label={t("types.title")}>
      <Stack gap={3}>
        <h2>{t("types.title")}</h2>
        {error ? detailString(error, "reason") === "tooMany" ? <Notice tone="warning">{t("types.tooMany")}</Notice> : <ErrorNotice error={error} /> : null}
        {state.status === "loading" ? <Spinner /> : null}
        {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
        {state.status === "ready" && state.data.length === 0 ? <p>{t("types.empty")}</p> : null}
        {state.status === "ready" && state.data.length > 0 ? (
          <div style={{ overflowX: "auto" }}>
            <table className="ncf-table" aria-label={t("types.title")}>
              <thead>
                <tr>
                  <th scope="col">{t("col.name")}</th>
                  <th scope="col">{t("col.units")}</th>
                  <th scope="col">{t("col.price")}</th>
                  <th scope="col">{t("col.status")}</th>
                  <th scope="col">
                    <span className="ncf-visually-hidden">{t("col.actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {state.data.map((type) => (
                  <tr key={type.id}>
                    <td>{type.title}</td>
                    <td>{type.units}</td>
                    <td>{formatRubles(type.price.amount, locale)}</td>
                    <td>{type.active ? t("types.on") : t("types.off")}</td>
                    <td>
                      <Button variant="ghost" onClick={() => setEditing(type)}>
                        {t("types.edit")}
                      </Button>
                      <Button variant="ghost" disabled={busy} onClick={() => void toggle(type)}>
                        {type.active ? t("types.turnOff") : t("types.turnOn")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {editing ? (
          <PackTypeForm
            key={editing === "new" ? "new" : editing.id}
            type={editing === "new" ? undefined : editing}
            onSaved={() => {
              setEditing(null);
              reload();
            }}
            onCancel={() => setEditing(null)}
          />
        ) : state.status === "ready" ? (
          <div>
            <Button onClick={() => setEditing("new")}>{t("types.add")}</Button>
          </div>
        ) : null}
      </Stack>
    </section>
  );
}

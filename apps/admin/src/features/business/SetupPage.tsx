import { Notice, Spinner, Stack, useT } from "@nextcupfree/ui";
import { Link } from "react-router";
import { useCallback } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { hasAccrual } from "../../shared/first-accrual.ts";
import { errorCode } from "../../shared/errors.ts";
import { quotaLeft, quotaLimit } from "../../shared/quota.ts";
import type { Location, Register } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { AddForm } from "./AddForm.tsx";
import { BrandingSection } from "./BrandingSection.tsx";
import { BusinessNameForm } from "./BusinessNameForm.tsx";
import { GuestCardForm } from "./GuestCardForm.tsx";
import { LocationCard } from "./LocationCard.tsx";
import { businessMessages } from "./messages.ts";

type SetupData = { locations: Location[]; registers: Register[]; hasProgram: boolean; started: boolean };

function upsert<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((i) => i.id === item.id) ? items.map((i) => (i.id === item.id ? item : i)) : [...items, item];
}

/** `/setup` (Owner): Business name, Locations and their Registers, within the plan quotas. */
export function SetupPage() {
  const t = useT(businessMessages);
  const sdk = useSdk();
  const { business } = useSignedIn();
  const { confirm, dialog } = useConfirm();
  const load = useCallback(async (): Promise<SetupData> => {
    const [locations, registers, programs, started] = await Promise.all([
      listAll<Location>(sdk, "location"),
      listAll<Register>(sdk, "register"),
      sdk.entities.list("program", { limit: 1 }),
      // Only decides on the Quick start link: the page works without it.
      hasAccrual(sdk).catch((error: unknown) => {
        if (import.meta.env.DEV) console.warn("[admin] first accrual failed", errorCode(error));
        return true;
      }),
    ]);
    return { locations: locations.items, registers: registers.items, hasProgram: programs.items.length > 0, started };
  }, [sdk]);
  const { state, reload, setData } = useLoad(load, "setup");

  const locked = (key: "locations.max" | "registers.max", count: number) => (quotaLeft(business, key, count) === 0 ? quotaLimit(business, key) : undefined);

  return (
    <Stack gap={4}>
      <h1>{t("setup.title")}</h1>
      {state.status === "ready" && !state.data.started ? (
        <Notice tone="info">
          {t("setup.quickStart")} <Link to="/quick-start">{t("setup.quickStartLink")}</Link>
        </Notice>
      ) : null}
      <BusinessNameForm />
      <GuestCardForm />
      <BrandingSection />
      <h2>{t("locations.title")}</h2>
      {state.status === "loading" ? <Spinner /> : null}
      {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
      {state.status === "ready" ? (
        <>
          {state.data.locations.length > 0 && state.data.registers.length > 0 && !state.data.hasProgram ? (
            <Notice tone="info">
              {t("setup.nextProgram")} <Link to="/programs/new">{t("setup.createProgram")}</Link>
            </Notice>
          ) : null}
          {state.data.locations.length === 0 ? <p className="ncf-muted">{t("locations.empty")}</p> : null}
          {state.data.locations.map((location) => (
            <LocationCard
              key={location.id}
              location={location}
              registers={state.data.registers.filter((r) => r.locationId === location.id)}
              registersLockedAt={locked("registers.max", state.data.registers.length)}
              confirm={confirm}
              onLocationChanged={(next) => setData((d) => ({ ...d, locations: upsert(d.locations, next) }))}
              onLocationDeleted={(id) => setData((d) => ({ ...d, locations: d.locations.filter((l) => l.id !== id), registers: d.registers.filter((r) => r.locationId !== id) }))}
              onRegisterChanged={(next) => setData((d) => ({ ...d, registers: upsert(d.registers, next) }))}
              onRegisterDeleted={(id) => setData((d) => ({ ...d, registers: d.registers.filter((r) => r.id !== id) }))}
            />
          ))}
          <AddForm
            label={t("location.add")}
            fields={[
              { name: "name", label: t("location.name"), required: true, maxLength: 120 },
              { name: "address", label: t("location.address"), maxLength: 300 },
            ]}
            lockedAt={locked("locations.max", state.data.locations.length)}
            onSubmit={async (values, run) => {
              const input = { name: values["name"] ?? "", ...(values["address"] ? { address: values["address"] } : {}) };
              const created = await run(() => sdk.entities.create("location", input));
              if (created) setData((d) => ({ ...d, locations: upsert(d.locations, created as Location) }));
              return created !== undefined;
            }}
          />
        </>
      ) : null}
      {dialog}
    </Stack>
  );
}

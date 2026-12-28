import { Card, Spinner, Stack, useT } from "@nextcupfree/ui";
import { useCallback } from "react";
import { Link } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useIsOwner } from "../../app/session.tsx";
import { rememberRegister } from "../../shared/current-register.ts";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import type { Location, Register } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { registersMessages } from "./messages.ts";

type Group = { location: Location | undefined; registers: Register[] };

/** Registers grouped by Location, in the server's order (oldest first). */
export function groupByLocation(locations: Location[], registers: Register[]): Group[] {
  const groups: Group[] = locations.map((location) => ({ location, registers: registers.filter((r) => r.locationId === location.id) }));
  const known = new Set(locations.map((l) => l.id));
  const orphans = registers.filter((r) => !known.has(r.locationId));
  if (orphans.length > 0) groups.push({ location: undefined, registers: orphans });
  return groups.filter((g) => g.registers.length > 0);
}

/** `/registers` — pick the Register this device works at. */
export function RegistersPage() {
  const t = useT(registersMessages);
  const sdk = useSdk();
  const owner = useIsOwner();
  const load = useCallback(async () => {
    const [locations, registers] = await Promise.all([listAll<Location>(sdk, "location"), listAll<Register>(sdk, "register")]);
    return groupByLocation(locations.items, registers.items);
  }, [sdk]);
  const { state, reload } = useLoad(load, "registers");

  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  const groups = state.data;

  return (
    <Stack gap={4}>
      <h1>{t("registers.title")}</h1>
      {groups.length === 0 ? (
        owner ? (
          <p>
            {t("registers.emptyOwner")} <Link to="/quick-start">{t("registers.emptyOwnerLink")}</Link>
          </p>
        ) : (
          <p>{t("registers.emptyCashier")}</p>
        )
      ) : (
        <>
          <p className="ncf-muted">{t("registers.hint")}</p>
          {groups.map((group) => (
            <section key={group.location?.id ?? "none"}>
              <Stack gap={2}>
                <h2>{group.location?.name ?? t("registers.noLocation")}</h2>
                <ul className="ncf-list">
                  {group.registers.map((register) => (
                    <li key={register.id}>
                      <Card padding="none">
                        <Link className="ncf-row-link" to={`/registers/${encodeURIComponent(register.id)}`} onClick={() => rememberRegister(register.id)}>
                          {register.name}
                        </Link>
                      </Card>
                    </li>
                  ))}
                </ul>
              </Stack>
            </section>
          ))}
        </>
      )}
    </Stack>
  );
}

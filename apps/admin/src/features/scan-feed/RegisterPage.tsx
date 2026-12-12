import { activeWindow } from "@nextcupfree/mechanics";
import { Button, Notice, Spinner, Stack, useT } from "@nextcupfree/ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useIsOwner } from "../../app/session.tsx";
import { GuestCodeLookup } from "../guest-code/index.ts";
import { forgetRegister, rememberRegister } from "../../shared/current-register.ts";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { programsForRegister } from "../../shared/programs.ts";
import type { CustomerEntity, Location, ProgramEntity, Register } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { useNow } from "../../shared/useNow.ts";
import { CustomerPanel } from "./CustomerPanel.tsx";
import { redemptionKey } from "./feed-store.ts";
import { scanFeedMessages } from "./messages.ts";
import { ScanCard } from "./ScanCard.tsx";
import { useRegisterFeed } from "./useRegisterFeed.ts";
import "./scan-feed.css";

type RegisterInfo = { register: Register; location: Location | undefined; programs: ProgramEntity[] };

/** The time zone of happy hours at a register: its Location's, else Moscow (docs/protocol.md «Счастливые часы»). */
const defaultTimeZone = "Europe/Moscow";

/** The largest happy hours bonus active now among the register's Programs. */
function happyBonusNow(programs: readonly ProgramEntity[], now: number, timeZone: string): number | undefined {
  let best: number | undefined;
  for (const p of programs) {
    const w = activeWindow(p, now, timeZone);
    if (w && (best === undefined || w.bonusPercent > best)) best = w.bonusPercent;
  }
  return best;
}

/** `/registers/:registerId` — the Cashier's screen: live Scan feed and the selected Customer. */
export function RegisterPage() {
  const { registerId = "" } = useParams();
  const sdk = useSdk();
  const load = useCallback(async (): Promise<RegisterInfo> => {
    const register = (await sdk.entities.get("register", registerId)) as Register;
    const [location, programs] = await Promise.all([
      sdk.entities.get("location", register.locationId).then(
        (l) => l as Location,
        () => undefined,
      ),
      listAll<ProgramEntity>(sdk, "program"),
    ]);
    return { register, location, programs: programsForRegister(programs.items, register) };
  }, [sdk, registerId]);
  const { state, reload } = useLoad(load, "register", registerId);

  useEffect(() => {
    if (state.status === "ready") rememberRegister(registerId);
    if (state.status === "error" && ["FORBIDDEN", "NOT_FOUND"].includes(errorCode(state.error))) forgetRegister();
  }, [state, registerId]);

  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  return <RegisterScreen key={registerId} info={state.data} />;
}

function RegisterScreen({ info }: { info: RegisterInfo }) {
  const t = useT(scanFeedMessages);
  const sdk = useSdk();
  const navigate = useNavigate();
  const owner = useIsOwner();
  const { register, location, programs } = info;
  const feed = useRegisterFeed(register.id);
  const { state, dispatch } = feed;
  const now = useNow(30_000);
  const happyPercent = happyBonusNow(programs, now, location?.timezone ?? defaultTimeZone);
  const [search, setSearch] = useSearchParams();
  const selectedId = search.get("customer");
  const selected = selectedId ? state.customers[selectedId] : undefined;
  const [lookingUp, setLookingUp] = useState(false);

  // The feed has neither the guest's name nor, after a reload, the birthday gift; a Customer opened by link
  // may not be in it at all. Loaded on opening and again on every new Scan of the open Customer.
  const lastScanAt = state.scans.find((scan) => scan.customerId === selectedId)?.scannedAt;
  useEffect(() => {
    if (!selectedId) return undefined;
    let active = true;
    sdk.entities.get("customer", selectedId).then(
      (customer) => active && dispatch({ type: "customerDetails", customer: customer as CustomerEntity }),
      (error: unknown) => {
        if (import.meta.env.DEV) console.warn("[admin] customer failed", errorCode(error));
      },
    );
    return () => {
      active = false;
    };
  }, [sdk, selectedId, lastScanAt, dispatch]);

  const select = useCallback(
    (customerId: string | null) => {
      const next = new URLSearchParams(search);
      if (customerId) next.set("customer", customerId);
      else next.delete("customer");
      setSearch(next, { replace: true });
    },
    [search, setSearch],
  );

  const changeRegister = () => {
    forgetRegister();
    void navigate("/registers");
  };

  const redemptions = useMemo(() => {
    if (!selected) return {};
    return Object.fromEntries(programs.map((p) => [p.id, state.redemptions[redemptionKey(selected.id, p.id)]]));
  }, [selected, programs, state.redemptions]);

  return (
    <Stack gap={3}>
      <Stack direction="row" justify="between" align="center" wrap gap={2}>
        <div>
          <h1>{register.name}</h1>
          {location ? <p className="ncf-muted">{location.name}</p> : null}
          {happyPercent !== undefined ? <p className="ncf-happy-chip">{t("register.happyHours", { percent: happyPercent })}</p> : null}
          <span role="status" aria-label={t("connection.label")} className={`ncf-connection ncf-connection--${state.connection}`}>
            {t(`connection.${state.connection}`)}
          </span>
        </div>
        <Stack direction="row" gap={2} wrap>
          <Button variant="secondary" aria-expanded={lookingUp} onClick={() => setLookingUp((open) => !open)}>
            {t("register.guestCode")}
          </Button>
          <Button variant="ghost" onClick={changeRegister}>
            {t("register.change")}
          </Button>
        </Stack>
      </Stack>
      {lookingUp ? (
        <GuestCodeLookup
          registerId={register.id}
          onClose={() => setLookingUp(false)}
          onFound={(customer) => {
            dispatch({ type: "customer", customer });
            setLookingUp(false);
            select(customer.id);
          }}
        />
      ) : null}
      {state.connection === "lost" ? (
        <Notice tone="warning">
          <Stack direction="row" gap={2} align="center" justify="between" wrap>
            <span>{t("register.lost")}</span>
            <Button variant="secondary" onClick={feed.reload}>
              {t("register.reconnect")}
            </Button>
          </Stack>
        </Notice>
      ) : null}
      {feed.loadError ? <ErrorNotice error={feed.loadError} onRetry={feed.reload} /> : null}
      {programs.length === 0 ? (
        <Notice tone="warning">
          {t("feed.noProgram")} {owner ? <Link to="/programs/new">{t("feed.createProgram")}</Link> : null}
        </Notice>
      ) : null}
      <div className={selected ? "ncf-register ncf-register--with-panel" : "ncf-register"}>
        <section className="ncf-register__feed" aria-label={t("feed.title")}>
          {state.scans.length === 0 ? (
            <p className="ncf-muted">{t("feed.empty")}</p>
          ) : (
            <ul className="ncf-list">
              {state.scans.map((scan) => (
                <li key={scan.id}>
                  <ScanCard
                    scan={scan}
                    customer={state.customers[scan.customerId] ?? scan.customer}
                    programs={programs}
                    now={now}
                    selected={scan.customerId === selectedId}
                    onSelect={() => select(scan.customerId)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
        {selectedId ? (
          selected ? (
            <CustomerPanel
              customer={selected}
              register={register}
              programs={programs}
              redemptions={redemptions}
              dispatch={dispatch}
              onClose={() => select(null)}
            />
          ) : (
            <Spinner label={t("panel.loading")} />
          )
        ) : null}
      </div>
    </Stack>
  );
}

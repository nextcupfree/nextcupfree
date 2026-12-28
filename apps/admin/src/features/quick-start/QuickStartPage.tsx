import { Notice, Spinner, Stack, useT } from "@nextcupfree/ui";
import { useCallback } from "react";
import { Link } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { hasAccrual } from "../../shared/first-accrual.ts";
import type { Location, ProgramEntity, Register } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { quickStartMessages } from "./messages.ts";
import { quickStartStep, type QuickStartData } from "./progress.ts";
import { ScanStep } from "./ScanStep.tsx";
import { SetupStep } from "./SetupStep.tsx";
import "./quick-start.css";

/** `/quick-start` (Owner): from a Program template to the test Scan and the first Accrual. */
export function QuickStartPage() {
  const t = useT(quickStartMessages);
  const sdk = useSdk();
  const load = useCallback(async (): Promise<QuickStartData> => {
    const [locations, registers, programs, accrued] = await Promise.all([
      listAll<Location>(sdk, "location"),
      listAll<Register>(sdk, "register"),
      listAll<ProgramEntity>(sdk, "program"),
      hasAccrual(sdk),
    ]);
    return { locations: locations.items, registers: registers.items, programs: programs.items, accrued };
  }, [sdk]);
  const { state, reload, setData } = useLoad(load, "quick start");

  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  const current = quickStartStep(state.data);
  return (
    <Stack gap={4}>
      <Stack direction="row" justify="between" align="center" wrap gap={2}>
        <h1>{t("title")}</h1>
        {current.step === "done" ? null : <Link to="/setup">{t("byHand")}</Link>}
      </Stack>
      {current.step === "setup" ? (
        <>
          <p>{t("intro")}</p>
          <SetupStep setup={current} activePrograms={state.data.programs.filter((p) => p.active).length} onCreated={setData} />
        </>
      ) : null}
      {current.step === "scan" ? (
        <ScanStep key={current.register.id} register={current.register} program={current.program} onAccrued={() => setData((data) => ({ ...data, accrued: true }))} />
      ) : null}
      {current.step === "done" ? <Done registerId={current.register.id} programId={current.program.id} /> : null}
    </Stack>
  );
}

function Done({ registerId, programId }: { registerId: string; programId: string }) {
  const t = useT(quickStartMessages);
  const register = `/registers/${encodeURIComponent(registerId)}`;
  const button = (kind: "primary" | "secondary") => `ncf-button ncf-button--${kind} ncf-button--m ncf-button-link`;
  return (
    <>
      <Notice tone="success">
        <strong role="status">{t("done")}</strong>
        <p>{t("doneText")}</p>
      </Notice>
      <Stack direction="row" gap={2} wrap>
        <Link className={button("primary")} to={`${register}/print`}>
          {t("print")}
        </Link>
        <Link className={button("secondary")} to="/staff">
          {t("invite")}
        </Link>
        <Link className={button("secondary")} to={register}>
          {t("openRegister")}
        </Link>
      </Stack>
      <Stack direction="row" gap={3} wrap>
        <Link to={`/programs/${encodeURIComponent(programId)}`}>{t("editProgram")}</Link>
        <Link to="/setup">{t("toSetup")}</Link>
      </Stack>
    </>
  );
}

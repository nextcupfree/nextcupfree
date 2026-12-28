import { resolveMechanic } from "@nextcupfree/mechanics";
import { Button, GuestMarker, Notice, QrCode, Stack, useT } from "@nextcupfree/ui";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { guestScanUrl } from "../../shared/guest-url.ts";
import { mainCounter } from "../../shared/programs.ts";
import type { Customer, ProgramEntity, Register } from "../../shared/types.ts";
import { AccrualButtons, ReceiptAccrualForm } from "../accrual/index.ts";
import { useRegisterFeed } from "../scan-feed/index.ts";
import { quickStartMessages } from "./messages.ts";
import { StepLabel } from "./StepLabel.tsx";

export type ScanStepProps = { register: Register; program: ProgramEntity; onAccrued: () => void };

/** Steps 3 and 4: the Register code to scan, then the first Accrual to the guest of the newest Scan. */
export function ScanStep({ register, program, onAccrued }: ScanStepProps) {
  const t = useT(quickStartMessages);
  const feed = useRegisterFeed(register.id);
  const { scans, customers, connection } = feed.state;
  const scan = scans[0];
  const url = guestScanUrl(register.code);
  return (
    <Stack gap={3}>
      <StepLabel step={scan ? 4 : 3} />
      {feed.loadError ? <ErrorNotice error={feed.loadError} onRetry={feed.reload} /> : null}
      {connection === "lost" && !feed.loadError ? (
        <Notice tone="warning">
          <Stack direction="row" gap={2} align="center" justify="between" wrap>
            <span>{t("lost")}</span>
            <Button variant="secondary" onClick={feed.reload}>
              {t("reconnect")}
            </Button>
          </Stack>
        </Notice>
      ) : null}
      {scan ? (
        <FirstAccrual customer={customers[scan.customerId] ?? scan.customer} program={program} registerId={register.id} onAccrued={onAccrued} />
      ) : (
        <>
          <h2>{t("scanTitle")}</h2>
          <p>{t("scanHint")}</p>
          <div className="ncf-quick-start__code">
            <QrCode value={url} label={t("qrLabel", { name: register.name })} />
            <a href={url} target="_blank" rel="noreferrer">
              {t("openHere")}
            </a>
            <p role="status">{t("waiting")}</p>
          </div>
          <p className="ncf-muted">{t("scanNote")}</p>
        </>
      )}
    </Stack>
  );
}

type FirstAccrualProps = { customer: Customer; program: ProgramEntity; registerId: string; onAccrued: () => void };

/** The same marker, balance and Accrual controls as the Cashier's Customer panel. */
function FirstAccrual({ customer, program, registerId, onAccrued }: FirstAccrualProps) {
  const t = useT(quickStartMessages);
  const { AdminView } = resolveMechanic(program.mechanic);
  const counter = mainCounter(program);
  const byReceipt = counter !== undefined && program.counters[counter]?.earn !== undefined;
  return (
    <>
      <h2 role="status">{t("found")}</h2>
      <GuestMarker marker={customer.marker} size="xl" />
      <AdminView program={program} balances={customer.balances[program.id] ?? {}} />
      <p>{t("accrue")}</p>
      {byReceipt ? (
        <ReceiptAccrualForm customer={customer} program={program} counter={counter} registerId={registerId} initialReceipt={undefined} onAccrued={onAccrued} />
      ) : (
        <AccrualButtons customer={customer} program={program} registerId={registerId} onAccrued={onAccrued} />
      )}
    </>
  );
}

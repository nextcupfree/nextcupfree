import { resolveMechanic } from "@nextcupfree/mechanics";
import { Button, Card, GuestMarker, Stack, useT } from "@nextcupfree/ui";
import type { Dispatch } from "react";
import type { Customer, ProgramEntity, Redemption, Register } from "../../shared/types.ts";
import type { FeedAction } from "./feed-store.ts";
import { scanFeedMessages } from "./messages.ts";

export type CustomerPanelProps = {
  customer: Customer;
  register: Register;
  programs: ProgramEntity[];
  /** Latest Redemption per Program of this Customer. */
  redemptions: Record<string, Redemption | undefined>;
  dispatch: Dispatch<FeedAction>;
  onClose: () => void;
};

/** The selected Customer: marker, push state and balance per Program, with the Cashier's actions. */
export function CustomerPanel({ customer, programs, onClose }: CustomerPanelProps) {
  const t = useT(scanFeedMessages);
  return (
    <Card className="ncf-customer-panel" aria-label={t("panel.title", { marker: customer.marker })} role="region">
      <Stack gap={3}>
        <Stack direction="row" justify="between" align="center">
          <GuestMarker marker={customer.marker} size="xl" />
          <Button variant="ghost" onClick={onClose}>
            {t("panel.close")}
          </Button>
        </Stack>
        <span className={customer.pushReady ? "ncf-customer-panel__push" : "ncf-muted"}>{customer.pushReady ? t("panel.pushReady") : t("panel.noPush")}</span>
        {programs.map((program) => {
          const { AdminView } = resolveMechanic(program.mechanic);
          return (
            <Stack key={program.id} gap={2}>
              <AdminView program={program} balances={customer.balances[program.id] ?? {}} />
            </Stack>
          );
        })}
      </Stack>
    </Card>
  );
}

import { formatUnits } from "@nextcupfree/mechanics";
import { Button, Notice, Stack, useLocale, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { mainCounter } from "../../shared/programs.ts";
import type { Customer, Operation, ProgramEntity } from "../../shared/types.ts";
import { describeAccrualLimit } from "./accrual-errors.ts";
import { AccrualBonuses } from "./AccrualBonuses.tsx";
import { accrualMessages } from "./messages.ts";

/** More buttons than this do not fit a phone row; bigger accruals are rare. */
const maxButtons = 5;

export type AccrualButtonsProps = {
  customer: Customer;
  program: ProgramEntity;
  registerId: string;
  /** New counter value from the server. */
  onAccrued: (counter: string, balance: number) => void;
};

/** "+1 … +N" (N = the Program's `maxPerOperation`, capped at 5) for the selected Customer. */
export function AccrualButtons({ customer, program, registerId, onAccrued }: AccrualButtonsProps) {
  const t = useT(accrualMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const keys = useIdempotencyKeys();
  const counter = mainCounter(program);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ amount: number; bonuses: Operation[] | undefined } | null>(null);
  const [failed, setFailed] = useState<{ error: unknown; amount: number } | null>(null);
  if (!counter) return null;

  const perOperation = program.counters[counter]?.maxPerOperation ?? 3;
  const amounts = Array.from({ length: Math.max(1, Math.min(perOperation, maxButtons)) }, (_, i) => i + 1);

  const accrue = async (amount: number) => {
    const input = { customerId: customer.id, programId: program.id, counter, amount, registerId };
    setBusy(true);
    setDone(null);
    setFailed(null);
    try {
      const result = await sdk.commands.accrualCreate(input, { idempotencyKey: keys.keyFor(input) });
      keys.settle();
      onAccrued(counter, result.balance);
      setDone({ amount, bonuses: result.bonuses });
    } catch (error) {
      keys.settle(error);
      if (import.meta.env.DEV) console.warn("[admin] accrual failed", errorCode(error));
      setFailed({ error, amount });
    } finally {
      setBusy(false);
    }
  };

  const limit = failed ? describeAccrualLimit(failed.error) : undefined;
  return (
    <Stack gap={2}>
      <Stack direction="row" gap={2} wrap>
        {amounts.map((amount) => (
          <Button key={amount} size="l" disabled={busy} aria-label={t("accrual.add", { amount })} onClick={() => void accrue(amount)}>
            +{amount}
          </Button>
        ))}
      </Stack>
      {done !== null ? <Notice tone="success">{t("accrual.done", { units: formatUnits(locale, program, done.amount) })}</Notice> : null}
      {done !== null ? <AccrualBonuses bonuses={done.bonuses} customerId={customer.id} /> : null}
      {failed && limit ? <Notice tone="warning">{t(limit.key, limit.params)}</Notice> : null}
      {failed && !limit ? <ErrorNotice error={failed.error} onRetry={() => void accrue(failed.amount)} /> : null}
    </Stack>
  );
}

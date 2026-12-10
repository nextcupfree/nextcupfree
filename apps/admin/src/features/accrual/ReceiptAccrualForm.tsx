import { formatUnits } from "@nextcupfree/mechanics";
import { Button, Notice, Stack, TextField, useLocale, useT } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { parseRubles, rublesInput } from "../../shared/money.ts";
import type { Customer, Operation, ProgramEntity } from "../../shared/types.ts";
import { describeAccrualLimit } from "./accrual-errors.ts";
import { AccrualBonuses } from "./AccrualBonuses.tsx";
import { accrualMessages } from "./messages.ts";

export type ReceiptAccrualFormProps = {
  customer: Customer;
  program: ProgramEntity;
  /** A counter with `earn`. */
  counter: string;
  registerId: string;
  /** Bill to start with, in kopecks (the paid part after a points discount). */
  initialReceipt?: number | undefined;
  /** New counter value from the server. */
  onAccrued: (counter: string, balance: number) => void;
};

/** Points from the counter's `earn` rule: floor(receipt × basisPoints / 1 000 000), as the server computes them. */
export function pointsForReceipt(receiptAmount: number, basisPoints: number): number {
  return Math.floor((receiptAmount * basisPoints) / 1_000_000);
}

const tooSmall = (error: unknown) => protocolCode(error) === "VALIDATION_FAILED" && detailString(error, "reason") === "tooSmall";

/** The bill in rubles → `accrual.create` with `receiptAmount`; the server computes the points. */
export function ReceiptAccrualForm({ customer, program, counter, registerId, initialReceipt, onAccrued }: ReceiptAccrualFormProps) {
  const t = useT(accrualMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const keys = useIdempotencyKeys();
  const [text, setText] = useState(() => (initialReceipt ? rublesInput(initialReceipt, locale) : ""));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ amount: number; bonuses: Operation[] | undefined } | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const basisPoints = program.counters[counter]?.earn?.basisPoints ?? 0;
  const receiptAmount = parseRubles(text);
  const points = receiptAmount === undefined ? undefined : pointsForReceipt(receiptAmount, basisPoints);

  const edit = (next: string) => {
    setText(next);
    setDone(null);
    setFailed(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (receiptAmount === undefined || !points) return;
    const input = { customerId: customer.id, programId: program.id, counter, receiptAmount, registerId };
    setBusy(true);
    setDone(null);
    setFailed(null);
    try {
      const result = await sdk.commands.accrualCreate(input, { idempotencyKey: keys.keyFor(input) });
      keys.settle();
      onAccrued(counter, result.balance);
      setDone({ amount: result.operation.amount ?? points, bonuses: result.bonuses });
      setText("");
    } catch (error) {
      keys.settle(error);
      if (import.meta.env.DEV) console.warn("[admin] accrual failed", errorCode(error));
      setFailed(error);
    } finally {
      setBusy(false);
    }
  };

  const limit = failed ? describeAccrualLimit(failed) : undefined;
  const small = points === 0 || (failed !== null && tooSmall(failed));
  return (
    <form onSubmit={(event) => void submit(event)} noValidate aria-label={t("receipt.submit")}>
      <Stack gap={2}>
        <TextField
          label={t("receipt.bill")}
          hint={t("receipt.billHint")}
          value={text}
          onChange={edit}
          inputMode="decimal"
          autoComplete="off"
          error={text.trim() !== "" && receiptAmount === undefined ? t("receipt.billInvalid") : undefined}
        />
        {points ? <strong>{t("receipt.preview", { units: formatUnits(locale, program, points) })}</strong> : null}
        <Button type="submit" size="l" disabled={busy || !points} loading={busy}>
          {t("receipt.submit")}
        </Button>
        {done !== null ? <Notice tone="success">{t("accrual.done", { units: formatUnits(locale, program, done.amount) })}</Notice> : null}
        {done !== null ? <AccrualBonuses bonuses={done.bonuses} customerId={customer.id} /> : null}
        {small ? <Notice tone="warning">{t("receipt.tooSmall")}</Notice> : null}
        {limit ? <Notice tone="warning">{t(limit.key, limit.params)}</Notice> : null}
        {failed !== null && !limit && !tooSmall(failed) ? <ErrorNotice error={failed} /> : null}
      </Stack>
    </form>
  );
}

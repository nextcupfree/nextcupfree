import { Button, Field, Notice, NumberField, Stack, TextField, useT } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { mainCounter, programLabel } from "../../shared/programs.ts";
import type { Customer, ProgramEntity } from "../../shared/types.ts";
import { adjustmentMessages } from "./messages.ts";

const reasonMax = 200;

export type AdjustmentFormProps = {
  customer: Customer;
  programs: ProgramEntity[];
  /** New counter value from the server. */
  onAdjusted: (programId: string, counter: string, balance: number) => void;
};

/** Owner-only correction of a Customer's counter with a reason (`operation.adjust`), collapsed by default. */
export function AdjustmentForm({ customer, programs, onAdjusted }: AdjustmentFormProps) {
  const t = useT(adjustmentMessages);
  const sdk = useSdk();
  const keys = useIdempotencyKeys();
  const [open, setOpen] = useState(false);
  const [programId, setProgramId] = useState(programs[0]?.id ?? "");
  const [amount, setAmount] = useState<number | undefined>(undefined);
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);

  const program = programs.find((p) => p.id === programId) ?? programs[0];
  const counter = program ? mainCounter(program) : undefined;
  if (!program || !counter) return null;

  const amountError = touched && !amount ? t("adjust.amountZero") : undefined;
  const reasonError = touched && reason.trim() === "" ? t("adjust.reasonRequired") : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    setDone(false);
    if (!amount || reason.trim() === "") return;
    const input = { customerId: customer.id, programId: program.id, counter, amount, reason: reason.trim() };
    setBusy(true);
    setError(null);
    try {
      const result = await sdk.commands.operationAdjust(input, { idempotencyKey: keys.keyFor(input) });
      keys.settle();
      onAdjusted(program.id, counter, result.balance);
      setAmount(undefined);
      setReason("");
      setTouched(false);
      setDone(true);
      setOpen(false);
    } catch (cause) {
      keys.settle(cause);
      if (import.meta.env.DEV) console.warn("[admin] adjust failed", protocolCode(cause));
      setError(cause);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <Stack gap={2}>
        {done ? <Notice tone="success">{t("adjust.done")}</Notice> : null}
        <Button variant="ghost" onClick={() => setOpen(true)}>
          {t("adjust.open")}
        </Button>
      </Stack>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate aria-label={t("adjust.title")}>
      <Stack gap={2}>
        <h3>{t("adjust.title")}</h3>
        {programs.length > 1 ? (
          <Field label={t("adjust.program")}>
            {(control) => (
              <select {...control} className="ncf-input" value={program.id} onChange={(event) => setProgramId(event.target.value)}>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {programLabel(p)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : null}
        <NumberField label={t("adjust.amount")} value={amount} onChange={setAmount} allowNegative hint={t("adjust.amountHint")} error={amountError} required />
        <TextField label={t("adjust.reason")} value={reason} onChange={setReason} maxLength={reasonMax} hint={t("adjust.reasonHint")} error={reasonError} required />
        {error ? protocolCode(error) === "INSUFFICIENT_BALANCE" ? <Notice tone="warning">{t("adjust.negative")}</Notice> : <ErrorNotice error={error} /> : null}
        <Stack direction="row" gap={2} wrap>
          <Button type="submit" loading={busy}>
            {t("adjust.submit")}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
            {t("adjust.cancel")}
          </Button>
        </Stack>
      </Stack>
    </form>
  );
}

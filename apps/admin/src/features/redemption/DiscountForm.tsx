import { Button, NumberField, Stack, TextField, useT } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { parseRubles } from "../../shared/money.ts";
import { redemptionMessages } from "./messages.ts";

export type DiscountFormProps = {
  /** Points on the counter; 1 point = 1 ₽. */
  balance: number;
  /** The counter's `spend.maxPercent`. */
  maxPercent: number;
  /** The guest cannot confirm without push. */
  pushReady: boolean;
  busy: boolean;
  onRequest: (amount: number, receiptAmount: number) => void;
};

/** The largest discount of a bill: floor(receipt × maxPercent / 10 000) rubles, as the server checks it, and not above the balance. */
export function maxDiscount(receiptAmount: number, maxPercent: number, balance: number): number {
  return Math.max(0, Math.min(Math.floor((receiptAmount * maxPercent) / 10_000), Math.trunc(balance)));
}

/** The bill and the discount in points; the request then goes through the guest's confirmation like a reward. */
export function DiscountForm({ balance, maxPercent, pushReady, busy, onRequest }: DiscountFormProps) {
  const t = useT(redemptionMessages);
  const [text, setText] = useState("");
  // The discount follows the largest one until the Cashier types another.
  const [typed, setTyped] = useState<{ amount: number | undefined } | null>(null);
  const receiptAmount = parseRubles(text);
  const max = receiptAmount === undefined ? undefined : maxDiscount(receiptAmount, maxPercent, balance);
  const amount = typed ? typed.amount : max;
  const valid = max !== undefined && amount !== undefined && Number.isInteger(amount) && amount >= 1 && amount <= max;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid && receiptAmount !== undefined && amount !== undefined) onRequest(amount, receiptAmount);
  };

  return (
    <form onSubmit={submit} noValidate aria-label={t("discount.submit")}>
      <Stack gap={2}>
        <TextField
          label={t("discount.bill")}
          value={text}
          onChange={(next) => {
            setText(next);
            setTyped(null);
          }}
          inputMode="decimal"
          autoComplete="off"
          error={text.trim() !== "" && receiptAmount === undefined ? t("discount.billInvalid") : undefined}
        />
        {max !== undefined ? <strong>{max > 0 ? t("discount.max", { max }) : t("discount.none")}</strong> : null}
        {max ? (
          <NumberField
            label={t("discount.amount")}
            value={amount}
            onChange={(next) => setTyped({ amount: next })}
            error={valid ? undefined : t("discount.amountRange", { max })}
          />
        ) : null}
        <Button type="submit" variant="primary" fullWidth disabled={busy || !pushReady || !valid} loading={busy}>
          {t("discount.submit")}
        </Button>
        {pushReady ? null : <p className="ncf-muted">{t("reward.needPush")}</p>}
      </Stack>
    </form>
  );
}

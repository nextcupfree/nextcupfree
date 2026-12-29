import { Button, Card, Notice, Stack, TextField, useLocale, useT } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { formatRubles, parseRubles, rublesInput } from "../../shared/money.ts";
import type { PrepaidPack } from "../../shared/types.ts";
import { packsMessages } from "./messages.ts";
import { loadPack } from "./load-pack.ts";
import { packRefusal } from "./refusals.ts";

/** Like `parseRubles`, and a refund may also be 0. */
const parseRefund = (text: string) => (/^0+([.,]0{1,2})?$/.test(text.trim()) ? 0 : parseRubles(text));

export type RefundFormProps = {
  pack: PrepaidPack;
  onDone: (pack: PrepaidPack) => void;
  /** Servings were given out or given back while the form was open. */
  onChanged: (pack: PrepaidPack) => void;
  /** The pack was closed elsewhere: nothing to refund. */
  onClosed: () => void;
  onCancel: () => void;
};

/** Records the money the Owner gave back through the till (`pack.refund`); it closes the whole pack. */
export function RefundForm({ pack, onDone, onChanged, onClosed, onCancel }: RefundFormProps) {
  const t = useT(packsMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const keys = useIdempotencyKeys();
  const { confirm, dialog } = useConfirm();
  const suggested = pack.suggestedRefund ?? 0;
  const [text, setText] = useState(rublesInput(suggested, locale));
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const price = formatRubles(pack.price.amount, locale);
  const parsed = parseRefund(text);
  const amount = parsed !== undefined && parsed <= pack.price.amount ? parsed : undefined;
  const title = t("refund.title", { title: pack.title });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (amount === undefined) return;
    const ok = await confirm({ title: t("refund.confirmTitle", { amount: formatRubles(amount, locale) }), message: t("refund.confirmBody"), confirmLabel: t("refund.confirm"), danger: true });
    if (!ok) return;
    const input = { packId: pack.id, amount };
    setBusy(true);
    setChanged(false);
    setError(null);
    try {
      // The amount was agreed for the servings on the screen; the server checks only that it is not above the price.
      const current = await loadPack(sdk, pack.id);
      if (current.status !== "active") return onClosed();
      if (current.left !== pack.left) {
        if (import.meta.env.DEV) console.warn("[admin] pack refund stopped: units left changed", { shown: pack.left, left: current.left });
        setText(rublesInput(current.suggestedRefund ?? 0, locale));
        setChanged(true);
        setBusy(false);
        return onChanged(current);
      }
      const result = await sdk.commands.packRefund(input, { idempotencyKey: keys.keyFor(input) });
      keys.settle();
      onDone(result.pack);
    } catch (cause) {
      keys.settle(cause);
      if (import.meta.env.DEV) console.warn("[admin] pack refund failed", protocolCode(cause));
      // The only refusal of a refund is `closed`.
      if (packRefusal(cause)) return onClosed();
      setError(cause);
      setBusy(false);
    }
  };

  return (
    <Card>
      <form onSubmit={(event) => void submit(event)} noValidate aria-label={title}>
        <Stack gap={3}>
          <h3>{title}</h3>
          <p>{t("refund.till")}</p>
          <TextField
            label={t("refund.amount")}
            hint={t("refund.hint", { suggested: formatRubles(suggested, locale), price })}
            value={text}
            onChange={setText}
            inputMode="decimal"
            error={touched && amount === undefined ? t("refund.error", { price }) : undefined}
            required
          />
          {changed ? <Notice tone="warning">{t("refund.changed", { left: pack.left, units: pack.units })}</Notice> : null}
          {error ? <ErrorNotice error={error} /> : null}
          <Stack direction="row" gap={2} wrap>
            <Button type="submit" loading={busy}>
              {t("refund.submit")}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={onCancel}>
              {t("action.cancel")}
            </Button>
          </Stack>
        </Stack>
      </form>
      {dialog}
    </Card>
  );
}

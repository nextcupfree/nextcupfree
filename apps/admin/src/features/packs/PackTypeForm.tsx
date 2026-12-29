import { Button, Card, Notice, NumberField, Stack, TextField, useLocale, useT } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { parseRubles, rublesInput } from "../../shared/money.ts";
import type { PackType, PackTypeInput } from "../../shared/types.ts";
import { packsMessages } from "./messages.ts";

const titleMax = 60;

export type PackTypeFormProps = {
  /** The Pack type to change; `undefined` creates one. */
  type: PackType | undefined;
  onSaved: () => void;
  onCancel: () => void;
};

export function PackTypeForm({ type, onSaved, onCancel }: PackTypeFormProps) {
  const t = useT(packsMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const keys = useIdempotencyKeys();
  const [title, setTitle] = useState(type?.title ?? "");
  const [units, setUnits] = useState<number | undefined>(type?.units);
  const [price, setPrice] = useState(type ? rublesInput(type.price.amount, locale) : "");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const amount = parseRubles(price);
  const titleOk = title.trim() !== "" && [...title.trim()].length <= titleMax;
  const unitsOk = units !== undefined && units >= 2 && units <= 100;
  const name = type ? t("form.edit") : t("form.new");

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!titleOk || !unitsOk || amount === undefined) return;
    const input: PackTypeInput = { title: title.trim(), units, price: { amount, currency: "RUB" } };
    setBusy(true);
    setError(null);
    try {
      if (type) await sdk.entities.update("pack-type", type.id, input);
      else await sdk.entities.create("pack-type", input, { idempotencyKey: keys.keyFor(input) });
      keys.settle();
      onSaved();
    } catch (cause) {
      keys.settle(cause);
      if (import.meta.env.DEV) console.warn("[admin] saving a pack type failed", protocolCode(cause));
      setError(cause);
      setBusy(false);
    }
  };

  return (
    <Card>
      <form onSubmit={(event) => void save(event)} noValidate aria-label={name}>
        <Stack gap={3}>
          <h3>{name}</h3>
          <TextField label={t("form.name")} hint={t("form.nameHint")} value={title} onChange={setTitle} maxLength={titleMax} error={touched && !titleOk ? t("form.nameError") : undefined} required />
          <NumberField label={t("form.units")} value={units} onChange={setUnits} error={touched && !unitsOk ? t("form.unitsError") : undefined} required />
          <TextField label={t("form.price")} value={price} onChange={setPrice} inputMode="decimal" error={touched && amount === undefined ? t("form.priceError") : undefined} required />
          {type ? <p className="ncf-muted">{t("form.sold")}</p> : null}
          {error ? detailString(error, "reason") === "tooMany" ? <Notice tone="warning">{t("types.tooMany")}</Notice> : <ErrorNotice error={error} /> : null}
          <Stack direction="row" gap={2} wrap>
            <Button type="submit" loading={busy}>
              {t("action.save")}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={onCancel}>
              {t("action.cancel")}
            </Button>
          </Stack>
        </Stack>
      </form>
    </Card>
  );
}

import { Button, Field, Notice, Stack, useT } from "@nextcupfree/ui";
import { useState } from "react";
import type { PackType } from "../../shared/types.ts";
import { packsMessages } from "./messages.ts";

export type SellFormProps = {
  /** Active Pack types. */
  types: PackType[];
  busy: boolean;
  priceOf: (type: PackType) => string;
  onSell: (type: PackType) => void;
  onCancel: () => void;
};

/** The guest pays at the till first; the button only records it. */
export function SellForm({ types, busy, priceOf, onSell, onCancel }: SellFormProps) {
  const t = useT(packsMessages);
  const [typeId, setTypeId] = useState(types[0]?.id);
  const type = types.find((p) => p.id === typeId) ?? types[0];
  if (!type) return <Notice>{t("sell.none")}</Notice>;
  return (
    <form
      aria-label={t("sell.title")}
      onSubmit={(event) => {
        event.preventDefault();
        onSell(type);
      }}
    >
      <Stack gap={2}>
        <h4>{t("sell.title")}</h4>
        <Field label={t("sell.type")}>
          {(control) => (
            <select {...control} className="ncf-input" value={type.id} onChange={(event) => setTypeId(event.target.value)}>
              {types.map((p) => (
                <option key={p.id} value={p.id}>
                  {t("sell.option", { title: p.title, price: priceOf(p) })}
                </option>
              ))}
            </select>
          )}
        </Field>
        <p>{t("sell.pay", { price: priceOf(type) })}</p>
        <p className="ncf-muted">{t("sell.receipt")}</p>
        <Stack direction="row" gap={2} wrap>
          <Button type="submit" loading={busy}>
            {t("sell.submit")}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={onCancel}>
            {t("action.cancel")}
          </Button>
        </Stack>
      </Stack>
    </form>
  );
}

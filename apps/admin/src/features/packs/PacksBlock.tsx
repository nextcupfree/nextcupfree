// Prepaid packs of the selected Customer: write off, undo and sell (`pack.use`, `pack.undo`, `pack.sell`).
import { Button, Notice, Stack, useLocale, useT } from "@nextcupfree/ui";
import { useCallback, useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { listAll } from "../../shared/entities.ts";
import { protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { describeError } from "../../shared/errors.ts";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { formatRubles } from "../../shared/money.ts";
import type { Customer, CustomerEntity, CustomerPack, PackType } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { useNow } from "../../shared/useNow.ts";
import { packsMessages } from "./messages.ts";
import { packRefusal } from "./refusals.ts";
import { SellForm } from "./SellForm.tsx";
import "./packs.css";

/** More buttons than this do not fit a phone row; bigger orders take two taps. */
const maxButtons = 5;

type Packs = CustomerPack[] | undefined;

export type PacksBlockProps = {
  customer: Customer;
  registerId: string;
  /** Packs loaded after a command, and the ones known when it started. */
  onLoaded: (packs: Packs, known: Packs) => void;
};

/** Render it with `key={customer.id}`: its messages belong to one Customer. */
export function PacksBlock({ customer, registerId, onLoaded }: PacksBlockProps) {
  const t = useT(packsMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const keys = useIdempotencyKeys();
  const now = useNow(10_000);
  const { confirm, dialog } = useConfirm();
  const loadTypes = useCallback(async () => (await listAll<PackType>(sdk, "pack-type", { filter: [{ field: "active", op: "eq", value: true }] })).items, [sdk]);
  const types = useLoad(loadTypes, "pack types");
  const [selling, setSelling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  // A used pack stays only while its last write-off can be undone.
  const undoOf = (pack: CustomerPack) => (pack.undo && Date.parse(pack.undo.until) > now ? pack.undo : undefined);
  const packs = (customer.packs ?? []).filter((p) => p.status === "active" || undoOf(p));
  const onSale = types.state.status === "ready" ? types.state.data : [];
  const typesError = types.state.status === "error" && describeError(types.state.error).retryable ? types.state.error : undefined;
  if (packs.length === 0 && onSale.length === 0 && !done && !error && !typesError) return null;

  /** The event `pack.changed` brings the same, unless the live stream is down. */
  const refresh = async (known: Packs) => {
    try {
      onLoaded(((await sdk.entities.get("customer", customer.id)) as CustomerEntity).packs, known);
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] packs refresh failed", protocolCode(cause));
    }
  };

  const run = async (name: string, input: object, command: (idempotencyKey: string) => Promise<string>) => {
    const known = customer.packs;
    setBusy(true);
    setDone(null);
    setError(null);
    try {
      setDone(await command(keys.keyFor([name, input])));
      keys.settle();
      setSelling(false);
    } catch (cause) {
      keys.settle(cause);
      if (import.meta.env.DEV) console.warn(`[admin] ${name} failed`, protocolCode(cause));
      setError(cause);
      if (name === "pack.sell") types.reload();
    }
    // Busy until the new numbers are here: the next tap must start from them.
    await refresh(known);
    setBusy(false);
  };

  const use = (pack: CustomerPack, units: number) => {
    const input = { packId: pack.id, units, registerId };
    return run("pack.use", input, async (idempotencyKey) => {
      const { pack: after } = await sdk.commands.packUse(input, { idempotencyKey });
      return t("done.use", { units, left: after.left });
    });
  };

  const undo = async ({ entryId, kind, units }: NonNullable<CustomerPack["undo"]>) => {
    if (kind === "sale" && !(await confirm({ title: t("undo.saleTitle"), message: t("undo.saleBody"), confirmLabel: t("undo.sale"), danger: true }))) return;
    await run("pack.undo", { entryId }, async (idempotencyKey) => {
      await sdk.commands.packUndo({ entryId }, { idempotencyKey });
      return kind === "sale" ? t("done.undoSale") : t("done.undoUse", { units });
    });
  };

  const sell = (type: PackType) => {
    // The terms on the screen: the server refuses the sale when the Owner has changed them.
    const input = { customerId: customer.id, packTypeId: type.id, units: type.units, price: type.price, registerId };
    return run("pack.sell", input, async (idempotencyKey) => {
      await sdk.commands.packSell(input, { idempotencyKey });
      return t("done.sell", { title: type.title });
    });
  };

  const refusal = error ? packRefusal(error) : undefined;
  return (
    <section aria-label={t("block.title")}>
      <Stack gap={2}>
        <h3>{t("block.title")}</h3>
        {packs.map((pack) => {
          const last = undoOf(pack);
          return (
            <div key={pack.id} className="ncf-pack" role="group" aria-label={pack.title}>
              <p>
                <strong>{pack.title}</strong> <span className="ncf-muted">{t("block.left", { left: pack.left, units: pack.units })}</span>
              </p>
              <Stack direction="row" gap={2} wrap align="center">
                {Array.from({ length: Math.min(pack.left, maxButtons) }, (_, i) => i + 1).map((units) => (
                  <Button key={units} size="l" disabled={busy} aria-label={t("block.use", { units })} onClick={() => void use(pack, units)}>
                    −{units}
                  </Button>
                ))}
                {last ? (
                  <Button variant="ghost" disabled={busy} onClick={() => void undo(last)}>
                    {last.kind === "sale" ? t("undo.sale") : t("undo.use", { units: last.units })}
                  </Button>
                ) : null}
              </Stack>
            </div>
          );
        })}
        {done ? <Notice tone="success">{done}</Notice> : null}
        {refusal ? <Notice tone="warning">{t(refusal.key, refusal.params)}</Notice> : null}
        {error && !refusal ? <ErrorNotice error={error} /> : null}
        {typesError ? <ErrorNotice error={typesError} onRetry={types.reload} /> : null}
        {selling ? (
          <SellForm types={onSale} busy={busy} priceOf={(type) => formatRubles(type.price.amount, locale)} onSell={(type) => void sell(type)} onCancel={() => setSelling(false)} />
        ) : onSale.length > 0 ? (
          <Button variant="secondary" disabled={busy} onClick={() => setSelling(true)}>
            {t("sell.open")}
          </Button>
        ) : null}
      </Stack>
      {dialog}
    </section>
  );
}

import { formatUnits, offerFit, resolveMechanic } from "@nextcupfree/mechanics";
import { Button, Card, GuestMarker, Stack, useFormatters, useLocale, useT } from "@nextcupfree/ui";
import { useState, type Dispatch } from "react";
import { AccrualButtons, ReceiptAccrualForm } from "../accrual/index.ts";
import { AdjustmentForm } from "../adjustment/index.ts";
import { useIsOwner } from "../../app/session.tsx";
import { PacksBlock } from "../packs/index.ts";
import { RedemptionBlock } from "../redemption/index.ts";
import { mainCounter } from "../../shared/programs.ts";
import type { Customer, ProgramEntity, Redemption, Register } from "../../shared/types.ts";
import { useNow } from "../../shared/useNow.ts";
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

/** 🎂 while the birthday gift of a Program is due or was given in this window; staff never see the date. */
function BirthdayFlag({ program, status, byReceipt }: { program: ProgramEntity; status: string | undefined; byReceipt: boolean }) {
  const t = useT(scanFeedMessages);
  if (status !== "available" && status !== "given") return null;
  const gift = program.birthday;
  const accrues = gift === undefined || gift === null || gift.amount !== undefined || gift.percent !== undefined;
  // The Cashier gives a discount or a gift told by the text; an accrual comes by itself.
  const due = accrues ? "available" : gift.discountPercent !== undefined ? "discount" : "text";
  return (
    <div className={`ncf-birthday-flag ncf-birthday-flag--${status}`}>
      <p>{t(`panel.birthday.${status === "given" ? "given" : due}`, { percent: gift?.discountPercent ?? 0 })}</p>
      {status === "available" && due === "discount" && byReceipt ? <p className="ncf-birthday-flag__text">{t("panel.birthday.bill")}</p> : null}
      {status === "available" && gift?.text ? <p className="ncf-birthday-flag__text">{gift.text}</p> : null}
    </div>
  );
}

/**
 * The Personal offer the next accrual of the Program uses: the one that ends first (`Customer.offers` is sorted so)
 * and has room on the card. It promises only what fits.
 */
function OfferFlag({ customer, program }: { customer: Customer; program: ProgramEntity }) {
  const t = useT(scanFeedMessages);
  const { locale } = useLocale();
  const { formatDate } = useFormatters();
  const now = useNow(60_000);
  const open = (customer.offers ?? []).flatMap((offer) => {
    if (offer.programId !== program.id || Date.parse(offer.expiresAt) <= now) return [];
    const fit = offerFit(program, customer.balances[program.id]?.[offer.counter] ?? 0, offer);
    return fit ? [{ offer, fit }] : [];
  });
  const next = open.find(({ fit }) => fit.max > 0) ?? open[0];
  if (!next) return null;
  const { offer, fit } = next;
  // `expiresAt` is the midnight after the last day.
  const date = formatDate(Date.parse(offer.expiresAt) - 1, "dayMonth");
  const key = fit.max === 0 ? "panel.offerWaits" : fit.sure ? "panel.offer" : "panel.offerUpTo";
  return <p className="ncf-offer-flag">{t(key, { units: formatUnits(locale, program, fit.max), date })}</p>;
}

const nameMax = 40;

/** The name the guest gave (`attrs.client.name`): guest input, so only a string, cut to the allowed length. */
function guestName(customer: Customer): string {
  const value = customer.attrs?.client?.["name"];
  return typeof value === "string" ? [...value.trim()].slice(0, nameMax).join("") : "";
}

/** The selected Customer: marker, push state and balance per Program, with the Cashier's actions. */
export function CustomerPanel({ customer, register, programs, redemptions, dispatch, onClose }: CustomerPanelProps) {
  const t = useT(scanFeedMessages);
  const owner = useIsOwner();
  const name = guestName(customer);
  // The paid part of a bill after a points discount, per Program; `n` remounts the bill form with it.
  const [rest, setRest] = useState<Record<string, { receiptAmount: number; n: number }>>({});
  return (
    <Card className="ncf-customer-panel" aria-label={t("panel.title", { marker: customer.marker })} role="region">
      <Stack gap={3}>
        <Stack direction="row" justify="between" align="center">
          <div className="ncf-customer-panel__who">
            <GuestMarker marker={customer.marker} size="xl" />
            {name ? <p className="ncf-customer-panel__name">{name}</p> : null}
          </div>
          <Button variant="ghost" onClick={onClose}>
            {t("panel.close")}
          </Button>
        </Stack>
        <span className={customer.pushReady ? "ncf-customer-panel__push" : "ncf-muted"}>{customer.pushReady ? t("panel.pushReady") : t("panel.noPush")}</span>
        {programs.map((program) => {
          const { AdminView } = resolveMechanic(program.mechanic);
          const counter = mainCounter(program);
          const byReceipt = counter !== undefined && program.counters[counter]?.earn !== undefined;
          const onAccrued = (accrued: string, balance: number) => dispatch({ type: "balance", customer, programId: program.id, counter: accrued, balance });
          const prefill = rest[program.id];
          return (
            <Stack key={program.id} gap={2}>
              <AdminView
                program={program}
                balances={customer.balances[program.id] ?? {}}
                balanceExpiresAt={customer.balanceExpiresAt?.[program.id]}
                tier={customer.tiers?.[program.id]}
              />
              <BirthdayFlag program={program} status={customer.birthdayBonus?.[program.id]} byReceipt={byReceipt} />
              <OfferFlag customer={customer} program={program} />
              {byReceipt ? (
                <ReceiptAccrualForm
                  key={prefill?.n ?? 0}
                  customer={customer}
                  program={program}
                  counter={counter}
                  registerId={register.id}
                  initialReceipt={prefill?.receiptAmount}
                  onAccrued={onAccrued}
                />
              ) : (
                <AccrualButtons customer={customer} program={program} registerId={register.id} onAccrued={onAccrued} />
              )}
              <RedemptionBlock
                customer={customer}
                program={program}
                registerId={register.id}
                redemption={redemptions[program.id]}
                onRedemption={(redemption) => dispatch({ type: "redemption", redemption })}
                onAccrueRest={(receiptAmount) => setRest({ ...rest, [program.id]: { receiptAmount, n: (prefill?.n ?? 0) + 1 } })}
              />
            </Stack>
          );
        })}
        <PacksBlock
          key={customer.id}
          customer={customer}
          registerId={register.id}
          onLoaded={(packs, known) => dispatch({ type: "packs", customerId: customer.id, packs, known })}
        />
        {owner ? (
          <AdjustmentForm
            customer={customer}
            programs={programs}
            onAdjusted={(programId, counter, balance) => dispatch({ type: "balance", customer, programId, counter, balance })}
          />
        ) : null}
      </Stack>
    </Card>
  );
}

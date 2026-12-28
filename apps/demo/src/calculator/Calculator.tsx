import { formatRubles } from "@nextcupfree/mechanics";
import { Card, NumberField, Stack, Switch, useFormatters, useLocale, useT } from "@nextcupfree/ui";
import { useId, useState } from "react";
import { calculatorMessages } from "./messages.ts";
import { payback, type PaybackInput } from "./payback.ts";
import "./calculator.css";

/** Form values: money in rubles; `undefined` is an empty field. */
type Values = Record<"visits" | "receipt" | "margin" | "reward" | "stamps" | "fee" | "growth", number | undefined>;

/** An example coffee shop. The growth starts empty: we have no number to suggest. */
const example: Values = { visits: 600, receipt: 250, margin: 65, reward: 60, stamps: 6, fee: 0, growth: undefined };

const kopecks = (rubles: number) => Math.round(rubles * 100);
const badPercent = (value: number | undefined) => value !== undefined && value > 100;

function inputOf(v: Values, replacesPurchase: boolean): PaybackInput | undefined {
  const { visits, receipt, margin, reward, stamps, fee, growth } = v;
  if (visits === undefined || receipt === undefined || margin === undefined || reward === undefined || stamps === undefined || fee === undefined) return undefined;
  if (badPercent(margin) || stamps < 1) return undefined;
  return { visits, receipt: kopecks(receipt), marginPercent: margin, rewardCost: kopecks(reward), stamps, fee: kopecks(fee), replacesPurchase, growthPercent: growth };
}

export function Calculator() {
  const t = useT(calculatorMessages);
  const headingId = useId();
  const [values, setValues] = useState<Values>(example);
  const [replaces, setReplaces] = useState(true);
  const set = (key: keyof Values) => (value: number | undefined) => setValues((current) => ({ ...current, [key]: value }));
  const input = inputOf(values, replaces);
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId}>{t("title")}</h2>
      <p>{t("intro")}</p>
      <div className="ncf-payback">
        <Stack gap={3}>
          <NumberField label={t("visits")} value={values.visits} onChange={set("visits")} />
          <NumberField label={t("receipt")} value={values.receipt} onChange={set("receipt")} integer={false} />
          <NumberField
            label={t("margin")}
            hint={t("margin.hint")}
            value={values.margin}
            onChange={set("margin")}
            integer={false}
            error={badPercent(values.margin) ? t("percentRange") : undefined}
          />
          <NumberField label={t("reward")} hint={t("reward.hint")} value={values.reward} onChange={set("reward")} integer={false} />
          <NumberField label={t("stamps")} value={values.stamps} onChange={set("stamps")} error={values.stamps === 0 ? t("stampsRange") : undefined} />
          <NumberField label={t("fee")} value={values.fee} onChange={set("fee")} integer={false} />
          <Switch label={t("replaces")} hint={t("replaces.hint")} checked={replaces} onChange={setReplaces} />
          <NumberField label={t("growth")} hint={t("growth.hint")} value={values.growth} onChange={set("growth")} integer={false} />
        </Stack>
        <Card>
          <Stack gap={3}>
            <h3 className="ncf-payback__title">{t("result")}</h3>
            <Result input={input} />
            <p className="ncf-payback__note">{t("assumptions")}</p>
          </Stack>
        </Card>
      </div>
    </section>
  );
}

function Result({ input }: { input: PaybackInput | undefined }) {
  const t = useT(calculatorMessages);
  const { locale } = useLocale();
  const { formatNumber } = useFormatters();
  const { breakEven, month } = input ? payback(input) : {};
  const whole = (value: number) => formatNumber(Math.round(value));
  const percent = (value: number) => formatNumber(value, { maximumFractionDigits: 1 });
  const money = (value: number) => formatRubles(Math.round(value / 100) * 100, locale);
  return (
    <>
      <div role="status">
        <p className="ncf-payback__answer">
          {breakEven === undefined
            ? t("fill")
            : breakEven === null
              ? t("never")
              : breakEven.visits === 0
                ? t("free")
                : t("breakEven", { visits: whole(breakEven.visits) })}
        </p>
        {breakEven?.percent ? <p>{t("breakEvenPercent", { percent: percent(breakEven.percent) })}</p> : null}
      </div>
      {input?.growthPercent !== undefined && month ? (
        <div>
          <h4 className="ncf-payback__title">{t("month", { percent: percent(input.growthPercent) })}</h4>
          <dl className="ncf-payback__rows">
            <Row label={t("extraRevenue")} value={money(month.extraRevenue)} />
            <Row label={t("extraMargin")} value={money(month.extraMargin)} />
            <Row label={t("rewardsCost", { count: whole(month.rewards) })} value={money(-month.rewardsCost)} />
            {input.fee > 0 ? <Row label={t("feeRow")} value={money(-input.fee)} /> : null}
            <Row label={t("net")} value={money(month.net)} total />
          </dl>
        </div>
      ) : null}
    </>
  );
}

function Row({ label, value, total = false }: { label: string; value: string; total?: boolean }) {
  return (
    <div className={total ? "ncf-payback__row ncf-payback__row--total" : "ncf-payback__row"}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

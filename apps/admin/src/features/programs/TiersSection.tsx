import { Button, NumberField, Stack, Switch, TextField, useT } from "@nextcupfree/ui";
import { useId } from "react";
import { programsMessages } from "./messages.ts";
import { addLevel, maxLevels, periodRange, tierErrors, titleMaxLength, type LevelErrors, type TierBasis, type TierLevelForm, type TiersForm } from "./tiers.ts";

export type TiersSectionProps = {
  value: TiersForm;
  onChange: (value: TiersForm) => void;
  /** The program has a counter with `earn` (cashback): the receipt total can be the basis. */
  receiptsAllowed: boolean;
  /** A field the server refused on the last save (`tierField`). */
  refused?: string | undefined;
  /** The plan has no Tiers: the settings are shown but not edited. */
  locked?: boolean;
};

const bases: readonly TierBasis[] = ["visits", "receipts"];

/** Loyalty tiers of a program: a switch, the basis, the period and 1–5 levels. */
export function TiersSection({ value, onChange, receiptsAllowed, refused, locked = false }: TiersSectionProps) {
  const t = useT(programsMessages);
  const name = useId();
  const errors = tierErrors(value, receiptsAllowed);
  const set = (patch: Partial<TiersForm>) => onChange({ ...value, ...patch });
  const defaultTitle = (index: number) => t(`tiers.default.${Math.min(index + 1, maxLevels) as 1 | 2 | 3 | 4 | 5}`);
  const add = () => onChange(addLevel(value, defaultTitle(value.levels.length)));
  const turn = (on: boolean) => onChange(on && value.levels.length === 0 ? addLevel({ ...value, on }, defaultTitle(0)) : { ...value, on });
  const setLevel = (index: number, patch: Partial<TierLevelForm>) => set({ levels: value.levels.map((level, i) => (i === index ? { ...level, ...patch } : level)) });
  const remove = (index: number) => set({ levels: value.levels.filter((_, i) => i !== index) });

  const levelError = (index: number, field: keyof LevelErrors) => {
    const failed = errors.levels[index]?.[field] ?? (refused === `levels.${index}.${field}` ? "refused" : undefined);
    if (failed === undefined) return undefined;
    if (field === "title") return t("tiers.titleInvalid");
    if (field === "bonusPercent") return t("tiers.bonusInvalid");
    if (failed === "range") return value.basis === "receipts" ? t("tiers.rublesInvalid") : t("tiers.visitsInvalid");
    return t("tiers.thresholdOrder");
  };

  return (
    <fieldset className="ncf-program-section">
      <legend>{t("tiers.title")}</legend>
      <Stack gap={3}>
        <p className="ncf-program-section__hint">{t("tiers.hint")}</p>
        <Switch label={t("tiers.on")} checked={value.on} disabled={locked} onChange={turn} />
        {value.on ? (
          <>
            <fieldset className="ncf-scope">
              <legend className="ncf-field__label">{t("tiers.basis")}</legend>
              {bases.map((basis) => (
                <label key={basis} className="ncf-scope__option">
                  <input
                    type="radio"
                    name={name}
                    checked={value.basis === basis}
                    disabled={locked || (basis === "receipts" && !receiptsAllowed)}
                    onChange={() => set({ basis })}
                  />
                  {t(`tiers.basis.${basis}`)}
                </label>
              ))}
              {!receiptsAllowed ? (
                <p className={errors.basis || refused === "basis" ? "ncf-field__error" : "ncf-field__hint"}>{t("tiers.receiptsOff")}</p>
              ) : null}
            </fieldset>
            <NumberField
              label={t("tiers.periodDays")}
              value={value.periodDays}
              onChange={(periodDays) => set({ periodDays })}
              disabled={locked}
              error={errors.periodDays || refused === "periodDays" ? t("form.range", periodRange) : undefined}
            />
            {value.levels.map((level, index) => (
              <fieldset key={level.id} className="ncf-tier-level" aria-label={t("tiers.level", { n: index + 1 })}>
                <Stack gap={2}>
                  <Stack direction="row" justify="between" align="center">
                    <strong aria-hidden="true">{t("tiers.level", { n: index + 1 })}</strong>
                    <Button variant="ghost" disabled={locked || value.levels.length <= 1} onClick={() => remove(index)}>
                      {t("tiers.remove", { n: index + 1 })}
                    </Button>
                  </Stack>
                  <TextField
                    label={t("tiers.levelTitle")}
                    hint={index === 0 ? t("tiers.levelTitleHint") : undefined}
                    value={level.title}
                    onChange={(title) => setLevel(index, { title })}
                    maxLength={titleMaxLength}
                    disabled={locked}
                    error={levelError(index, "title")}
                  />
                  <NumberField
                    label={value.basis === "receipts" ? t("tiers.thresholdReceipts") : t("tiers.thresholdVisits")}
                    value={level.threshold}
                    integer={value.basis !== "receipts"}
                    onChange={(threshold) => setLevel(index, { threshold })}
                    disabled={locked}
                    error={levelError(index, "threshold")}
                  />
                  <NumberField
                    label={t("tiers.bonusPercent")}
                    value={level.bonusPercent}
                    onChange={(bonusPercent) => setLevel(index, { bonusPercent })}
                    disabled={locked}
                    error={levelError(index, "bonusPercent")}
                  />
                </Stack>
              </fieldset>
            ))}
            {refused === "levels" ? <p className="ncf-field__error">{t("tiers.levelsRefused")}</p> : null}
            <div>
              <Button variant="secondary" disabled={locked || value.levels.length >= maxLevels} onClick={add}>
                {t("tiers.add")}
              </Button>
            </div>
          </>
        ) : null}
      </Stack>
    </fieldset>
  );
}

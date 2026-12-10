import { assetPacks, textFor } from "@nextcupfree/assets";
import { NumberField, Stack, Switch, TextField, useLocale, useT } from "@nextcupfree/ui";
import { useId } from "react";
import { mechanicsMessages, type MechanicsMessageKey } from "../messages.ts";
import type { ConfigEditorProps } from "../types.ts";
import type { StampsConfig, StampsConfigField } from "./config.ts";
import "./stamps-editor.css";

const hoursToMinutes = (hours: number) => Math.round(hours * 60);
const minutesToHours = (minutes: number) => Math.round((minutes / 60) * 100) / 100;

/**
 * Owner's form for a stamps Program: reward, welcome Stamps, carry-over,
 * accrual limits and the Asset pack. There is no "start a new card" option:
 * a new card always starts after a Reward (docs/protocol.md).
 */
export function StampsConfigEditor({ value, onChange, errors }: ConfigEditorProps<StampsConfig>) {
  const t = useT(mechanicsMessages);
  const { locale } = useLocale();
  const packGroupName = `${useId()}-asset-pack`;
  const error = (field: StampsConfigField) => {
    const key: MechanicsMessageKey | undefined = errors[field];
    return key ? t(key) : undefined;
  };
  const update = (patch: Partial<StampsConfig>) => onChange({ ...value, ...patch });
  const setLimit = (field: "maxPerOperation" | "maxPerDay", limit: number | undefined) => {
    const { [field]: _previous, ...rest } = value;
    onChange(limit === undefined ? rest : { ...rest, [field]: limit });
  };

  return (
    <Stack gap={5} className="ncf-stamps-editor">
      <TextField
        label={t("editor.rewardTitle")}
        hint={t("editor.rewardTitleHint")}
        error={error("reward.title")}
        value={value.reward.title}
        maxLength={80}
        onChange={(title) => update({ reward: { ...value.reward, title } })}
      />
      <NumberField
        label={t("editor.rewardCost")}
        error={error("reward.cost")}
        value={value.reward.cost}
        onChange={(cost) => update({ reward: { ...value.reward, cost: cost ?? 0 } })}
      />
      <NumberField
        label={t("editor.welcome")}
        hint={t("editor.welcomeHint")}
        error={error("welcome")}
        value={value.welcome}
        onChange={(welcome) => update({ welcome: welcome ?? 0 })}
      />
      <Switch
        label={t("editor.carryOver")}
        hint={t("editor.carryOverHint")}
        checked={value.carryOver}
        onChange={(carryOver) => update({ carryOver })}
      />
      <NumberField
        label={t("editor.maxPerOperation")}
        hint={t("editor.noLimitHint")}
        error={error("maxPerOperation")}
        value={value.maxPerOperation}
        onChange={(limit) => setLimit("maxPerOperation", limit)}
      />
      <NumberField
        label={t("editor.maxPerDay")}
        hint={t("editor.noLimitHint")}
        error={error("maxPerDay")}
        value={value.maxPerDay}
        onChange={(limit) => setLimit("maxPerDay", limit)}
      />
      <NumberField
        label={t("editor.cooldownHours")}
        hint={t("editor.cooldownHint")}
        error={error("cooldownMinutes")}
        value={minutesToHours(value.cooldownMinutes)}
        integer={false}
        onChange={(hours) => update({ cooldownMinutes: hoursToMinutes(hours ?? 0) })}
      />
      <NumberField
        label={t("editor.expireAfterDays")}
        hint={t("editor.stampsExpireHint")}
        error={error("expireAfterDays")}
        value={value.expireAfterDays ?? undefined}
        onChange={(days) => update({ expireAfterDays: days ?? null })}
      />
      <fieldset className="ncf-stamps-editor__packs" aria-invalid={errors.assetPack ? true : undefined}>
        <legend className="ncf-stamps-editor__legend">{t("editor.assetPack")}</legend>
        <div className="ncf-stamps-editor__pack-list">
          {assetPacks.map((pack) => (
            <label key={pack.id} className="ncf-stamps-editor__pack">
              <input
                type="radio"
                name={packGroupName}
                value={pack.id}
                checked={value.assetPack === pack.id}
                onChange={() => update({ assetPack: pack.id })}
              />
              <img className="ncf-stamps-editor__preview" src={pack.preview} alt="" />
              <span>{textFor(pack.title, locale)}</span>
            </label>
          ))}
        </div>
        {error("assetPack") ? <p className="ncf-stamps-editor__error">{error("assetPack")}</p> : null}
      </fieldset>
    </Stack>
  );
}

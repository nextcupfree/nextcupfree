import { Button, NumberField, Stack, Switch, TextField, useT } from "@nextcupfree/ui";
import { mechanicsMessages, type MechanicsMessageKey } from "../messages.ts";
import type { ConfigEditorProps } from "../types.ts";
import { maxPointsRewards, type PointsConfig, type PointsConfigField, type PointsReward } from "./config.ts";
import "./points.css";

const newRewardCost = 100;

/** Owner's form for a points Program: cashback, the points discount, the showcase, welcome points, limits and expiry. */
export function PointsConfigEditor({ value, onChange, errors }: ConfigEditorProps<PointsConfig>) {
  const t = useT(mechanicsMessages);
  const error = (field: PointsConfigField) => {
    const key: MechanicsMessageKey | undefined = errors[field];
    return key ? t(key) : undefined;
  };
  const update = (patch: Partial<PointsConfig>) => onChange({ ...value, ...patch });
  const setLimit = (field: "maxPerOperation" | "maxPerDay", limit: number | undefined) => {
    const { [field]: _previous, ...rest } = value;
    onChange(limit === undefined ? rest : { ...rest, [field]: limit });
  };
  const setReward = (index: number, patch: Partial<PointsReward>) =>
    update({ rewards: value.rewards.map((reward, i) => (i === index ? { ...reward, ...patch } : reward)) });

  return (
    <Stack gap={5} className="ncf-points-editor">
      <NumberField
        label={t("editor.earnPercent")}
        hint={t("editor.earnPercentHint")}
        error={error("earnPercent")}
        value={value.earnPercent}
        integer={false}
        onChange={(earnPercent) => update({ earnPercent: earnPercent ?? 0 })}
      />
      <Switch
        label={t("editor.discount")}
        hint={t("editor.discountHint")}
        checked={value.discount.enabled}
        onChange={(enabled) => update({ discount: { ...value.discount, enabled } })}
      />
      {value.discount.enabled ? (
        <NumberField
          label={t("editor.maxPercent")}
          error={error("discount.maxPercent")}
          value={value.discount.maxPercent}
          onChange={(maxPercent) => update({ discount: { ...value.discount, maxPercent: maxPercent ?? 0 } })}
        />
      ) : null}
      <fieldset className="ncf-points-editor__rewards" aria-invalid={errors["rewards"] ? true : undefined}>
        <legend className="ncf-points-editor__legend">{t("editor.rewards")}</legend>
        <p className="ncf-points-editor__hint">{t("editor.rewardsHint")}</p>
        {value.rewards.map((reward, index) => {
          const n = index + 1;
          return (
            <div key={index} className="ncf-points-editor__reward">
              <TextField
                label={t("editor.rewardN", { n })}
                error={error(`rewards.${index}.title`)}
                value={reward.title}
                maxLength={80}
                onChange={(title) => setReward(index, { title })}
              />
              <NumberField
                label={t("editor.rewardCostN", { n })}
                error={error(`rewards.${index}.cost`)}
                value={reward.cost}
                onChange={(cost) => setReward(index, { cost: cost ?? 0 })}
              />
              <Button
                type="button"
                variant="ghost"
                aria-label={t("editor.removeReward", { n })}
                onClick={() => update({ rewards: value.rewards.filter((_, i) => i !== index) })}
              >
                ✕
              </Button>
            </div>
          );
        })}
        {value.rewards.length < maxPointsRewards ? (
          <div>
            <Button
              type="button"
              variant="secondary"
              onClick={() => update({ rewards: [...value.rewards, { id: "", title: "", cost: newRewardCost }] })}
            >
              {t("editor.addReward")}
            </Button>
          </div>
        ) : null}
        {error("rewards") ? <p className="ncf-points-editor__error">{error("rewards")}</p> : null}
      </fieldset>
      <NumberField
        label={t("editor.pointsWelcome")}
        hint={t("editor.pointsWelcomeHint")}
        error={error("welcome")}
        value={value.welcome}
        onChange={(welcome) => update({ welcome: welcome ?? 0 })}
      />
      <NumberField
        label={t("editor.pointsMaxPerOperation")}
        hint={t("editor.noLimitHint")}
        error={error("maxPerOperation")}
        value={value.maxPerOperation}
        onChange={(limit) => setLimit("maxPerOperation", limit)}
      />
      <NumberField
        label={t("editor.pointsMaxPerDay")}
        hint={t("editor.noLimitHint")}
        error={error("maxPerDay")}
        value={value.maxPerDay}
        onChange={(limit) => setLimit("maxPerDay", limit)}
      />
      <NumberField
        label={t("editor.expireAfterDays")}
        hint={t("editor.expireAfterDaysHint")}
        error={error("expireAfterDays")}
        value={value.expireAfterDays ?? undefined}
        onChange={(days) => update({ expireAfterDays: days ?? null })}
      />
    </Stack>
  );
}

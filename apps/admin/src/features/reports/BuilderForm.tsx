// The report builder form: data, measure, period, time and category breakdowns, conditions, view.
import { Button, Field, Stack, TextField, useT, type Translate } from "@nextcupfree/ui";
import { useId } from "react";
import {
  breakdownsOf,
  conditionFieldsOf,
  conditionsMax,
  defaultValue,
  fieldOf,
  grains,
  measuresOf,
  newCondition,
  normalize,
  operatorsOf,
  periods,
  titleMax,
  viewsOf,
  viewTypes,
  type BuilderErrors,
  type BuilderForm as Form,
  type Condition,
  type Grain,
  type Operator,
  type Period,
  type ViewType,
} from "./builder-model.ts";
import { datasets, isDataset, type FieldSpec } from "./fields.ts";
import { reportsMessages } from "./messages.ts";
import type { Names } from "./names.ts";
import { fieldLabel, valueLabel } from "./ReportCard.tsx";

export type BuilderFormProps = {
  form: Form;
  onChange: (form: Form) => void;
  /** Form checks, shown after the first attempt. */
  errors: BuilderErrors;
  /** Parts the server refused, by form part (`dataset`, `measure`, `period`, `grain`, `breakdown`, `conditions.<i>`). */
  refused: Readonly<Record<string, string>>;
  /** Names for the id conditions. */
  names: Names;
};

export function BuilderForm({ form, onChange, errors, refused, names }: BuilderFormProps) {
  const t = useT(reportsMessages);
  const viewName = useId();
  const error = (part: string) => {
    const code = errors[part];
    return code ? t(`error.${code}`) : refused[part];
  };
  const set = (patch: Partial<Form>) => onChange(normalize({ ...form, ...patch }));
  const setCondition = (i: number, condition: Condition) => set({ conditions: form.conditions.map((c, k) => (k === i ? condition : c)) });
  const views = viewsOf(form);

  return (
    <Stack gap={3}>
      <TextField label={t("builder.title")} value={form.title} onChange={(title) => onChange({ ...form, title })} maxLength={titleMax} error={error("title")} />
      <Field label={t("builder.dataset")} error={error("dataset")}>
        {(control) => (
          <select {...control} className="ncf-input" value={form.dataset} onChange={(e) => isDataset(e.target.value) && set({ dataset: e.target.value })}>
            {datasets.map((d) => (
              <option key={d} value={d}>
                {t(`dataset.${d}`)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t("builder.measure")} error={error("measure")}>
        {(control) => (
          <select {...control} className="ncf-input" value={form.measure} onChange={(e) => set({ measure: e.target.value })}>
            {measuresOf(form.dataset).map((m) => (
              <option key={m} value={m}>
                {t(`measure.${m}` as "measure.count")}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t("builder.period")} error={error("period")}>
        {(control) => (
          <select {...control} className="ncf-input" value={form.period} onChange={(e) => set({ period: e.target.value as Period })}>
            {periods.map((p) => (
              <option key={p} value={p}>
                {t(`period.${p}`)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t("builder.grain")} error={error("grain")}>
        {(control) => (
          <select {...control} className="ncf-input" value={form.grain} onChange={(e) => set({ grain: e.target.value as Grain | "" })}>
            <option value="">{t("builder.none")}</option>
            {grains.map((g) => (
              <option key={g} value={g}>
                {t(`grain.${g}`)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t("builder.breakdown")} error={error("breakdown")}>
        {(control) => (
          <select {...control} className="ncf-input" value={form.breakdown} onChange={(e) => set({ breakdown: e.target.value })}>
            <option value="">{t("builder.none")}</option>
            {breakdownsOf(form.dataset).map((f) => (
              <option key={f} value={f}>
                {fieldLabel(t, f)}
              </option>
            ))}
          </select>
        )}
      </Field>

      <fieldset className="ncf-builder__conditions">
        <legend className="ncf-field__label">{t("builder.conditions")}</legend>
        <Stack gap={2}>
          {form.conditions.map((c, i) => (
            <ConditionRow
              key={i}
              index={i}
              condition={c}
              fields={conditionFieldsOf(form.dataset)}
              names={names}
              error={error(`conditions.${i}`)}
              onChange={(next) => setCondition(i, next)}
              onRemove={() => set({ conditions: form.conditions.filter((_, k) => k !== i) })}
            />
          ))}
          {error("conditions") ? <p className="ncf-field__error">{error("conditions")}</p> : null}
          <div>
            <Button variant="secondary" disabled={form.conditions.length >= conditionsMax} onClick={() => set({ conditions: [...form.conditions, newCondition(form.dataset)] })}>
              {t("builder.addCondition")}
            </Button>
          </div>
        </Stack>
      </fieldset>

      <fieldset className="ncf-scope">
        <legend className="ncf-field__label">{t("builder.view")}</legend>
        {viewTypes.map((v: ViewType) => (
          <label key={v} className="ncf-scope__option">
            <input type="radio" name={viewName} checked={form.view === v} disabled={!views.includes(v)} onChange={() => set({ view: v })} />
            {t(`view.${v}`)}
          </label>
        ))}
        {error("view") ? <p className="ncf-field__error">{error("view")}</p> : null}
      </fieldset>
    </Stack>
  );
}

type ConditionRowProps = {
  index: number;
  condition: Condition;
  fields: readonly FieldSpec[];
  names: Names;
  error: string | undefined;
  onChange: (condition: Condition) => void;
  onRemove: () => void;
};

function ConditionRow({ index, condition, fields, names, error, onChange, onRemove }: ConditionRowProps) {
  const t = useT(reportsMessages);
  const field = fields.find((f) => f.name === condition.field) ?? fields[0]!;
  const choices = valueChoices(field, names, t);
  const pickField = (name: string) => {
    const next = fields.find((f) => f.name === name);
    if (!next) return;
    const first = valueChoices(next, names, t)?.[0]?.[0];
    onChange({ field: next.name, op: operatorsOf(next)[0]!, value: first ?? defaultValue(next) });
  };
  return (
    <fieldset className="ncf-builder__condition">
      <legend>{t("builder.condition", { n: index + 1 })}</legend>
      <Stack direction="row" gap={2} wrap align="end">
        <Field label={t("builder.field")}>
          {(control) => (
            <select {...control} className="ncf-input" value={field.name} onChange={(e) => pickField(e.target.value)}>
              {fields.map((f) => (
                <option key={f.name} value={f.name}>
                  {fieldLabel(t, f.name)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t("builder.operator")}>
          {(control) => (
            <select {...control} className="ncf-input" value={condition.op} onChange={(e) => onChange({ ...condition, op: e.target.value as Operator })}>
              {operatorsOf(field).map((op) => (
                <option key={op} value={op}>
                  {t(`op.${op}` as "op.eq")}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t("builder.value")} error={error}>
          {(control) =>
            choices ? (
              <select {...control} className="ncf-input" value={condition.value} onChange={(e) => onChange({ ...condition, value: e.target.value })}>
                {choices.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                {...control}
                className="ncf-input"
                type={field.kind === "number" ? "number" : "text"}
                value={condition.value}
                onChange={(e) => onChange({ ...condition, value: e.target.value })}
              />
            )
          }
        </Field>
        <Button variant="ghost" onClick={onRemove}>
          {t("builder.removeCondition")}
        </Button>
      </Stack>
    </fieldset>
  );
}

/** Choices of a value list, or `undefined` for free input (text, numbers, ids whose names failed to load). */
function valueChoices(field: FieldSpec, names: Names, t: Translate<(typeof reportsMessages)["ru"]>): [string, string][] | undefined {
  if (field.kind === "boolean") {
    return [
      ["true", t("reports.yes")],
      ["false", t("reports.no")],
    ];
  }
  if (field.kind === "enum") return (field.values ?? []).map((v) => [v, valueLabel(t, v)]);
  if (field.kind === "id" && field.ids) {
    const byId = names[field.ids];
    return byId ? [["", "—"], ...[...byId].map(([id, name]): [string, string] => [id, name])] : undefined;
  }
  return undefined;
}

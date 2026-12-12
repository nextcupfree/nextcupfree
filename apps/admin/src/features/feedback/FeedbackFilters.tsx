import { Button, Field, Stack, useT } from "@nextcupfree/ui";
import { filterParams, ratingFilters, readFilters, statusFilters, type FeedbackFilters as Filters } from "./filters.ts";
import type { Places } from "./load-places.ts";
import { feedbackMessages } from "./messages.ts";

export type FeedbackFiltersProps = { filters: Filters; places: Places; onChange: (filters: Filters) => void };

export function FeedbackFilters({ filters, places, onChange }: FeedbackFiltersProps) {
  const t = useT(feedbackMessages);
  const set = (name: keyof Filters, value: string) => {
    const params = filterParams(filters);
    params.set(name, value);
    onChange(readFilters(params));
  };
  // A filter by a deleted Location or Staff member (a link from the statistics) stays visible.
  const named = (items: readonly { id: string; name: string }[], chosen: string | undefined): [string, string][] => [
    ...items.map((i): [string, string] => [i.id, i.name]),
    ...(chosen && !items.some((i) => i.id === chosen) ? [[chosen, t("filter.unknown")] as [string, string]] : []),
  ];
  return (
    <Stack direction="row" gap={3} wrap align="end" className="ncf-feedback-filters">
      <Select
        label={t("filter.rating")}
        value={filters.rating}
        all={t("filter.all")}
        options={ratingFilters.map((r) => [r, r === "low" || r === "high" ? t(`filter.${r}`) : t("feedback.rating", { rating: r })])}
        onChange={(value) => set("rating", value)}
      />
      <Select
        label={t("filter.status")}
        value={filters.status}
        all={t("filter.all")}
        options={statusFilters.map((s) => [s, t(`filter.${s}`)])}
        onChange={(value) => set("status", value)}
      />
      <Select
        label={t("filter.location")}
        value={filters.location}
        all={t("filter.all")}
        options={named(places.locations, filters.location)}
        onChange={(value) => set("location", value)}
      />
      <Select
        label={t("filter.staff")}
        value={filters.staff}
        all={t("filter.all")}
        options={named(
          places.staff.map((s) => ({ id: s.id, name: s.displayName })),
          filters.staff,
        )}
        onChange={(value) => set("staff", value)}
      />
      {filterParams(filters).size > 0 ? (
        <Button variant="ghost" onClick={() => onChange({})}>
          {t("filter.reset")}
        </Button>
      ) : null}
    </Stack>
  );
}

type SelectProps = { label: string; value: string | undefined; all: string; options: [string, string][]; onChange: (value: string) => void };

function Select({ label, value, all, options, onChange }: SelectProps) {
  return (
    <Field label={label}>
      {(control) => (
        <select {...control} className="ncf-input" value={value ?? ""} onChange={(event) => onChange(event.target.value)}>
          <option value="">{all}</option>
          {options.map(([id, text]) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

// "All Locations / chosen Locations" picker for Programs and Cashiers (`locationIds`, absent = all).
import { defineMessages, useT } from "@nextcupfree/ui";
import { useId } from "react";
import type { Location } from "./types.ts";

const messages = defineMessages({
  ru: { "scope.all": "Все точки", "scope.chosen": "Выбранные точки", "scope.none": "Выберите хотя бы одну точку." },
  en: { "scope.all": "All locations", "scope.chosen": "Chosen locations", "scope.none": "Choose at least one location." },
  kk: { "scope.all": "Барлық нүктелер", "scope.chosen": "Таңдалған нүктелер", "scope.none": "Кемінде бір нүктені таңдаңыз." },
  uz: { "scope.all": "Barcha filiallar", "scope.chosen": "Tanlangan filiallar", "scope.none": "Kamida bitta filialni tanlang." },
  de: { "scope.all": "Alle Standorte", "scope.chosen": "Ausgewählte Standorte", "scope.none": "Wählen Sie mindestens einen Standort." },
});

export type LocationScopeProps = {
  legend: string;
  locations: Location[];
  /** `undefined` = all Locations, including ones added later. */
  value: string[] | undefined;
  onChange: (value: string[] | undefined) => void;
  disabled?: boolean;
  /** Server-side refusal of the chosen Locations. */
  error?: string | undefined;
};

export function LocationScope({ legend, locations, value, onChange, disabled = false, error }: LocationScopeProps) {
  const t = useT(messages);
  const name = useId();
  const toggle = (id: string, checked: boolean) => onChange(checked ? [...(value ?? []), id] : (value ?? []).filter((v) => v !== id));
  return (
    <fieldset className="ncf-scope" disabled={disabled}>
      <legend className="ncf-field__label">{legend}</legend>
      <label className="ncf-scope__option">
        <input type="radio" name={name} checked={value === undefined} onChange={() => onChange(undefined)} />
        {t("scope.all")}
      </label>
      <label className="ncf-scope__option">
        <input type="radio" name={name} checked={value !== undefined} onChange={() => onChange(value ?? [])} />
        {t("scope.chosen")}
      </label>
      {value !== undefined ? (
        <div className="ncf-scope__locations">
          {locations.map((location) => (
            <label key={location.id} className="ncf-scope__option">
              <input type="checkbox" checked={value.includes(location.id)} onChange={(event) => toggle(location.id, event.target.checked)} />
              {location.name}
            </label>
          ))}
          {value.length === 0 ? <p className="ncf-field__error">{t("scope.none")}</p> : null}
        </div>
      ) : null}
      {error ? <p className="ncf-field__error">{error}</p> : null}
    </fieldset>
  );
}

/** Body value for create: absent when all. */
export function scopeBody(value: string[] | undefined): { locationIds?: string[] } {
  return value === undefined ? {} : { locationIds: value };
}

/**
 * Body value for update. The protocol cannot clear `locationIds` with PATCH, so going back to "all"
 * from a restriction sends every current Location (later Locations then need adding by hand).
 */
export function scopePatch(value: string[] | undefined, previous: string[] | undefined, locations: Location[]): { locationIds?: string[] } {
  if (value !== undefined) return { locationIds: value };
  return previous === undefined ? {} : { locationIds: locations.map((l) => l.id) };
}

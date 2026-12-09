// Names of the categories on a report's x axis: Location, Register, Staff and Program ids become names.
import type { Client } from "@nextcupfree/sdk";
import { listAll } from "../../shared/entities.ts";
import { errorCode } from "../../shared/errors.ts";
import { programLabel } from "../../shared/programs.ts";
import type { Location, ProgramEntity, Register, StaffMember } from "../../shared/types.ts";

export type NameKind = "location" | "register" | "staff" | "program";

const kindOfField: Record<string, NameKind> = { locationId: "location", registerId: "register", staffId: "staff", programId: "program" };

/** Entities of each kind, by id; `null` when the lookup failed. */
export type Names = Partial<Record<NameKind, ReadonlyMap<string, string> | null>>;

export type NameLabels = { none: string; noLocation: string; noCashier: string; deleted: string };

/** An entity with the id and the name to show. */
export type Named = { id: string; name: string };

export function nameKindOf(field: string | undefined): NameKind | undefined {
  return field === undefined ? undefined : kindOfField[field];
}

/** The kinds to load for these x fields, each once. */
export function nameKindsOf(fields: readonly (string | undefined)[]): NameKind[] {
  return [...new Set(fields.flatMap((f) => nameKindOf(f) ?? []))];
}

async function list(sdk: Client, kind: NameKind): Promise<Named[]> {
  switch (kind) {
    case "location":
      return (await listAll<Location>(sdk, "location")).items;
    case "register":
      return (await listAll<Register>(sdk, "register")).items;
    case "staff":
      return (await listAll<StaffMember>(sdk, "staff")).items.map((s) => ({ id: s.id, name: s.displayName }));
    case "program":
      return (await listAll<ProgramEntity>(sdk, "program")).items.map((p) => ({ id: p.id, name: programLabel(p) }));
  }
}

/**
 * Lists every kind once (`known` reuses lists the page already has). Names are best effort:
 * a failed list leaves `null`, and its categories show "—" instead of failing the page.
 */
export async function loadNames(sdk: Client, kinds: readonly NameKind[], known: Partial<Record<NameKind, readonly Named[]>> = {}): Promise<Names> {
  const entries = await Promise.all(
    kinds.map(async (kind): Promise<[NameKind, ReadonlyMap<string, string> | null]> => {
      try {
        const items = known[kind] ?? (await list(sdk, kind));
        return [kind, new Map(items.map((e) => [e.id, e.name]))];
      } catch (error) {
        if (import.meta.env.DEV) console.warn(`[admin] report names ${kind} failed`, errorCode(error));
        return [kind, null];
      }
    }),
  );
  return Object.fromEntries(entries);
}

/** The label of an id category, or `undefined` when the field has no names. */
export function categoryLabel(names: Names, field: string | undefined, value: unknown, labels: NameLabels): string | undefined {
  const kind = nameKindOf(field);
  if (kind === undefined) return undefined;
  if (value === null || value === undefined) return kind === "location" ? labels.noLocation : kind === "staff" ? labels.noCashier : labels.none;
  const byId = names[kind];
  if (!byId) return labels.none;
  return byId.get(String(value)) ?? labels.deleted;
}

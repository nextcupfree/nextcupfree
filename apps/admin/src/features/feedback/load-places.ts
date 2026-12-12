// Locations and Staff members whose names the Feedback pages show.
import type { Client } from "@nextcupfree/sdk";
import { listAll } from "../../shared/entities.ts";
import { errorCode } from "../../shared/errors.ts";
import type { Location, StaffMember } from "../../shared/types.ts";

export type Places = { locations: readonly Location[]; staff: readonly StaffMember[] };

export const noPlaces: Places = { locations: [], staff: [] };

/** Names are best effort: a failed list is empty, and the page shows no names. */
export async function loadPlaces(sdk: Client): Promise<Places> {
  const list = async <T,>(kind: "location" | "staff"): Promise<T[]> => {
    try {
      return (await listAll<T>(sdk, kind)).items;
    } catch (error) {
      if (import.meta.env.DEV) console.warn(`[admin] feedback ${kind} names failed`, errorCode(error));
      return [];
    }
  };
  const [locations, staff] = await Promise.all([list<Location>("location"), list<StaffMember>("staff")]);
  return { locations, staff };
}

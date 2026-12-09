import { translate, type Locale } from "@nextcupfree/ui";
import { mechanicsMessages } from "./messages.ts";
import { resolveMechanic } from "./registry.ts";
import type { ProgramLike } from "./types.ts";

/** A count in the units of the Program's mechanic: «25 баллов», «3 stamps»; a bare number for an unknown mechanic. */
export function formatUnits(locale: Locale, program: Pick<ProgramLike, "mechanic">, count: number): string {
  return translate(mechanicsMessages, locale, resolveMechanic(program.mechanic).unitsKey, { count });
}

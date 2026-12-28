// Where the Owner is in the Quick start. Nothing is stored: the step follows from what the Business already has.
import { programsForRegister } from "../../shared/programs.ts";
import type { Location, ProgramEntity, Register } from "../../shared/types.ts";

export type QuickStartData = {
  locations: Location[];
  registers: Register[];
  programs: ProgramEntity[];
  /** A Staff member has made at least one Accrual. */
  accrued: boolean;
};

export type Missing = { location: boolean; register: boolean; program: boolean };

export type QuickStartStep =
  /** Something has to be created; what exists is reused. */
  | { step: "setup"; missing: Missing; location: Location | undefined; register: Register | undefined }
  | { step: "scan" | "done"; register: Register; program: ProgramEntity };

export function quickStartStep({ locations, registers, programs, accrued }: QuickStartData): QuickStartStep {
  for (const register of registers) {
    const program = programsForRegister(programs, register)[0];
    if (program) return { step: accrued ? "done" : "scan", register, program };
  }
  const register = registers[0];
  const location = register ? locations.find((l) => l.id === register.locationId) : locations[0];
  const place = register?.locationId ?? location?.id;
  // A Program limited to other Locations does not help here; with no Location yet it cannot be limited to one.
  const program = programs.some((p) => p.active && (!p.locationIds || (place !== undefined && p.locationIds.includes(place))));
  return { step: "setup", missing: { location: place === undefined, register: !register, program: !program }, location, register };
}

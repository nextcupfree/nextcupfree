import type { MechanicDefinition, ProgramLike } from "../types.ts";
import { FallbackConfigEditor, FallbackView } from "./FallbackViews.tsx";

/** Used for an unknown `program.mechanic`: shows balances, edits nothing, never crashes. */
export const fallbackMechanic: MechanicDefinition<ProgramLike> = {
  type: "fallback",
  unitsKey: "units.generic",
  reminderKinds: ["almostThere", "rewardWaiting", "winBack", "expiring"],
  GuestView: FallbackView,
  AdminView: FallbackView,
  ConfigEditor: FallbackConfigEditor,
  defaultConfig: { mechanic: "fallback", counters: {}, rewards: [] },
  validateConfig: () => ({}),
  fromProgramConfig: (program) => program,
  toProgramConfig: (config, base) => base ?? config,
  protocolField: () => undefined,
};

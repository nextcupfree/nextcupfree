import type { MechanicDefinition } from "../types.ts";
import { defaultStampsConfig, fromProgramConfig, stampsProtocolField, toProgramConfig, validateStampsConfig, type StampsConfig } from "./config.ts";
import { StampsAdminView } from "./StampsAdminView.tsx";
import { StampsConfigEditor } from "./StampsConfigEditor.tsx";
import { StampsGuestView } from "./StampsGuestView.tsx";

/** Stamps mechanic: a card of Stamps shown with the Program's Asset pack. */
export const stamps: MechanicDefinition<StampsConfig> = {
  type: "stamps",
  unitsKey: "units.stamps",
  reminderKinds: ["almostThere", "rewardWaiting", "winBack", "expiring"],
  GuestView: StampsGuestView,
  AdminView: StampsAdminView,
  ConfigEditor: StampsConfigEditor,
  defaultConfig: defaultStampsConfig,
  validateConfig: validateStampsConfig,
  fromProgramConfig,
  toProgramConfig,
  protocolField: stampsProtocolField,
};

export { stampCard, stampsCounter, type StampCard, type StampCardReward } from "./card.ts";
export type { StampsConfig, StampsConfigField } from "./config.ts";

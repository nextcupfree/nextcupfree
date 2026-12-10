import type { MechanicDefinition } from "../types.ts";
import { defaultPointsConfig, fromProgramConfig, pointsProtocolField, toProgramConfig, validatePointsConfig, type PointsConfig } from "./config.ts";
import { PointsAdminView } from "./PointsAdminView.tsx";
import { PointsConfigEditor } from "./PointsConfigEditor.tsx";
import { PointsGuestView } from "./PointsGuestView.tsx";

/** Points mechanic: cashback from the receipt, a points discount and a reward showcase on the `points` counter. */
export const points: MechanicDefinition<PointsConfig> = {
  type: "points",
  unitsKey: "units.points",
  reminderKinds: ["rewardWaiting", "winBack", "expiring"],
  GuestView: PointsGuestView,
  AdminView: PointsAdminView,
  ConfigEditor: PointsConfigEditor,
  defaultConfig: defaultPointsConfig,
  validateConfig: validatePointsConfig,
  fromProgramConfig,
  toProgramConfig,
  protocolField: pointsProtocolField,
};

export { pointsCard, pointsCounter, type PointsCard, type PointsCardReward } from "./card.ts";
export {
  basisPointsToPercent,
  percentToBasisPoints,
  type PointsConfig,
  type PointsConfigField,
  type PointsReward,
} from "./config.ts";

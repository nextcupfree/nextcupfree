// Public API of @nextcupfree/mechanics.
export { ExpiryLine } from "./ExpiryLine.tsx";
export { TierLine } from "./TierLine.tsx";
export { fallbackMechanic } from "./fallback/index.ts";
export { mechanicsMessages, type MechanicsMessageKey } from "./messages.ts";
export {
  basisPointsToPercent,
  percentToBasisPoints,
  points,
  pointsCard,
  pointsCounter,
  type PointsCard,
  type PointsCardReward,
  type PointsConfig,
  type PointsConfigField,
  type PointsReward,
} from "./points/index.ts";
export { mechanics, resolveMechanic } from "./registry.ts";
export {
  stampCard,
  stamps,
  stampsCounter,
  type StampCard,
  type StampCardReward,
  type StampsConfig,
  type StampsConfigField,
} from "./stamps/index.ts";
export type {
  AnyMechanicDefinition,
  AttrsLike,
  ConfigEditorProps,
  ConfigErrors,
  CounterConfigLike,
  MechanicDefinition,
  ProgramLike,
  ReferralLike,
  ReminderKind,
  RewardLike,
  TierLevelLike,
  TierLike,
  TiersLike,
  ViewProps,
} from "./types.ts";
export { formatRubles } from "./money.ts";
export { formatUnits } from "./units.ts";

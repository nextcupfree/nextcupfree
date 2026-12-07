// Public API of @nextcupfree/mechanics.
export { fallbackMechanic } from "./fallback/index.ts";
export { mechanicsMessages, type MechanicsMessageKey } from "./messages.ts";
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
  RewardLike,
  ViewProps,
} from "./types.ts";

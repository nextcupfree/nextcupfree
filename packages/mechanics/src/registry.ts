import { fallbackMechanic } from "./fallback/index.ts";
import { points } from "./points/index.ts";
import { stamps } from "./stamps/index.ts";
import type { AnyMechanicDefinition } from "./types.ts";

/** `program.mechanic` → definition. Register a new mechanic by adding it here. */
export const mechanics: Readonly<Record<string, AnyMechanicDefinition>> = {
  [stamps.type]: stamps,
  [points.type]: points,
};

/** The definition for a Program's `mechanic`, or `fallbackMechanic` for an unknown type. */
export function resolveMechanic(type: string): AnyMechanicDefinition {
  const definition = Object.hasOwn(mechanics, type) ? mechanics[type] : undefined;
  if (definition) return definition;
  if (import.meta.env.DEV) console.warn("[mechanics] unknown mechanic", { type });
  return fallbackMechanic;
}

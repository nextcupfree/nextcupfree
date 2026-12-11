// The name of a Counter in selects and labels: known counters are translated, others keep their id.
import { useCallback } from "react";
import { useT } from "@nextcupfree/ui";
import { counterMessages } from "./counter-messages.ts";

const known = new Set(["stamps", "points"]);

/** Returns a function naming a counter id in the current UI language. */
export function useCounterLabel(): (id: string) => string {
  const t = useT(counterMessages);
  return useCallback((id: string) => (known.has(id) ? t(`counter.${id}` as "counter.stamps" | "counter.points") : id), [t]);
}

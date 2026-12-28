import { useT } from "@nextcupfree/ui";
import { quickStartMessages } from "./messages.ts";

/** "Step 2 of 4". */
export function StepLabel({ step }: { step: 1 | 2 | 3 | 4 }) {
  const t = useT(quickStartMessages);
  return <p className="ncf-muted">{t("step", { step })}</p>;
}

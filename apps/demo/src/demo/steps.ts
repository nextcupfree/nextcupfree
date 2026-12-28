// The five steps of the demo and what completes them.
export const stepIds = ["scan", "stamps", "push", "redeem", "confirm"] as const;
export type StepId = (typeof stepIds)[number];
export type Pane = "phone" | "register";

/** Where the visitor acts in each step. */
export const stepPane: Record<StepId, Pane> = { scan: "phone", stamps: "register", push: "phone", redeem: "register", confirm: "phone" };

/** The first step not done yet; `undefined` when all are. */
export function currentStep(done: ReadonlySet<StepId>): StepId | undefined {
  return stepIds.find((id) => !done.has(id));
}

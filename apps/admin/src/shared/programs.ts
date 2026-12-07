// Program helpers shared by the Register page, the Operation log and Program setup.
import type { ProgramEntity, Register, Reward } from "./types.ts";

/** Active Programs that work at this Register's Location (no `locationIds` = every Location). */
export function programsForRegister(programs: ProgramEntity[], register: Pick<Register, "locationId">): ProgramEntity[] {
  return programs.filter((p) => p.active && (!p.locationIds || p.locationIds.includes(register.locationId)));
}

/** Owner-set Reward title (`attrs.public.title`), if any. */
export function rewardTitle(reward: Reward): string | undefined {
  const title = reward.attrs?.public?.["title"];
  return typeof title === "string" && title.trim() !== "" ? title : undefined;
}

/** The counter a Program accrues: the counter of its first Reward, else its first counter. */
export function mainCounter(program: Pick<ProgramEntity, "counters" | "rewards">): string | undefined {
  return program.rewards[0]?.counter ?? Object.keys(program.counters)[0];
}

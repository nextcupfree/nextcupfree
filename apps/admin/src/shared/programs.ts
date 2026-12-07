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

/** Name to show for a Program: owner-set `attrs.public.title`, else the first Reward's title, else its id. */
export function programLabel(program: ProgramEntity): string {
  const title = program.attrs?.public?.["title"];
  if (typeof title === "string" && title.trim() !== "") return title;
  const reward = program.rewards[0];
  return (reward && rewardTitle(reward)) ?? program.id;
}

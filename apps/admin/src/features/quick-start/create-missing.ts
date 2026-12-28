// Creates what the Business lacks for a first Scan, one entity after another. Every created entity is
// reported at once: after a failure the page knows it exists, and a retry creates only the rest.
import type { Client } from "@nextcupfree/sdk";
import type { ProgramLike } from "@nextcupfree/mechanics";
import type { IdempotencyKeys } from "../../shared/idempotency.ts";
import type { Location, ProgramEntity, Register } from "../../shared/types.ts";
import type { QuickStartData, QuickStartStep } from "./progress.ts";

export type SetupStep = Extract<QuickStartStep, { step: "setup" }>;
export type NewNames = { location: string; register: string };
export type AddCreated = (update: (data: QuickStartData) => QuickStartData) => void;

export async function createMissing(sdk: Client, keys: IdempotencyKeys, setup: SetupStep, names: NewNames, program: ProgramLike, add: AddCreated): Promise<void> {
  const create = async <T>(kind: "location" | "register" | "program", input: Parameters<Client["entities"]["create"]>[1]): Promise<T> => {
    try {
      const created = await sdk.entities.create(kind, input, { idempotencyKey: keys.keyFor({ kind, input }) });
      keys.settle();
      return created as T;
    } catch (error) {
      keys.settle(error);
      throw error;
    }
  };

  let locationId = setup.register?.locationId ?? setup.location?.id;
  if (locationId === undefined) {
    const location = await create<Location>("location", { name: names.location });
    add((data) => ({ ...data, locations: [...data.locations, location] }));
    locationId = location.id;
  }
  // The Program goes before the Register: the Register completes the set and opens the test Scan.
  if (setup.missing.program) {
    const created = await create<ProgramEntity>("program", { ...program, active: true });
    add((data) => ({ ...data, programs: [...data.programs, created] }));
  }
  if (setup.missing.register) {
    const register = await create<Register>("register", { locationId, name: names.register });
    add((data) => ({ ...data, registers: [...data.registers, register] }));
  }
}

import type { Client } from "@nextcupfree/sdk";
import type { PrepaidPack } from "../../shared/types.ts";

/** The sold pack as it is now: the list does not follow write-offs at the registers. */
export const loadPack = async (sdk: Client, id: string) => (await sdk.entities.get("prepaid-pack", id)) as PrepaidPack;

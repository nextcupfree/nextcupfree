// Mirrors apps/client/src/app/sdk-context.tsx; keep behavior in sync.
import type { Client } from "@nextcupfree/sdk";
import { createContext, useContext, type ReactNode } from "react";

const SdkContext = createContext<Client | null>(null);

/** Makes the protocol client available to slices (the only way to talk to the server). */
export function SdkProvider({ client, children }: { client: Client; children: ReactNode }) {
  return <SdkContext.Provider value={client}>{children}</SdkContext.Provider>;
}

export function useSdk(): Client {
  const client = useContext(SdkContext);
  if (!client) throw new Error("useSdk() must be used inside <SdkProvider>");
  return client;
}

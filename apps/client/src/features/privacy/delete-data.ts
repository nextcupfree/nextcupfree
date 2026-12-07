// "Delete my data": server erase first, then everything this device still holds.
import type { Client } from "@nextcupfree/sdk";
import { localeStorageKey } from "../../app/locale.ts";

export const storagePrefix = "ncf.";

/** Removes the app's own keys, keeping the language choice. */
export function clearAppStorage(storage: Storage = localStorage): void {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key?.startsWith(storagePrefix) && key !== localeStorageKey) keys.push(key);
  }
  for (const key of keys) storage.removeItem(key);
}

async function unsubscribePush(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager?.getSubscription();
  await subscription?.unsubscribe();
}

export async function deleteGuestData(sdk: Client): Promise<void> {
  await sdk.guest.deleteData();
  try {
    await unsubscribePush();
  } catch {
    // The server already dropped the subscription; a stale browser one is harmless.
  }
  try {
    clearAppStorage();
  } catch {
    // Storage disabled: nothing to clear.
  }
}

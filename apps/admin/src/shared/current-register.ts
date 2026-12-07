// The Register this device works at, remembered so the Register page opens right after sign-in.

export const registerStorageKey = "ncf.admin.registerId";

export function rememberRegister(registerId: string, storage: Pick<Storage, "setItem"> = localStorage): void {
  try {
    storage.setItem(registerStorageKey, registerId);
  } catch {
    // Private mode or storage disabled: the choice lasts for this page only.
  }
}

export function rememberedRegister(storage: Pick<Storage, "getItem"> = localStorage): string | null {
  try {
    return storage.getItem(registerStorageKey);
  } catch {
    return null;
  }
}

export function forgetRegister(storage: Pick<Storage, "removeItem"> = localStorage): void {
  try {
    storage.removeItem(registerStorageKey);
  } catch {
    // Nothing to forget.
  }
}

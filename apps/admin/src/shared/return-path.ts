// A page a signed-out visitor opened (e.g. a Partner invite link), remembered so `/` opens it after
// sign-in. Kept in localStorage: the emailed sign-in link may open in another tab.

export const returnPathStorageKey = "ncf.admin.returnTo";
const lifetimeMs = 60 * 60 * 1000;

type Stored = { path: string; at: number };

/** Only same-app paths: `/x`, never `//host` or a full URL. */
const isAppPath = (path: string) => path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/\\");

export function rememberReturnPath(path: string, storage: Pick<Storage, "setItem"> = localStorage, now = Date.now()): void {
  if (!isAppPath(path)) return;
  try {
    storage.setItem(returnPathStorageKey, JSON.stringify({ path, at: now } satisfies Stored));
  } catch {
    // Storage disabled: after sign-in the app opens as usual.
  }
}

/** The remembered path if it is younger than an hour; reading does not forget it. */
export function returnPath(storage: Pick<Storage, "getItem"> = localStorage, now = Date.now()): string | null {
  try {
    const raw = storage.getItem(returnPathStorageKey);
    if (!raw) return null;
    const stored = JSON.parse(raw) as Partial<Stored>;
    if (typeof stored.path !== "string" || typeof stored.at !== "number" || !isAppPath(stored.path)) return null;
    return now - stored.at <= lifetimeMs && now >= stored.at ? stored.path : null;
  } catch {
    return null;
  }
}

export function forgetReturnPath(storage: Pick<Storage, "removeItem"> = localStorage): void {
  try {
    storage.removeItem(returnPathStorageKey);
  } catch {
    // Nothing to forget.
  }
}

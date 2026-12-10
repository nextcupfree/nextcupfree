/** What the app callback URL `/social/<provider>?state=…&…` carries for `complete`. */
export type SocialCallback = { state: string; params: Record<string, string> };

// Bounds of the protocol's SocialCompleteInput.
const maxState = 256;
const maxParams = 20;
const maxValue = 4096;

/**
 * Reads the provider's answer from the query string of the app callback URL.
 * Every parameter but `state` goes to the server as is, error parameters
 * included: the server decides what they mean. The fragment is ignored.
 * Returns null when the URL cannot be a provider callback.
 */
export function readCallbackParams(search: string): SocialCallback | null {
  const hash = search.indexOf("#");
  const query = new URLSearchParams(hash === -1 ? search : search.slice(0, hash));
  const state = query.get("state");
  if (!state || state.length > maxState) return null;
  const params: Record<string, string> = {};
  for (const [name, value] of query) {
    if (name === "state") continue;
    if (value.length > maxValue) return null;
    params[name] = value;
  }
  if (Object.keys(params).length > maxParams) return null;
  return { state, params };
}

// Protocol version of this SDK and the check against a server's `supports` range.
import { PROTOCOL_VERSION } from "@nextcupfree/protocol";
import semver from "semver";

export { PROTOCOL_VERSION };

/**
 * Whether `version` (by default the SDK's protocol version) is inside the
 * semver range a server announces in `GET /meta` → `supports`.
 * Pre-releases are compared too (`0.1.0-beta.2` satisfies `>=0.1.0-beta.1 <0.2.0`).
 * An invalid range means "not supported".
 */
export function isProtocolSupported(supports: string, version: string = PROTOCOL_VERSION): boolean {
  if (semver.validRange(supports) === null) return false;
  return semver.satisfies(version, supports, { includePrerelease: true });
}

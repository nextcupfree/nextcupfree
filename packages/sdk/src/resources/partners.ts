import type { CommandOptions } from "./commands.ts";
import { type Context, enc } from "./context.ts";
import type { Ok } from "./types.ts";

const key = (o: CommandOptions) => (o.idempotencyKey ? { idempotencyKey: o.idempotencyKey } : {});

/**
 * Partner invites of the Owner. Partnerships themselves are entities (`partner`): read, offer changed
 * (`PATCH { myOffer }`) and ended (`DELETE`) through `entities`.
 */
export function partners({ t }: Context) {
  return {
    /** A new Partner invite link (valid 7 days, once); it replaces an open invite of the business. */
    createInvite: (o: CommandOptions = {}): Promise<Ok<"createPartnerInvite">> => t.request("POST", "/commands/partnerInvite.create", { ...key(o) }),
    /** The business that sent an invite, for the accept page; NOT_FOUND for an unknown, used or expired token. */
    previewInvite: (token: string): Promise<Ok<"getPartnerInvite">> => t.request("GET", `/partner-invites/${enc(token)}`),
    /** Accept a Partner invite of another business; both sides see the same Partnership. */
    acceptInvite: (token: string, o: CommandOptions = {}): Promise<Ok<"acceptPartnerInvite">> =>
      t.request("POST", "/commands/partnerInvite.accept", { body: { token }, ...key(o) }),
  };
}

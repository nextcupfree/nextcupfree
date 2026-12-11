import { PROTOCOL_VERSION } from "@nextcupfree/protocol";
import { queryMaxRows } from "../models/report-query.ts";
import { type Handlers, ok } from "../platform/http.ts";

export const metaHandlers: Handlers = {
  getMeta: ({ app }) =>
    ok({
      protocol: PROTOCOL_VERSION,
      supports: `>=${PROTOCOL_VERSION} <0.2.0`,
      vapidPublicKey: app.vapidPublicKey,
      limits: { queryMaxRows },
      ...(app.config.planOffers.length > 0 ? { planOffers: structuredClone(app.config.planOffers) } : {}),
      ...(app.config.socialProviders.length > 0 ? { socialProviders: [...app.config.socialProviders] } : {}),
      ...(app.config.walletProviders.length > 0 ? { walletProviders: [...app.config.walletProviders] } : {}),
    }),
};

// All operation handlers, keyed by operationId.
import type { Handlers } from "../platform/http.ts";
import { authHandlers } from "./auth.ts";
import { commandHandlers } from "./commands.ts";
import { entityHandlers } from "./entities.ts";
import { guestHandlers } from "./guest.ts";
import { imageHandlers } from "./images.ts";
import { metaHandlers } from "./meta.ts";
import { registerHandlers } from "./registers.ts";
import { reportHandlers } from "./reports.ts";
import { testSupportHandlers } from "./test-support.ts";
import { walletHandlers } from "./wallet.ts";

export const handlers: Handlers = {
  ...metaHandlers,
  ...testSupportHandlers,
  ...guestHandlers,
  ...registerHandlers,
  ...commandHandlers,
  ...entityHandlers,
  ...reportHandlers,
  ...imageHandlers,
  ...authHandlers,
  ...walletHandlers,
};

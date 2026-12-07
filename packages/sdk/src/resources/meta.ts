import type { Context } from "./context.ts";
import type { Meta } from "./types.ts";

/** `GET /meta`: protocol version, supported range, limits. Never NOT_IMPLEMENTED. */
export const meta = ({ t }: Context) => (): Promise<Meta> => t.request("GET", "/meta");

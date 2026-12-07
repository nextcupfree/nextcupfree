import { Notice, useT } from "@nextcupfree/ui";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { retryAfter } from "./form.ts";
import { authMessages } from "./messages.ts";

/** Error of an auth request: a rate limit with its wait time, else the localized protocol error. */
export function AuthError({ error }: { error: unknown }) {
  const t = useT(authMessages);
  const seconds = retryAfter(error);
  if (seconds !== undefined) return <Notice tone="error">{t("error.rateLimited", { seconds })}</Notice>;
  return <ErrorNotice error={error} />;
}

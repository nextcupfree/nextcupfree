// Mirrors apps/client/src/app/NotFound.tsx; keep behavior in sync.
import { Stack, useT } from "@nextcupfree/ui";
import { Link } from "react-router";
import { appMessages } from "./messages.ts";

export function NotFound() {
  const t = useT(appMessages);
  return (
    <Stack gap={3}>
      <h1>{t("notFound.title")}</h1>
      <Link to="/">{t("notFound.home")}</Link>
    </Stack>
  );
}

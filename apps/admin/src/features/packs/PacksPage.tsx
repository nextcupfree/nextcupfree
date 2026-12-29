import { Stack, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { packsMessages } from "./messages.ts";
import { PackTotals } from "./PackTotals.tsx";
import { PackTypes } from "./PackTypes.tsx";
import { SoldPacks } from "./SoldPacks.tsx";
import "./packs.css";

/** `/packs` (Owner): what is on sale, what guests are still owed, entries by Cashier and the sold packs with refunds. */
export function PacksPage() {
  const t = useT(packsMessages);
  const [refunds, setRefunds] = useState(0);
  return (
    <Stack gap={4}>
      <h1>{t("page.title")}</h1>
      <p className="ncf-muted">{t("page.intro")}</p>
      <PackTypes />
      <PackTotals refreshKey={refunds} />
      <SoldPacks onRefunded={() => setRefunds((n) => n + 1)} />
    </Stack>
  );
}

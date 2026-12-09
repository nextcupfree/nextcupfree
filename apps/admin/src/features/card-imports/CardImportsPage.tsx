import { Spinner, Stack, useT } from "@nextcupfree/ui";
import { useCallback, useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import type { ProgramEntity } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { CardImportList } from "./CardImportList.tsx";
import { cardImportsMessages } from "./messages.ts";
import { UploadSection } from "./UploadSection.tsx";
import "./card-imports.css";

/** `/card-imports` (Owner): upload old cards as rows with Claim links, then manage them. Free on every plan. */
export function CardImportsPage() {
  const t = useT(cardImportsMessages);
  const sdk = useSdk();
  const load = useCallback(async () => (await listAll<ProgramEntity>(sdk, "program")).items, [sdk]);
  const { state, reload } = useLoad(load, "programs");
  const [version, setVersion] = useState(0);

  return (
    <Stack gap={4}>
      <h1>{t("page.title")}</h1>
      <p className="ncf-muted">{t("page.intro")}</p>
      {state.status === "loading" ? <Spinner /> : null}
      {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
      {state.status === "ready" ? (
        <>
          <UploadSection programs={state.data} onImported={() => setVersion((v) => v + 1)} />
          <CardImportList programs={state.data} version={version} />
        </>
      ) : null}
    </Stack>
  );
}

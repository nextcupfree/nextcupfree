import { Spinner, Stack, useT } from "@nextcupfree/ui";
import { useCallback, useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import type { CodeBatchLinks, ProgramEntity } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { CodeBatchList } from "./CodeBatchList.tsx";
import { IssuedCodes } from "./IssuedCodes.tsx";
import { IssueSection } from "./IssueSection.tsx";
import { bagCodesMessages } from "./messages.ts";

/** `/bag-codes` (Owner): issue one-time codes for delivery and takeaway bags, print them, see and cancel the batches. */
export function BagCodesPage() {
  const t = useT(bagCodesMessages);
  const sdk = useSdk();
  const load = useCallback(async () => (await listAll<ProgramEntity>(sdk, "program")).items, [sdk]);
  const { state, reload } = useLoad(load, "programs");
  const [issued, setIssued] = useState<CodeBatchLinks | null>(null);

  // Only the sheets stay on the page: everything else would be printed with them.
  if (issued) return <IssuedCodes batch={issued} onClose={() => setIssued(null)} />;
  return (
    <Stack gap={4}>
      <h1>{t("page.title")}</h1>
      <p className="ncf-muted">{t("page.intro")}</p>
      {state.status === "loading" ? <Spinner /> : null}
      {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
      {state.status === "ready" ? (
        <>
          <IssueSection programs={state.data} onIssued={setIssued} />
          <CodeBatchList programs={state.data} />
        </>
      ) : null}
    </Stack>
  );
}

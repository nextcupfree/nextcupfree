import { Button, Card, Field, Notice, Stack, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCounterLabel } from "../../shared/counter-label.ts";
import { protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { mainCounter, programLabel } from "../../shared/programs.ts";
import type { CodeBatchLinks, ProgramEntity } from "../../shared/types.ts";
import { bagCodesMessages } from "./messages.ts";
import { codesPerSheet } from "./print-sheet.tsx";

/** A4 sheets to choose from; the protocol allows 480 codes (40 sheets) at once. */
const sheetOptions = [1, 2, 3, 5, 10, 20, 40];

/** Counters a Bag code can add to: a counter with cashback needs a receipt. */
function countersOf(program: ProgramEntity | undefined): string[] {
  return Object.entries(program?.counters ?? {})
    .filter(([, config]) => !config.earn)
    .map(([id]) => id);
}

function defaultCounter(program: ProgramEntity | undefined): string {
  const counters = countersOf(program);
  const main = program && mainCounter(program);
  return main && counters.includes(main) ? main : (counters[0] ?? "");
}

/** Program, number of sheets and the button that issues a Code batch. */
export function IssueSection({ programs, onIssued }: { programs: ProgramEntity[]; onIssued: (batch: CodeBatchLinks) => void }) {
  const t = useT(bagCodesMessages);
  const counterLabel = useCounterLabel();
  const sdk = useSdk();
  const keys = useIdempotencyKeys();
  const usable = programs.filter((p) => p.active && countersOf(p).length > 0);
  const [programId, setProgramId] = useState(usable[0]?.id ?? "");
  const [counter, setCounter] = useState(() => defaultCounter(usable[0]));
  const [sheets, setSheets] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const program = usable.find((p) => p.id === programId);
  if (!program) return <Notice tone="info">{t("issue.noProgram")}</Notice>;
  const counters = countersOf(program);

  const issue = async () => {
    const input = { programId: program.id, counter, count: sheets * codesPerSheet };
    setBusy(true);
    setError(null);
    try {
      const batch = await sdk.commands.codeBatchCreate(input, { idempotencyKey: keys.keyFor(input) });
      keys.settle();
      onIssued(batch);
    } catch (cause) {
      keys.settle(cause);
      if (import.meta.env.DEV) console.warn("[admin] issuing bag codes failed", protocolCode(cause));
      setError(cause);
      setBusy(false);
    }
  };

  return (
    <Card>
      <section aria-label={t("issue.title")}>
        <Stack gap={3}>
          <h2>{t("issue.title")}</h2>
          <Stack direction="row" gap={3} wrap>
            {usable.length > 1 ? (
              <Field label={t("issue.program")}>
                {(control) => (
                  <select
                    {...control}
                    className="ncf-input"
                    value={programId}
                    onChange={(event) => {
                      setProgramId(event.target.value);
                      setCounter(defaultCounter(usable.find((p) => p.id === event.target.value)));
                    }}
                  >
                    {usable.map((p) => (
                      <option key={p.id} value={p.id}>
                        {programLabel(p)}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            ) : null}
            {counters.length > 1 ? (
              <Field label={t("issue.counter")}>
                {(control) => (
                  <select {...control} className="ncf-input" value={counter} onChange={(event) => setCounter(event.target.value)}>
                    {counters.map((id) => (
                      <option key={id} value={id}>
                        {counterLabel(id)}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            ) : null}
            <Field label={t("issue.sheets")}>
              {(control) => (
                <select {...control} className="ncf-input" value={sheets} onChange={(event) => setSheets(Number(event.target.value))}>
                  {sheetOptions.map((n) => (
                    <option key={n} value={n}>
                      {t("issue.option", { count: n, codes: n * codesPerSheet })}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </Stack>
          <p className="ncf-muted">{t("issue.hint")}</p>
          {error ? <ErrorNotice error={error} messages={{ QUOTA_EXCEEDED: t("issue.quota") }} /> : null}
          <div>
            <Button onClick={() => void issue()} disabled={busy}>
              {t("issue.submit")}
            </Button>
          </div>
        </Stack>
      </section>
    </Card>
  );
}

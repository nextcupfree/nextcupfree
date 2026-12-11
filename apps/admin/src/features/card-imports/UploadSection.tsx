import { Button, Card, Field, Notice, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useMemo, useState, type ChangeEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { saveTextFile } from "../../shared/download.ts";
import { detailNumber, detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { mainCounter, programLabel } from "../../shared/programs.ts";
import type { CardImportLink, ProgramEntity } from "../../shared/types.ts";
import { amountLimit, maxRows, parseCardImportCsv, resultCsv, sampleCsv, type ParsedRow, type RowError } from "./csv.ts";
import { cardImportsMessages } from "./messages.ts";
import { useCounterLabel } from "../../shared/counter-label.ts";

const maxFileBytes = 1024 * 1024;
const csvType = "text/csv;charset=utf-8";

/** A row the server refused: index into the rows sent, with the server's limit for an amount. */
type ServerMark = { index: number; error: RowError; limit?: number };

function readText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsText(file, "utf-8");
  });
}

/** `rows.<i>.amount` / `rows.<i>.label` of a VALIDATION_FAILED, if the server names a row. */
function serverMark(error: unknown): ServerMark | undefined {
  if (protocolCode(error) !== "VALIDATION_FAILED") return undefined;
  const match = /^rows\.(\d+)\.(amount|label)$/.exec(detailString(error, "field") ?? "");
  if (!match) return undefined;
  const limit = detailNumber(error, "limit");
  return { index: Number(match[1]), error: match[2] === "label" ? "label" : "range", ...(limit !== undefined ? { limit } : {}) };
}

/** Upload block: Program and counter, the file, the preview with row errors, sending and the result file. */
export function UploadSection({ programs, onImported }: { programs: ProgramEntity[]; onImported: () => void }) {
  const t = useT(cardImportsMessages);
  const counterLabel = useCounterLabel();
  const sdk = useSdk();
  const keys = useIdempotencyKeys();
  const { formatNumber } = useFormatters();
  const active = programs.filter((p) => p.active);
  const [programId, setProgramId] = useState(active[0]?.id ?? "");
  const program = active.find((p) => p.id === programId);
  const [counter, setCounter] = useState(() => (active[0] ? (mainCounter(active[0]) ?? "") : ""));
  const [text, setText] = useState<string | null>(null);
  const [fileError, setFileError] = useState<"tooLarge" | "unreadable" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [mark, setMark] = useState<ServerMark | null>(null);
  const [result, setResult] = useState<CardImportLink[] | null>(null);

  const limit = program ? amountLimit(program, counter) : 0;
  const parsed = useMemo(() => (text === null ? null : parseCardImportCsv(text, limit)), [text, limit]);

  if (!program) return <Notice tone="info">{t("upload.noProgram")}</Notice>;
  const counters = Object.keys(program.counters);

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    setError(null);
    setMark(null);
    setFileError(null);
    setText(null);
    if (!file) return;
    if (file.size > maxFileBytes) {
      setFileError("tooLarge");
      return;
    }
    try {
      setText(await readText(file));
    } catch {
      setFileError("unreadable");
    }
  };

  const rows = parsed?.ok ? parsed.rows : [];
  const invalid = rows.filter((r) => r.errors.length > 0).length;
  const tooMany = rows.length > maxRows;

  const send = async () => {
    if (!parsed?.ok || invalid > 0 || tooMany) return;
    const input = { programId: program.id, counter, rows: rows.map((r) => ({ ...(r.label ? { label: r.label } : {}), amount: r.amount ?? 0 })) };
    setBusy(true);
    setError(null);
    setMark(null);
    try {
      const out = await sdk.commands.cardImportCreate(input, { idempotencyKey: keys.keyFor(input) });
      keys.settle();
      setResult(out.cardImports);
      onImported();
    } catch (cause) {
      keys.settle(cause);
      if (import.meta.env.DEV) console.warn("[admin] card import failed", protocolCode(cause));
      const m = serverMark(cause);
      if (m) setMark(m);
      else setError(cause);
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <Card>
        <section aria-label={t("result.title")}>
          <Stack gap={3}>
            <h2>{t("result.title")}</h2>
            <p>{t("result.done", { count: result.length })}</p>
            <Notice tone="warning">{t("result.onlyNow")}</Notice>
            <Stack direction="row" gap={2} wrap>
              <Button onClick={() => saveTextFile(`card-imports-${result[0]?.createdAt.slice(0, 10) ?? "links"}.csv`, resultCsv(result), csvType)}>
                {t("result.download")}
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setResult(null);
                  setText(null);
                }}
              >
                {t("result.another")}
              </Button>
            </Stack>
          </Stack>
        </section>
      </Card>
    );
  }

  return (
    <Card>
      <section aria-label={t("upload.title")}>
        <Stack gap={3}>
          <h2>{t("upload.title")}</h2>
          <Stack direction="row" gap={3} wrap>
            <Field label={t("upload.program")}>
              {(control) => (
                <select
                  {...control}
                  className="ncf-input"
                  value={programId}
                  onChange={(event) => {
                    const next = active.find((p) => p.id === event.target.value);
                    setProgramId(event.target.value);
                    setCounter(next ? (mainCounter(next) ?? "") : "");
                  }}
                >
                  {active.map((p) => (
                    <option key={p.id} value={p.id}>
                      {programLabel(p)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {counters.length > 1 ? (
              <Field label={t("upload.counter")}>
                {(control) => (
                  <select {...control} className="ncf-input" value={counter} onChange={(event) => setCounter(event.target.value)}>
                    {counters.map((c) => (
                      <option key={c} value={c}>
                        {counterLabel(c)}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            ) : null}
          </Stack>
          <Field label={t("upload.file")} hint={t("upload.fileHint")}>
            {(control) => <input {...control} type="file" accept=".csv,text/csv" onChange={(event) => void choose(event)} />}
          </Field>
          <p className="ncf-muted">{t("upload.labelHint")}</p>
          <div>
            <Button variant="ghost" onClick={() => saveTextFile("card-imports-sample.csv", sampleCsv, csvType)}>
              {t("upload.sample")}
            </Button>
          </div>
          {fileError ? <Notice tone="error">{t(fileError === "tooLarge" ? "upload.tooLarge" : "upload.unreadable")}</Notice> : null}
          {parsed && !parsed.ok ? (
            <Notice tone="error">{parsed.error === "columns" ? t("upload.columns", { line: parsed.line }) : t("upload.empty")}</Notice>
          ) : null}
          {rows.length > 0 ? <Preview rows={rows} limit={limit} mark={mark} /> : null}
          {tooMany ? <Notice tone="error">{t("upload.split")}</Notice> : null}
          {protocolCode(error) === "QUOTA_EXCEEDED" ? (
            <Notice tone="error">{t("upload.quota", { limit: formatNumber(detailNumber(error, "limit") ?? 10_000) })}</Notice>
          ) : error ? (
            <ErrorNotice error={error} onRetry={() => void send()} />
          ) : null}
          {rows.length > 0 ? (
            <div>
              <Button loading={busy} disabled={invalid > 0 || tooMany} onClick={() => void send()}>
                {t("upload.send", { count: rows.length })}
              </Button>
            </div>
          ) : null}
        </Stack>
      </section>
    </Card>
  );
}

function Preview({ rows, limit, mark }: { rows: ParsedRow[]; limit: number; mark: ServerMark | null }) {
  const t = useT(cardImportsMessages);
  const { formatNumber } = useFormatters();
  const invalid = rows.filter((r) => r.errors.length > 0).length;
  const sum = rows.reduce((total, r) => total + (r.amount ?? 0), 0);
  const message = (error: RowError, rowLimit = limit) =>
    error === "amount" ? t("error.amount") : error === "range" ? t("error.range", { limit: rowLimit }) : t("error.label");
  return (
    <Stack gap={2}>
      <p>
        {t("preview.total", { count: rows.length, sum: formatNumber(sum) })}
        {invalid > 0 ? ` · ${t("preview.errors", { count: invalid })}` : null}
      </p>
      <div className="ncf-card-imports__scroll">
        <table className="ncf-table" aria-label={t("preview.title")}>
          <thead>
            <tr>
              <th scope="col">{t("preview.n")}</th>
              <th scope="col">{t("preview.label")}</th>
              <th scope="col">{t("preview.amount")}</th>
              <th scope="col">{t("preview.error")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const errors = row.errors.map((e) => message(e));
              if (mark?.index === i) errors.push(message(mark.error, mark.limit));
              return (
                <tr key={row.n} className={errors.length > 0 ? "ncf-card-imports__bad" : undefined}>
                  <td>{row.n}</td>
                  <td>{row.label ?? ""}</td>
                  <td>{row.amount ?? ""}</td>
                  <td>{errors.join(" · ")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Stack>
  );
}

import type { GuestPackEntry } from "@nextcupfree/sdk";
import { Spinner, formatNumber, useFormatters, useLocale, useT } from "@nextcupfree/ui";
import { useEffect, useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { packsMessages } from "./messages.ts";

type Load = { entries?: GuestPackEntry[]; error?: unknown };

/** The latest entries of the card's packs, newest first; loaded again when `version` changes (a sale or a write-off). */
export function PackHistory({ customerId, version }: { customerId: string; version: string }) {
  const t = useT(packsMessages);
  const { locale } = useLocale();
  const { formatDate } = useFormatters();
  const sdk = useSdk();
  const [{ entries, error }, setLoad] = useState<Load>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    sdk.guest.packEntries(customerId).then(
      (answer) => active && setLoad({ entries: answer.entries }),
      (cause: unknown) => active && setLoad((current) => ({ ...current, error: cause })),
    );
    return () => {
      active = false;
    };
  }, [sdk, customerId, version, attempt]);

  const signed = (units: number) => `${units < 0 ? "−" : "+"}${formatNumber(Math.abs(units), locale)}`;
  const what = ({ kind, units }: GuestPackEntry) => (kind === "undo" ? t(units > 0 ? "entry.undoUse" : "entry.undoSale") : t(`entry.${kind}`));
  return (
    <>
      {error ? <ErrorNotice error={error} onRetry={() => setAttempt((n) => n + 1)} /> : null}
      {!entries && !error ? <Spinner /> : null}
      {entries ? (
        <ul className="ncf-packs__history" aria-label={t("packs.history")}>
          {entries.map((entry) => (
            <li key={entry.id}>
              <span>
                {what(entry)} {signed(entry.units)}, {entry.title}
              </span>
              <time className="ncf-muted" dateTime={entry.createdAt}>
                {formatDate(entry.createdAt)}
              </time>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

import { resolveMechanic } from "@nextcupfree/mechanics";
import { GuestMarker, useLocale, useT } from "@nextcupfree/ui";
import type { Customer, FeedScan, ProgramEntity } from "../../shared/types.ts";
import { scanFeedMessages } from "./messages.ts";
import { relativeTime } from "./relative-time.ts";

export type ScanCardProps = {
  scan: FeedScan;
  /** Latest known state of the scan's Customer (events update it after the scan). */
  customer: Customer;
  programs: ProgramEntity[];
  now: number;
  selected: boolean;
  onSelect: () => void;
};

/** One Scan in the feed: the Guest marker to match with the guest's screen, push state and balance. */
export function ScanCard({ scan, customer, programs, now, selected, onSelect }: ScanCardProps) {
  const t = useT(scanFeedMessages);
  const { locale } = useLocale();
  return (
    <button
      type="button"
      className={selected ? "ncf-scan-card ncf-scan-card--selected" : "ncf-scan-card"}
      aria-pressed={selected}
      aria-label={t("feed.select", { marker: customer.marker })}
      onClick={onSelect}
    >
      <span className="ncf-scan-card__head">
        <GuestMarker marker={customer.marker} />
        <time className="ncf-muted" dateTime={scan.scannedAt}>
          {relativeTime(scan.scannedAt, now, locale)}
        </time>
      </span>
      {customer.pushReady ? <span className="ncf-scan-card__push">{t("feed.pushReady")}</span> : null}
      {programs.map((program) => {
        const { AdminView } = resolveMechanic(program.mechanic);
        return <AdminView key={program.id} program={program} balances={customer.balances[program.id] ?? {}} />;
      })}
    </button>
  );
}

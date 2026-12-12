import { useT } from "@nextcupfree/ui";
import { Link } from "react-router";
import { feedbackMessages } from "./messages.ts";
import { average, isFew, lowShare, type Tally } from "./stats.ts";
import { useStatsFormat } from "./useStatsFormat.ts";

export type RatingRow = Tally & { key: string; label: string; to?: string | undefined };

/** Average, number of ratings and share of low ones per row; a row can open the filtered list. */
export function RatingTable({ header, rows }: { header: string; rows: readonly RatingRow[] }) {
  const t = useT(feedbackMessages);
  const { rating, percent, number } = useStatsFormat();
  return (
    <div className="ncf-rating-table">
      <table>
        <thead>
          <tr>
            <th scope="col">{header}</th>
            <th scope="col">{t("stats.average")}</th>
            <th scope="col">{t("stats.count")}</th>
            <th scope="col">{t("stats.low")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.to ? <Link to={row.to}>{row.label}</Link> : row.label}</th>
              <td>{rating(average(row))}</td>
              <td>
                {number(row.count)} {isFew(row) ? <span className="ncf-muted">{t("stats.few")}</span> : null}
              </td>
              <td>{percent(lowShare(row))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// The printed Bag codes: 12 different cards on every A4 page. Texts follow the `I18nProvider` around it
// (the print language); sizes are in shared/print.css.
import { QrCode, useFormatters, useT } from "@nextcupfree/ui";
import { bagCodesMessages } from "./messages.ts";

export const codesPerSheet = 12;

export type PrintSheetProps = { businessName: string; links: readonly string[]; expiresAt: string };

export function PrintSheets({ businessName, links, expiresAt }: PrintSheetProps) {
  const t = useT(bagCodesMessages);
  const { formatDate } = useFormatters();
  const pages = Array.from({ length: Math.ceil(links.length / codesPerSheet) }, (_, i) => links.slice(i * codesPerSheet, (i + 1) * codesPerSheet));
  return pages.map((page, index) => (
    <div key={page[0]} className="ncf-print-page ncf-print-page--bag-codes">
      {page.map((link, i) => (
        <div key={link} className="ncf-print-page__copy">
          <p className="ncf-print-page__business">{businessName}</p>
          <h2>{t("card.title")}</h2>
          <QrCode value={link} label={t("card.qrLabel", { number: index * codesPerSheet + i + 1 })} />
          <p className="ncf-print-page__url">{link.replace(/^https?:\/\//, "")}</p>
          <p>{t("card.expires", { date: formatDate(expiresAt, "date") })}</p>
        </div>
      ))}
    </div>
  ));
}

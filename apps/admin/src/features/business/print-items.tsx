// The print kit: what the Owner can print with one Register code. Every item fills one A4 page;
// texts follow the `I18nProvider` around it (the print language). Sizes are in shared/print.css.
import { QrCode, useT } from "@nextcupfree/ui";
import type { ReactNode } from "react";
import { guestScanUrl } from "../../shared/guest-url.ts";
import type { Register } from "../../shared/types.ts";
import { printMessages } from "./print-messages.ts";

export const printItemIds = ["sheet", "tent", "stickers", "insert", "phrase"] as const;
export type PrintItemId = (typeof printItemIds)[number];

export type PrintItemProps = {
  item: PrintItemId;
  businessName: string;
  locationName: string | undefined;
  register: Pick<Register, "name" | "code">;
};

type ItemProps = Omit<PrintItemProps, "item">;

export function PrintItem({ item, ...props }: PrintItemProps) {
  switch (item) {
    case "sheet":
      return <Sheet {...props} />;
    case "tent":
      return <Copies item="tent" count={2} copy={<TentFace {...props} />} />;
    case "stickers":
      return <Copies item="stickers" count={12} copy={<Sticker {...props} />} />;
    case "insert":
      return <Copies item="insert" count={4} copy={<Insert {...props} />} />;
    case "phrase":
      return <Copies item="phrase" count={4} copy={<Phrase {...props} />} />;
  }
}

/** One A4 page of equal copies; a screen reader hears only the first one. */
function Copies({ item, count, copy }: { item: PrintItemId; count: number; copy: ReactNode }) {
  return (
    <div className={`ncf-print-page ncf-print-page--${item}`}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="ncf-print-page__copy" aria-hidden={index > 0 || undefined}>
          {copy}
        </div>
      ))}
    </div>
  );
}

function RegisterQr({ register, size }: { register: ItemProps["register"]; size?: number }) {
  const t = useT(printMessages);
  return <QrCode value={guestScanUrl(register.code)} label={t("print.qrLabel", { name: register.name })} {...(size ? { size } : {})} />;
}

/** The link under the QR code, for a guest whose camera does not read it. */
function shownUrl(register: ItemProps["register"]): string {
  return guestScanUrl(register.code).replace(/^https?:\/\//, "");
}

function Sheet({ businessName, locationName, register }: ItemProps) {
  const t = useT(printMessages);
  return (
    <article className="ncf-print__sheet">
      <h1>{businessName}</h1>
      <p className="ncf-print__place">{[locationName, register.name].filter(Boolean).join(" · ")}</p>
      <RegisterQr register={register} size={480} />
      <p className="ncf-print__instruction">{t("print.instruction")}</p>
      <p className="ncf-print__url">{shownUrl(register)}</p>
    </article>
  );
}

function TentFace({ businessName, register }: ItemProps) {
  const t = useT(printMessages);
  return (
    <>
      <div className="ncf-print-page__code">
        <RegisterQr register={register} />
        <p className="ncf-print-page__url">{shownUrl(register)}</p>
      </div>
      <div className="ncf-print-page__text">
        <p className="ncf-print-page__business">{businessName}</p>
        <h2>{t("tent.title")}</h2>
        <p>{t("print.instruction")}</p>
      </div>
    </>
  );
}

function Sticker({ businessName, register }: ItemProps) {
  const t = useT(printMessages);
  return (
    <>
      <p className="ncf-print-page__business">{businessName}</p>
      <RegisterQr register={register} />
      <p>{t("sticker.text")}</p>
      <p className="ncf-print-page__url">{register.code}</p>
    </>
  );
}

function Insert({ businessName, register }: ItemProps) {
  const t = useT(printMessages);
  return (
    <>
      <h2>{t("insert.title")}</h2>
      <p className="ncf-print-page__business">{businessName}</p>
      <RegisterQr register={register} />
      <p className="ncf-print-page__url">{shownUrl(register)}</p>
      <p>{t("insert.text")}</p>
      <p>{t("insert.next")}</p>
    </>
  );
}

function Phrase({ businessName }: ItemProps) {
  const t = useT(printMessages);
  return (
    <>
      <p className="ncf-print-page__business">{businessName}</p>
      <h2>{t("phrase.title")}</h2>
      <p className="ncf-print-page__phrase">{t("phrase.text")}</p>
      <p>{t("phrase.next")}</p>
      <p>{t("phrase.push")}</p>
    </>
  );
}

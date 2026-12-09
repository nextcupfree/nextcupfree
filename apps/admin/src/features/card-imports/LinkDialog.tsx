import { Button, Notice, QrCode, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useEffect, useId, useRef, useState } from "react";
import type { CardImportLink } from "../../shared/types.ts";
import { cardImportsMessages } from "./messages.ts";

/** A new Claim link: the link, «Копировать» and a QR code. The link lives only in this dialog. */
export function LinkDialog({ link, onClose }: { link: CardImportLink; onClose: () => void }) {
  const t = useT(cardImportsMessages);
  const { formatDate } = useFormatters();
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [copy, setCopy] = useState<"done" | "failed" | null>(null);
  const url = link.claimUrl ?? "";

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }, []);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopy("done");
    } catch {
      input.current?.select();
      setCopy("failed");
    }
  };

  return (
    <dialog
      ref={ref}
      className="ncf-confirm ncf-card-imports__dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <Stack gap={3}>
        <h2 id={titleId}>{t("link.title", { label: link.label ?? t("list.noLabel") })}</h2>
        <Stack direction="row" gap={2} align="end" wrap>
          <label className="ncf-field ncf-card-imports__link">
            <span className="ncf-field__label">{t("link.field")}</span>
            <input ref={input} className="ncf-input" readOnly value={url} onFocus={(event) => event.currentTarget.select()} />
          </label>
          <Button variant="secondary" onClick={() => void copyLink()}>
            {t("link.copy")}
          </Button>
        </Stack>
        {copy === "done" ? <Notice tone="success">{t("link.copied")}</Notice> : null}
        {copy === "failed" ? <Notice tone="warning">{t("link.copyFailed")}</Notice> : null}
        <QrCode value={url} label={t("link.qr")} size={200} />
        <p>{t("link.expires", { date: formatDate(link.expiresAt) })}</p>
        <Stack direction="row" justify="end">
          <Button variant="ghost" onClick={onClose}>
            {t("link.close")}
          </Button>
        </Stack>
      </Stack>
    </dialog>
  );
}

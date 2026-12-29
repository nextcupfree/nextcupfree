import { Button, coreMessages, Field, I18nProvider, locales, Notice, Stack, useLocale, useT, type Locale } from "@nextcupfree/ui";
import { useCallback, useEffect, useState } from "react";
import { useBeforeUnload, useBlocker } from "react-router";
import { useSignedIn } from "../../app/session.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import type { CodeBatchLinks } from "../../shared/types.ts";
import { bagCodesMessages } from "./messages.ts";
import { PrintSheets } from "./print-sheet.tsx";
import "../../shared/print.css";

/** The codes just issued: the only moment they can be printed, so leaving without printing asks first. */
export function IssuedCodes({ batch, onClose }: { batch: CodeBatchLinks; onClose: () => void }) {
  const t = useT(bagCodesMessages);
  const tCore = useT(coreMessages);
  const { business } = useSignedIn();
  const { locale } = useLocale();
  const { confirm, dialog } = useConfirm();
  const [printed, setPrinted] = useState(false);
  const [pickedLocale, setPickedLocale] = useState<Locale>();
  const printLocale = pickedLocale ?? locale;

  const mayLeave = useCallback(
    () => confirm({ title: t("leave.title"), message: t("leave.body"), confirmLabel: t("leave.confirm"), danger: true }),
    [confirm, t],
  );
  const blocker = useBlocker(!printed);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    void mayLeave().then((ok) => (ok ? blocker.proceed() : blocker.reset()));
    // One question per blocked navigation.
  }, [blocker.state]);
  useBeforeUnload(
    useCallback(
      (event) => {
        if (!printed) event.preventDefault();
      },
      [printed],
    ),
  );

  const print = () => {
    window.print();
    setPrinted(true);
  };
  const close = async () => {
    if (printed || (await mayLeave())) onClose();
  };

  return (
    <div className="ncf-print">
      <div className="ncf-print__controls">
        <Stack gap={3}>
          <h1>{t("issued.title", { count: batch.links.length })}</h1>
          <Notice tone="warning">{t("issued.onlyNow")}</Notice>
          <Stack direction="row" gap={2} justify="between" wrap>
            <Button variant="ghost" onClick={() => void close()}>
              {t("issued.back")}
            </Button>
            <Button onClick={print}>{t("issued.print")}</Button>
          </Stack>
          <Field label={t("issued.language")}>
            {(control) => (
              <select {...control} className="ncf-input" value={printLocale} onChange={(event) => setPickedLocale(event.target.value as Locale)}>
                {locales.map((option) => (
                  <option key={option} value={option} lang={option}>
                    {tCore(`language.${option}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <p className="ncf-muted">{t("issued.hint")}</p>
        </Stack>
      </div>
      <div className="ncf-print__preview" lang={printLocale}>
        <I18nProvider locale={printLocale}>
          <PrintSheets businessName={business.name} links={batch.links} expiresAt={batch.expiresAt} />
        </I18nProvider>
      </div>
      {dialog}
    </div>
  );
}

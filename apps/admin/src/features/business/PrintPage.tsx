import { Button, coreMessages, Field, I18nProvider, locales, Spinner, Stack, useLocale, useT, type Locale } from "@nextcupfree/ui";
import { useCallback, useState } from "react";
import { Link, useParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import type { Location, Register } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { PrintItem, printItemIds, type PrintItemId } from "./print-items.tsx";
import { printMessages } from "./print-messages.ts";
import "../../shared/print.css";

/** `/registers/:registerId/print` (Owner): the print kit with the Register's QR code. */
export function PrintPage() {
  const t = useT(printMessages);
  const tCore = useT(coreMessages);
  const sdk = useSdk();
  const { business } = useSignedIn();
  const { locale } = useLocale();
  const { registerId = "" } = useParams();
  const [item, setItem] = useState<PrintItemId>("sheet");
  // Guests may read another language than the Owner; until a pick the print follows the UI language.
  const [pickedLocale, setPickedLocale] = useState<Locale>();
  const printLocale = pickedLocale ?? locale;
  const load = useCallback(async () => {
    const register = (await sdk.entities.get("register", registerId)) as Register;
    const location = await sdk.entities.get("location", register.locationId).then(
      (l) => l as Location,
      () => undefined,
    );
    return { register, location };
  }, [sdk, registerId]);
  const { state, reload } = useLoad(load, "print", registerId);

  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  const { register, location } = state.data;
  return (
    <div className="ncf-print">
      <div className="ncf-print__controls">
        <Stack gap={3}>
          <Stack direction="row" gap={2} justify="between" wrap>
            <Link className="ncf-button ncf-button--ghost ncf-button-link" to="/setup">
              {t("print.back")}
            </Link>
            <Button onClick={() => window.print()}>{t("print.print")}</Button>
          </Stack>
          <Stack direction="row" gap={3} wrap>
            <Field label={t("print.item")}>
              {(control) => (
                <select {...control} className="ncf-input" value={item} onChange={(event) => setItem(event.target.value as PrintItemId)}>
                  {printItemIds.map((id) => (
                    <option key={id} value={id}>
                      {t(`item.${id}`)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={t("print.language")}>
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
          </Stack>
          <div>
            <p className="ncf-muted">{t("hint.paper")}</p>
            {item === "sheet" ? null : <p className="ncf-muted">{t(`hint.${item}`)}</p>}
            {item === "insert" ? <Link to="/bag-codes">{t("insert.codes")}</Link> : null}
          </div>
        </Stack>
      </div>
      <div className="ncf-print__preview" lang={printLocale}>
        <I18nProvider locale={printLocale}>
          <PrintItem item={item} businessName={business.name} locationName={location?.name} register={register} />
        </I18nProvider>
      </div>
    </div>
  );
}

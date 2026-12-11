import { Button, QrCode, Spinner, Stack, useT } from "@nextcupfree/ui";
import { useCallback } from "react";
import { Link, useParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { guestScanUrl } from "../../shared/guest-url.ts";
import type { Location, Register } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { businessMessages } from "./messages.ts";
import "./print.css";

/** `/registers/:registerId/print` (Owner): the Register's QR code for the counter. */
export function PrintPage() {
  const t = useT(businessMessages);
  const sdk = useSdk();
  const { business } = useSignedIn();
  const { registerId = "" } = useParams();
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
  const url = guestScanUrl(register.code);
  return (
    <div className="ncf-print">
      <Stack direction="row" gap={2} justify="between" wrap className="ncf-print__actions">
        <Link className="ncf-button ncf-button--ghost ncf-button-link" to="/setup">
          {t("print.back")}
        </Link>
        <Button onClick={() => window.print()}>{t("print.print")}</Button>
      </Stack>
      <article className="ncf-print__sheet">
        <h1>{business.name}</h1>
        <p className="ncf-print__place">{[location?.name, register.name].filter(Boolean).join(" · ")}</p>
        <QrCode value={url} label={t("print.qrLabel", { name: register.name })} size={480} />
        <p className="ncf-print__instruction">{t("print.instruction")}</p>
        <p className="ncf-print__url">{url.replace(/^https?:\/\//, "")}</p>
      </article>
    </div>
  );
}

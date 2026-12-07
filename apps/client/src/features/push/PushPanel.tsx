import { Button, Card, Notice, Stack, Switch, useT } from "@nextcupfree/ui";
import { useId, useMemo, useState, type ReactNode } from "react";
import { useMeta } from "../../app/meta-context.tsx";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCardsActions } from "../../shared/cards-store.tsx";
import { describeError, errorCode } from "../../shared/errors.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { currentPlatformEnv, inAppBrowser, pushSupport, type PlatformEnv } from "../../shared/platform.ts";
import type { GuestCard } from "../../shared/types.ts";
import { consentMessages, consentTextKey } from "./consent.ts";
import { pushMessages } from "./messages.ts";
import { enablePush, PushSetupError } from "./subscribe.ts";
import "./push.css";

export type PushPanelProps = {
  card: GuestCard;
  /** Shown instead of the button in an iOS browser tab (install to the Home Screen first, ADR-0008). */
  installPanel?: ReactNode;
  /** Tests pass a fixed platform. */
  env?: PlatformEnv;
};

function permissionState(): NotificationPermission | "unsupported" {
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

/** Push call to action and the per-Business Marketing consent switch on the card. */
export function PushPanel({ card, installPanel, env: fixedEnv }: PushPanelProps) {
  const t = useT(pushMessages);
  const env = useMemo(() => fixedEnv ?? currentPlatformEnv(), [fixedEnv]);
  const { customer, business } = card;

  if (inAppBrowser(env)) return null;
  if (customer.pushReady) return <ConsentSwitch card={card} />;

  const support = pushSupport(env);
  let body: ReactNode;
  if (support === "needs-install") body = installPanel ?? null;
  else if (support === "update-ios") body = <Notice tone="warning">{t("push.updateIos")}</Notice>;
  else if (support === "unsupported") body = <Notice tone="warning">{t("push.unavailable")}</Notice>;
  else body = <EnablePush businessId={business.id} businessName={business.name} consented={card.marketingConsent} />;

  return (
    <>
      <Card>
        <Stack gap={3}>
          <h2 className="ncf-push__title">{t("push.title")}</h2>
          <p className="ncf-muted">{t("push.why")}</p>
          {body}
        </Stack>
      </Card>
      {/* Consent outlives a dead subscription: it can still be withdrawn here. */}
      {card.marketingConsent ? <ConsentSwitch card={card} /> : null}
    </>
  );
}

function EnablePush({ businessId, businessName, consented }: { businessId: string; businessName: string; consented: boolean }) {
  const t = useT(pushMessages);
  const tc = useT(consentMessages);
  const sdk = useSdk();
  const { meta } = useMeta();
  const { dispatch } = useCardsActions();
  const checkboxId = useId();
  const [agreed, setAgreed] = useState(consented);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [permission, setPermission] = useState(permissionState);

  if (meta && !meta.vapidPublicKey) return <Notice>{t("push.serverUnavailable")}</Notice>;
  if (permission === "denied") return <Notice tone="warning">{t("push.denied")}</Notice>;

  const enable = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const vapidPublicKey = meta ? meta.vapidPublicKey : (await sdk.meta()).vapidPublicKey;
      const { cards } = await enablePush(sdk, { businessId, vapidPublicKey, withConsent: !consented });
      dispatch({ type: "loaded", cards });
    } catch (error) {
      if (import.meta.env.DEV) console.warn("[client/push] subscribe failed", error instanceof PushSetupError ? error.kind : errorCode(error));
      setFailure(error);
    } finally {
      setPermission(permissionState());
      setBusy(false);
    }
  };

  return (
    <Stack gap={3} align="start">
      {consented ? null : (
        <label className="ncf-push__consent" htmlFor={checkboxId}>
          <input id={checkboxId} type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
          <span>{tc(consentTextKey, { business: businessName })}</span>
        </label>
      )}
      <Button disabled={!agreed} loading={busy} onClick={() => void enable()}>
        {permission === "granted" && !consented ? t("push.agree") : t("push.enable")}
      </Button>
      {failure ? <PushFailure error={failure} /> : null}
    </Stack>
  );
}

function PushFailure({ error }: { error: unknown }) {
  const t = useT(pushMessages);
  if (error instanceof PushSetupError) {
    if (error.kind === "denied") return <Notice tone="warning">{t("push.denied")}</Notice>;
    if (error.kind === "dismissed") return <Notice>{t("push.dismissed")}</Notice>;
    if (error.kind === "no-key") return <Notice>{t("push.serverUnavailable")}</Notice>;
    return <Notice tone="error">{t("push.failed")}</Notice>;
  }
  if (describeError(error).unavailable) return <Notice>{t("push.serverUnavailable")}</Notice>;
  return <ErrorNotice error={error} />;
}

/** Marketing consent of one Business with a confirmed withdrawal; also used in settings. */
export function ConsentSwitch({ card }: { card: GuestCard }) {
  const t = useT(pushMessages);
  const sdk = useSdk();
  const { refresh } = useCardsActions();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const withdraw = async () => {
    setBusy(true);
    setError(null);
    try {
      await sdk.guest.withdrawConsent(card.business.id);
      setConfirming(false);
      await refresh();
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Stack gap={3}>
        {card.customer.pushReady ? <p className="ncf-push__on">{t("push.on")}</p> : null}
        <Switch
          label={t("push.consentSwitch", { business: card.business.name })}
          checked={card.marketingConsent && !confirming}
          disabled={busy || !card.marketingConsent}
          onChange={(checked) => setConfirming(!checked)}
        />
        {confirming ? (
          <Notice tone="warning">
            <Stack gap={2} align="start">
              <span>{t("push.withdrawConfirm")}</span>
              <Stack direction="row" gap={2} wrap>
                <Button variant="danger" loading={busy} onClick={() => void withdraw()}>
                  {t("push.withdraw")}
                </Button>
                <Button variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>
                  {t("push.keep")}
                </Button>
              </Stack>
            </Stack>
          </Notice>
        ) : null}
        {error ? <ErrorNotice error={error} /> : null}
      </Stack>
    </Card>
  );
}

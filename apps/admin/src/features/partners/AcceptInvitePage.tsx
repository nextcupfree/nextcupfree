import { Button, Notice, Spinner, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession } from "../../app/session.tsx";
import { detailNumber, detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { PlanLink } from "../../shared/PlanLock.tsx";
import { rememberReturnPath } from "../../shared/return-path.ts";
import type { PartnerInvitePreview } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { partnersMessages } from "./messages.ts";
import { PartnerLogo } from "./PartnerLogo.tsx";
import "./partners.css";

/** Navigation state of `/partners` after an accept: the page greets the new partner. */
export type PartnersNavigationState = { accepted?: string } | null;

/**
 * `/partners/accept?token=…` — a Partner invite of another business. An Owner sees the inviting
 * business and accepts; a signed-out visitor signs in first and comes back here.
 */
export function AcceptInvitePage() {
  const t = useT(partnersMessages);
  const { state, refresh } = useSession();
  const { pathname, search } = useLocation();
  const token = new URLSearchParams(search).get("token") ?? "";

  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={() => void refresh()} />;
  if (state.status === "anonymous") return <SignInFirst path={`${pathname}${search}`} />;
  if (state.staff.role !== "owner") return <Frame notice={<Notice tone="info">{t("accept.ownerOnly")}</Notice>} />;
  if (token === "") return <Frame notice={<Notice tone="warning">{t("accept.unknown")}</Notice>} />;
  return <Invite token={token} />;
}

/** Remembers this page for after sign-in (`/` opens it), then goes to sign-in. */
function SignInFirst({ path }: { path: string }) {
  const navigate = useNavigate();
  useEffect(() => {
    rememberReturnPath(path);
    void navigate("/sign-in", { replace: true });
  }, [path, navigate]);
  return <Spinner />;
}

function Frame({ notice, children }: { notice?: ReactNode; children?: ReactNode }) {
  const t = useT(partnersMessages);
  return (
    <Stack gap={3} className="ncf-partner-accept">
      <h1>{t("accept.title")}</h1>
      {children}
      {notice}
    </Stack>
  );
}

function Invite({ token }: { token: string }) {
  const t = useT(partnersMessages);
  const { formatDate } = useFormatters();
  const sdk = useSdk();
  const navigate = useNavigate();
  const keys = useIdempotencyKeys();
  const load = useCallback(() => sdk.partners.previewInvite(token), [sdk, token]);
  const { state, reload } = useLoad<PartnerInvitePreview>(load, "partner invite");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") {
    if (protocolCode(state.error) === "NOT_FOUND") return <Frame notice={<Notice tone="warning">{t("accept.unknown")}</Notice>} />;
    return <Frame notice={<ErrorNotice error={state.error} onRetry={reload} />} />;
  }
  const { business, expiresAt } = state.data;
  const name = business.name;

  const accept = async () => {
    setBusy(true);
    setError(null);
    const idempotencyKey = keys.keyFor(token);
    try {
      await sdk.partners.acceptInvite(token, { idempotencyKey });
      keys.settle();
      void navigate("/partners", { state: { accepted: name } satisfies PartnersNavigationState });
    } catch (cause) {
      keys.settle(cause);
      if (import.meta.env.DEV && refusalOf(cause) === undefined) console.warn("[admin] partner invite accept failed", errorCode(cause));
      setError(cause);
      setBusy(false);
    }
  };

  const refusal = error === null ? undefined : refusalOf(error);
  // A link that no longer works, our own or an existing partnership cannot be accepted again.
  const final = refusal === "unknown" || refusal === "own" || refusal === "exists" || refusal === "ownerOnly";
  const notice = (() => {
    if (error === null) return null;
    switch (refusal) {
      case "unknown":
        return <Notice tone="warning">{t("accept.unknown")}</Notice>;
      case "own":
        return <Notice tone="warning">{t("accept.own")}</Notice>;
      case "exists":
        return (
          <Notice tone="info">
            {t("accept.exists", { name })} <Link to="/partners">{t("accept.toPartners")}</Link>
          </Notice>
        );
      case "ownerOnly":
        return <Notice tone="info">{t("accept.ownerOnly")}</Notice>;
      case "partnerQuota":
        return <Notice tone="warning">{t("accept.partnerQuota", { name })}</Notice>;
      case "quota": {
        const limit = detailNumber(error, "limit");
        return (
          <Notice tone="warning">
            {limit === undefined ? t("accept.quotaNoLimit") : t("accept.quota", { limit })} <PlanLink />
          </Notice>
        );
      }
      default:
        return <ErrorNotice error={error} />;
    }
  })();

  return (
    <Frame notice={notice}>
      <Stack direction="row" gap={3} align="center">
        <PartnerLogo business={business} />
        <h2>{name}</h2>
      </Stack>
      <p>{t("accept.intro", { name })}</p>
      <p className="ncf-muted">{t("accept.expires", { date: formatDate(expiresAt) })}</p>
      {final ? null : (
        <div>
          <Button loading={busy} onClick={() => void accept()}>
            {t("accept.submit")}
          </Button>
        </div>
      )}
    </Frame>
  );
}

type Refusal = "unknown" | "own" | "exists" | "quota" | "partnerQuota" | "ownerOnly";

/** The refusals of `partnerInvite.accept` (docs/protocol.md, «Партнёры»); `undefined` for any other error. */
function refusalOf(error: unknown): Refusal | undefined {
  const code = protocolCode(error);
  if (code === "NOT_FOUND") return "unknown";
  if (code === "FORBIDDEN") return "ownerOnly";
  if (code === "QUOTA_EXCEEDED") return detailString(error, "side") === "partner" ? "partnerQuota" : "quota";
  if (code !== "VALIDATION_FAILED") return undefined;
  const reason = detailString(error, "reason");
  return reason === "unknown" || reason === "own" || reason === "exists" ? reason : undefined;
}

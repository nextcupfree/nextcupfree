import { Notice, Spinner, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useEffect, useRef, useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession } from "../../app/session.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import type { PlanPayment } from "../../shared/types.ts";
import { planMessages } from "./messages.ts";

type State =
  | { status: "checking"; payment?: PlanPayment }
  | { status: "succeeded" | "canceled"; payment: PlanPayment }
  | { status: "timeout" }
  | { status: "error"; error: unknown };

type Props = {
  /** The Plan payment the provider sent the Owner back with (`/plan?payment=<id>`). */
  id: string;
  /** How often a pending payment is checked. */
  intervalMs?: number;
  /** When to stop checking a payment that is still pending. */
  timeoutMs?: number;
  /** Called once the payment is settled (after the session is refreshed on success). */
  onDone: (status: "succeeded" | "canceled") => void;
};

/** The outcome of a payment after the return from the provider's page: checks until it settles. */
export function PaymentReturn({ id, intervalMs = 2_000, timeoutMs = 60_000, onDone }: Props) {
  const t = useT(planMessages);
  const { formatDate } = useFormatters();
  const sdk = useSdk();
  const { refresh } = useSession();
  const [state, setState] = useState<State>({ status: "checking" });
  const [attempt, setAttempt] = useState(0);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    const check = async () => {
      try {
        const payment = (await sdk.entities.get("plan-payment", id)) as PlanPayment;
        if (cancelled) return;
        if (payment.status === "pending") {
          if (Date.now() - started >= timeoutMs) {
            setState({ status: "timeout" });
            return;
          }
          setState({ status: "checking", payment });
          timer = setTimeout(() => void check(), intervalMs);
          return;
        }
        setState({ status: payment.status, payment });
        if (payment.status === "succeeded") await refresh();
        if (!cancelled) done.current(payment.status);
      } catch (error) {
        if (cancelled) return;
        if (import.meta.env.DEV) console.warn("[admin] plan payment check failed", errorCode(error));
        setState({ status: "error", error });
      }
    };
    void check();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sdk, refresh, id, intervalMs, timeoutMs, attempt]);

  const retry = () => {
    setState({ status: "checking" });
    setAttempt((n) => n + 1);
  };

  switch (state.status) {
    case "checking":
      return (
        <Notice tone="info">
          <Stack direction="row" gap={2} align="center" wrap>
            <Spinner />
            <span>{t("return.pending")}</span>
            {state.payment?.confirmationUrl ? <a href={state.payment.confirmationUrl}>{t("return.back")}</a> : null}
          </Stack>
        </Notice>
      );
    case "succeeded":
      return <Notice tone="success">{t("return.succeeded", { date: state.payment.paidUntil ? formatDate(state.payment.paidUntil) : "" })}</Notice>;
    case "canceled":
      return <Notice tone="warning">{t("return.canceled")}</Notice>;
    case "timeout":
      return <Notice tone="warning">{t("return.timeout")}</Notice>;
    case "error":
      return <ErrorNotice error={state.error} onRetry={retry} />;
  }
}

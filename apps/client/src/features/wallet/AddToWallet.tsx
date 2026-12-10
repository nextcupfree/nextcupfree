import { Button, Notice, Stack, useT } from "@nextcupfree/ui";
import { useId, useMemo, useRef, useState } from "react";
import { useMeta } from "../../app/meta-context.tsx";
import { useSdk } from "../../app/sdk-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { describeError, errorCode } from "../../shared/errors.ts";
import { leaveTo } from "../../shared/leave.ts";
import { currentPlatformEnv, inAppBrowser, type PlatformEnv } from "../../shared/platform.ts";
import type { GuestCard, Program, WalletProviderId } from "../../shared/types.ts";
import { walletProvidersFor } from "./add-to-wallet.ts";
import { walletMessages } from "./messages.ts";

export type AddToWalletProps = {
  card: GuestCard;
  /** Fixed browser snapshot (tests); the current browser otherwise. */
  env?: PlatformEnv;
};

type Pending = { provider: WalletProviderId; programId: string; key: string };

/** «Add to Apple Wallet / Google Wallet» for each active Program of the card (docs/protocol.md «Карты в Wallet»). */
export function AddToWallet({ card, env: fixedEnv }: AddToWalletProps) {
  const t = useT(walletMessages);
  const sdk = useSdk();
  const { meta } = useMeta();
  const headingId = useId();
  const env = useMemo(() => fixedEnv ?? currentPlatformEnv(), [fixedEnv]);
  const pending = useRef<Pending | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const providers = walletProvidersFor(env, meta?.walletProviders ?? []);
  const programs = card.programs.filter((program) => program.active);
  if (providers.length === 0 || programs.length === 0) return null;

  const add = async (provider: WalletProviderId, programId: string) => {
    const same = pending.current?.provider === provider && pending.current.programId === programId;
    if (!same) pending.current = { provider, programId, key: crypto.randomUUID() };
    const key = pending.current?.key ?? crypto.randomUUID();
    setBusy(`${provider}:${programId}`);
    setError(null);
    try {
      const link = await sdk.guest.addWalletPass(card.customer.id, { programId, provider }, { idempotencyKey: key });
      pending.current = null;
      leaveTo(link.url);
    } catch (cause) {
      if (!describeError(cause).retryable) pending.current = null;
      if (import.meta.env.DEV) console.warn("[client/wallet] add failed", provider, errorCode(cause));
      setError(cause);
    } finally {
      setBusy(null);
    }
  };

  const label = (provider: WalletProviderId, program: Program, index: number) => {
    const button = t(provider === "apple" ? "wallet.apple" : "wallet.google");
    if (programs.length === 1) return button;
    return t("wallet.forProgram", { button, program: programLabel(program, index) });
  };

  const programLabel = (program: Program, index: number) => {
    if (program.mechanic === "stamps") return t("wallet.program.stamps");
    if (program.mechanic === "points") return t("wallet.program.points");
    return t("wallet.program.other", { n: index + 1 });
  };

  return (
    <section className="ncf-wallet" aria-labelledby={headingId}>
      <Stack gap={2}>
        <h2 id={headingId}>{t("wallet.title")}</h2>
        {inAppBrowser(env) ? (
          <p className="ncf-muted">{t("wallet.inApp")}</p>
        ) : (
          <>
            <p className="ncf-muted">{t("wallet.hint")}</p>
            <Stack gap={2} align="start">
              {programs.flatMap((program, index) =>
                providers.map((provider) => (
                  <Button
                    key={`${provider}:${program.id}`}
                    variant="secondary"
                    loading={busy === `${provider}:${program.id}`}
                    disabled={busy !== null && busy !== `${provider}:${program.id}`}
                    onClick={() => void add(provider, program.id)}
                  >
                    {label(provider, program, index)}
                  </Button>
                )),
              )}
            </Stack>
            {error ? errorCode(error) === "NOT_FOUND" ? <Notice tone="info">{t("wallet.unavailable")}</Notice> : <ErrorNotice error={error} /> : null}
          </>
        )}
      </Stack>
    </section>
  );
}

import { formatUnits } from "@nextcupfree/mechanics";
import type { ReferralLink } from "@nextcupfree/sdk";
import { Button, Notice, Stack, useLocale, useT } from "@nextcupfree/ui";
import { useRef, useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import type { GuestCard } from "../../shared/types.ts";
import { cardMessages } from "./messages.ts";
import { referralProgramOf } from "./referral.ts";

type Shared = { status: "idle" } | { status: "copied" } | { status: "failed"; error: unknown };

const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

/** «Пригласить друга»: the bonuses of the program and the guest's Referral link, fetched on the first tap. */
export function InviteFriend({ card }: { card: GuestCard }) {
  const t = useT(cardMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const links = useRef(new Map<string, Promise<ReferralLink>>());
  const [shared, setShared] = useState<Shared>({ status: "idle" });
  const program = referralProgramOf(card);
  if (!program) return null;
  const { referral } = program;
  const units = (count: number) => formatUnits(locale, program, count);
  const customerId = card.customer.id;

  const linkOf = () => {
    let request = links.current.get(customerId);
    if (!request) {
      request = sdk.guest.referralLink(customerId);
      links.current.set(customerId, request);
      // A failed request is asked again on the next tap.
      request.catch(() => links.current.delete(customerId));
    }
    return request;
  };

  const invite = async () => {
    setShared({ status: "idle" });
    try {
      const { url } = await linkOf();
      const text = t("invite.shareText", { business: card.business.name });
      if (typeof navigator.share === "function") {
        try {
          await navigator.share({ title: card.business.name, text, url });
          return;
        } catch (error) {
          if (isAbort(error)) return;
        }
      }
      await navigator.clipboard.writeText(url);
      setShared({ status: "copied" });
    } catch (error) {
      if (import.meta.env.DEV) console.warn("[client/invite] referral link failed", errorCode(error));
      setShared({ status: "failed", error });
    }
  };

  return (
    <section className="ncf-invite" aria-label={t("invite.button")}>
      <Stack gap={2}>
        <p className="ncf-invite__text">
          {referral.friendBonus > 0
            ? t("invite.bonuses", { referrer: units(referral.referrerBonus), friend: units(referral.friendBonus) })
            : t("invite.bonusReferrer", { referrer: units(referral.referrerBonus) })}
        </p>
        <Button variant="secondary" onClick={() => void invite()}>
          {t("invite.button")}
        </Button>
        {shared.status === "copied" ? <Notice tone="success">{t("invite.copied")}</Notice> : null}
        {shared.status === "failed" ? (
          <ErrorNotice error={shared.error} messages={{ FEATURE_NOT_IN_PLAN: t("invite.unavailable"), VALIDATION_FAILED: t("invite.unavailable") }} />
        ) : null}
      </Stack>
    </section>
  );
}

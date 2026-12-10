import { formatUnits } from "@nextcupfree/mechanics";
import { Button, Stack, useLocale, useT, type Locale } from "@nextcupfree/ui";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useCards } from "../../shared/cards-store.tsx";
import type { GuestCard, GuestSurvey, SurveyReward } from "../../shared/types.ts";
import { cardMessages } from "./messages.ts";

// The prompt is loaded on first use: most visits never open it.
const SurveyPrompt = lazy(async () => ({ default: (await import("./SurveyPrompt.tsx")).SurveyPrompt }));

/** «2 отметки» in the units of the reward's program; a plain number when the card does not show that program. */
function rewardUnits(card: GuestCard, reward: SurveyReward, locale: Locale): string {
  const program = card.programs.find((p) => p.id === reward.programId);
  return program ? formatUnits(locale, program, reward.amount) : new Intl.NumberFormat(locale).format(reward.amount);
}

/** «При следующей покупке: +2 отметки за опрос» while a Survey reward waits for the next staff accrual. */
export function PendingSurveyReward({ card }: { card: GuestCard }) {
  const t = useT(cardMessages);
  const { locale } = useLocale();
  if (!card.surveyReward) return null;
  return <p className="ncf-pending-referral">{t("survey.pending", { units: rewardUnits(card, card.surveyReward, locale) })}</p>;
}

/** Staff accruals the survey was already offered after, per Customer, for this session. */
const offeredAfter = new Map<string, number>();

/**
 * The active Survey of the card: «Пройти опрос» while the guest has not answered it. The survey opens
 * by itself after a staff accrual (not welcome Stamps) when the owner asked for it, and from
 * `?survey=<id>` (a Survey invitation) when that is the card's survey.
 */
export function SurveyBlock({ card }: { card: GuestCard }) {
  const t = useT(cardMessages);
  const { locale } = useLocale();
  const location = useLocation();
  const navigate = useNavigate();
  const customerId = card.customer.id;
  const accruedAt = useCards().accruals[customerId];
  const survey = card.survey;
  // A snapshot: the card loses `survey` once answered, while the prompt still says thanks.
  const [open, setOpen] = useState<GuestSurvey | null>(null);
  const opener = useRef<Element | null>(null);

  const show = useCallback((next: GuestSurvey) => {
    opener.current = document.activeElement;
    setOpen(next);
  }, []);

  useEffect(() => {
    if (!survey?.showAfterAccrual || accruedAt === undefined || offeredAfter.get(customerId) === accruedAt) return;
    offeredAfter.set(customerId, accruedAt);
    show(survey);
  }, [survey, accruedAt, customerId, show]);

  const requested = new URLSearchParams(location.search).get("survey");
  useEffect(() => {
    if (requested === null || !survey || requested !== survey.id) return;
    show(survey);
    // Opened once: a reload or «back» must not bring it up again.
    const params = new URLSearchParams(location.search);
    params.delete("survey");
    const search = params.toString();
    void navigate({ pathname: location.pathname, search: search ? `?${search}` : "", hash: location.hash }, { replace: true, state: location.state });
  }, [requested, survey, show, navigate, location.pathname, location.search, location.hash, location.state]);

  // Back to where the guest was once the dialog is gone (the page is inert while it is open).
  useEffect(() => {
    if (open) return;
    const target = opener.current;
    opener.current = null;
    if (target instanceof HTMLElement && target.isConnected) target.focus();
  }, [open]);

  const unitsOf = (s: GuestSurvey | null | undefined) => (s?.reward ? rewardUnits(card, s.reward, locale) : undefined);
  const units = unitsOf(survey);
  return (
    <>
      {survey ? (
        <section className="ncf-survey-entry" aria-label={t("survey.label")}>
          <Stack gap={2}>
            <p className="ncf-survey-entry__title">{survey.title}</p>
            {units ? <p className="ncf-muted">{t("survey.reward", { units })}</p> : null}
            <Button variant="secondary" onClick={() => show(survey)}>
              {t("survey.open")}
            </Button>
          </Stack>
        </section>
      ) : null}
      {open ? (
        <Suspense fallback={null}>
          <SurveyPrompt customerId={customerId} survey={open} rewardUnits={unitsOf(open)} onClose={() => setOpen(null)} />
        </Suspense>
      ) : null}
    </>
  );
}

import { formatUnits } from "@nextcupfree/mechanics";
import { Button, Field, Notice, Stack, useLocale, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { Link } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCardsActions } from "../../shared/cards-store.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import type { GuestCard } from "../../shared/types.ts";
import {
  birthdayConsentKey,
  birthdayConsentMessages,
  birthdayConsentVersion,
  birthdayProgramOf,
  daysInMonth,
  formatGiftRange,
  formatMonthDay,
  giftWindow,
  type MonthDay,
} from "./birthday.ts";
import { cardMessages } from "./messages.ts";

type Phase = { status: "idle" } | { status: "saving" } | { status: "failed"; error: unknown };
const months = Array.from({ length: 12 }, (_, i) => i + 1);

/**
 * «День рождения»: the invitation with the gift of the program, the day-and-month form with its own
 * consent, the stored date with the gift days and the bonus status; changed once a year, deleted any time.
 */
export function BirthdayBlock({ card }: { card: GuestCard }) {
  const t = useT(cardMessages);
  const program = birthdayProgramOf(card);
  const [editing, setEditing] = useState(false);
  if (!program) return null;
  const stored = card.birthday;
  return (
    <section className="ncf-birthday" aria-label={t("birthday.label")}>
      <Stack gap={2}>
        {stored && !editing ? (
          <StoredBirthday card={card} onChange={() => setEditing(true)} />
        ) : (
          <BirthdayForm card={card} initial={editing ? stored : undefined} onDone={() => setEditing(false)} />
        )}
      </Stack>
    </section>
  );
}

function useGift(card: GuestCard): string {
  const t = useT(cardMessages);
  const { locale } = useLocale();
  const program = birthdayProgramOf(card);
  if (!program) return "";
  const b = program.birthday;
  if (b.amount !== undefined) return t("birthday.giftUnits", { units: formatUnits(locale, program, b.amount) });
  return t("birthday.giftPercent", { percent: b.percent ?? 0 });
}

function BirthdayForm({ card, initial, onDone }: { card: GuestCard; initial: MonthDay | undefined; onDone: () => void }) {
  const t = useT(cardMessages);
  const tc = useT(birthdayConsentMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const { dispatch } = useCardsActions();
  const gift = useGift(card);
  const [month, setMonth] = useState(initial?.month ?? 0);
  const [day, setDay] = useState(initial?.day ?? 0);
  const [consent, setConsent] = useState(false);
  const [phase, setPhase] = useState<Phase>({ status: "idle" });
  const days = month > 0 ? daysInMonth(month) : 31;
  const valid = month > 0 && day > 0 && day <= days && consent;

  const save = async () => {
    setPhase({ status: "saving" });
    try {
      const birthday = await sdk.guest.setBirthday(card.customer.id, { month, day, consent: { textVersion: birthdayConsentVersion } });
      dispatch({ type: "birthday", businessId: card.business.id, birthday });
      setPhase({ status: "idle" });
      onDone();
    } catch (error) {
      if (import.meta.env.DEV) console.warn("[client/birthday] save failed", errorCode(error));
      setPhase({ status: "failed", error });
    }
  };

  const monthName = (m: number) => new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(Date.UTC(2000, m - 1, 1));
  return (
    <>
      <p className="ncf-birthday__text">{t("birthday.invite", { gift })}</p>
      <div className="ncf-birthday__date">
        <Field label={t("birthday.month")}>
          {(control) => (
            <select {...control} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              <option value={0} disabled>
                —
              </option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthName(m)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t("birthday.day")}>
          {(control) => (
            <select {...control} value={day} onChange={(e) => setDay(Number(e.target.value))}>
              <option value={0} disabled>
                —
              </option>
              {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <label className="ncf-birthday__consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>
          {tc(birthdayConsentKey, { business: card.business.name })}. <Link to="/privacy">{t("birthday.policy")}</Link>
        </span>
      </label>
      <Button onClick={() => void save()} disabled={!valid || phase.status === "saving"}>
        {t("birthday.save")}
      </Button>
      {phase.status === "failed" ? (
        <ErrorNotice
          error={phase.error}
          messages={{ LIMIT_EXCEEDED: t("birthday.limit"), FEATURE_NOT_IN_PLAN: t("birthday.unavailable"), VALIDATION_FAILED: t("birthday.unavailable") }}
        />
      ) : null}
    </>
  );
}

function StoredBirthday({ card, onChange }: { card: GuestCard; onChange: () => void }) {
  const t = useT(cardMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const { dispatch } = useCardsActions();
  const [confirming, setConfirming] = useState(false);
  const [phase, setPhase] = useState<Phase>({ status: "idle" });
  const program = birthdayProgramOf(card);
  const stored = card.birthday;
  if (!program || !stored) return null;
  const giftDays = formatGiftRange(giftWindow(stored, program.birthday.windowDays, new Date()), locale);
  const status = card.customer.birthdayBonus?.[program.id];
  const changeable = Date.now() >= Date.parse(stored.changeableAt);
  const changeableOn = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).format(Date.parse(stored.changeableAt));

  const remove = async () => {
    setPhase({ status: "saving" });
    try {
      await sdk.guest.deleteBirthday(card.customer.id);
      dispatch({ type: "birthday", businessId: card.business.id, birthday: undefined });
    } catch (error) {
      if (import.meta.env.DEV) console.warn("[client/birthday] delete failed", errorCode(error));
      setPhase({ status: "failed", error });
    }
  };

  return (
    <>
      <p className="ncf-birthday__text">{t("birthday.stored", { date: formatMonthDay(stored, locale) })}</p>
      <p className="ncf-muted">{t("birthday.window", { days: giftDays })}</p>
      {status ? <Notice tone={status === "early" ? "info" : "success"}>{t(`birthday.status.${status}`)}</Notice> : null}
      <div className="ncf-birthday__actions">
        <Button variant="secondary" onClick={onChange} disabled={!changeable}>
          {t("birthday.change")}
        </Button>
        {confirming ? (
          <>
            <Button variant="secondary" onClick={() => void remove()} disabled={phase.status === "saving"}>
              {t("birthday.deleteConfirm")}
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              {t("birthday.deleteCancel")}
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={() => setConfirming(true)}>
            {t("birthday.delete")}
          </Button>
        )}
      </div>
      {changeable ? null : <p className="ncf-muted">{t("birthday.changeableOn", { date: changeableOn })}</p>}
      {phase.status === "failed" ? <ErrorNotice error={phase.error} /> : null}
    </>
  );
}

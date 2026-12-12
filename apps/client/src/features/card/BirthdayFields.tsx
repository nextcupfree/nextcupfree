import { Button, Field, useLocale, useT } from "@nextcupfree/ui";
import { useState } from "react";
import type { GuestBirthday } from "../../shared/types.ts";
import { birthdayInvite, daysInMonth, formatGiftRange, formatMonthDay, giftWindow, type BirthdayProgram, type MonthDay } from "./birthday.ts";
import { cardMessages } from "./messages.ts";

const months = Array.from({ length: 12 }, (_, i) => i + 1);

/** The invitation with the gift and the Owner's text, and the day and month (0: not picked). */
export function BirthdayFields({ program, value, onChange }: { program: BirthdayProgram; value: MonthDay; onChange: (next: MonthDay) => void }) {
  const t = useT(cardMessages);
  const { locale } = useLocale();
  const days = value.month > 0 ? daysInMonth(value.month) : 31;
  const monthName = (m: number) => new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(Date.UTC(2000, m - 1, 1));
  const pickMonth = (month: number) => onChange({ month, day: month > 0 && value.day > daysInMonth(month) ? 0 : value.day });
  return (
    <>
      <p className="ncf-birthday__text">{birthdayInvite(t, locale, program)}</p>
      <OwnerText program={program} />
      <div className="ncf-birthday__date">
        <Field label={t("birthday.month")}>
          {(control) => (
            <select {...control} value={value.month} onChange={(e) => pickMonth(Number(e.target.value))}>
              <option value={0}>—</option>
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
            <select {...control} value={value.day} onChange={(e) => onChange({ ...value, day: Number(e.target.value) })}>
              <option value={0}>—</option>
              {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
    </>
  );
}

function OwnerText({ program }: { program: BirthdayProgram }) {
  return program.birthday.text ? <p className="ncf-birthday__owner">{program.birthday.text}</p> : null;
}

export type StoredBirthdayProps = {
  stored: GuestBirthday;
  /** Absent when the business no longer gives a birthday gift: the date can only be deleted then. */
  program: BirthdayProgram | undefined;
  busy: boolean;
  onChange: () => void;
  onDelete: () => void;
};

/** The stored date with the gift days; changed once a year, deleted any time after a confirmation. */
export function StoredBirthday({ stored, program, busy, onChange, onDelete }: StoredBirthdayProps) {
  const t = useT(cardMessages);
  const { locale } = useLocale();
  const [confirming, setConfirming] = useState(false);
  const changeable = Date.now() >= Date.parse(stored.changeableAt);
  const changeableOn = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).format(Date.parse(stored.changeableAt));
  const windowDays = program?.birthday.windowDays ?? 0;
  const giftDays = formatGiftRange(giftWindow(stored, windowDays, new Date()), locale);
  return (
    <>
      <p className="ncf-birthday__text">{t("birthday.stored", { date: formatMonthDay(stored, locale) })}</p>
      {program ? (
        <>
          <p className="ncf-muted">{t(windowDays === 0 ? "birthday.windowDay" : "birthday.window", { days: giftDays })}</p>
          <OwnerText program={program} />
        </>
      ) : null}
      <div className="ncf-birthday__actions">
        {program ? (
          <Button variant="secondary" onClick={onChange} disabled={!changeable || busy}>
            {t("birthday.change")}
          </Button>
        ) : null}
        {confirming ? (
          <>
            <Button variant="secondary" onClick={onDelete} disabled={busy}>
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
      {program && !changeable ? <p className="ncf-muted">{t("birthday.changeableOn", { date: changeableOn })}</p> : null}
    </>
  );
}

import { Button, Stack, TextField, useT } from "@nextcupfree/ui";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCardsActions } from "../../shared/cards-store.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import type { GuestCard } from "../../shared/types.ts";
import { birthdayConsentKey, birthdayConsentMessages, birthdayConsentVersion, birthdayProgramOf, type MonthDay } from "./birthday.ts";
import { BirthdayFields, StoredBirthday } from "./BirthdayFields.tsx";
import { guestNameConsentKey, guestNameConsentMessages, guestNameMax, guestNameOf, guestNamePatch, hasNameConsent, isNameTooLong, normalizeGuestName } from "./guest-name.ts";
import { cardMessages } from "./messages.ts";

type Failures = { name?: unknown; birthday?: unknown };
const noDate: MonthDay = { month: 0, day: 0 };

/**
 * «Мои данные»: the guest's name and, when the business gives a birthday gift, the day and month of birth.
 * «Сохранить» sends only what changed. A saved part stays saved when the other one fails: the card then
 * holds it, so a retry sends the failed part alone.
 */
export function GuestDetailsDialog({ card, onClose }: { card: GuestCard; onClose: () => void }) {
  const t = useT(cardMessages);
  const tn = useT(guestNameConsentMessages);
  const tb = useT(birthdayConsentMessages);
  const sdk = useSdk();
  const { dispatch } = useCardsActions();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { business, customer, birthday: stored } = card;
  const storedName = guestNameOf(customer) ?? "";
  const program = birthdayProgramOf(card);

  const [name, setName] = useState(storedName);
  const [nameConsent, setNameConsent] = useState(false);
  const [editingDate, setEditingDate] = useState(false);
  const [date, setDate] = useState<MonthDay>(noDate);
  const [dateConsent, setDateConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState<Failures>({});

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }, []);

  const typedName = normalizeGuestName(name);
  const nameChanged = typedName !== storedName;
  const nameTooLong = isNameTooLong(name);
  const asksNameConsent = nameChanged && typedName !== "" && !hasNameConsent(customer);
  const nameReady = !nameChanged || (!nameTooLong && (!asksNameConsent || nameConsent));

  const picksDate = program !== undefined && (!stored || editingDate);
  const dateFilled = picksDate && date.month > 0 && date.day > 0;
  const datePartial = picksDate && !dateFilled && (date.month > 0 || date.day > 0);
  const dateChanged = dateFilled && (date.month !== stored?.month || date.day !== stored.day);
  const dateReady = !datePartial && (!dateChanged || dateConsent);

  const canSave = (nameChanged || dateChanged) && nameReady && dateReady;

  const saveName = async (value: string, consentAt: Date | undefined) => {
    const attrs = await sdk.guest.patchAttrs(customer.id, { patch: guestNamePatch(value, consentAt) });
    dispatch({ type: "customerAttrs", customerId: customer.id, attrs });
  };

  const saveDate = async () => {
    const birthday = await sdk.guest.setBirthday(customer.id, { ...date, consent: { textVersion: birthdayConsentVersion } });
    dispatch({ type: "birthday", businessId: business.id, birthday });
    resetDate();
  };

  const resetDate = () => {
    setEditingDate(false);
    setDate(noDate);
    setDateConsent(false);
  };

  /** Runs the requests of the parts; true when all of them succeeded. */
  const run = async (parts: { name?: Promise<void> | undefined; birthday?: Promise<void> | undefined }): Promise<boolean> => {
    setBusy(true);
    setFailures({});
    const failed: Failures = {};
    const keys = ["name", "birthday"] as const;
    const results = await Promise.allSettled(keys.map((key) => parts[key]));
    results.forEach((result, i) => {
      const key = keys[i];
      if (result.status === "fulfilled" || key === undefined) return;
      if (import.meta.env.DEV) console.warn(`[client/details] ${key} not saved`, errorCode(result.reason));
      failed[key] = result.reason;
    });
    setFailures(failed);
    setBusy(false);
    return Object.keys(failed).length === 0;
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSave || busy) return;
    const saved = await run({
      name: nameChanged ? saveName(name, asksNameConsent ? new Date() : undefined) : undefined,
      birthday: dateChanged ? saveDate() : undefined,
    });
    if (saved) onClose();
  };

  const deleteName = async () => {
    if (await run({ name: saveName("", undefined) })) {
      setName("");
      setNameConsent(false);
    }
  };

  const deleteDate = async () => {
    const remove = async () => {
      await sdk.guest.deleteBirthday(customer.id);
      dispatch({ type: "birthday", businessId: business.id, birthday: undefined });
      resetDate();
    };
    await run({ birthday: remove() });
  };

  const policy = <Link to="/privacy">{t("birthday.policy")}</Link>;
  return (
    <dialog
      ref={dialogRef}
      className="ncf-survey ncf-details"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <form onSubmit={(event) => void save(event)} noValidate>
        <Stack gap={4}>
          <div className="ncf-survey__head">
            <h2 id={titleId}>{t("details.mine")}</h2>
            <button type="button" className="ncf-review__close" aria-label={t("details.close")} onClick={onClose}>
              ×
            </button>
          </div>

          <Stack gap={2}>
            <TextField
              label={t("details.name")}
              value={name}
              onChange={setName}
              autoComplete="given-name"
              hint={t("details.nameHint", { business: business.name })}
              error={nameTooLong ? t("details.nameTooLong", { max: guestNameMax }) : undefined}
            />
            {asksNameConsent ? (
              <label className="ncf-details__consent">
                <input type="checkbox" checked={nameConsent} onChange={(event) => setNameConsent(event.target.checked)} />
                <span>
                  {tn(guestNameConsentKey, { business: business.name })}. {policy}
                </span>
              </label>
            ) : null}
            {storedName ? (
              <div>
                <Button variant="secondary" onClick={() => void deleteName()} disabled={busy}>
                  {t("details.deleteName")}
                </Button>
              </div>
            ) : null}
            {"name" in failures ? <Failed text={t("details.nameFailed")} error={failures.name} /> : null}
          </Stack>

          {stored || program ? (
            <section className="ncf-details__birthday" aria-label={t("birthday.label")}>
              <Stack gap={2}>
                {stored && !picksDate ? (
                  <StoredBirthday
                    stored={stored}
                    program={program}
                    busy={busy}
                    onChange={() => {
                      setDate({ month: stored.month, day: stored.day });
                      setEditingDate(true);
                    }}
                    onDelete={() => void deleteDate()}
                  />
                ) : null}
                {program && picksDate ? <BirthdayFields program={program} value={date} onChange={setDate} /> : null}
                {dateChanged ? (
                  <label className="ncf-details__consent">
                    <input type="checkbox" checked={dateConsent} onChange={(event) => setDateConsent(event.target.checked)} />
                    <span>
                      {tb(birthdayConsentKey, { business: business.name })}. {policy}
                    </span>
                  </label>
                ) : null}
                {"birthday" in failures ? (
                  <Failed
                    text={t("details.birthdayFailed")}
                    error={failures.birthday}
                    messages={{ LIMIT_EXCEEDED: t("birthday.limit"), FEATURE_NOT_IN_PLAN: t("birthday.unavailable"), VALIDATION_FAILED: t("birthday.unavailable") }}
                  />
                ) : null}
              </Stack>
            </section>
          ) : null}

          <Button type="submit" fullWidth disabled={!canSave} loading={busy}>
            {t("details.save")}
          </Button>
        </Stack>
      </form>
    </dialog>
  );
}

/** Which part failed and why. */
function Failed({ text, error, messages }: { text: string; error: unknown; messages?: Record<string, string> }) {
  return (
    <div role="alert">
      <p className="ncf-details__failed">{text}</p>
      <ErrorNotice error={error} {...(messages ? { messages } : {})} />
    </div>
  );
}

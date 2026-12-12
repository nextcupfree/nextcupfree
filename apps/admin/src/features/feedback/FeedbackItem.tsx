import type { Feedback } from "@nextcupfree/sdk";
import { Button, Field, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useId, useState } from "react";
import { feedbackMessages } from "./messages.ts";

const maxNote = 1000;

export type FeedbackItemProps = {
  item: Feedback;
  marker: string | undefined;
  location: string | undefined;
  /** Name of the Cashier who served the guest; `undefined` hides it. */
  cashier: string | undefined;
  expanded: boolean;
  /** A change of this Feedback is being saved. */
  busy: boolean;
  onToggle: () => void;
  onResolve: (resolved: boolean) => void;
  /** Saves the note (`null` removes it); resolves to the stored note, or to `false` when it failed. */
  onNote: (note: string | null) => Promise<string | false>;
  onDelete: () => void;
};

export function FeedbackItem({ item, marker, location, cashier, expanded, busy, onToggle, onResolve, onNote, onDelete }: FeedbackItemProps) {
  const t = useT(feedbackMessages);
  const { formatDate } = useFormatters();
  const detailsId = useId();
  const isUnread = !item.readAt;
  const isResolved = Boolean(item.resolvedAt);
  return (
    <article className={isUnread ? "ncf-feedback__item ncf-feedback__item--unread" : "ncf-feedback__item"}>
      <Stack gap={2}>
        <Stack direction="row" gap={2} align="center" wrap>
          <span role="img" className="ncf-feedback__stars" aria-label={t("feedback.rating", { rating: item.rating })}>
            {"★".repeat(item.rating)}
            {"☆".repeat(5 - item.rating)}
          </span>
          {isUnread ? <span className="ncf-feedback__new">{t("feedback.new")}</span> : null}
          {isResolved ? <span className="ncf-feedback__resolved">{t("feedback.resolved")}</span> : null}
        </Stack>
        <button type="button" className="ncf-feedback__toggle" aria-expanded={expanded} aria-controls={detailsId} onClick={onToggle}>
          <span>{marker ?? "—"}</span>
          {location ? <span>{location}</span> : null}
          <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
        </button>
        {item.reasons && item.reasons.length > 0 ? (
          <ul className="ncf-feedback__reasons" aria-label={t("feedback.reasons")}>
            {item.reasons.map((reason) => (
              <li key={reason}>{t(`reason.${reason}`)}</li>
            ))}
          </ul>
        ) : null}
        <div id={detailsId}>
          <Stack gap={2}>
            <p className={expanded ? "ncf-feedback__text" : "ncf-feedback__text ncf-feedback__text--clamped"}>
              {item.text ? item.text : <span className="ncf-muted">{t("feedback.noText")}</span>}
            </p>
            {cashier ? <p className="ncf-muted ncf-feedback__cashier">{t("feedback.cashier", { name: cashier })}</p> : null}
            {expanded ? <NoteEditor note={item.note ?? ""} busy={busy} onSave={onNote} /> : null}
            {!expanded && item.note ? <p className="ncf-muted ncf-feedback__text ncf-feedback__text--clamped">{t("note.short", { note: item.note })}</p> : null}
          </Stack>
        </div>
        <Stack direction="row" gap={2} wrap>
          <Button variant={isResolved ? "ghost" : "secondary"} disabled={busy} onClick={() => onResolve(!isResolved)}>
            {t(isResolved ? "feedback.reopen" : "feedback.resolve")}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={onDelete}>
            {t("feedback.delete")}
          </Button>
        </Stack>
      </Stack>
    </article>
  );
}

/** The Owner's own note; the server trims it, so the field shows what was stored. */
export function NoteEditor({ note, busy, onSave }: { note: string; busy: boolean; onSave: FeedbackItemProps["onNote"] }) {
  const t = useT(feedbackMessages);
  const [draft, setDraft] = useState(note);
  const text = draft.trim();
  const save = async (next: string | null) => {
    const stored = await onSave(next);
    if (stored !== false) setDraft(stored);
  };
  return (
    <Stack gap={2}>
      <Field label={t("note.label")} hint={t("note.hint")}>
        {(control) => (
          <textarea {...control} className="ncf-input" rows={2} maxLength={maxNote} value={draft} readOnly={busy} onChange={(event) => setDraft(event.target.value)} />
        )}
      </Field>
      <Stack direction="row" gap={2} wrap>
        <Button variant="secondary" disabled={busy || text === "" || text === note} onClick={() => void save(text)}>
          {t("note.save")}
        </Button>
        {note === "" ? null : (
          <Button variant="ghost" disabled={busy} onClick={() => void save(null)}>
            {t("note.remove")}
          </Button>
        )}
      </Stack>
    </Stack>
  );
}

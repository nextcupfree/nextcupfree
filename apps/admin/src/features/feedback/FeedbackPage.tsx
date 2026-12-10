import type { Client, Feedback } from "@nextcupfree/sdk";
import { Button, Spinner, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useCallback, useId, useRef, useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { customerMarkers } from "../../shared/customer-markers.ts";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import type { Location } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { feedbackMessages } from "./messages.ts";
import { useUnreadFeedbackContext } from "./unread.tsx";
import "./feedback.css";

const pageSize = 50;

type FeedbackList = {
  /** Newest first, as the server lists them. */
  items: Feedback[];
  nextCursor: string | undefined;
  markers: Record<string, string>;
  locations: Record<string, string>;
};

async function loadPage(sdk: Client, cursor?: string): Promise<Pick<FeedbackList, "items" | "nextCursor">> {
  const page = await sdk.entities.list("feedback", { limit: pageSize, ...(cursor ? { cursor } : {}) });
  return { items: page.items as Feedback[], nextCursor: page.nextCursor };
}

/** Location names are best effort: without them the list shows no Location. */
async function locationNames(sdk: Client): Promise<Record<string, string>> {
  try {
    const { items } = await listAll<Location>(sdk, "location");
    return Object.fromEntries(items.map((l) => [l.id, l.name]));
  } catch (error) {
    if (import.meta.env.DEV) console.warn("[admin] feedback locations failed", errorCode(error));
    return {};
  }
}

/** `/feedback` (Owner): private Feedback of guests; opening one marks it read. */
export function FeedbackPage() {
  const t = useT(feedbackMessages);
  const sdk = useSdk();
  const unread = useUnreadFeedbackContext();
  const { confirm, dialog } = useConfirm();
  const load = useCallback(async (): Promise<FeedbackList> => {
    const [page, locations] = await Promise.all([loadPage(sdk), locationNames(sdk)]);
    const markers = await customerMarkers(
      sdk,
      page.items.map((f) => f.customerId),
      "feedback",
    );
    return { ...page, markers, locations };
  }, [sdk]);
  const { state, reload, setData } = useLoad(load, "feedback");
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  // Feedback already sent `{ read: true }`: opening it again sends nothing.
  const marked = useRef(new Set<string>());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);

  const markRead = (item: Feedback) => {
    if (item.readAt || marked.current.has(item.id)) return;
    marked.current.add(item.id);
    sdk.entities.update("feedback", item.id, { read: true }).then(
      (updated) => {
        const readAt = (updated as Feedback).readAt ?? new Date().toISOString();
        setData((data) => ({ ...data, items: data.items.map((f) => (f.id === item.id ? { ...f, readAt } : f)) }));
        unread.refresh();
      },
      (error: unknown) => {
        // Opening it again retries.
        marked.current.delete(item.id);
        if (import.meta.env.DEV) console.warn("[admin] feedback read failed", errorCode(error));
      },
    );
  };

  const toggle = (item: Feedback) => {
    const opening = !open.has(item.id);
    setOpen((current) => {
      const next = new Set(current);
      if (opening) next.add(item.id);
      else next.delete(item.id);
      return next;
    });
    if (opening) markRead(item);
  };

  const remove = async (item: Feedback) => {
    const ok = await confirm({ title: t("feedback.deleteTitle"), message: t("feedback.deleteText"), confirmLabel: t("feedback.delete"), danger: true });
    if (!ok) return;
    setFailed(null);
    try {
      await sdk.entities.delete("feedback", item.id);
      setData((data) => ({ ...data, items: data.items.filter((f) => f.id !== item.id) }));
      if (!item.readAt) unread.refresh();
    } catch (error) {
      if (import.meta.env.DEV) console.warn("[admin] feedback delete failed", errorCode(error));
      setFailed(error);
    }
  };

  const more = async (data: FeedbackList) => {
    if (!data.nextCursor) return;
    setBusy(true);
    setFailed(null);
    try {
      const page = await loadPage(sdk, data.nextCursor);
      const markers = await customerMarkers(
        sdk,
        page.items.map((f) => f.customerId).filter((id) => !(id in data.markers)),
        "feedback",
      );
      setData((current) => {
        const known = new Set(current.items.map((f) => f.id));
        return {
          ...current,
          items: [...current.items, ...page.items.filter((f) => !known.has(f.id))],
          nextCursor: page.nextCursor,
          markers: { ...current.markers, ...markers },
        };
      });
    } catch (error) {
      if (import.meta.env.DEV) console.warn("[admin] feedback page failed", errorCode(error));
      setFailed(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack gap={3}>
      <h1>{t("feedback.title")}</h1>
      <p className="ncf-muted">{t("feedback.hint")}</p>
      {state.status === "loading" ? <Spinner /> : null}
      {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
      {state.status === "ready" && state.data.items.length === 0 ? <p className="ncf-muted">{t("feedback.empty")}</p> : null}
      {state.status === "ready" && state.data.items.length > 0 ? (
        <ul className="ncf-feedback">
          {state.data.items.map((item) => (
            <li key={item.id}>
              <FeedbackItem
                item={item}
                marker={state.data.markers[item.customerId]}
                location={item.locationId ? state.data.locations[item.locationId] : undefined}
                expanded={open.has(item.id)}
                onToggle={() => toggle(item)}
                onDelete={() => void remove(item)}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {failed ? <ErrorNotice error={failed} /> : null}
      {state.status === "ready" && state.data.nextCursor ? (
        <div>
          <Button variant="secondary" loading={busy} onClick={() => void more(state.data)}>
            {t("feedback.more")}
          </Button>
        </div>
      ) : null}
      {dialog}
    </Stack>
  );
}

type FeedbackItemProps = {
  item: Feedback;
  marker: string | undefined;
  location: string | undefined;
  expanded: boolean;
  onToggle: () => void;
  onDelete: () => void;
};

function FeedbackItem({ item, marker, location, expanded, onToggle, onDelete }: FeedbackItemProps) {
  const t = useT(feedbackMessages);
  const { formatDate } = useFormatters();
  const textId = useId();
  const isUnread = !item.readAt;
  return (
    <article className={isUnread ? "ncf-feedback__item ncf-feedback__item--unread" : "ncf-feedback__item"}>
      <Stack gap={2}>
        <Stack direction="row" gap={2} align="center" wrap>
          <span role="img" className="ncf-feedback__stars" aria-label={t("feedback.rating", { rating: item.rating })}>
            {"★".repeat(item.rating)}
            {"☆".repeat(5 - item.rating)}
          </span>
          {isUnread ? <span className="ncf-feedback__new">{t("feedback.new")}</span> : null}
        </Stack>
        <button type="button" className="ncf-feedback__toggle" aria-expanded={expanded} aria-controls={textId} onClick={onToggle}>
          <span>{marker ?? "—"}</span>
          {location ? <span>{location}</span> : null}
          <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
        </button>
        <p id={textId} className={expanded ? "ncf-feedback__text" : "ncf-feedback__text ncf-feedback__text--clamped"}>
          {item.text ? item.text : <span className="ncf-muted">{t("feedback.noText")}</span>}
        </p>
        <div>
          <Button variant="ghost" onClick={onDelete}>
            {t("feedback.delete")}
          </Button>
        </div>
      </Stack>
    </article>
  );
}

import type { Client, Feedback } from "@nextcupfree/sdk";
import { Button, Spinner, Stack, useT } from "@nextcupfree/ui";
import { useCallback, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { customerMarkers } from "../../shared/customer-markers.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import type { QueryFilter } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { FeedbackFilters } from "./FeedbackFilters.tsx";
import { FeedbackItem } from "./FeedbackItem.tsx";
import { FeedbackTabs } from "./FeedbackTabs.tsx";
import { filterParams, listFilter, readFilters } from "./filters.ts";
import { loadPlaces, noPlaces } from "./load-places.ts";
import { LowRatingEmails } from "./LowRatingEmails.tsx";
import { feedbackMessages } from "./messages.ts";
import { useUnreadFeedbackContext } from "./unread.tsx";
import "./feedback.css";

const pageSize = 50;

type FeedbackList = {
  /** One load of the list: a late next page must not join the list of another filter. */
  listId: symbol;
  /** Newest first, as the server lists them. */
  items: Feedback[];
  nextCursor: string | undefined;
  markers: Record<string, string>;
};

/** The next page of one list: being loaded, or failed. */
type Paging = { listId: symbol; failed?: unknown };

type Patch = { read: true } | { resolved: boolean } | { note: string | null };

async function loadPage(sdk: Client, filter: QueryFilter[], cursor?: string): Promise<Pick<FeedbackList, "items" | "nextCursor">> {
  const page = await sdk.entities.list("feedback", { limit: pageSize, ...(filter.length > 0 ? { filter } : {}), ...(cursor ? { cursor } : {}) });
  return { items: page.items as Feedback[], nextCursor: page.nextCursor };
}

/** `/feedback` (Owner): private Feedback of guests, filtered by the URL; opening one marks it read. */
export function FeedbackPage() {
  const t = useT(feedbackMessages);
  const sdk = useSdk();
  const unread = useUnreadFeedbackContext();
  const { confirm, dialog } = useConfirm();
  const [search, setSearch] = useSearchParams();
  const address = filterParams(readFilters(search)).toString();
  const filters = useMemo(() => readFilters(new URLSearchParams(address)), [address]);
  const loadNames = useCallback(() => loadPlaces(sdk), [sdk]);
  const names = useLoad(loadNames, "feedback names");
  const places = names.state.status === "ready" ? names.state.data : noPlaces;
  const load = useCallback(async (): Promise<FeedbackList> => {
    const page = await loadPage(sdk, listFilter(filters));
    const markers = await customerMarkers(
      sdk,
      page.items.map((f) => f.customerId),
      "feedback",
    );
    return { listId: Symbol(), ...page, markers };
  }, [sdk, filters]);
  const { state, reload, setData } = useLoad(load, "feedback", address);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  // Feedback already sent `{ read: true }`: opening it again sends nothing.
  const marked = useRef(new Set<string>());
  const [paging, setPaging] = useState<Paging | undefined>(undefined);
  // Feedback whose resolution or note is being saved.
  const [saving, setSaving] = useState<ReadonlySet<string>>(() => new Set());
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

  /** Saves a change of one Feedback; it stays in the list even when it no longer fits the filter. */
  const patch = async (item: Feedback, change: Patch): Promise<Feedback | undefined> => {
    setFailed(null);
    setSaving((current) => new Set(current).add(item.id));
    try {
      const updated = (await sdk.entities.update("feedback", item.id, change)) as Feedback;
      setData((data) => ({ ...data, items: data.items.map((f) => (f.id === item.id ? updated : f)) }));
      if (!item.readAt && updated.readAt) unread.refresh();
      return updated;
    } catch (error) {
      if (import.meta.env.DEV) console.warn("[admin] feedback update failed", errorCode(error));
      setFailed(error);
      return undefined;
    } finally {
      setSaving((current) => new Set([...current].filter((id) => id !== item.id)));
    }
  };

  const saveNote = async (item: Feedback, note: string | null): Promise<string | false> => {
    const updated = await patch(item, { note });
    return updated ? (updated.note ?? "") : false;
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
    const { listId } = data;
    // The state of a page that another list has replaced is left alone.
    const settle = (next?: Paging) => setPaging((current) => (current?.listId === listId ? next : current));
    setPaging({ listId });
    setFailed(null);
    try {
      const page = await loadPage(sdk, listFilter(filters), data.nextCursor);
      const markers = await customerMarkers(
        sdk,
        page.items.map((f) => f.customerId).filter((id) => !(id in data.markers)),
        "feedback",
      );
      setData((current) => {
        if (current.listId !== listId) return current;
        const known = new Set(current.items.map((f) => f.id));
        return {
          ...current,
          items: [...current.items, ...page.items.filter((f) => !known.has(f.id))],
          nextCursor: page.nextCursor,
          markers: { ...current.markers, ...markers },
        };
      });
      settle();
    } catch (error) {
      if (import.meta.env.DEV) console.warn("[admin] feedback page failed", errorCode(error));
      settle({ listId, failed: error });
    }
  };

  /** A deleted Cashier keeps the Feedback; without the Staff list (it failed or is loading) there is no name. */
  const cashierName = (item: Feedback): string | undefined => {
    if (!item.staffId || places.staff.length === 0) return undefined;
    return places.staff.find((s) => s.id === item.staffId)?.displayName ?? t("filter.unknown");
  };

  const ownPaging = state.status === "ready" && paging?.listId === state.data.listId ? paging : undefined;
  const error = failed ?? ownPaging?.failed;

  return (
    <Stack gap={3}>
      <h1>{t("feedback.title")}</h1>
      <FeedbackTabs />
      <p className="ncf-muted">{t("feedback.hint")}</p>
      <LowRatingEmails />
      <FeedbackFilters filters={filters} places={places} onChange={(next) => setSearch(filterParams(next), { replace: true })} />
      {state.status === "loading" ? <Spinner /> : null}
      {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
      {state.status === "ready" && state.data.items.length === 0 ? <p className="ncf-muted">{t(address === "" ? "feedback.empty" : "filter.empty")}</p> : null}
      {state.status === "ready" && state.data.items.length > 0 ? (
        <ul className="ncf-feedback">
          {state.data.items.map((item) => (
            <li key={item.id}>
              <FeedbackItem
                item={item}
                marker={state.data.markers[item.customerId]}
                location={places.locations.find((l) => l.id === item.locationId)?.name}
                cashier={cashierName(item)}
                expanded={open.has(item.id)}
                busy={saving.has(item.id)}
                onToggle={() => toggle(item)}
                onResolve={(resolved) => void patch(item, { resolved })}
                onNote={(note) => saveNote(item, note)}
                onDelete={() => void remove(item)}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <ErrorNotice error={error} /> : null}
      {state.status === "ready" && state.data.nextCursor ? (
        <div>
          <Button variant="secondary" loading={ownPaging !== undefined && !ownPaging.failed} onClick={() => void more(state.data)}>
            {t("feedback.more")}
          </Button>
        </div>
      ) : null}
      {dialog}
    </Stack>
  );
}

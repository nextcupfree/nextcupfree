// Confirmation before destructive or irreversible actions, on a native <dialog>.
import { Button, defineMessages, Stack, useT } from "@nextcupfree/ui";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

const messages = defineMessages({
  ru: { "confirm.cancel": "Отмена" },
  en: { "confirm.cancel": "Cancel" },
  kk: { "confirm.cancel": "Болдырмау" },
  uz: { "confirm.cancel": "Bekor qilish" },
  de: { "confirm.cancel": "Abbrechen" },
});

export type ConfirmOptions = {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  /** Red confirm button (deleting). */
  danger?: boolean;
};

type ConfirmDialogProps = ConfirmOptions & { onClose: (confirmed: boolean) => void };

function ConfirmDialog({ title, message, confirmLabel, danger = false, onClose }: ConfirmDialogProps) {
  const t = useT(messages);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }, []);
  return (
    <dialog
      ref={ref}
      className="ncf-confirm"
      aria-labelledby="ncf-confirm-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose(false);
      }}
    >
      <Stack gap={3}>
        <h2 id="ncf-confirm-title">{title}</h2>
        <div>{message}</div>
        <Stack direction="row" gap={2} justify="end" wrap>
          <Button variant="ghost" onClick={() => onClose(false)}>
            {t("confirm.cancel")}
          </Button>
          <Button variant={danger ? "danger" : "primary"} onClick={() => onClose(true)}>
            {confirmLabel}
          </Button>
        </Stack>
      </Stack>
    </dialog>
  );
}

/** `await confirm({...})` resolves to true only when the confirm button is pressed; render `dialog`. */
export function useConfirm(): { confirm: (options: ConfirmOptions) => Promise<boolean>; dialog: ReactNode } {
  const [pending, setPending] = useState<{ options: ConfirmOptions; resolve: (confirmed: boolean) => void } | null>(null);
  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ options, resolve })), []);
  const dialog = pending ? (
    <ConfirmDialog
      {...pending.options}
      onClose={(confirmed) => {
        pending.resolve(confirmed);
        setPending(null);
      }}
    />
  ) : null;
  return { confirm, dialog };
}

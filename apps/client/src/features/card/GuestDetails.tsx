import { Button, useT } from "@nextcupfree/ui";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { GuestCard } from "../../shared/types.ts";
import { guestNameOf } from "./guest-name.ts";
import { cardMessages } from "./messages.ts";

// The window is loaded on first use: most visits never open it.
const GuestDetailsDialog = lazy(async () => ({ default: (await import("./GuestDetailsDialog.tsx")).GuestDetailsDialog }));

/** «Указать имя» («Мои данные» once something is stored): opens the window with the guest's name and birthday. */
export function GuestDetails({ card }: { card: GuestCard }) {
  const t = useT(cardMessages);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const filled = guestNameOf(card.customer) !== undefined || card.birthday !== undefined;

  // Back to the button once the window is gone (the page is inert while it is open).
  useEffect(() => {
    if (!open) opener.current?.focus();
  }, [open]);

  return (
    <>
      <Button
        variant="secondary"
        onClick={(event) => {
          opener.current = event.currentTarget;
          setOpen(true);
        }}
      >
        {t(filled ? "details.mine" : "details.add")}
      </Button>
      {open ? (
        <Suspense fallback={null}>
          <GuestDetailsDialog card={card} onClose={() => setOpen(false)} />
        </Suspense>
      ) : null}
    </>
  );
}

// The Staff member's own language (`StaffMember.locale`, docs/protocol.md «Языки»): adopted after
// sign-in when this device has no choice of its own; a choice made while signed in is saved there.
import type { Locale } from "@nextcupfree/ui";
import { useEffect, useRef } from "react";
import { errorCode } from "../shared/errors.ts";
import { isLocale, savedLocale } from "./locale.ts";
import { useSdk } from "./sdk-context.tsx";
import { useSession } from "./session.tsx";

/** A language picked in a language select; a new object for every pick. */
export type LocaleChoice = { readonly locale: Locale };

export type StaffLocaleProps = {
  /** The latest pick, `null` before any. */
  choice: LocaleChoice | null;
  /** Switches the UI language without storing a device choice; absent when the language is fixed (tests). */
  onAdopt?: ((locale: Locale) => void) | undefined;
};

export function StaffLocale({ choice, onAdopt }: StaffLocaleProps) {
  const sdk = useSdk();
  const { state } = useSession();
  const staffId = state.status === "signed-in" ? state.staff.id : undefined;
  const staffLocale = state.status === "signed-in" ? state.staff.locale : undefined;

  // The device choice wins; otherwise the language the Staff member saved (on any device).
  useEffect(() => {
    if (!onAdopt || staffId === undefined || !isLocale(staffLocale)) return;
    if (savedLocale() === undefined) onAdopt(staffLocale);
  }, [onAdopt, staffId, staffLocale]);

  // Each pick is saved once; a pick made while signed out stays on the device.
  const handled = useRef<LocaleChoice | null>(null);
  useEffect(() => {
    if (!choice || handled.current === choice) return;
    handled.current = choice;
    if (staffId === undefined) return;
    // `PATCH /entities/staff/{own id}`: allowed for every Staff member. Offline or refused,
    // the language still changes here: it is already stored on the device.
    sdk.entities.update("staff", staffId, { locale: choice.locale }).catch((error: unknown) => {
      if (import.meta.env.DEV) console.warn("[admin] saving the staff locale failed", errorCode(error));
    });
  }, [choice, staffId, sdk]);

  return null;
}

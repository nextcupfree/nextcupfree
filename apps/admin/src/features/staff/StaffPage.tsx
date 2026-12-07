import { Spinner, Stack, useT } from "@nextcupfree/ui";
import { useCallback } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import type { Location, StaffMember } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { InviteForm } from "./InviteForm.tsx";
import { staffMessages } from "./messages.ts";
import { StaffCard } from "./StaffCard.tsx";
import "./staff.css";

/** `/staff` (Owner): Staff members, invites, Cashier Locations. */
export function StaffPage() {
  const t = useT(staffMessages);
  const sdk = useSdk();
  const { staff: me } = useSignedIn();
  const { confirm, dialog } = useConfirm();
  const load = useCallback(async () => {
    const [staff, locations] = await Promise.all([listAll<StaffMember>(sdk, "staff"), listAll<Location>(sdk, "location")]);
    return { staff: staff.items, locations: locations.items };
  }, [sdk]);
  const { state, reload, setData } = useLoad(load, "staff");

  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  const { staff, locations } = state.data;
  return (
    <Stack gap={3}>
      <h1>{t("staff.title")}</h1>
      <ul className="ncf-list">
        {staff.map((member) => (
          <li key={member.id}>
            <StaffCard
              member={member}
              self={member.id === me.id}
              locations={locations}
              confirm={confirm}
              onChanged={(next) => setData((d) => ({ ...d, staff: d.staff.map((s) => (s.id === next.id ? next : s)) }))}
              onRemoved={(id) => setData((d) => ({ ...d, staff: d.staff.filter((s) => s.id !== id) }))}
            />
          </li>
        ))}
      </ul>
      <InviteForm locations={locations} />
      {dialog}
    </Stack>
  );
}

import { Button, Card, Stack, TextField, useT } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import type { ConfirmOptions } from "../../shared/ConfirmDialog.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { LocationScope, scopePatch } from "../../shared/LocationScope.tsx";
import type { Location, StaffMember } from "../../shared/types.ts";
import { staffMessages } from "./messages.ts";

export type StaffCardProps = {
  member: StaffMember;
  self: boolean;
  locations: Location[];
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  onChanged: (member: StaffMember) => void;
  onRemoved: (id: string) => void;
};

/** One Staff member; a Cashier other than yourself can be edited and removed. */
export function StaffCard({ member, self, locations, confirm, onChanged, onRemoved }: StaffCardProps) {
  const t = useT(staffMessages);
  const sdk = useSdk();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(member.displayName);
  const [scope, setScope] = useState<string[] | undefined>(member.locationIds);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const manageable = member.role === "cashier" && !self;
  const where = member.locationIds
    ? member.locationIds.map((id) => locations.find((l) => l.id === id)?.name ?? "—").join(", ")
    : t("staff.allLocations");

  const run = async (call: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await call();
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] staff action failed", errorCode(cause));
      setError(cause);
    } finally {
      setBusy(false);
    }
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === "" || scope?.length === 0) return;
    void run(async () => {
      const updated = await sdk.entities.update("staff", member.id, { displayName: name.trim(), ...scopePatch(scope, member.locationIds, locations) });
      onChanged(updated as StaffMember);
      setEditing(false);
    });
  };

  const remove = async () => {
    const ok = await confirm({ title: t("staff.removeTitle", { name: member.displayName }), message: t("staff.removeText"), confirmLabel: t("staff.remove"), danger: true });
    if (ok) await run(() => sdk.entities.delete("staff", member.id).then(() => onRemoved(member.id)));
  };

  return (
    <Card>
      <section aria-label={member.displayName}>
        <Stack gap={2}>
          {editing ? (
            <form onSubmit={save} noValidate>
              <Stack gap={2}>
                <TextField label={t("staff.name")} value={name} onChange={setName} maxLength={120} required />
                <LocationScope legend={t("staff.locations")} locations={locations} value={scope} onChange={setScope} />
                <Stack direction="row" gap={2}>
                  <Button type="submit" loading={busy}>
                    {t("staff.save")}
                  </Button>
                  <Button variant="ghost" onClick={() => setEditing(false)}>
                    {t("staff.cancel")}
                  </Button>
                </Stack>
              </Stack>
            </form>
          ) : (
            <Stack direction="row" gap={2} justify="between" align="start" wrap>
              <div>
                <strong>
                  {member.displayName}
                  {self ? ` (${t("staff.you")})` : ""}
                </strong>
                <div className="ncf-muted">
                  {t(member.role === "owner" ? "role.owner" : "role.cashier")}
                  {member.email ? ` · ${member.email}` : ""}
                </div>
                {member.role === "cashier" ? <div className="ncf-muted">{where}</div> : null}
              </div>
              {manageable ? (
                <Stack direction="row" gap={1} wrap>
                  <Button variant="ghost" disabled={busy} onClick={() => setEditing(true)}>
                    {t("staff.edit")}
                  </Button>
                  <Button variant="ghost" disabled={busy} onClick={() => void remove()}>
                    {t("staff.remove")}
                  </Button>
                </Stack>
              ) : null}
            </Stack>
          )}
          {error ? <ErrorNotice error={error} /> : null}
        </Stack>
      </section>
    </Card>
  );
}

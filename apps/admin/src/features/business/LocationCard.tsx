import { Button, Card, Stack, TextField, useT } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import type { ConfirmOptions } from "../../shared/ConfirmDialog.tsx";
import type { Location, Register } from "../../shared/types.ts";
import { AddForm } from "./AddForm.tsx";
import { formatCoordinates, parseCoordinates } from "./coordinates.ts";
import { businessMessages } from "./messages.ts";
import { RegisterRow } from "./RegisterRow.tsx";
import { SetupError, useFieldError } from "./setup-errors.tsx";
import { useAction } from "./useAction.ts";

export type LocationCardProps = {
  location: Location;
  registers: Register[];
  /** Plan limit of Registers when it is used up. */
  registersLockedAt: number | undefined;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  onLocationChanged: (location: Location) => void;
  onLocationDeleted: (id: string) => void;
  onRegisterChanged: (register: Register) => void;
  onRegisterDeleted: (id: string) => void;
};

/** One Location: name and address, its Registers and "Add register". */
export function LocationCard(props: LocationCardProps) {
  const { location, registers, registersLockedAt, confirm } = props;
  const t = useT(businessMessages);
  const sdk = useSdk();
  const action = useAction();
  const fieldError = useFieldError(action.error);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(location.name);
  const [address, setAddress] = useState(location.address ?? "");
  const [coordinatesText, setCoordinatesText] = useState(formatCoordinates(location.coordinates));
  const [coordinatesInvalid, setCoordinatesInvalid] = useState(false);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === "") return;
    const coordinates = parseCoordinates(coordinatesText);
    setCoordinatesInvalid(coordinates === "invalid");
    if (coordinates === "invalid") return;
    const updated = await action.run(() => sdk.entities.update("location", location.id, { name: name.trim(), address: address.trim(), coordinates }));
    if (!updated) return;
    props.onLocationChanged(updated as Location);
    setEditing(false);
  };

  const remove = async () => {
    const ok = await confirm({ title: t("location.deleteTitle", { name: location.name }), message: t("location.deleteText"), confirmLabel: t("location.delete"), danger: true });
    if (!ok) return;
    if ((await action.run(() => sdk.entities.delete("location", location.id).then(() => true))) === true) props.onLocationDeleted(location.id);
  };

  return (
    <Card>
      <section aria-label={location.name}>
        <Stack gap={3}>
          {editing ? (
            <form onSubmit={(event) => void save(event)} noValidate>
              <Stack gap={2}>
                <TextField label={t("location.name")} value={name} onChange={setName} maxLength={120} required error={name.trim() === "" ? t("field.required") : fieldError("name")} />
                <TextField label={t("location.address")} value={address} onChange={setAddress} maxLength={300} error={fieldError("address")} />
                <TextField
                  label={t("location.coordinates")}
                  value={coordinatesText}
                  onChange={setCoordinatesText}
                  inputMode="decimal"
                  maxLength={60}
                  placeholder="55.755864, 37.617698"
                  hint={t("location.coordinatesHint")}
                  error={coordinatesInvalid ? t("location.coordinatesInvalid") : fieldError("coordinates")}
                />
                <Stack direction="row" gap={2}>
                  <Button type="submit" loading={action.busy}>
                    {t("location.save")}
                  </Button>
                  <Button variant="ghost" onClick={() => setEditing(false)}>
                    {t("location.cancel")}
                  </Button>
                </Stack>
              </Stack>
            </form>
          ) : (
            <Stack direction="row" gap={2} justify="between" align="start" wrap>
              <div>
                <h3>{location.name}</h3>
                {location.address ? <p className="ncf-muted">{location.address}</p> : null}
                {location.coordinates ? <p className="ncf-muted">{formatCoordinates(location.coordinates)}</p> : null}
              </div>
              <Stack direction="row" gap={1} wrap>
                <Button variant="ghost" disabled={action.busy} onClick={() => setEditing(true)}>
                  {t("location.edit")}
                </Button>
                <Button variant="ghost" disabled={action.busy} onClick={() => void remove()}>
                  {t("location.delete")}
                </Button>
              </Stack>
            </Stack>
          )}
          {action.error ? <SetupError error={action.error} /> : null}
          <h4>{t("registers.title")}</h4>
          {registers.length === 0 ? (
            <p className="ncf-muted">{t("registers.empty")}</p>
          ) : (
            <ul className="ncf-list">
              {registers.map((register) => (
                <RegisterRow key={register.id} register={register} confirm={confirm} onChanged={props.onRegisterChanged} onDeleted={props.onRegisterDeleted} />
              ))}
            </ul>
          )}
          <AddForm
            label={t("register.add")}
            fields={[{ name: "name", label: t("register.name"), required: true, maxLength: 120 }]}
            lockedAt={registersLockedAt}
            onSubmit={async (values, run) => {
              const created = await run(() => sdk.entities.create("register", { locationId: location.id, name: values["name"] ?? "" }));
              if (created) props.onRegisterChanged(created as Register);
              return created !== undefined;
            }}
          />
        </Stack>
      </section>
    </Card>
  );
}

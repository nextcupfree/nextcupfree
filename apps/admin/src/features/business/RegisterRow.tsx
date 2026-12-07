import { Button, Notice, Stack, TextField, useT } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import type { ConfirmOptions } from "../../shared/ConfirmDialog.tsx";
import type { Register } from "../../shared/types.ts";
import { businessMessages } from "./messages.ts";
import { SetupError, useFieldError } from "./setup-errors.tsx";
import { useAction } from "./useAction.ts";

export type RegisterRowProps = {
  register: Register;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  onChanged: (register: Register) => void;
  onDeleted: (id: string) => void;
};

/** One Register: rename, new code, print, delete. */
export function RegisterRow({ register, confirm, onChanged, onDeleted }: RegisterRowProps) {
  const t = useT(businessMessages);
  const sdk = useSdk();
  const action = useAction();
  const fieldError = useFieldError(action.error);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(register.name);
  const [newCode, setNewCode] = useState(false);

  const rename = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === "") return;
    const updated = await action.run(() => sdk.entities.update("register", register.id, { name: name.trim() }));
    if (!updated) return;
    onChanged(updated as Register);
    setEditing(false);
  };

  const regenerate = async () => {
    setNewCode(false);
    const ok = await confirm({ title: t("register.newCodeTitle", { name: register.name }), message: t("register.newCodeText"), confirmLabel: t("register.newCode") });
    if (!ok) return;
    const updated = await action.run(() => sdk.entities.update("register", register.id, { regenerateCode: true }));
    if (!updated) return;
    onChanged(updated as Register);
    setNewCode(true);
  };

  const remove = async () => {
    const ok = await confirm({ title: t("register.deleteTitle", { name: register.name }), message: t("register.deleteText"), confirmLabel: t("register.delete"), danger: true });
    if (!ok) return;
    if ((await action.run(() => sdk.entities.delete("register", register.id).then(() => true))) === true) onDeleted(register.id);
  };

  return (
    <li className="ncf-setup-register" aria-label={register.name}>
      <Stack gap={2}>
        {editing ? (
          <form onSubmit={(event) => void rename(event)} noValidate>
            <Stack direction="row" gap={2} align="end" wrap>
              <TextField label={t("register.name")} value={name} onChange={setName} maxLength={120} required error={name.trim() === "" ? t("field.required") : fieldError("name")} />
              <Button type="submit" loading={action.busy}>
                {t("register.save")}
              </Button>
              <Button variant="ghost" onClick={() => setEditing(false)}>
                {t("register.cancel")}
              </Button>
            </Stack>
          </form>
        ) : (
          <Stack direction="row" gap={2} justify="between" align="center" wrap>
            <div>
              <strong>{register.name}</strong>
              <div className="ncf-muted">{t("register.code", { code: register.code })}</div>
            </div>
            <Stack direction="row" gap={1} wrap>
              <Link className="ncf-button ncf-button--ghost ncf-button-link" to={`/registers/${encodeURIComponent(register.id)}/print`}>
                {t("register.print")}
              </Link>
              <Button variant="ghost" disabled={action.busy} onClick={() => setEditing(true)}>
                {t("register.rename")}
              </Button>
              <Button variant="ghost" disabled={action.busy} onClick={() => void regenerate()}>
                {t("register.newCode")}
              </Button>
              <Button variant="ghost" disabled={action.busy} onClick={() => void remove()}>
                {t("register.delete")}
              </Button>
            </Stack>
          </Stack>
        )}
        {newCode ? <Notice tone="success">{t("register.newCodeDone")}</Notice> : null}
        {action.error ? <SetupError error={action.error} /> : null}
      </Stack>
    </li>
  );
}

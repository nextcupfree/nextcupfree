import { Button, Stack, TextField, useT } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { businessMessages } from "./messages.ts";
import { QuotaLock, SetupError, useFieldError } from "./setup-errors.tsx";
import { useAction } from "./useAction.ts";

export type AddFormField = { name: string; label: string; required?: boolean; maxLength: number };

export type AddFormProps = {
  label: string;
  fields: AddFormField[];
  /** Plan limit when it is used up: the form is locked. */
  lockedAt?: number | undefined;
  /** Returns true when created. */
  onSubmit: (values: Record<string, string>, run: ReturnType<typeof useAction>["run"]) => Promise<boolean>;
};

/** "Add location" / "Add register": trimmed fields, quota lock, server errors on the field. */
export function AddForm({ label, fields, lockedAt, onSubmit }: AddFormProps) {
  const t = useT(businessMessages);
  const action = useAction();
  const fieldError = useFieldError(action.error);
  const blank = () => Object.fromEntries(fields.map((f) => [f.name, ""]));
  const [values, setValues] = useState<Record<string, string>>(blank);
  const [touched, setTouched] = useState(false);
  const missing = (f: AddFormField) => f.required === true && (values[f.name] ?? "").trim() === "";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (fields.some(missing)) return;
    const trimmed = Object.fromEntries(fields.map((f) => [f.name, (values[f.name] ?? "").trim()]));
    if (await onSubmit(trimmed, action.run)) {
      setValues(blank());
      setTouched(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} noValidate aria-label={label}>
      <Stack gap={2}>
        <Stack direction="row" gap={2} align="end" wrap>
          {fields.map((f) => (
            <TextField
              key={f.name}
              label={f.label}
              value={values[f.name] ?? ""}
              onChange={(value) => setValues((current) => ({ ...current, [f.name]: value }))}
              maxLength={f.maxLength}
              required={f.required === true}
              disabled={lockedAt !== undefined}
              error={touched && missing(f) ? t("field.required") : fieldError(f.name)}
            />
          ))}
          <Button type="submit" variant="secondary" loading={action.busy} disabled={lockedAt !== undefined}>
            {label}
          </Button>
        </Stack>
        {lockedAt !== undefined ? <QuotaLock limit={lockedAt} /> : null}
        {action.error ? <SetupError error={action.error} /> : null}
      </Stack>
    </form>
  );
}

import type { InputHTMLAttributes, ReactNode } from "react";
import { Field } from "../Field/Field.tsx";

type InputPassThrough = Pick<
  InputHTMLAttributes<HTMLInputElement>,
  "autoComplete" | "disabled" | "inputMode" | "maxLength" | "name" | "placeholder" | "required"
>;

export type TextFieldProps = InputPassThrough & {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "email" | "tel" | "url" | "search";
  hint?: ReactNode;
  error?: ReactNode;
  id?: string;
};

export function TextField({ label, value, onChange, type = "text", hint, error, id, ...input }: TextFieldProps) {
  return (
    <Field label={label} hint={hint} error={error} id={id}>
      {(control) => (
        <input
          {...input}
          {...control}
          className="ncf-input"
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Field } from "../Field/Field.tsx";

export type NumberFieldProps = {
  label: ReactNode;
  /** `undefined` means empty. */
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  /** Integers only (default) or decimals; a comma is accepted as the decimal separator. */
  integer?: boolean;
  /** Allows a leading minus sign. */
  allowNegative?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  id?: string;
  placeholder?: string;
};

function parse(text: string): number | undefined {
  const normalized = text.trim().replace(",", ".");
  if (normalized === "" || normalized === "-" || normalized === ".") return undefined;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : undefined;
}

function format(value: number | undefined): string {
  return value === undefined ? "" : String(value);
}

/**
 * Numeric input that keeps the raw text while typing (e.g. "1," on the way to
 * "1,5") and reports `number | undefined`. Characters that cannot form a
 * number are ignored. While the field is focused the typed text is kept even
 * if the parent normalizes the value (e.g. empty → 0); the parent's value is
 * shown when the field loses focus or when it changes from outside.
 */
export function NumberField({
  label,
  value,
  onChange,
  integer = true,
  allowNegative = false,
  hint,
  error,
  id,
  ...input
}: NumberFieldProps) {
  const [text, setText] = useState(() => format(value));
  const focused = useRef(false);

  const syncText = () => setText((current) => (parse(current) === value ? current : format(value)));

  useEffect(() => {
    if (!focused.current) syncText();
    // syncText only reads `value`; re-running it on every render would discard typed text.
  }, [value]);

  const pattern = new RegExp(`^${allowNegative ? "-?" : ""}\\d*${integer ? "" : "([.,]\\d*)?"}$`);

  return (
    <Field label={label} hint={hint} error={error} id={id}>
      {(control) => (
        <input
          {...input}
          {...control}
          className="ncf-input"
          type="text"
          inputMode={integer ? "numeric" : "decimal"}
          value={text}
          onFocus={() => {
            focused.current = true;
          }}
          onBlur={() => {
            focused.current = false;
            syncText();
          }}
          onChange={(event) => {
            const next = event.target.value.trim();
            if (!pattern.test(next)) return;
            setText(next);
            const parsed = parse(next);
            if (parsed !== value) onChange(parsed);
          }}
        />
      )}
    </Field>
  );
}

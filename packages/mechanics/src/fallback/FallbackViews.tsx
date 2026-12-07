import { Notice, useT } from "@nextcupfree/ui";
import { mechanicsMessages } from "../messages.ts";
import type { ConfigEditorProps, ProgramLike, ViewProps } from "../types.ts";
import "./fallback.css";

/** Balances as plain numbers, one line per counter of the Program. */
export function FallbackView({ program, balances }: ViewProps) {
  const t = useT(mechanicsMessages);
  const counters = Object.keys(program.counters);
  if (counters.length === 0) return <p className="ncf-fallback">{t("fallback.empty")}</p>;
  return (
    <ul className="ncf-fallback">
      {counters.map((counter) => (
        <li key={counter}>{t("fallback.balance", { counter, count: balances[counter] ?? 0 })}</li>
      ))}
    </ul>
  );
}

export function FallbackConfigEditor(_props: ConfigEditorProps<ProgramLike>) {
  const t = useT(mechanicsMessages);
  return <Notice tone="warning">{t("fallback.notEditable")}</Notice>;
}

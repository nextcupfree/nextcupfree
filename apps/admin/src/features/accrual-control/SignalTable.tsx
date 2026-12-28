import { Button, useT } from "@nextcupfree/ui";
import { Fragment, useId, useState, type ReactNode } from "react";
import { accrualControlMessages } from "./messages.ts";

export type SignalRow = {
  key: string;
  /** Names the row for its button and its list, e.g. "Boris, 🦊 47". */
  name: string;
  /** The first cell is the row header. */
  cells: readonly string[];
  /** The Accruals of the signal, rendered only while open. */
  details: (label: string) => ReactNode;
};

/** A section of the page: what the signal means and one row per signal that opens its Accruals. */
export function SignalTable({ title, hint, columns, rows }: { title: string; hint: string; columns: readonly string[]; rows: readonly SignalRow[] }) {
  const t = useT(accrualControlMessages);
  const id = useId();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <section className="ncf-signals" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <p className="ncf-muted">{hint}</p>
      {rows.length === 0 ? (
        <p>{t("control.nothing")}</p>
      ) : (
        <div className="ncf-signals__scroll">
          <table aria-labelledby={id}>
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column} scope="col">
                    {column}
                  </th>
                ))}
                <td />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const isOpen = open.has(row.key);
                const [header, ...cells] = row.cells;
                return (
                  <Fragment key={row.key}>
                    <tr>
                      <th scope="row">{header}</th>
                      {cells.map((cell, i) => (
                        <td key={i}>{cell}</td>
                      ))}
                      <td>
                        <Button variant="secondary" aria-expanded={isOpen} aria-label={t(isOpen ? "list.hideFor" : "list.showFor", { name: row.name })} onClick={() => toggle(row.key)}>
                          {t(isOpen ? "list.hide" : "list.show")}
                        </Button>
                      </td>
                    </tr>
                    {isOpen ? (
                      <tr className="ncf-signals__details">
                        <td colSpan={columns.length + 1}>{row.details(t("list.showFor", { name: row.name }))}</td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

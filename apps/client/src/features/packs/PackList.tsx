import { useT } from "@nextcupfree/ui";
import type { CustomerPack } from "../../shared/types.ts";
import { packsMessages } from "./messages.ts";
import "./packs.css";

export type ShownPack = Pick<CustomerPack, "id" | "title" | "units" | "left">;

/** Prepaid packs with what is left; also on the saved card without a connection. */
export function PackList({ packs }: { packs: readonly ShownPack[] }) {
  const t = useT(packsMessages);
  return (
    <ul className="ncf-packs__list">
      {packs.map((pack) => (
        <li key={pack.id}>
          <strong>{pack.title}</strong>
          <span>{t("packs.left", { left: pack.left, units: pack.units })}</span>
          <progress value={pack.left} max={pack.units} aria-hidden="true" />
        </li>
      ))}
    </ul>
  );
}

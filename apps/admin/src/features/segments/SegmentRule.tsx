import { useT } from "@nextcupfree/ui";
import type { Query } from "../../shared/types.ts";
import { segmentsMessages } from "./messages.ts";
import { fromQuery } from "./presets.ts";

/** One line that says whom a Segment's query selects. */
export function SegmentRule({ query }: { query: Query }) {
  const t = useT(segmentsMessages);
  const value = fromQuery(query);
  if (value === "custom") return <>{t("rule.custom")}</>;
  if (value.preset === "all" || value.days === undefined) return <>{t("rule.all")}</>;
  const count = value.days;
  if (value.preset === "recent") return <>{t("rule.recent", { count })}</>;
  if (value.preset === "lapsed") return <>{t("rule.lapsed", { count })}</>;
  return <>{t("rule.new", { count })}</>;
}

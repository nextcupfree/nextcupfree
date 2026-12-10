import { useT } from "@nextcupfree/ui";
import { useSdk } from "../../app/sdk-context.tsx";
import type { PublicBusiness } from "../../shared/types.ts";
import { partnersMessages } from "./messages.ts";

/** The partner's logo; only with the plan feature `branding` of that business, as guests see it. */
export function PartnerLogo({ business }: { business: PublicBusiness }) {
  const t = useT(partnersMessages);
  const sdk = useSdk();
  if (!business.branding || !business.logoImageId) return null;
  return <img className="ncf-partner-logo" src={sdk.images.url(business.logoImageId)} alt={t("partners.logo", { name: business.name })} width={48} height={48} />;
}

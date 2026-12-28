import { GuestMarker, Stack, ThemeScope } from "@nextcupfree/ui";
import { useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { OfflineNotice } from "../../shared/OfflineNotice.tsx";
import type { SavedCard } from "../../shared/saved-cards.ts";
import { brandingOf } from "./brand.ts";
import { ProgramCard } from "./ProgramCard.tsx";
import { ServiceMark } from "./ServiceMark.tsx";
import { useBrandedHead } from "./useBrandedHead.ts";

/** The last known card without a connection: only to look at, nothing here needs the server. */
export function SavedCardView({ card }: { card: SavedCard }) {
  const sdk = useSdk();
  const { business, customer, programs, updatedAt } = card;
  const branding = brandingOf(business, sdk.images.url);
  const [logoFailed, setLogoFailed] = useState(false);
  const logo = logoFailed ? undefined : branding.logoSrc;
  useBrandedHead(business.name, business.branding, logo);
  return (
    <ThemeScope {...(branding.accentColor ? { accentColor: branding.accentColor } : {})} className="ncf-card-page">
      <Stack gap={4}>
        <header className="ncf-card-page__header">
          {logo ? <img className="ncf-card-page__logo" src={logo} alt="" onError={() => setLogoFailed(true)} /> : null}
          <h1>{business.name}</h1>
        </header>
        <OfflineNotice updatedAt={updatedAt} />
        <section className="ncf-card-page__marker">
          <GuestMarker marker={customer.marker} size="xl" />
        </section>
        {programs
          .filter((program) => program.active)
          .map((program) => (
            <ProgramCard
              key={program.id}
              program={program}
              balances={customer.balances[program.id] ?? {}}
              balanceExpiresAt={customer.balanceExpiresAt?.[program.id]}
              tier={customer.tiers?.[program.id]}
              branding={branding}
            />
          ))}
        {business.branding ? null : <ServiceMark />}
      </Stack>
    </ThemeScope>
  );
}

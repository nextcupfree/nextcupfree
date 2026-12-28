import { resolveMechanic } from "@nextcupfree/mechanics";
import { Card } from "@nextcupfree/ui";
import { useCallback, useState, type SyntheticEvent } from "react";
import type { CustomerTier, Program } from "../../shared/types.ts";
import { customImageSlot, type Branding, type ImageSlot } from "./brand.ts";

type ProgramCardProps = {
  program: Program;
  balances: Record<string, number>;
  balanceExpiresAt: Record<string, string> | undefined;
  tier: CustomerTier | undefined;
  branding: Branding;
};

/**
 * One program with the business's pack. A custom image that fails to load
 * (React propagates the image's error event) falls back to the built-in one of its slot.
 */
export function ProgramCard({ program, balances, balanceExpiresAt, tier, branding }: ProgramCardProps) {
  const { GuestView } = resolveMechanic(program.mechanic);
  const [failed, setFailed] = useState<ReadonlySet<ImageSlot>>(() => new Set());
  const pack = branding.packFor(program, failed);
  const onError = useCallback(
    (event: SyntheticEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLImageElement)) return;
      const slot = customImageSlot(pack, target.getAttribute("src") ?? "");
      if (!slot) return;
      if (import.meta.env.DEV) console.warn("[card] custom image failed, using built-in", slot);
      setFailed((prev) => new Set(prev).add(slot));
    },
    [pack],
  );
  return (
    <Card padding="l">
      <div onError={onError}>
        <GuestView program={program} balances={balances} balanceExpiresAt={balanceExpiresAt} tier={tier} assetPack={pack} />
      </div>
    </Card>
  );
}

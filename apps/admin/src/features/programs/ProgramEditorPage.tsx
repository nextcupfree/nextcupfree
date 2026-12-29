import { mechanics, resolveMechanic, type ConfigErrors, type ProgramLike } from "@nextcupfree/mechanics";
import { Button, Card, Notice, Spinner, Stack, Switch, useT } from "@nextcupfree/ui";
import { useCallback, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { listAll } from "../../shared/entities.ts";
import { detailNumber, detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { assetImagesOf, packWithImages, type AssetImages } from "../../shared/images.ts";
import { LocationScope, scopeBody, scopePatch } from "../../shared/LocationScope.tsx";
import { mergePatchFor } from "../../shared/merge-patch.ts";
import { birthdayFeature, brandingFeature, happyHoursFeature, hasFeature, referralsFeature, remindersFeature, tiersFeature } from "../../shared/plan.ts";
import { PlanLink, PlanLock } from "../../shared/PlanLock.tsx";
import { mainCounter } from "../../shared/programs.ts";
import type { Location, ProgramEntity } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { birthdayErrors, birthdayField, birthdayForm, toBirthday } from "./birthday.ts";
import { BirthdaySection } from "./BirthdaySection.tsx";
import { CustomImages } from "./CustomImages.tsx";
import { happyHoursErrors, happyHoursField, happyHoursForm, hasHappyHoursErrors, toHappyHours } from "./happy-hours.ts";
import { HappyHoursSection } from "./HappyHoursSection.tsx";
import { programsMessages } from "./messages.ts";
import { referralErrors, referralField, referralForm, toReferral, type ReferralField } from "./referral.ts";
import { ReferralSection } from "./ReferralSection.tsx";
import type { OfferField } from "../../shared/offer-terms.ts";
import { hasWinBackOfferErrors, reminderErrors, reminderField, remindersForm, toReminders, winBackOfferField, type ReminderKind } from "./reminders.ts";
import { RemindersSection } from "./RemindersSection.tsx";
import { hasTierErrors, tierErrors, tierField, tiersForm, toTiers } from "./tiers.ts";
import { TiersSection } from "./TiersSection.tsx";
import "./programs.css";

type EditorData = { program: ProgramEntity | undefined; locations: Location[] };
type LoadedEditorData = EditorData & { programId: string | undefined };

/** Navigation state after creating a Program: the new page shows "Saved.". */
type EditorNavigationState = { saved?: boolean } | null;

/** `/programs/new` and `/programs/:programId` (Owner). */
export function ProgramEditorPage() {
  const { programId } = useParams();
  const [search] = useSearchParams();
  const sdk = useSdk();
  const load = useCallback(async (): Promise<LoadedEditorData> => {
    const [program, locations] = await Promise.all([
      programId ? sdk.entities.get("program", programId).then((p) => p as ProgramEntity) : Promise.resolve(undefined),
      listAll<Location>(sdk, "location"),
    ]);
    return { programId, program, locations: locations.items };
  }, [sdk, programId]);
  const { state, reload } = useLoad(load, "program");
  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  // useLoad keeps the previous data while it reloads; after "/programs/new" → "/programs/<id>"
  // that data belongs to the old route, and the editor's state is initialized only once.
  if (state.data.programId !== programId) return <Spinner />;
  // A new Program of another mechanic starts a fresh form.
  return <ProgramEditor key={programId ?? `new-${newMechanic(search.get("mechanic"))}`} program={state.data.program} locations={state.data.locations} />;
}

/** The mechanic of a new Program from `?mechanic=`; stamps when it is missing or unknown. */
function newMechanic(requested: string | null): string {
  return requested && Object.hasOwn(mechanics, requested) ? requested : "stamps";
}

function ProgramEditor({ program, locations }: EditorData) {
  const t = useT(programsMessages);
  const sdk = useSdk();
  const navigate = useNavigate();
  const navigationState = useLocation().state as EditorNavigationState;
  const [search] = useSearchParams();
  const { confirm, dialog } = useConfirm();
  const m = resolveMechanic(program?.mechanic ?? newMechanic(search.get("mechanic")));
  const [config, setConfig] = useState(() => (program ? m.fromProgramConfig(program) : m.defaultConfig));
  const [active, setActive] = useState(program?.active ?? true);
  const [scope, setScope] = useState<string[] | undefined>(program?.locationIds);
  const [reminders, setReminders] = useState(() => remindersForm(program?.reminders));
  const [referral, setReferral] = useState(() => referralForm(program?.referral, program ?? m.toProgramConfig(m.defaultConfig)));
  const [tiers, setTiers] = useState(() => tiersForm(program?.tiers));
  const [happyHours, setHappyHours] = useState(() => happyHoursForm(program?.happyHours));
  const [birthday, setBirthday] = useState(() => birthdayForm(program?.birthday, Object.keys((program ?? m.toProgramConfig(m.defaultConfig)).counters)));
  const { business } = useSignedIn();
  const [images, setImages] = useState<AssetImages>(() => assetImagesOf(program?.attrs));
  const [current, setCurrent] = useState(program);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(() => program !== undefined && navigationState?.saved === true);
  const [tried, setTried] = useState(false);

  // A VALIDATION_FAILED field of the last save, shown until that part of the form changes.
  const [serverField, setServerField] = useState<{ config?: string; locations?: true; reminder?: ReminderKind; winBackOffer?: OfferField; referral?: ReferralField; tier?: string; happyHours?: string; birthday?: string } | null>(null);
  const editConfig = (next: typeof config) => {
    setConfig(next);
    if (serverField?.config) setServerField(null);
  };
  const editScope = (next: string[] | undefined) => {
    setScope(next);
    if (serverField?.locations) setServerField(null);
  };
  const editReminders = (next: typeof reminders) => {
    setReminders(next);
    if (serverField?.reminder || serverField?.winBackOffer) setServerField(null);
  };
  const editReferral = (next: typeof referral) => {
    setReferral(next);
    if (serverField?.referral) setServerField(null);
  };
  const editTiers = (next: typeof tiers) => {
    setTiers(next);
    if (serverField?.tier) setServerField(null);
  };

  const editHappyHours = (next: typeof happyHours) => {
    setHappyHours(next);
    if (serverField?.happyHours) setServerField(null);
  };
  const editBirthday = (next: typeof birthday) => {
    setBirthday(next);
    if (serverField?.birthday) setServerField(null);
  };

  const errors = m.validateConfig(config);
  const shownErrors: ConfigErrors = serverField?.config && !errors[serverField.config] ? { ...errors, [serverField.config]: "error.server" } : errors;
  // Without the plan feature the rules are shown read-only and never sent.
  const remindersLocked = !hasFeature(business, remindersFeature);
  const referralsLocked = !hasFeature(business, referralsFeature);
  const tiersLocked = !hasFeature(business, tiersFeature);
  const happyHoursLocked = !hasFeature(business, happyHoursFeature);
  const birthdayLocked = !hasFeature(business, birthdayFeature);
  const preview = m.toProgramConfig(config);
  const previewCounter = mainCounter(preview) ?? "stamps";
  // The mechanic's rules; "Expiring soon" only while some counter expires.
  const expires = Object.values(preview.counters).some((counter) => counter.expireAfterDays !== undefined);
  const kinds = m.reminderKinds.filter((kind) => kind !== "expiring" || expires);
  // The receipt total needs cashback: a counter with `earn`.
  const receiptsAllowed = Object.values(preview.counters).some((counter) => counter.earn !== undefined);
  const invalid =
    Object.keys(errors).length > 0 ||
    (scope !== undefined && scope.length === 0) ||
    (!remindersLocked && (Object.keys(reminderErrors(reminders, kinds)).length > 0 || hasWinBackOfferErrors(reminders, preview, kinds))) ||
    (!referralsLocked && Object.keys(referralErrors(referral, preview)).length > 0) ||
    (!tiersLocked && hasTierErrors(tierErrors(tiers, receiptsAllowed))) ||
    (!happyHoursLocked && hasHappyHoursErrors(happyHoursErrors(happyHours))) ||
    (!birthdayLocked && Object.keys(birthdayErrors(birthday)).length > 0);

  /** Which part of the form a VALIDATION_FAILED of `submitted` points at. */
  const refusedField = (cause: unknown, submitted: ProgramLike | undefined) => {
    const path = protocolCode(cause) === "VALIDATION_FAILED" ? detailString(cause, "field") : undefined;
    if (!path) return null;
    if (path === "locationIds" || path.startsWith("locationIds.")) return { locations: true as const };
    const winBackOffer = winBackOfferField(path);
    if (winBackOffer) return { winBackOffer };
    const reminder = reminderField(path);
    if (reminder) return { reminder };
    const referralPath = referralField(path);
    if (referralPath) return { referral: referralPath };
    const tier = tierField(path);
    if (tier) return { tier };
    const happy = happyHoursField(path);
    if (happy) return { happyHours: happy };
    const gift = birthdayField(path);
    if (gift) return { birthday: gift };
    const field = submitted ? m.protocolField(path, submitted) : undefined;
    return field ? { config: field } : null;
  };

  const run = async <T,>(label: string, call: () => Promise<T>, submitted?: ProgramLike): Promise<T | undefined> => {
    setBusy(true);
    setError(null);
    setSaved(false);
    setServerField(null);
    try {
      return await call();
    } catch (cause) {
      const refused = refusedField(cause, submitted);
      if (import.meta.env.DEV) console.warn(`[admin] program ${label} failed`, errorCode(cause), refused);
      setServerField(refused);
      setError(cause);
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (invalid) return;
    if (!current) {
      const program = m.toProgramConfig(config);
      const rules = remindersLocked ? {} : toReminders(reminders, kinds);
      const referralBlock = referralsLocked ? null : toReferral(referral, program);
      const tiersBlock = tiersLocked ? null : toTiers(tiers);
      const happyBlock = happyHoursLocked ? null : toHappyHours(happyHours);
      const birthdayBlock = birthdayLocked ? null : toBirthday(birthday);
      const attrs = Object.keys(images).length > 0 ? { attrs: { public: { assetImages: images } } } : {};
      const body = {
        ...program,
        ...(Object.keys(rules).length > 0 ? { reminders: rules } : {}),
        ...(referralBlock ? { referral: referralBlock } : {}),
        ...(tiersBlock ? { tiers: tiersBlock } : {}),
        ...(happyBlock ? { happyHours: happyBlock } : {}),
        ...(birthdayBlock ? { birthday: birthdayBlock } : {}),
        active,
        ...scopeBody(scope),
        ...attrs,
      };
      const created = await run("save", () => sdk.entities.create("program", body), program);
      if (created) void navigate(`/programs/${encodeURIComponent(created.id)}`, { replace: true, state: { saved: true } satisfies EditorNavigationState });
      return;
    }
    const program = m.toProgramConfig(config, current);
    const { mechanic, assetPack, counters, rewards } = program;
    const patch = {
      mechanic,
      ...(assetPack !== undefined ? { assetPack } : {}),
      counters,
      rewards,
      ...(remindersLocked ? {} : { reminders: toReminders(reminders, kinds) }),
      // Without the plan feature the settings are read-only and never sent; `null` turns a block off.
      ...(referralsLocked ? {} : { referral: toReferral(referral, program) }),
      ...(tiersLocked ? {} : { tiers: toTiers(tiers) }),
      ...(happyHoursLocked ? {} : { happyHours: toHappyHours(happyHours) }),
      ...(birthdayLocked ? {} : { birthday: toBirthday(birthday) }),
      active,
      ...scopePatch(scope, current.locationIds),
    };
    const updated = await run("save", () => sdk.entities.update("program", current.id, patch), program);
    if (!updated) return;
    let next = updated as ProgramEntity;
    const before = assetImagesOf(current.attrs);
    const asAttrs = (i: AssetImages) => (Object.keys(i).length > 0 ? { assetImages: i } : {});
    const imagesPatch = mergePatchFor(asAttrs(before), asAttrs(images)) as Record<string, unknown>;
    if (Object.keys(imagesPatch).length > 0) {
      const attrs = await run("images", () => sdk.entities.patchAttrs("program", current.id, { scope: "public", patch: imagesPatch }));
      if (!attrs) return;
      next = { ...next, attrs };
    }
    setCurrent(next);
    setScope(next.locationIds);
    setSaved(true);
  };

  const deactivate = async () => {
    if (!current) return;
    const ok = await confirm({ title: t("editor.deactivateTitle"), message: t("editor.deactivateText"), confirmLabel: t("editor.deactivate"), danger: true });
    if (!ok) return;
    if ((await run("deactivate", () => sdk.entities.delete("program", current.id).then(() => true))) === true) void navigate("/programs");
  };

  const quotaLimit = protocolCode(error) === "QUOTA_EXCEEDED" ? detailNumber(error, "limit") : undefined;
  return (
    <Stack gap={3}>
      <Link to="/programs">{t("editor.back")}</Link>
      <h1>{current ? t("editor.editTitle") : t("editor.newTitle")}</h1>
      <div className="ncf-program-editor">
        <form onSubmit={(event) => void save(event)} noValidate aria-label={current ? t("editor.editTitle") : t("editor.newTitle")}>
          <Stack gap={3}>
            <m.ConfigEditor value={config} onChange={editConfig} errors={shownErrors} />
            {m.type === "stamps" ? <Notice tone="info">{t("editor.restart")}</Notice> : null}
            <LocationScope
              legend={t("editor.where")}
              locations={locations}
              value={scope}
              onChange={editScope}
              error={serverField?.locations ? t("editor.locationsInvalid") : undefined}
            />
            <CustomImages value={images} onChange={setImages} assetPack={preview.assetPack} locked={!hasFeature(business, brandingFeature)} />
            {remindersLocked ? <PlanLock>{t("reminders.locked")}</PlanLock> : null}
            <RemindersSection
              value={reminders}
              onChange={editReminders}
              program={preview}
              kinds={kinds}
              refused={serverField?.reminder}
              refusedOffer={serverField?.winBackOffer}
              locked={remindersLocked}
            />
            {referralsLocked ? <PlanLock>{t("referral.locked")}</PlanLock> : null}
            <ReferralSection value={referral} onChange={editReferral} program={preview} refused={serverField?.referral} locked={referralsLocked} />
            {tiersLocked ? <PlanLock>{t("tiers.locked")}</PlanLock> : null}
            <TiersSection value={tiers} onChange={editTiers} receiptsAllowed={receiptsAllowed} refused={serverField?.tier} locked={tiersLocked} />
            {happyHoursLocked ? <PlanLock>{t("happyHours.locked")}</PlanLock> : null}
            <HappyHoursSection value={happyHours} onChange={editHappyHours} refused={serverField?.happyHours} locked={happyHoursLocked} />
            {birthdayLocked ? <PlanLock>{t("birthday.locked")}</PlanLock> : null}
            <BirthdaySection
              value={birthday}
              onChange={editBirthday}
              counters={Object.keys(preview.counters)}
              refused={serverField?.birthday}
              locked={birthdayLocked}
            />
            <Switch label={t("editor.active")} hint={t("editor.activeHint")} checked={active} onChange={setActive} />
            {tried && invalid ? <Notice tone="warning">{t("editor.invalid")}</Notice> : null}
            {quotaLimit !== undefined ? <Notice tone="warning">
                {t("editor.quota", { limit: quotaLimit })} <PlanLink />
              </Notice> : error ? <ErrorNotice error={error} /> : null}
            {saved ? <Notice tone="success">{t("editor.saved")}</Notice> : null}
            <Stack direction="row" gap={2} wrap>
              <Button type="submit" loading={busy}>
                {t("editor.save")}
              </Button>
              {current?.active ? (
                <Button variant="ghost" disabled={busy} onClick={() => void deactivate()}>
                  {t("editor.deactivate")}
                </Button>
              ) : null}
            </Stack>
          </Stack>
        </form>
        <Card className="ncf-program-editor__preview">
          <section aria-label={t("editor.preview")}>
            <Stack gap={2}>
              <h2>{t("editor.preview")}</h2>
              <m.GuestView program={preview} balances={{ [previewCounter]: 2 }} assetPack={packWithImages(preview.assetPack, images, sdk.images.url)} />
            </Stack>
          </section>
        </Card>
      </div>
      {dialog}
    </Stack>
  );
}

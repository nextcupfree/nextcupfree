import { resolveAssetPack, textFor } from "@nextcupfree/assets";
import { stamps } from "@nextcupfree/mechanics";
import { Button, Card, Notice, NumberField, Stack, TextField, useLocale, useT } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { quotaLeft, quotaLimit } from "../../shared/quota.ts";
import { createMissing, type AddCreated, type SetupStep as Setup } from "./create-missing.ts";
import { quickStartMessages } from "./messages.ts";
import type { Missing } from "./progress.ts";
import { StepLabel } from "./StepLabel.tsx";
import { templateConfig, templateIds, templates, type TemplateId } from "./templates.ts";

const nameMax = 120;

/** Steps 1 and 2: the type of business, then the names and the Reward; creates only what is missing. */
export function SetupStep({ setup, activePrograms, onCreated }: { setup: Setup; activePrograms: number; onCreated: AddCreated }) {
  const t = useT(quickStartMessages);
  const { business } = useSignedIn();
  const [template, setTemplate] = useState<TemplateId | null>(null);

  if (setup.missing.program && quotaLeft(business, "programs.max", activePrograms) === 0) {
    return (
      <Notice tone="warning">
        {t("quota", { limit: quotaLimit(business, "programs.max") ?? 0 })} <Link to="/programs">{t("quotaLink")}</Link>
      </Notice>
    );
  }
  if (setup.missing.program && template === null) return <TemplatePicker onPick={setTemplate} />;
  return <SetupForm key={template} setup={setup} template={template ?? "other"} onBack={() => setTemplate(null)} onCreated={onCreated} />;
}

/** The Reward title a template offers in the Owner's language; "other" leaves it to the Owner. */
function useRewardTitle(): (id: TemplateId) => string {
  const t = useT(quickStartMessages);
  return (id) => (id === "other" ? "" : t(`reward.${id}`));
}

function TemplatePicker({ onPick }: { onPick: (id: TemplateId) => void }) {
  const t = useT(quickStartMessages);
  const { locale } = useLocale();
  const rewardTitle = useRewardTitle();
  return (
    <Stack gap={3}>
      <StepLabel step={1} />
      <h2>{t("pick")}</h2>
      <ul className="ncf-quick-start__templates">
        {templateIds.map((id) => {
          const pack = resolveAssetPack(templates[id].assetPack);
          const title = rewardTitle(id);
          return (
            <li key={id}>
              <button type="button" className="ncf-quick-start__template" onClick={() => onPick(id)}>
                <img src={pack.reward} alt="" width={56} height={56} />
                <strong>{t(`template.${id}`)}</strong>
                <span className="ncf-muted">{title ? t("terms", { cost: templates[id].cost, title }) : textFor(pack.title, locale)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Stack>
  );
}

type SetupFormProps = { setup: Setup; template: TemplateId; onBack: () => void; onCreated: AddCreated };

function SetupForm({ setup, template, onBack, onCreated }: SetupFormProps) {
  const t = useT(quickStartMessages);
  const sdk = useSdk();
  const { business } = useSignedIn();
  const keys = useIdempotencyKeys();
  const rewardTitle = useRewardTitle();
  const [location, setLocation] = useState(business.name.slice(0, nameMax));
  const [register, setRegister] = useState(() => t("defaultRegister"));
  const [title, setTitle] = useState(() => rewardTitle(template));
  const [cost, setCost] = useState<number | undefined>(templates[template].cost);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const { missing } = setup;
  // The fields stay as submitted while the entities are created one by one.
  const [submitted, setSubmitted] = useState<Missing | null>(null);
  const shown = submitted ?? missing;

  const config = templateConfig(template, { title: title.trim(), cost: cost ?? 0 });
  const errors = stamps.validateConfig(config);
  const invalid = (missing.location && location.trim() === "") || (missing.register && register.trim() === "") || (missing.program && Object.keys(errors).length > 0);

  // The entity whose create failed is the first one still missing (the order of `createMissing`).
  const refused = protocolCode(error) === "VALIDATION_FAILED" ? detailString(error, "field") : undefined;
  const failedKind = missing.location ? "location" : missing.program ? "program" : "register";
  const refusedName = (kind: "location" | "register") => (refused === "name" && failedKind === kind ? t("invalid") : undefined);
  const refusedReward = refused && failedKind === "program" ? stamps.protocolField(refused, stamps.toProgramConfig(config)) : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (invalid || busy) return;
    setBusy(true);
    setSubmitted(missing);
    setError(null);
    try {
      await createMissing(sdk, keys, setup, { location: location.trim(), register: register.trim() }, stamps.toProgramConfig(config), onCreated);
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] quick start failed", errorCode(cause));
      setError(cause);
    } finally {
      setBusy(false);
      setSubmitted(null);
    }
  };

  const required = (value: string) => (tried && value.trim() === "" ? t("required") : undefined);
  const preview = stamps.toProgramConfig({ ...config, reward: { ...config.reward, cost: errors["reward.cost"] ? templates[template].cost : config.reward.cost } });
  const heading = shown.location && shown.register && shown.program ? t("check") : t("checkMissing");
  return (
    <Stack gap={3}>
      <StepLabel step={2} />
      <h2>{heading}</h2>
      <div className="ncf-quick-start__columns">
        <form onSubmit={(event) => void submit(event)} noValidate aria-label={heading}>
          <Stack gap={3}>
            {shown.program ? (
              <>
                <TextField label={t("reward")} value={title} onChange={setTitle} required error={required(title) ?? (refusedReward === "reward.title" ? t("invalid") : undefined)} />
                <NumberField
                  label={t("cost")}
                  hint={t("costHint")}
                  value={cost}
                  onChange={setCost}
                  required
                  error={tried && errors["reward.cost"] ? t("positive") : refusedReward === "reward.cost" ? t("invalid") : undefined}
                />
              </>
            ) : null}
            {shown.location ? <TextField label={t("location")} value={location} onChange={setLocation} maxLength={nameMax} required error={required(location) ?? refusedName("location")} /> : null}
            {shown.register ? <TextField label={t("register")} value={register} onChange={setRegister} maxLength={nameMax} required error={required(register) ?? refusedName("register")} /> : null}
            {shown.program ? <p className="ncf-muted">{t("later")}</p> : null}
            {error ? <ErrorNotice error={error} /> : null}
            <Stack direction="row" gap={2} wrap>
              <Button type="submit" loading={busy}>
                {t("create")}
              </Button>
              {shown.program ? (
                <Button variant="ghost" disabled={busy} onClick={onBack}>
                  {t("changeTemplate")}
                </Button>
              ) : null}
            </Stack>
          </Stack>
        </form>
        {shown.program ? (
          <Card>
            <section aria-label={t("preview")}>
              <Stack gap={2}>
                <h3>{t("preview")}</h3>
                <stamps.GuestView program={preview} balances={{ stamps: Math.min(2, preview.rewards[0]?.cost ?? 2) }} />
              </Stack>
            </section>
          </Card>
        ) : null}
      </div>
    </Stack>
  );
}

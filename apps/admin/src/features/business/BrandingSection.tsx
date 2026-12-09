import { Button, Card, Field, Notice, Stack, TextField, useT } from "@nextcupfree/ui";
import { useCallback, useState, type ChangeEvent, type FormEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession, useSignedIn } from "../../app/session.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { imageMessages } from "../../shared/image-messages.ts";
import { imageTypes } from "../../shared/images.ts";
import { ImageUploadError } from "../../shared/ImageUploadError.tsx";
import { brandingFeature, hasFeature } from "../../shared/plan.ts";
import type { Business, ProgramEntity } from "../../shared/types.ts";
import { useImageUpload } from "../../shared/useImageUpload.ts";
import { useLoad } from "../../shared/useLoad.ts";
import type { Image } from "@nextcupfree/sdk";
import { brandColorProblem, imageUsage, readBrandColor } from "./branding.ts";
import { businessMessages } from "./messages.ts";
import { useAction } from "./useAction.ts";
import "./branding.css";
import { PlanLink } from "../../shared/PlanLock.tsx";

const accept = imageTypes.join(",");

type BrandingData = { images: Image[]; programs: ProgramEntity[] };

/** `/setup` «Брендинг» (Owner): logo, brand color and the uploaded images, locked without the plan feature. */
export function BrandingSection() {
  const { staff } = useSignedIn();
  if (staff.role !== "owner") return null;
  return <Branding />;
}

function Branding() {
  const t = useT(businessMessages);
  const ti = useT(imageMessages);
  const sdk = useSdk();
  const { staff, business } = useSignedIn();
  const { signedIn } = useSession();
  const { confirm, dialog } = useConfirm();
  const uploads = useImageUpload();
  const action = useAction();
  const locked = !hasFeature(business, brandingFeature) || uploads.locked;
  const limit = business.plan.quotas["images.max"];

  const load = useCallback(async (): Promise<BrandingData> => {
    const [images, programs] = await Promise.all([listAll<Image>(sdk, "image"), listAll<ProgramEntity>(sdk, "program")]);
    return { images: images.items, programs: programs.items };
  }, [sdk]);
  const { state, reload, setData } = useLoad(load, "branding");
  const setBusiness = (next: Business) => signedIn({ staff, business: next });
  const dropImage = (id: string) => setData((d) => ({ ...d, images: d.images.filter((i) => i.id !== id) }));

  /** Deletes a replaced logo; a failure leaves it in the list and is not shown. */
  const deleteQuietly = (id: string) =>
    sdk.entities.delete("image", id).then(
      () => dropImage(id),
      () => {
        if (import.meta.env.DEV) console.warn("[admin] old logo kept");
      },
    );

  const setLogo = async (logoImageId: string | null) => {
    const previous = business.logoImageId;
    const updated = await action.run(() => sdk.entities.update("business", business.id, { logoImageId }));
    if (!updated) return;
    setBusiness(updated as Business);
    if (previous && previous !== logoImageId) void deleteQuietly(previous);
  };

  const uploadLogo = async (file: File | undefined) => {
    if (!file) return;
    const image = await uploads.upload(file);
    if (!image) return;
    setData((d) => ({ ...d, images: [...d.images, image] }));
    await setLogo(image.id);
  };

  const retryLogo = async () => {
    const image = await uploads.retry();
    if (!image) return;
    setData((d) => ({ ...d, images: [...d.images, image] }));
    await setLogo(image.id);
  };

  const remove = async (image: Image) => {
    const ok = await confirm({ title: t("branding.deleteTitle"), message: t("branding.deleteText"), confirmLabel: t("branding.delete"), danger: true });
    if (!ok) return;
    const done = await action.run(() => sdk.entities.delete("image", image.id).then(() => true));
    if (!done) return;
    dropImage(image.id);
    if (business.logoImageId === image.id) {
      const { logoImageId: _cleared, ...rest } = business;
      setBusiness(rest);
    }
  };

  const logo = business.logoImageId;
  return (
    <Card>
      <section aria-label={t("branding.title")} className="ncf-branding">
        <Stack gap={3}>
          <h2>{t("branding.title")}</h2>
          <p className="ncf-muted">{t("branding.intro")}</p>
          {locked ? (
            <Notice tone="info">
              {ti("image.locked")} <PlanLink />
            </Notice>
          ) : null}

          <Stack gap={2}>
            <h3>{t("branding.logoTitle")}</h3>
            {logo ? <img className="ncf-branding__logo" src={sdk.images.url(logo)} alt={t("branding.logo")} /> : null}
            <Stack direction="row" gap={2} wrap>
              <label className={`ncf-button ncf-button--secondary ncf-file${locked || uploads.busy ? " ncf-file--disabled" : ""}`}>
                {uploads.busy ? ti("image.uploading") : logo ? t("branding.replaceLogo") : t("branding.uploadLogo")}
                <input
                  type="file"
                  accept={accept}
                  disabled={locked || uploads.busy}
                  onChange={(event: ChangeEvent<HTMLInputElement>) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    void uploadLogo(file);
                  }}
                />
              </label>
              {logo ? (
                <Button variant="ghost" disabled={action.busy} onClick={() => void setLogo(null)}>
                  {t("branding.removeLogo")}
                </Button>
              ) : null}
            </Stack>
            <p className="ncf-muted">{t("branding.logoHint")}</p>
            <ImageUploadError error={uploads.error} onRetry={() => void retryLogo()} />
          </Stack>

          <BrandColorForm locked={locked} />

          <Stack gap={2}>
            <h3>
              {t("branding.images")}
              {state.status === "ready" ? (
                <span className="ncf-muted ncf-branding__count">
                  {limit === undefined ? String(state.data.images.length) : t("branding.count", { count: state.data.images.length, limit })}
                </span>
              ) : null}
            </h3>
            {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
            {state.status === "ready" ? (
              <ImageList images={state.data.images} programs={state.data.programs} logoImageId={logo} busy={action.busy} onDelete={(image) => void remove(image)} />
            ) : null}
          </Stack>
          {action.error ? <ErrorNotice error={action.error} /> : null}
        </Stack>
      </section>
      {dialog}
    </Card>
  );
}

function ImageList({ images, programs, logoImageId, busy, onDelete }: { images: Image[]; programs: ProgramEntity[]; logoImageId: string | undefined; busy: boolean; onDelete: (image: Image) => void }) {
  const t = useT(businessMessages);
  const sdk = useSdk();
  if (images.length === 0) return <p className="ncf-muted">{t("branding.noImages")}</p>;
  const usage = imageUsage(logoImageId, programs);
  return (
    <ul className="ncf-list ncf-branding__images">
      {images.map((image) => {
        const use = usage[image.id];
        const uses = [...(use?.logo ? [t("branding.usedAsLogo")] : []), ...(use?.programs ?? []).map((name) => t("branding.usedInProgram", { name }))];
        return (
          <li key={image.id} className="ncf-branding__image">
            <img src={sdk.images.url(image.id)} alt="" className="ncf-branding__thumb" />
            <div className="ncf-branding__meta">
              <span>{t("branding.size", { width: image.width, height: image.height, kb: Math.max(1, Math.round(image.bytes / 1024)) })}</span>
              {uses.length > 0 ? uses.map((u) => <span key={u}>{u}</span>) : <span className="ncf-muted">{t("branding.unused")}</span>}
            </div>
            <Button variant="ghost" disabled={busy} onClick={() => onDelete(image)}>
              {t("branding.delete")}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

function BrandColorForm({ locked }: { locked: boolean }) {
  const t = useT(businessMessages);
  const sdk = useSdk();
  const { staff, business } = useSignedIn();
  const { signedIn } = useSession();
  const saved = readBrandColor(business.attrs);
  const [value, setValue] = useState(saved);
  const [problem, setProblem] = useState<"hex" | "contrast" | undefined>();
  const [done, setDone] = useState(false);
  const action = useAction();
  const trimmed = value.trim();
  const valid = brandColorProblem(trimmed) === undefined && trimmed !== "";

  const edit = (next: string) => {
    setValue(next);
    setProblem(undefined);
    setDone(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = brandColorProblem(trimmed);
    setProblem(found);
    if (found || trimmed === saved) return;
    const attrs = await action.run(() => sdk.entities.patchAttrs("business", business.id, { scope: "public", patch: { brandColor: trimmed === "" ? null : trimmed } }));
    if (!attrs) return;
    signedIn({ staff, business: { ...business, attrs } });
    setDone(true);
  };

  return (
    <form onSubmit={(event) => void submit(event)} noValidate aria-label={t("branding.color")}>
      <Stack gap={2}>
        <h3>{t("branding.color")}</h3>
        <Stack direction="row" gap={2} align="end" wrap>
          <Field label={t("branding.colorPicker")}>
            {(control) => (
              <input {...control} className="ncf-branding__picker" type="color" disabled={locked} value={valid ? trimmed.toLowerCase() : "#6b3e26"} onChange={(event) => edit(event.target.value.toUpperCase())} />
            )}
          </Field>
          <TextField
            label={t("branding.colorCode")}
            value={value}
            onChange={edit}
            disabled={locked}
            placeholder="#6B3E26"
            error={problem === "hex" ? t("branding.colorHex") : problem === "contrast" ? t("branding.colorContrast") : undefined}
          />
          {valid ? <span className="ncf-branding__chip" style={{ background: trimmed }} aria-hidden="true" /> : null}
        </Stack>
        {action.error ? <ErrorNotice error={action.error} /> : null}
        {done ? <Notice tone="success">{t("business.saved")}</Notice> : null}
        <div>
          <Button type="submit" variant="secondary" loading={action.busy} disabled={locked}>
            {t("branding.saveColor")}
          </Button>
        </div>
      </Stack>
    </form>
  );
}

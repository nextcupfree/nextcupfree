import type { AssetPack, LocalizedText } from "./types.ts";

// Packs are discovered by folder: adding `packs/<id>/` needs no code change.
const manifests = import.meta.glob<unknown>("../packs/*/pack.json", { eager: true, import: "default" });
const files = import.meta.glob<string>("../packs/*/*.{svg,png,webp}", { eager: true, query: "?url", import: "default" });

type Manifest = Omit<AssetPack, "title"> & { title: LocalizedText };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isManifest(value: unknown): value is Manifest {
  if (!isRecord(value) || !isRecord(value["title"]) || !isRecord(value["stamp"])) return false;
  const { title, stamp } = value;
  return (
    isText(value["id"]) &&
    isText(title["ru"]) &&
    isText(title["en"]) &&
    isText(stamp["empty"]) &&
    isText(stamp["filled"]) &&
    isText(value["reward"]) &&
    isText(value["preview"]) &&
    isText(value["license"]) &&
    isText(value["author"])
  );
}

function warn(message: string, details: Record<string, string>): void {
  if (import.meta.env.DEV) console.warn(`[assets] ${message}`, details);
}

function loadPack(path: string, manifest: unknown): AssetPack | null {
  const folder = /\.\.\/packs\/([^/]+)\/pack\.json$/.exec(path)?.[1] ?? "";
  if (!isManifest(manifest)) {
    warn("pack skipped: invalid pack.json", { id: folder });
    return null;
  }
  if (manifest.id !== folder) {
    warn("pack skipped: id differs from folder", { id: manifest.id, folder });
    return null;
  }
  const url = (file: string): string | undefined => files[`../packs/${folder}/${file}`];
  const resolved = {
    empty: url(manifest.stamp.empty),
    filled: url(manifest.stamp.filled),
    reward: url(manifest.reward),
    preview: url(manifest.preview),
  };
  for (const [role, value] of Object.entries(resolved)) {
    if (value === undefined) {
      warn("pack skipped: missing file", { id: folder, file: role });
      return null;
    }
  }
  return {
    id: manifest.id,
    title: { ru: manifest.title.ru, en: manifest.title.en },
    stamp: { empty: resolved.empty as string, filled: resolved.filled as string },
    reward: resolved.reward as string,
    preview: resolved.preview as string,
    license: manifest.license,
    author: manifest.author,
  };
}

export const defaultAssetPackId = "coffee-classic";

function byDefaultThenId(a: AssetPack, b: AssetPack): number {
  if (a.id === defaultAssetPackId) return -1;
  if (b.id === defaultAssetPackId) return 1;
  return a.id.localeCompare(b.id);
}

/** Every valid pack, the default first, then by id. */
export const assetPacks: readonly AssetPack[] = Object.entries(manifests)
  .map(([path, manifest]) => loadPack(path, manifest))
  .filter((pack): pack is AssetPack => pack !== null)
  .sort(byDefaultThenId);

const packsById = new Map(assetPacks.map((pack) => [pack.id, pack]));

/** The pack with this id, if it exists. */
export function getAssetPack(id: string): AssetPack | undefined {
  return packsById.get(id);
}

/**
 * The pack a Program refers to (`program.assetPack`), or the default pack when
 * the id is missing or unknown — a card must always render.
 */
export function resolveAssetPack(id: string | undefined): AssetPack {
  const pack = id ? packsById.get(id) : undefined;
  if (pack) return pack;
  if (id) warn("unknown asset pack", { id });
  const fallback = packsById.get(defaultAssetPackId) ?? assetPacks[0];
  if (!fallback) throw new Error("No asset packs are available");
  return fallback;
}

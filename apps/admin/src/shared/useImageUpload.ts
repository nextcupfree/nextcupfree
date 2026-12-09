// Uploads one image at a time: checks the file first, keeps the Idempotency-Key of an upload
// whose outcome is unknown so «Повторить» cannot store the image twice.
import type { Image } from "@nextcupfree/sdk";
import { useCallback, useState } from "react";
import { useSdk } from "../app/sdk-context.tsx";
import { protocolCode } from "./error-details.ts";
import { errorCode } from "./errors.ts";
import { useIdempotencyKeys } from "./idempotency.ts";
import { precheckDimensions, precheckFile, readDimensions, type ImageProblem } from "./images.ts";

export type UploadError = { problem: ImageProblem } | { cause: unknown };

export type ImageUpload = {
  busy: boolean;
  error: UploadError | null;
  /** The server said the plan has no `branding`. */
  locked: boolean;
  upload: (file: File) => Promise<Image | undefined>;
  /** Repeats the last failed upload with the same key. */
  retry: () => Promise<Image | undefined>;
  clear: () => void;
};

export function useImageUpload(): ImageUpload {
  const sdk = useSdk();
  const keys = useIdempotencyKeys();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<UploadError | null>(null);
  const [locked, setLocked] = useState(false);
  const [last, setLast] = useState<File | null>(null);

  const upload = useCallback(
    async (file: File) => {
      setError(null);
      const problem = precheckFile(file) ?? (await readDimensions(file).then((size) => size && precheckDimensions(size)));
      if (problem) {
        setError({ problem });
        return undefined;
      }
      setBusy(true);
      try {
        const intent = { name: file.name, size: file.size, type: file.type, lastModified: file.lastModified };
        const image = await sdk.images.upload(file, { idempotencyKey: keys.keyFor(intent) });
        keys.settle();
        setLast(null);
        return image;
      } catch (cause) {
        keys.settle(cause);
        if (import.meta.env.DEV) console.warn("[admin] image upload failed", errorCode(cause));
        if (protocolCode(cause) === "FEATURE_NOT_IN_PLAN") setLocked(true);
        else {
          setLast(file);
          setError({ cause });
        }
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [sdk, keys],
  );

  const retry = useCallback(async () => (last ? upload(last) : undefined), [last, upload]);
  const clear = useCallback(() => setError(null), []);
  return { busy, error, locked, upload, retry, clear };
}

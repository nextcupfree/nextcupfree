import { useEffect, useRef, useState } from "react";
import { coreMessages } from "../../i18n/core-messages.ts";
import { useT } from "../../i18n/I18nProvider.tsx";
import { Notice } from "../Notice/Notice.tsx";
import { createDecoder } from "./decoder.ts";
import "./QrScanner.css";

export type QrScannerError = "permission-denied" | "no-camera" | "unsupported";

export type QrScannerProps = {
  /** Called once for every distinct decoded text. */
  onResult: (text: string) => void;
  onError?: (kind: QrScannerError) => void;
  /** Stops the camera while true. */
  paused?: boolean;
};

/** Delay between two decode attempts (about 8 frames per second). */
const scanIntervalMs = 125;

const errorKeys = {
  "permission-denied": "qr.cameraDenied",
  "no-camera": "qr.noCamera",
  unsupported: "qr.unsupported",
} as const;

function classify(error: unknown): QrScannerError {
  const name = error instanceof Error || error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "permission-denied";
  return "no-camera";
}

/** Live camera view that decodes QR codes (rear camera preferred). */
export function QrScanner({ onResult, onError, paused = false }: QrScannerProps) {
  const t = useT(coreMessages);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<QrScannerError | null>(null);
  const callbacks = useRef({ onResult, onError });
  callbacks.current = { onResult, onError };

  useEffect(() => {
    if (paused) return undefined;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last: string | null = null;

    const fail = (kind: QrScannerError) => {
      if (stopped) return;
      setError(kind);
      callbacks.current.onError?.(kind);
    };

    const run = async () => {
      const media = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
      if (!media?.getUserMedia) return fail("unsupported");
      try {
        stream = await media.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      } catch (cause) {
        return fail(classify(cause));
      }
      if (stopped) return stopTracks();
      const video = videoRef.current;
      if (!video) return stopTracks();
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      const decode = createDecoder();

      const tick = async () => {
        if (stopped) return;
        const text = await decode(video).catch(() => null);
        if (!stopped && text !== null && text !== last) {
          last = text;
          callbacks.current.onResult(text);
        }
        if (!stopped) timer = setTimeout(tick, scanIntervalMs);
      };
      timer = setTimeout(tick, scanIntervalMs);
    };

    const stopTracks = () => {
      stream?.getTracks().forEach((track) => track.stop());
    };

    setError(null);
    void run();
    return () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      stopTracks();
    };
  }, [paused]);

  if (error) return <Notice tone="warning">{t(errorKeys[error])}</Notice>;
  return (
    <div className="ncf-qr-scanner">
      <video ref={videoRef} className="ncf-qr-scanner__video" playsInline muted aria-label={t("qr.scanHint")} />
      <span className="ncf-qr-scanner__frame" aria-hidden="true" />
      <p className="ncf-qr-scanner__hint">{t("qr.scanHint")}</p>
    </div>
  );
}

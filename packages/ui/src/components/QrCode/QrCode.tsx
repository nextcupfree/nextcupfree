import { useMemo } from "react";
import { encode } from "uqr";
import "./QrCode.css";

export type QrCodeProps = {
  /** Text to encode, e.g. a Register code URL or a Guest code. */
  value: string;
  /** Accessible name of the image. */
  label: string;
  /** Rendered width and height in CSS pixels. */
  size?: number;
};

/** Builds one SVG path from the dark modules of the QR matrix. */
function modulesPath(data: boolean[][]): string {
  let path = "";
  data.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) path += `M${x} ${y}h1v1h-1z`;
    });
  });
  return path;
}

/**
 * QR code as inline SVG (no `innerHTML`, CSP-safe). Always dark on light,
 * also in the dark color scheme, so phone cameras read it reliably.
 */
export function QrCode({ value, label, size = 240 }: QrCodeProps) {
  const qr = useMemo(() => encode(value, { ecc: "M", border: 2 }), [value]);
  const path = useMemo(() => modulesPath(qr.data), [qr]);
  return (
    <svg className="ncf-qr-code" role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges">
      <rect width={qr.size} height={qr.size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

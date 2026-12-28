// `#pass-files` for the in-browser mock: Wallet passes are off.
import { notImplemented } from "./errors.ts";
import type { ZipEntry } from "./zip.ts";

export function solidPng(_rgb: { r: number; g: number; b: number }): Uint8Array {
  throw notImplemented("wallet passes");
}

export function passZip(_files: readonly ZipEntry[], _signature: Uint8Array): Uint8Array {
  throw notImplemented("wallet passes");
}

// Wallet pass helpers: read a .pkpass the way Apple Wallet gets it (no cookie) with the conformance zip reader.
import type { APIRequestContext } from "@playwright/test";
import { unzip } from "../../../packages/conformance/src/zip.ts";

/** The parts of `pass.json` the specs check. */
export type PassJson = {
  serialNumber: string;
  barcodes?: { message: string; format: string }[];
  locations?: { latitude: number; longitude: number }[];
  voided?: boolean;
};

/** Downloads the `.pkpass` at `url` (the `createWalletPass` path, relative to `origin`) and returns its `pass.json`. */
export async function readApplePass(request: APIRequestContext, origin: string, url: string): Promise<PassJson> {
  const response = await request.get(new URL(url, origin).toString());
  if (!response.ok()) throw new Error(`pkpass download: ${response.status()}`);
  const files = unzip(new Uint8Array(await response.body()));
  const pass = files.get("pass.json");
  if (!pass) throw new Error("pkpass has no pass.json");
  return JSON.parse(new TextDecoder().decode(pass)) as PassJson;
}

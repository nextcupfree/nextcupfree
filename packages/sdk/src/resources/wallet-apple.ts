import { type Context, enc } from "./context.ts";
import type { Body, Ok } from "./types.ts";
import type { RawResponse } from "../transport/http.ts";

/** One pass as an Apple device addresses it: its device library id, pass type, serial and authentication token. */
export type ApplePassAuth = { device?: string; passType: string; serial: string; authToken: string };

/** The latest version of a pass: `304` carries no bytes. */
export type ApplePassVersion = { status: number; lastModified: string | undefined; bytes: Uint8Array };

/**
 * Apple Wallet: the `.pkpass` download and the Apple Wallet web service (routes defined by Apple,
 * called by devices). Apps only navigate to the download path; conformance uses the rest.
 */
export function walletApple({ t }: Context) {
  const authorization = (a: ApplePassAuth) => ({ Authorization: `ApplePass ${a.authToken}` });
  const registration = (a: ApplePassAuth) =>
    `/wallet/apple/v1/devices/${enc(a.device ?? "")}/registrations/${enc(a.passType)}/${enc(a.serial)}`;
  return {
    /** The `.pkpass` of a download token from `guest.addWalletPass`. */
    download: (token: string): Promise<Uint8Array> => t.request("GET", `/wallet/apple/download/${enc(token)}`, { responseType: "bytes" }),
    /** A device registers for updates of a pass: `201` new, `200` already registered. */
    register: async (a: ApplePassAuth, input: Body<"registerApplePassDevice">): Promise<{ status: number }> => {
      const res = await t.request<RawResponse>("POST", registration(a), { body: input, headers: authorization(a), responseType: "raw" });
      return { status: res.status };
    },
    /** A device stops updates of a pass. */
    unregister: async (a: ApplePassAuth): Promise<{ status: number }> => {
      const res = await t.request<RawResponse>("DELETE", registration(a), { headers: authorization(a), responseType: "raw" });
      return { status: res.status };
    },
    /** Serials of passes changed since a tag; `undefined` when nothing changed (`204`). */
    serials: (device: string, passType: string, query: { passesUpdatedSince?: string } = {}): Promise<Ok<"listApplePassSerials"> | undefined> =>
      t.request("GET", `/wallet/apple/v1/devices/${enc(device)}/registrations/${enc(passType)}`, { query }),
    /** The latest version of a pass; `ifModifiedSince` may answer `304`. */
    pass: async (a: ApplePassAuth, o: { ifModifiedSince?: string | undefined } = {}): Promise<ApplePassVersion> => {
      const headers: Record<string, string> = authorization(a);
      if (o.ifModifiedSince) headers["If-Modified-Since"] = o.ifModifiedSince;
      const res = await t.request<RawResponse>("GET", `/wallet/apple/v1/passes/${enc(a.passType)}/${enc(a.serial)}`, { headers, responseType: "raw" });
      return { status: res.status, lastModified: res.headers.get("Last-Modified") ?? undefined, bytes: res.bytes };
    },
    /** Error messages from devices. */
    log: (input: Body<"logApplePass">): Promise<void> => t.request("POST", "/wallet/apple/v1/log", { body: input }),
  };
}

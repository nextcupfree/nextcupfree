import { type Ctx, type Handlers, ok } from "../platform/http.ts";
import type { S } from "../store/store.ts";
import { guestOf } from "../services/access.ts";
import {
  addWalletPass,
  appleSerials,
  applePassVersion,
  countAppleLog,
  downloadApplePass,
  registerAppleDevice,
  unregisterAppleDevice,
} from "../services/wallet.ts";

const pkpassType = "application/vnd.apple.pkpass";

function header(ctx: Ctx, name: string): string | undefined {
  const v = ctx.req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}

const device = (ctx: Ctx) => ctx.params["deviceLibraryIdentifier"] ?? "";
const passType = (ctx: Ctx) => ctx.params["passTypeIdentifier"] ?? "";
const serial = (ctx: Ctx) => ctx.params["serialNumber"] ?? "";

export const walletHandlers: Handlers = {
  createWalletPass: (ctx) =>
    ok(addWalletPass(ctx.app, guestOf(ctx), ctx.params["customerId"] ?? "", ctx.body as S["WalletPassInput"], header(ctx, "accept-language"))),
  downloadApplePass: (ctx) => ({ status: 200, bytes: downloadApplePass(ctx.app, ctx.params["token"] ?? ""), contentType: pkpassType }),
  registerApplePassDevice: (ctx) => ({
    status: registerAppleDevice(ctx.app, header(ctx, "authorization"), device(ctx), passType(ctx), serial(ctx), (ctx.body as S["ApplePassRegistration"]).pushToken),
  }),
  unregisterApplePassDevice: (ctx) => {
    unregisterAppleDevice(ctx.app, header(ctx, "authorization"), device(ctx), passType(ctx), serial(ctx));
    return { status: 200 };
  },
  listApplePassSerials: (ctx) => {
    const serials = appleSerials(ctx.app, device(ctx), passType(ctx), ctx.query["passesUpdatedSince"] as string | undefined);
    return serials ? ok(serials) : { status: 204 };
  },
  getApplePass: (ctx) => {
    const v = applePassVersion(ctx.app, header(ctx, "authorization"), passType(ctx), serial(ctx), header(ctx, "if-modified-since"));
    if (v.status === 304) return { status: 304 };
    return { status: 200, bytes: v.bytes, contentType: pkpassType, headers: { "Last-Modified": v.lastModified } };
  },
  logApplePass: (ctx) => {
    countAppleLog(ctx.app, (ctx.body as S["ApplePassLog"]).logs);
    return { status: 200 };
  },
};

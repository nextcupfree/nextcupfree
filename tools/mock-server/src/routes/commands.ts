import { type Handlers, ok } from "../platform/http.ts";
import type { S } from "../store/store.ts";
import { ownerOf, staffOf } from "../services/access.ts";
import { accrue } from "../services/accrual.ts";
import { invite } from "../services/auth.ts";
import { send } from "../services/broadcasts.ts";
import { cancelCodeBatch, createCodeBatch } from "../services/bag-codes.ts";
import { createCardImports, linkCardImport } from "../services/card-imports.ts";
import { acceptInvite, createInvite, previewInvite } from "../services/partners.ts";
import { refundPack, sellPack, undoPackEntry, usePack } from "../services/packs.ts";
import { startTrial } from "../services/plan.ts";
import { createPlanPayment } from "../services/plan-payments.ts";
import { adjust, cancel, request, resend } from "../services/redemption.ts";

export const commandHandlers: Handlers = {
  accrualCreate: (ctx) => ok(accrue(ctx.app, staffOf(ctx), ctx.body as S["AccrualCreateInput"])),
  redemptionRequest: (ctx) => ok(request(ctx.app, staffOf(ctx), ctx.body as S["RedemptionRequestInput"])),
  redemptionResend: (ctx) => ok(resend(ctx.app, ctx, (ctx.body as S["RedemptionRef"]).redemptionId)),
  redemptionCancel: (ctx) => ok(cancel(ctx.app, staffOf(ctx), (ctx.body as S["RedemptionRef"]).redemptionId)),
  packSell: (ctx) => ok(sellPack(ctx.app, staffOf(ctx), ctx.body as S["PackSellInput"])),
  packUse: (ctx) => ok(usePack(ctx.app, staffOf(ctx), ctx.body as S["PackUseInput"])),
  packUndo: (ctx) => ok(undoPackEntry(ctx.app, staffOf(ctx), (ctx.body as S["PackUndoInput"]).entryId)),
  packRefund: (ctx) => ok(refundPack(ctx.app, ownerOf(ctx), ctx.body as S["PackRefundInput"])),
  operationAdjust: (ctx) => ok(adjust(ctx.app, ownerOf(ctx), ctx.body as S["OperationAdjustInput"])),
  staffInvite: (ctx) => ok(invite(ctx.app, ownerOf(ctx), ctx.body as S["StaffInviteInput"])),
  broadcastSend: (ctx) => ok(send(ctx.app, ownerOf(ctx), (ctx.body as S["BroadcastRef"]).broadcastId)),
  startTrial: (ctx) => ok(startTrial(ctx.app, ownerOf(ctx))),
  createPartnerInvite: (ctx) => createInvite(ctx.app, ownerOf(ctx)),
  acceptPartnerInvite: (ctx) => ok(acceptInvite(ctx.app, ownerOf(ctx), (ctx.body as S["PartnerInviteAcceptInput"]).token)),
  getPartnerInvite: (ctx) => ok(previewInvite(ctx.app, ownerOf(ctx), ctx.params["token"] ?? "")),
  cardImportCreate: (ctx) => createCardImports(ctx.app, ownerOf(ctx), ctx.body as S["CardImportInput"]),
  codeBatchCreate: (ctx) => createCodeBatch(ctx.app, ownerOf(ctx), ctx.body as S["CodeBatchInput"]),
  codeBatchCancel: (ctx) => ok(cancelCodeBatch(ctx.app, ownerOf(ctx), (ctx.body as S["CodeBatchRef"]).codeBatchId)),
  createPlanPayment: (ctx) => ok(createPlanPayment(ctx.app, ownerOf(ctx), ctx.body as S["PlanPaymentInput"])),
  cardImportLink: (ctx) => linkCardImport(ctx.app, ownerOf(ctx), (ctx.body as S["CardImportRef"]).cardImportId),
};

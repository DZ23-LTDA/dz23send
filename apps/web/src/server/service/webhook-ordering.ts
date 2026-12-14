import { WebhookCallStatus } from "@prisma/client";
import { db } from "../db";

export type WebhookOrderingCall = {
  id: string;
  webhookId: string;
  createdAt: Date;
};

/** Returns the earliest unsettled call that must be delivered first. */
export function findEarlierPendingWebhookCall(call: WebhookOrderingCall) {
  return db.webhookCall.findFirst({
    where: {
      webhookId: call.webhookId,
      status: {
        in: [WebhookCallStatus.PENDING, WebhookCallStatus.IN_PROGRESS],
      },
      OR: [
        { createdAt: { lt: call.createdAt } },
        { createdAt: call.createdAt, id: { lt: call.id } },
      ],
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

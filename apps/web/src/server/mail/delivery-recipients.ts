import type { PrismaClient } from "@prisma/client";

export type DeliveryRecipientKind = "TO" | "CC" | "BCC";
export type DeliveryRecipientInput = {
  to: string[];
  cc: string[];
  bcc: string[];
};

export type DeliveryRecipientRow = {
  address: string;
  kind: DeliveryRecipientKind;
};

function normalizeAddress(address: string) {
  return address.trim().toLowerCase();
}

/** Expands one message into stable rows, one per logical recipient. */
export function expandDeliveryRecipients(
  recipients: DeliveryRecipientInput,
): DeliveryRecipientRow[] {
  const seen = new Set<string>();
  const rows: DeliveryRecipientRow[] = [];

  for (const [kind, addresses] of [
    ["TO", recipients.to],
    ["CC", recipients.cc],
    ["BCC", recipients.bcc],
  ] as const) {
    for (const address of addresses) {
      const normalized = normalizeAddress(address);
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      rows.push({ address: normalized, kind });
    }
  }

  return rows;
}

type DeliveryDb = Pick<PrismaClient, "deliveryRecipient">;

export async function stageDeliveryRecipients(
  db: DeliveryDb,
  input: {
    emailId: string;
    teamId: number;
    attempt: number;
    recipients: DeliveryRecipientInput;
  },
) {
  const rows = expandDeliveryRecipients(input.recipients);
  if (rows.length === 0) return rows;

  await db.deliveryRecipient.createMany({
    data: rows.map((row) => ({
      emailId: input.emailId,
      teamId: input.teamId,
      attempt: input.attempt,
      dz23MessageId: input.emailId,
      address: row.address,
      kind: row.kind,
      status: "SUBMITTING",
    })),
    skipDuplicates: true,
  });
  return rows;
}

export async function markDeliveryAccepted(
  db: DeliveryDb,
  input: {
    emailId: string;
    attempt: number;
    transportMessageId: string;
  },
) {
  return db.deliveryRecipient.updateMany({
    // Do not overwrite a final MTA result that may have been reconciled while
    // the SMTP client was still unwinding its DATA response.  SUBMITTING is
    // the only provisional state this worker is allowed to settle locally.
    where: {
      emailId: input.emailId,
      attempt: input.attempt,
      status: "SUBMITTING",
    },
    data: {
      status: "ACCEPTED",
      transportMessageId: input.transportMessageId,
    },
  });
}

/** Persists the per-attempt RFC Message-ID before SMTP DATA begins. */
export async function markDeliverySubmissionStarted(
  db: DeliveryDb,
  input: {
    emailId: string;
    attempt: number;
    transportMessageId: string;
  },
) {
  return db.deliveryRecipient.updateMany({
    where: {
      emailId: input.emailId,
      attempt: input.attempt,
      status: "SUBMITTING",
      transportMessageId: null,
    },
    data: { transportMessageId: input.transportMessageId },
  });
}

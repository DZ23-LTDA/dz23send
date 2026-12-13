import { MailboxFolder, PrismaClient } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { env } from "~/env";
import { decryptMailboxCredential } from "./mailbox-store-crypto";
import { jmapMethodResult, StalwartJmapClient } from "./stalwart-jmap";
import { stalwartLabelKeyword } from "./stalwart-labels";

const MAIL_ACCOUNT = "urn:ietf:params:jmap:mail";
const USING = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];

const roleForFolder: Partial<Record<MailboxFolder, string>> = {
  [MailboxFolder.INBOX]: "inbox",
  [MailboxFolder.SENT]: "sent",
  [MailboxFolder.DRAFTS]: "drafts",
  [MailboxFolder.SPAM]: "junk",
  [MailboxFolder.TRASH]: "trash",
  [MailboxFolder.ARCHIVE]: "archive",
};

export async function updateStalwartMessage(
  db: PrismaClient,
  input: {
    mailboxId: string;
    messageId: string;
    isRead?: boolean;
    isStarred?: boolean;
    folder?: MailboxFolder;
    labelIds?: string[];
  },
) {
  if (env.DZ23_MAILBOX_STORE !== "stalwart") return;
  const message = await db.mailboxMessage.findFirst({
    where: {
      id: input.messageId,
      mailboxId: input.mailboxId,
      mailbox: { enabled: true },
    },
    select: {
      storeEmailId: true,
      isRead: true,
      isStarred: true,
      folder: true,
      mailbox: {
        select: {
          storeAccountId: true,
          storeCredentialCiphertext: true,
        },
      },
    },
  });
  if (!message) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Message not found",
    });
  }
  if (!message.storeEmailId && message.folder === MailboxFolder.DRAFTS) return;
  if (!message.storeEmailId || !message.mailbox.storeAccountId || !message.mailbox.storeCredentialCiphertext) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Message is not backed by the Stalwart store",
    });
  }
  const client = new StalwartJmapClient(
    decryptMailboxCredential(message.mailbox.storeCredentialCiphertext),
  );
  const session = await client.session();
  const accountId = session.primaryAccounts?.[MAIL_ACCOUNT] as string | undefined;
  if (accountId !== message.mailbox.storeAccountId) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "Stalwart mailbox identity does not match the provisioned account",
    });
  }
  const update: Record<string, unknown> = {
    keywords: {
      "$seen": input.isRead ?? message.isRead,
      "$flagged": input.isStarred ?? message.isStarred,
    },
  };
  if (input.labelIds) {
    const email = jmapMethodResult(
      await client.call(USING, [
        [
          "Email/get",
          { accountId, ids: [message.storeEmailId], properties: ["keywords"] },
          "message",
        ],
      ]),
      "message",
    ).list?.[0] as { keywords?: Record<string, boolean> } | undefined;
    const keywords = Object.fromEntries(
      Object.entries(email?.keywords ?? {}).filter(
        ([keyword, enabled]) =>
          enabled && !keyword.startsWith("dz23-label-"),
      ),
    );
    for (const labelId of input.labelIds) {
      keywords[stalwartLabelKeyword(labelId)] = true;
    }
    update.keywords = keywords;
  }
  if (input.folder) {
    const role = roleForFolder[input.folder];
    const mailboxes = jmapMethodResult(
      await client.call(USING, [
        ["Mailbox/get", { accountId, ids: null, properties: ["id", "role"] }, "mailboxes"],
      ]),
      "mailboxes",
    ).list as Array<{ id: string; role?: string }> | undefined;
    const target = mailboxes?.find((mailbox) => mailbox.role === role);
    if (!target) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `Stalwart folder role is unavailable: ${role ?? "unknown"}`,
      });
    }
    update.mailboxIds = { [target.id]: true };
  }
  await client.updateEmail(accountId, message.storeEmailId, update);
}

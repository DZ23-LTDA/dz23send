import type { PrismaClient } from "@prisma/client";

export const MAIL_ROLE_LOCAL_PARTS = ["postmaster", "abuse", "tlsrpt"] as const;
const ALERT_DEDUPLICATION_MS = 24 * 60 * 60 * 1000;

export async function monitorMailRoleboxes(
  db: Pick<PrismaClient, "domain" | "mailbox" | "teamAction">,
  now = new Date(),
) {
  const domains = await db.domain.findMany({
    select: { id: true, teamId: true, name: true },
  });
  const mailboxes = await db.mailbox.findMany({
    select: {
      address: true,
      enabled: true,
      storeAccountId: true,
      storeCredentialCiphertext: true,
    },
  });
  const mailboxByAddress = new Map(
    mailboxes.map((mailbox) => [mailbox.address.toLowerCase(), mailbox]),
  );
  let alertsCreated = 0;

  for (const domain of domains) {
    for (const localPart of MAIL_ROLE_LOCAL_PARTS) {
      const address = `${localPart}@${domain.name.toLowerCase()}`;
      const mailbox = mailboxByAddress.get(address);
      if (
        mailbox?.enabled &&
        mailbox.storeAccountId &&
        mailbox.storeCredentialCiphertext
      ) {
        continue;
      }

      const reason = `Role mailbox unavailable: ${address}`;
      const since = new Date(now.getTime() - ALERT_DEDUPLICATION_MS);
      const recent = await db.teamAction.findFirst({
        where: {
          teamId: domain.teamId,
          action: "ALERT",
          actor: "mail-role-monitor",
          reason,
          createdAt: { gte: since },
        },
        select: { id: true },
      });
      if (recent) continue;

      await db.teamAction.create({
        data: {
          teamId: domain.teamId,
          action: "ALERT",
          actor: "mail-role-monitor",
          reason,
          details: {
            kind: "mail-role-mailbox",
            domainId: domain.id,
            domain: domain.name,
            role: localPart,
            address,
          },
        },
      });
      alertsCreated += 1;
    }
  }

  return { domainCount: domains.length, alertsCreated };
}

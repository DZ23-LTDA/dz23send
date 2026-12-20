import type { Prisma, PrismaClient } from "@prisma/client";
import { logger } from "~/server/logger/log";
import { createMailboxForTeam } from "~/server/service/mailbox-provisioning-service";
import { MAIL_ROLE_LOCAL_PARTS } from "./mail-role-monitoring";

type RoleProvisioningDatabase = Pick<PrismaClient, "domain" | "mailbox">;

type RoleMailboxCreator = (input: {
  teamId: number;
  address: string;
  displayName?: string;
  auditContext?: Prisma.InputJsonObject;
}) => Promise<unknown>;

/** Creates missing role mailboxes without changing explicitly existing roles. */
export async function provisionMissingMailRoleboxes(
  database: RoleProvisioningDatabase,
  createMailbox: RoleMailboxCreator = createMailboxForTeam,
) {
  const [domains, mailboxes] = await Promise.all([
    database.domain.findMany({ select: { teamId: true, name: true } }),
    database.mailbox.findMany({ select: { address: true } }),
  ]);
  const knownAddresses = new Set(
    mailboxes.map((mailbox) => mailbox.address.trim().toLowerCase()),
  );
  let created = 0;
  let failures = 0;

  for (const domain of domains) {
    for (const localPart of MAIL_ROLE_LOCAL_PARTS) {
      const address = `${localPart}@${domain.name.trim().toLowerCase()}`;
      if (knownAddresses.has(address)) continue;
      try {
        await createMailbox({
          teamId: domain.teamId,
          address,
          displayName: `DZ23 ${localPart} role`,
          auditContext: { kind: "mail-role-provisioning", role: localPart },
        });
        knownAddresses.add(address);
        created += 1;
      } catch (error) {
        failures += 1;
        logger.error(
          {
            err: error,
            teamId: domain.teamId,
            domain: domain.name,
            role: localPart,
          },
          "Mail role mailbox provisioning failed",
        );
      }
    }
  }

  return { domainCount: domains.length, created, failures };
}

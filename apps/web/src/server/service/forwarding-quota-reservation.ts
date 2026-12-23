import {
  ForwardingQuotaReservationStatus,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import { db } from "../db";

const QUOTA_LOCK_PREFIX = "dz23-forwarding-quota";
const FREE_FORWARDING_DAILY_LIMIT = 100;

type ForwardingQuotaDatabase = Pick<PrismaClient, "$transaction">;

type ReservationInput = {
  deliveryId: string;
  teamId: number;
  messageId: string;
  destinationId: string;
  date: string;
  units: number;
  limit: number;
};

export type ForwardingQuotaReservationResult = {
  reserved: boolean;
  reused: boolean;
  available: number;
};

async function lockQuotaDay(
  tx: Prisma.TransactionClient,
  input: Pick<ReservationInput, "teamId" | "date">,
) {
  const lockKey = `${QUOTA_LOCK_PREFIX}:${input.teamId}:${input.date}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
}

export async function reserveForwardingQuota(
  input: ReservationInput,
  database: ForwardingQuotaDatabase = db,
): Promise<ForwardingQuotaReservationResult> {
  if (!Number.isInteger(input.units) || input.units < 1) {
    throw new Error("FORWARDING_QUOTA_UNITS_INVALID");
  }
  if (!Number.isInteger(input.limit) || input.limit < -1) {
    throw new Error("FORWARDING_QUOTA_LIMIT_INVALID");
  }

  return database.$transaction(async (tx) => {
    await lockQuotaDay(tx, input);
    const existing = await tx.forwardingQuotaReservation.findUnique({
      where: { deliveryId: input.deliveryId },
    });
    if (
      existing &&
      existing.status !== ForwardingQuotaReservationStatus.RELEASED
    ) {
      return {
        reserved: true,
        reused: true,
        available:
          input.limit === -1 ? -1 : Math.max(0, input.limit - existing.units),
      };
    }

    if (input.limit === -1) {
      if (existing) {
        await tx.forwardingQuotaReservation.update({
          where: { deliveryId: input.deliveryId },
          data: {
            status: ForwardingQuotaReservationStatus.RESERVED,
            units: input.units,
          },
        });
      } else {
        await tx.forwardingQuotaReservation.create({
          data: {
            deliveryId: input.deliveryId,
            teamId: input.teamId,
            messageId: input.messageId,
            destinationId: input.destinationId,
            date: input.date,
            units: input.units,
          },
        });
      }
      return { reserved: true, reused: false, available: -1 };
    }

    const held = await tx.forwardingQuotaReservation.aggregate({
      where: {
        teamId: input.teamId,
        date: input.date,
        status: {
          in: [
            ForwardingQuotaReservationStatus.RESERVED,
            ForwardingQuotaReservationStatus.SETTLED,
          ],
        },
        ...(existing ? { id: { not: existing.id } } : {}),
      },
      _sum: { units: true },
    });
    const used = held._sum.units ?? 0;
    const available = Math.max(0, input.limit - used);
    if (used + input.units > input.limit) {
      return { reserved: false, reused: false, available };
    }

    if (existing) {
      await tx.forwardingQuotaReservation.update({
        where: { deliveryId: input.deliveryId },
        data: {
          status: ForwardingQuotaReservationStatus.RESERVED,
          units: input.units,
        },
      });
    } else {
      await tx.forwardingQuotaReservation.create({
        data: {
          deliveryId: input.deliveryId,
          teamId: input.teamId,
          messageId: input.messageId,
          destinationId: input.destinationId,
          date: input.date,
          units: input.units,
        },
      });
    }
    return {
      reserved: true,
      reused: false,
      available: available - input.units,
    };
  });
}

export async function settleForwardingQuota(
  deliveryId: string,
  database: ForwardingQuotaDatabase = db,
) {
  return database.$transaction(async (tx) =>
    tx.forwardingQuotaReservation.updateMany({
      where: {
        deliveryId,
        status: ForwardingQuotaReservationStatus.RESERVED,
      },
      data: { status: ForwardingQuotaReservationStatus.SETTLED },
    }),
  );
}

/** Releases only a terminal claim that never reached transport acceptance. */
export async function releaseForwardingQuota(
  deliveryId: string,
  database: ForwardingQuotaDatabase = db,
) {
  return database.$transaction(async (tx) =>
    tx.forwardingQuotaReservation.updateMany({
      where: {
        deliveryId,
        status: ForwardingQuotaReservationStatus.RESERVED,
      },
      data: { status: ForwardingQuotaReservationStatus.RELEASED },
    }),
  );
}

export function forwardingDailyLimit(team: {
  plan: string;
  isActive: boolean;
  dailyEmailLimit: number;
}) {
  if (team.plan !== "BASIC" || !team.isActive)
    return FREE_FORWARDING_DAILY_LIMIT;
  return team.dailyEmailLimit;
}

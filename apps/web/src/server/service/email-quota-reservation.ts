import {
  EmailQuotaReservationStatus,
  EmailUsageType,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import { db } from "../db";

const QUOTA_LOCK_PREFIX = "dz23-email-quota";

type QuotaDatabase = Pick<PrismaClient, "$transaction" | "emailQuotaReservation">;

export type EmailQuotaReservationResult = {
  reserved: boolean;
  reused: boolean;
  available: number;
};

type ReservationInput = {
  emailId: string;
  teamId: number;
  domainId: number;
  date: string;
  type: EmailUsageType;
  units: number;
  limit: number;
};

async function lockQuotaDay(
  tx: Prisma.TransactionClient,
  input: Pick<ReservationInput, "teamId" | "date" | "type">,
) {
  const lockKey = `${QUOTA_LOCK_PREFIX}:${input.teamId}:${input.date}:${input.type}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
}

/**
 * Reserves daily capacity atomically in Postgres.
 *
 * The advisory lock serializes reservations across domains for the same team,
 * day and usage type. The unique emailId makes retries idempotent. Redis is
 * deliberately not involved: losing the cache cannot lose a quota claim.
 */
export async function reserveEmailQuota(
  input: ReservationInput,
  database: QuotaDatabase = db,
): Promise<EmailQuotaReservationResult> {
  if (!Number.isInteger(input.units) || input.units < 1) {
    throw new Error("EMAIL_QUOTA_UNITS_INVALID");
  }
  if (!Number.isInteger(input.limit) || input.limit < 0) {
    throw new Error("EMAIL_QUOTA_LIMIT_INVALID");
  }

  return database.$transaction(async (tx) => {
    await lockQuotaDay(tx, input);

    const existing = await tx.emailQuotaReservation.findUnique({
      where: { emailId: input.emailId },
    });
    if (existing && existing.status !== EmailQuotaReservationStatus.RELEASED) {
      return {
        reserved: true,
        reused: true,
        available: Math.max(0, input.limit - existing.units),
      };
    }

    const [sentUsage, heldReservations] = await Promise.all([
      tx.dailyEmailUsage.aggregate({
        where: {
          teamId: input.teamId,
          date: input.date,
          type: input.type,
        },
        _sum: { sent: true },
      }),
      tx.emailQuotaReservation.aggregate({
        where: {
          teamId: input.teamId,
          date: input.date,
          type: input.type,
          status: {
            in: [
              EmailQuotaReservationStatus.RESERVED,
              EmailQuotaReservationStatus.COMMITTED,
            ],
          },
        },
        _sum: { units: true },
      }),
    ]);
    const used = (sentUsage._sum.sent ?? 0) + (heldReservations._sum.units ?? 0);
    const available = Math.max(0, input.limit - used);
    if (used + input.units > input.limit) {
      return { reserved: false, reused: false, available };
    }

    if (existing) {
      await tx.emailQuotaReservation.update({
        where: { emailId: input.emailId },
        data: {
          teamId: input.teamId,
          domainId: input.domainId,
          date: input.date,
          type: input.type,
          units: input.units,
          status: EmailQuotaReservationStatus.RESERVED,
        },
      });
    } else {
      await tx.emailQuotaReservation.create({
        data: {
          emailId: input.emailId,
          teamId: input.teamId,
          domainId: input.domainId,
          date: input.date,
          type: input.type,
          units: input.units,
          status: EmailQuotaReservationStatus.RESERVED,
        },
      });
    }
    return {
      reserved: true,
      reused: false,
      available: Math.max(0, available - input.units),
    };
  });
}

/** Commits a reservation after transport acceptance without double-counting usage. */
export async function commitEmailQuota(
  emailId: string,
  database: QuotaDatabase = db,
) {
  return database.$transaction(async (tx) => {
    const reservation = await tx.emailQuotaReservation.findUnique({
      where: { emailId },
    });
    if (!reservation || reservation.status !== EmailQuotaReservationStatus.RESERVED) {
      return reservation;
    }
    await lockQuotaDay(tx, reservation);
    const claimed = await tx.emailQuotaReservation.updateMany({
      where: {
        emailId,
        status: EmailQuotaReservationStatus.RESERVED,
      },
      data: { status: EmailQuotaReservationStatus.COMMITTED },
    });
    if (claimed.count !== 1) return reservation;
    return { ...reservation, status: EmailQuotaReservationStatus.COMMITTED };
  });
}

/** Settles an accepted reservation when the authoritative SENT event arrives. */
export async function settleEmailQuota(
  emailId: string,
  database: QuotaDatabase = db,
) {
  return database.$transaction(async (tx) => {
    const reservation = await tx.emailQuotaReservation.findUnique({
      where: { emailId },
    });
    if (
      !reservation ||
      (reservation.status !== EmailQuotaReservationStatus.RESERVED &&
        reservation.status !== EmailQuotaReservationStatus.COMMITTED)
    ) {
      return reservation;
    }
    await lockQuotaDay(tx, reservation);
    const settled = await tx.emailQuotaReservation.updateMany({
      where: {
        emailId,
        status: {
          in: [
            EmailQuotaReservationStatus.RESERVED,
            EmailQuotaReservationStatus.COMMITTED,
          ],
        },
      },
      data: { status: EmailQuotaReservationStatus.SETTLED },
    });
    if (settled.count !== 1) return reservation;
    await tx.dailyEmailUsage.upsert({
      where: {
        teamId_domainId_date_type: {
          teamId: reservation.teamId,
          domainId: reservation.domainId,
          date: reservation.date,
          type: reservation.type,
        },
      },
      create: {
        teamId: reservation.teamId,
        domainId: reservation.domainId,
        date: reservation.date,
        type: reservation.type,
        sent: reservation.units,
      },
      update: { sent: { increment: reservation.units } },
    });
    return { ...reservation, status: EmailQuotaReservationStatus.SETTLED };
  });
}

/** Releases only a pre-submission reservation; ambiguous SMTP stays held. */
export async function releaseEmailQuota(
  emailId: string,
  database: QuotaDatabase = db,
) {
  return database.$transaction(async (tx) => {
    const reservation = await tx.emailQuotaReservation.findUnique({ where: { emailId } });
    if (!reservation || reservation.status !== EmailQuotaReservationStatus.RESERVED) return { count: 0 };
    await lockQuotaDay(tx, reservation);
    return tx.emailQuotaReservation.updateMany({
      where: { emailId, status: EmailQuotaReservationStatus.RESERVED },
      data: { status: EmailQuotaReservationStatus.RELEASED },
    });
  });
}

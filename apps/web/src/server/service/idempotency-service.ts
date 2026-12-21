import { getRedis, redisKey } from "~/server/redis";
import { canonicalizePayload } from "~/server/utils/idempotency";
import { UnsendApiError } from "~/server/public-api/api-error";
import { logger } from "~/server/logger/log";
import { db } from "~/server/db";

const IDEMPOTENCY_RESULT_TTL_SECONDS = 24 * 60 * 60; // 24h
const IDEMPOTENCY_LOCK_TTL_SECONDS = 60; // 60s

export type IdempotencyRecord = {
  bodyHash: string;
  emailIds: string[];
};

export type IdempotencyHandlerOptions<TPayload, TResult> = {
  teamId: number;
  idemKey: string | undefined;
  payload: TPayload;
  operation: () => Promise<TResult>;
  extractEmailIds: (result: TResult) => string[];
  formatCachedResponse: (emailIds: string[]) => TResult;
  logContext: string;
};

export type ResourceIdempotencyHandlerOptions<TPayload, TResult> = {
  teamId: number;
  idemKey: string | undefined;
  payload: TPayload;
  operationName: string;
  operation: () => Promise<TResult>;
  /** Replace sensitive one-time response fields before durable persistence. */
  cacheResponse?: (result: TResult) => unknown;
  /** A one-time secret must never be returned from an idempotency replay. */
  rejectReplay?: boolean;
};

function lockKey(teamId: number, key: string) {
  return redisKey(`idemlock:${teamId}:${key}`);
}

export const IdempotencyService = {
  async getResult(
    teamId: number,
    key: string,
  ): Promise<IdempotencyRecord | null> {
    const record = await db.apiIdempotencyRecord.findUnique({
      where: { teamId_idempotencyKey: { teamId, idempotencyKey: key } },
    });
    if (!record || record.expiresAt <= new Date()) return null;
    return {
      bodyHash: record.bodyHash,
      emailIds: Array.isArray(record.emailIds)
        ? record.emailIds.map(String)
        : [],
    };
  },

  async setResult(
    teamId: number,
    key: string,
    record: IdempotencyRecord,
  ): Promise<void> {
    const expiresAt = new Date(
      Date.now() + IDEMPOTENCY_RESULT_TTL_SECONDS * 1000,
    );
    await db.apiIdempotencyRecord.upsert({
      where: { teamId_idempotencyKey: { teamId, idempotencyKey: key } },
      create: { teamId, idempotencyKey: key, ...record, expiresAt },
      update: { ...record, expiresAt },
    });
  },

  async acquireLock(teamId: number, key: string): Promise<boolean> {
    const redis = getRedis();
    const ok = await redis.set(
      lockKey(teamId, key),
      "1",
      "EX",
      IDEMPOTENCY_LOCK_TTL_SECONDS,
      "NX",
    );
    return ok === "OK";
  },

  async releaseLock(teamId: number, key: string): Promise<void> {
    const redis = getRedis();
    await redis.del(lockKey(teamId, key));
  },

  async withIdempotency<TPayload, TResult>(
    options: IdempotencyHandlerOptions<TPayload, TResult>,
  ): Promise<TResult> {
    const {
      teamId,
      idemKey,
      payload,
      operation,
      extractEmailIds,
      formatCachedResponse,
      logContext,
    } = options;

    // Validate idempotency key length
    if (idemKey !== undefined && (idemKey.length < 1 || idemKey.length > 256)) {
      throw new UnsendApiError({
        code: "BAD_REQUEST",
        message: "Invalid Idempotency-Key length",
      });
    }

    // If no idempotency key, just execute the operation
    if (!idemKey) {
      return await operation();
    }

    // Calculate payload hash
    const { bodyHash: payloadHash } = canonicalizePayload(payload);

    // Check for existing result
    const existing = await this.getResult(teamId, idemKey);
    if (existing) {
      if (existing.bodyHash === payloadHash) {
        logger.info({ teamId }, `Idempotency hit for ${logContext}`);
        return formatCachedResponse(existing.emailIds);
      }

      throw new UnsendApiError({
        code: "NOT_UNIQUE",
        message: "Idempotency-Key already used with a different payload",
      });
    }

    // Try to acquire lock
    const lockAcquired = await this.acquireLock(teamId, idemKey);
    if (!lockAcquired) {
      // Check again in case another request completed
      const again = await this.getResult(teamId, idemKey);
      if (again) {
        if (again.bodyHash === payloadHash) {
          logger.info(
            { teamId },
            `Idempotency hit after contention for ${logContext}`,
          );
          return formatCachedResponse(again.emailIds);
        }

        throw new UnsendApiError({
          code: "NOT_UNIQUE",
          message: "Idempotency-Key already used with a different payload",
        });
      }

      throw new UnsendApiError({
        code: "NOT_UNIQUE",
        message:
          "Request with same Idempotency-Key is in progress. Retry later.",
      });
    }

    try {
      // Execute the operation
      const result = await operation();

      // Store the result for future idempotency checks
      await this.setResult(teamId, idemKey, {
        bodyHash: payloadHash,
        emailIds: extractEmailIds(result),
      });

      return result;
    } finally {
      // Always release the lock
      await this.releaseLock(teamId, idemKey);
    }
  },

  async withResourceIdempotency<TPayload, TResult>(
    options: ResourceIdempotencyHandlerOptions<TPayload, TResult>,
  ): Promise<TResult> {
    const {
      teamId,
      idemKey,
      payload,
      operationName,
      operation,
      cacheResponse,
      rejectReplay,
    } = options;
    if (idemKey !== undefined && (idemKey.length < 1 || idemKey.length > 256)) {
      throw new UnsendApiError({
        code: "BAD_REQUEST",
        message: "Invalid Idempotency-Key length",
      });
    }
    if (!idemKey) return operation();

    const { bodyHash: payloadHash } = canonicalizePayload(payload);
    const existing = await db.apiIdempotencyRecord.findUnique({
      where: { teamId_idempotencyKey: { teamId, idempotencyKey: idemKey } },
    });
    if (existing) {
      const isExpired = existing.expiresAt <= new Date();
      if (
        existing.operation !== operationName ||
        existing.bodyHash !== payloadHash
      ) {
        throw new UnsendApiError({
          code: "NOT_UNIQUE",
          message:
            "Idempotency-Key already used with a different operation or payload",
        });
      }
      // An expired record is no longer a replay. It may be replaced after the
      // distributed lock is acquired below, including a one-time response.
      if (rejectReplay && !isExpired) {
        throw new UnsendApiError({
          code: "NOT_UNIQUE",
          message:
            "This idempotency key was already used; one-time secret responses cannot be replayed",
        });
      }
      if (!isExpired && existing.response === null) {
        throw new UnsendApiError({
          code: "NOT_UNIQUE",
          message:
            "Request with same Idempotency-Key is in progress. Retry later.",
        });
      }
      if (!isExpired) return existing.response as TResult;
    }

    const lockAcquired = await this.acquireLock(teamId, idemKey);
    if (!lockAcquired) {
      throw new UnsendApiError({
        code: "NOT_UNIQUE",
        message:
          "Request with same Idempotency-Key is in progress. Retry later.",
      });
    }

    try {
      const result = await operation();
      const response = cacheResponse ? cacheResponse(result) : result;
      const expiresAt = new Date(
        Date.now() + IDEMPOTENCY_RESULT_TTL_SECONDS * 1000,
      );
      await db.apiIdempotencyRecord.upsert({
        where: { teamId_idempotencyKey: { teamId, idempotencyKey: idemKey } },
        create: {
          teamId,
          idempotencyKey: idemKey,
          bodyHash: payloadHash,
          emailIds: [],
          operation: operationName,
          response: response as never,
          expiresAt,
        },
        update: {
          bodyHash: payloadHash,
          operation: operationName,
          response: response as never,
          expiresAt,
        },
      });
      return result;
    } finally {
      await this.releaseLock(teamId, idemKey);
    }
  },
};

export const IDEMPOTENCY_CONSTANTS = {
  RESULT_TTL_SECONDS: IDEMPOTENCY_RESULT_TTL_SECONDS,
  LOCK_TTL_SECONDS: IDEMPOTENCY_LOCK_TTL_SECONDS,
};

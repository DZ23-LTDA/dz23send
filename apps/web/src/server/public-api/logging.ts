import { logger } from "../logger/log";
import { safeErrorDetails } from "../observability/safe-error";

/** Keep provider/authentication failures sanitized before structured logging. */
export function logPublicApiFailure(error: unknown, message: string) {
  logger.error({ error: safeErrorDetails(error) }, message);
}

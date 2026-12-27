import { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { StatusCode, ContentfulStatusCode } from "hono/utils/http-status";
import { z } from "zod4";
import { logger } from "../logger/log";
import {
  safeErrorDetails,
  safeErrorMessage,
} from "../observability/safe-error";

export const ErrorCode = z.enum([
  "BAD_REQUEST",
  "FORBIDDEN",
  "INTERNAL_SERVER_ERROR",
  "NOT_FOUND",
  "NOT_UNIQUE",
  "RATE_LIMITED",
  "SERVICE_UNAVAILABLE",
  "UNAUTHORIZED",
  "METHOD_NOT_ALLOWED",
]);
type ErrorCodeValue = z.infer<typeof ErrorCode>;

function codeToStatus(code: ErrorCodeValue): ContentfulStatusCode {
  switch (code) {
    case "BAD_REQUEST":
      return 400;
    case "UNAUTHORIZED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "METHOD_NOT_ALLOWED":
      return 405;
    case "NOT_UNIQUE":
      return 409;
    case "RATE_LIMITED":
      return 429;
    case "SERVICE_UNAVAILABLE":
      return 503;
    case "INTERNAL_SERVER_ERROR":
      return 500;
  }
}

function statusToCode(status: StatusCode): ErrorCodeValue {
  switch (status) {
    case 400:
      return "BAD_REQUEST";
    case 401:
      return "UNAUTHORIZED";
    case 403:
      return "FORBIDDEN";
    case 404:
      return "NOT_FOUND";
    case 405:
      return "METHOD_NOT_ALLOWED";
    case 409:
      return "NOT_UNIQUE";
    case 429:
      return "RATE_LIMITED";
    case 503:
      return "SERVICE_UNAVAILABLE";
    case 500:
      return "INTERNAL_SERVER_ERROR";
    default:
      return "INTERNAL_SERVER_ERROR";
  }
}

export class UnsendApiError extends HTTPException {
  public readonly code: ErrorCodeValue;

  constructor({ code, message }: { code: ErrorCodeValue; message: string }) {
    super(codeToStatus(code), { message });
    this.code = code;
  }
}

export function handleError(err: Error, c: Context): Response {
  /**
   * We can handle this very well, as it is something we threw ourselves
   */
  if (err instanceof UnsendApiError) {
    if (err.status >= 500) {
      logger.error(
        {
          name: err.name,
          code: err.code,
          status: err.status,
          error: safeErrorDetails(err),
        },
        safeErrorMessage(err),
      );
    }
    return c.json(
      {
        error: {
          code: err.code,
          message: err.message,
        },
      },
      { status: err.status },
    );
  }

  /**
   * HTTPExceptions from hono at least give us some idea of what to do as they provide a status and
   * message
   */
  if (err instanceof HTTPException) {
    if (err.status >= 500) {
      logger.error(
        {
          message: safeErrorMessage(err),
          status: err.status,
          error: safeErrorDetails(err),
        },
        "HTTPException",
      );
    }
    const code = statusToCode(err.status);
    return c.json(
      {
        error: {
          code,
          message: err.message,
        },
      },
      { status: err.status },
    );
  }

  /**
   * We're lost here, all we can do is return a 500 and log it to investigate
   */
  logger.error(
    {
      error: safeErrorDetails(err),
      name: err.name,
      message: safeErrorMessage(err),
      cause: safeErrorDetails(err.cause),
    },
    "unhandled exception",
  );
  return c.json(
    {
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "something unexpected happened",
      },
    },
    { status: 500 },
  );
}

import { UnsendApiError } from "~/server/public-api/api-error";

export function mapForwardingError(error: unknown): never {
  const message = error instanceof Error ? error.message : "";

  if (message === "DESTINATION_LIMIT_EXCEEDED") {
    throw new UnsendApiError({
      code: "BAD_REQUEST",
      message: "An alias can have at most 10 destinations",
    });
  }

  if (message === "DESTINATIONS_NOT_VERIFIED") {
    throw new UnsendApiError({
      code: "BAD_REQUEST",
      message: "All destinations must be verified",
    });
  }

  if (message === "DESTINATION_NOT_FOUND") {
    throw new UnsendApiError({
      code: "NOT_FOUND",
      message: "Forwarding destination not found",
    });
  }

  throw error;
}

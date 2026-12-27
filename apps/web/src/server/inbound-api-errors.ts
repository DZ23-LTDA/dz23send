export type InboundApiErrorResponse = {
  code: string;
  status: number;
};

const MAILBOX_PUBLIC_ERRORS = new Map<string, InboundApiErrorResponse>([
  [
    "INVALID_MAILBOX_DELIVERY",
    { code: "INVALID_MAILBOX_DELIVERY", status: 400 },
  ],
  [
    "MAILBOX_MESSAGE_TOO_LARGE",
    { code: "MAILBOX_MESSAGE_TOO_LARGE", status: 400 },
  ],
]);

/** Maps only allowlisted inbound errors to public responses. */
export function mapMailboxInboundError(
  error: unknown,
): InboundApiErrorResponse {
  const message = error instanceof Error ? error.message : "";
  return (
    MAILBOX_PUBLIC_ERRORS.get(message) ?? {
      code: "MAILBOX_DELIVERY_FAILED",
      status: 502,
    }
  );
}

import { verifySrsAddress, type SrsSecret, type VerifiedSrs } from "./srs.js";

export type CorrelateBounceOptions = {
  raw: string;
  mailFrom?: string;
  tenantId: number;
  forwardingDomain: string;
  secrets: SrsSecret[];
  now?: number;
};

export type CorrelatedBounce = VerifiedSrs & {
  finalRecipient: string;
};

export type ForwardingCorrelation = {
  messageId: string;
  destinationId: string;
};

export function isDeliveryStatusMessage(raw: string): boolean {
  const contentType = headerValue(raw, "Content-Type")?.toLowerCase() ?? "";
  return (
    contentType.includes("message/delivery-status") ||
    (contentType.includes("multipart/report") &&
      contentType.includes("report-type=delivery-status"))
  );
}

export function splitForwardingCorrelation(
  value: string,
): ForwardingCorrelation {
  const separator = value.lastIndexOf(":");
  const messageId = value.slice(0, separator);
  const destinationId = value.slice(separator + 1);
  if (
    separator <= 0 ||
    !messageId ||
    !destinationId ||
    messageId.length > 128 ||
    destinationId.length > 128 ||
    /[^A-Za-z0-9._:-]/.test(messageId) ||
    /[^A-Za-z0-9._-]/.test(destinationId)
  ) {
    throw new Error("INVALID_FORWARDING_CORRELATION");
  }
  return { messageId, destinationId };
}

function headerValue(raw: string, name: string): string | undefined {
  return raw
    .match(new RegExp(`^${name}\\s*:\\s*([^\\r\\n]+)`, "im"))?.[1]
    ?.trim();
}

function dsnAddress(raw: string): string | undefined {
  for (const header of ["Original-Recipient", "Final-Recipient"]) {
    const value = headerValue(raw, header);
    const match = value?.match(/^rfc822\s*;\s*(.+)$/i);
    if (match?.[1]) return match[1].trim().replace(/^<|>$/g, "");
  }
  return undefined;
}

/**
 * Validates a DSN and extracts the signed SRS correlation token. This parser
 * never trusts the visible From header or an unsigned message identifier.
 */
export function correlateForwardingBounce(
  options: CorrelateBounceOptions,
): CorrelatedBounce {
  if (!isDeliveryStatusMessage(options.raw))
    throw new Error("INVALID_BOUNCE_CONTENT_TYPE");
  if ((options.mailFrom ?? "") !== "")
    throw new Error("INVALID_BOUNCE_ENVELOPE");
  if (
    headerValue(options.raw, "Auto-Submitted")?.toLowerCase() !==
    "auto-generated"
  ) {
    throw new Error("INVALID_BOUNCE_AUTOSUBMITTED");
  }
  if (!/^Reporting-MTA\s*:/im.test(options.raw))
    throw new Error("MISSING_REPORTING_MTA");

  const finalRecipient = dsnAddress(options.raw);
  if (!finalRecipient) throw new Error("MISSING_BOUNCE_RECIPIENT");
  const verified = verifySrsAddress({
    address: finalRecipient,
    tenantId: options.tenantId,
    forwardingDomain: options.forwardingDomain,
    secrets: options.secrets,
    now: options.now,
  });
  if (!verified.correlationId) throw new Error("UNCORRELATED_BOUNCE");
  return { ...verified, finalRecipient };
}

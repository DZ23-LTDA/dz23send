export type TransportPolicyConfig = {
  NODE_ENV?: string;
  DZ23_MAIL_TRANSPORT?: string;
};

/** Production's owned-SMTP mode must not expose legacy SES/SNS controls. */
export function isOwnedSmtpProduction(config: TransportPolicyConfig) {
  return (
    config.NODE_ENV === "production" && config.DZ23_MAIL_TRANSPORT === "smtp"
  );
}

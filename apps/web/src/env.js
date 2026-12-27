import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
  /**
   * Specify your server-side environment variables schema here. This way you can ensure the app
   * isn't built with invalid env vars.
   */
  server: {
    DATABASE_URL: z
      .string()
      .url()
      .refine(
        (str) => !str.includes("YOUR_MYSQL_URL_HERE"),
        "You forgot to change the default URL",
      ),
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    DZ23_SAAS_MODE: z
      .string()
      .default("false")
      .transform((str) => str === "true"),
    DZ23_MODULE_SEND_ENABLED: z
      .string()
      .default("true")
      .transform((str) => str === "true"),
    DZ23_MODULE_FORWARD_ENABLED: z
      .string()
      .default("true")
      .transform((str) => str === "true"),
    DZ23_MODULE_MAILBOX_ENABLED: z
      .string()
      .default("true")
      .transform((str) => str === "true"),
    // Marketing/campaign routes are outside the DZ23SEND launch scope.
    // They require an explicit opt-in and are disabled by default.
    DZ23_ENABLE_MARKETING: z
      .string()
      .default("false")
      .transform((str) => str === "true"),
    DZ23_DISABLE_STARTUP_JOBS: z
      .string()
      .default("false")
      .transform((str) => str === "true"),
    NEXTAUTH_SECRET:
      process.env.NODE_ENV === "production"
        ? z.string()
        : z.string().optional(),
    NEXTAUTH_URL: z.preprocess(
      // This makes Vercel deployments not fail if you don't set NEXTAUTH_URL
      // Since NextAuth.js automatically uses the VERCEL_URL if present.
      (str) => process.env.VERCEL_URL ?? str,
      // VERCEL_URL doesn't include `https` so it cant be validated as a URL
      process.env.VERCEL ? z.string() : z.string().url(),
    ),
    // WebAuthn must be explicit in production. Development/test may use the
    // local origin, but the server still validates origin and RP ID strictly.
    DZ23_WEBAUTHN_RP_ID:
      process.env.NODE_ENV === "production"
        ? z.string().trim().min(1, "Production requires DZ23_WEBAUTHN_RP_ID")
        : z.string().trim().min(1).default("localhost"),
    DZ23_WEBAUTHN_ORIGIN:
      process.env.NODE_ENV === "production"
        ? z
            .string()
            .url()
            .refine(
              (value) => new URL(value).protocol === "https:",
              "Production requires DZ23_WEBAUTHN_ORIGIN to use HTTPS",
            )
        : z.string().url().default("http://localhost:3000"),
    DZ23_WEBAUTHN_LOCAL_SIMULATOR: z
      .string()
      .default("false")
      .transform((str) => str === "true"),
    GITHUB_ID: z.string().optional(),
    GITHUB_SECRET: z.string().optional(),
    AWS_ACCESS_KEY_ID: z.string().optional(),
    AWS_SECRET_ACCESS_KEY: z.string().optional(),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    OAUTH_ENABLED: z
      .string()
      .default("false")
      .transform((str) => str === "true"),
    // Production platform-admin actions are fail-closed until the admin has
    // enrolled TOTP and presented the session-bound MFA cookie.
    ADMIN_MFA_REQUIRED: z
      .string()
      .default(process.env.NODE_ENV === "production" ? "true" : "false")
      .transform((str) => str === "true")
      .refine(
        (required) => process.env.NODE_ENV !== "production" || required,
        "Production requires ADMIN_MFA_REQUIRED=true",
      ),
    ADMIN_MFA_RATE_LIMIT: z.coerce.number().int().positive().default(5),
    AWS_SES_ENDPOINT: z.string().optional(),
    AWS_SNS_ENDPOINT: z.string().optional(),
    SNS_SIGNATURE_VERIFICATION: z
      .enum(["enforce", "log-only"])
      .default("enforce"),
    AWS_DEFAULT_REGION: z
      .string()
      .trim()
      .min(1, "Region is required")
      .default("us-east-1"),
    API_RATE_LIMIT: z
      .string()
      .default("1")
      .transform((str) => parseInt(str, 10)),
    AUTH_EMAIL_RATE_LIMIT: z
      .string()
      .default("5")
      .transform((str) => parseInt(str, 10))
      .refine(
        (value) => Number.isInteger(value) && value > 0,
        "Auth email rate limit must be a positive integer",
      ),
    // Production must receive the client IP only from an authenticated edge
    // proxy. The token is never sent to browsers and is not a public API key.
    DZ23_TRUSTED_PROXY_TOKEN: z.string().min(32).optional(),
    SMTP_AUTH_RATE_LIMIT: z
      .string()
      .default("5")
      .transform((str) => parseInt(str, 10))
      .refine((value) => value > 0, "SMTP auth rate limit must be positive"),
    SMTP_AUTH_SOURCE_RATE_LIMIT: z
      .string()
      .default("20")
      .transform((str) => parseInt(str, 10))
      .refine(
        (value) => value > 0,
        "SMTP auth source rate limit must be positive",
      ),
    SMTP_AUTH_LOCKOUT_SECONDS: z
      .string()
      .default("900")
      .transform((str) => parseInt(str, 10))
      .refine((value) => value > 0, "SMTP auth lockout must be positive"),
    /** Per-tenant recipient throughput window for outbound abuse control. */
    EMAIL_RECIPIENT_RATE_LIMIT_PER_MINUTE: z
      .string()
      .default("1000")
      .transform((str) => parseInt(str, 10))
      .refine((value) => value > 0, "Recipient rate limit must be positive"),
    /** Maximum recipients accepted by a single outbound email. */
    EMAIL_RECIPIENT_BURST_LIMIT: z
      .string()
      .default("200")
      .transform((str) => parseInt(str, 10))
      .refine((value) => value > 0, "Recipient burst limit must be positive"),
    FROM_EMAIL: z.string().optional(),
    ADMIN_EMAIL: z.string().optional(),
    FOUNDER_EMAIL: z.string().optional(),
    DISCORD_WEBHOOK_URL: z.string().optional(),
    /** Bearer token for the internal admin API (/api/admin). The API is off when unset. */
    ADMIN_API_TOKEN: z.string().min(32).optional(),
    /** Bearer/HMAC secret for the private inbound route synchronizer. */
    DZ23_INBOUND_SYNC_TOKEN: z.string().min(32).optional(),
    /** Private inbound daemon callback used to execute quarantine re-scans. */
    DZ23_INBOUND_QUARANTINE_RESCAN_URL: z.string().url().optional(),
    /** HMAC secret for validating forwarding route proofs at the internal delivery boundary. */
    DZ23_FORWARDING_ROUTE_SECRET: z.string().min(32).optional(),
    /** Private bearer shared only by the SMTP edge and this web control plane. */
    DZ23_SMTP_AUTH_TOKEN: z.string().min(32).optional(),
    /** HMAC secret shared only by the MCP process and the web control plane. */
    DZ23_MCP_INTERNAL_SECRET: z.string().min(32).optional(),
    /** Private SRS envelope configuration projected only into the signed inbound snapshot. */
    DZ23_FORWARDING_DOMAIN: z.string().optional(),
    DZ23_SRS_SECRET_ID: z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,32}$/)
      .default("current"),
    DZ23_SRS_SECRET: z.string().min(16).optional(),
    /** Master secret for encrypting DZ23-owned DKIM private keys at rest. */
    DZ23_DKIM_MASTER_KEY: z.string().min(32).optional(),
    /** Shared DKIM map root mounted by the DZ23 Rspamd runtime. */
    DZ23_RSPAMD_DKIM_ROOT: z.string().min(1).optional(),
    /** Internal-only Rspamd controller URL; never expose it to the browser. */
    DZ23_RSPAMD_CONTROLLER_URL: z.string().url().optional(),
    /** Optional controller password supplied by the deployment secret boundary. */
    DZ23_RSPAMD_CONTROLLER_PASSWORD: z.string().min(1).optional(),
    // Bounce/complaint rules (cloud only). "alert" (the default) only posts to
    // Discord; "enforce" pauses or blocks teams and emails them; "off" disables.
    SENDING_RULES_MODE: z.enum(["off", "alert", "enforce"]).default("alert"),
    REDIS_URL: z.string(),
    REDIS_KEY_PREFIX: z.string().default(""),
    S3_COMPATIBLE_ACCESS_KEY: z.string().optional(),
    S3_COMPATIBLE_SECRET_KEY: z.string().optional(),
    S3_COMPATIBLE_API_URL: z.string().optional(),
    S3_COMPATIBLE_PUBLIC_URL: z.string().optional(),
    S3_COMPATIBLE_BUCKET: z.string().optional(),
    /** Private bucket reserved for tenant-scoped mailbox attachments. */
    MAILBOX_ATTACHMENTS_BUCKET: z.string().optional(),
    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_BASIC_PRICE_ID: z.string().optional(),
    STRIPE_BASIC_USAGE_PRICE_ID: z.string().optional(),
    STRIPE_LEGACY_BASIC_PRICE_ID: z.string().optional(),
    STRIPE_SEND_PRICE_ID: z.string().optional(),
    STRIPE_FORWARD_PRICE_ID: z.string().optional(),
    STRIPE_MAILBOX_PRICE_ID: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    DZ23_MAIL_TRANSPORT: z
      .enum(["smtp", "ses"])
      .default("smtp")
      .refine(
        (transport) =>
          process.env.NODE_ENV !== "production" || transport === "smtp",
        "Production requires DZ23_MAIL_TRANSPORT=smtp",
      ),
    DZ23_MAILBOX_STORE: z.enum(["postgres", "stalwart"]).default("postgres"),
    STALWART_URL: z
      .string()
      .url()
      .refine(
        (value) =>
          process.env.NODE_ENV !== "production" ||
          new URL(value).protocol === "https:",
        "Production requires STALWART_URL to use HTTPS",
      )
      .optional(),
    STALWART_ADMIN_USER: z.string().optional(),
    STALWART_ADMIN_PASSWORD: z.string().optional(),
    STALWART_DEFAULT_DOMAIN: z.string().optional(),
    STALWART_INSECURE_TLS: z
      .string()
      .default("false")
      .transform((str) => str === "true")
      .refine(
        (insecure) => process.env.NODE_ENV !== "production" || !insecure,
        "Production cannot disable Stalwart TLS certificate validation",
      ),
    SMTP_HOST: z.string().default("127.0.0.1"),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(25),
    SMTP_SECURE: z
      .string()
      .default("false")
      .transform((str) => str === "true"),
    // Lab-only switch for fixtures whose local MTA has a self-signed STARTTLS
    // certificate. Production keeps this false and uses verified TLS.
    SMTP_IGNORE_TLS: z
      .string()
      .default("false")
      .transform((str) => str === "true")
      .refine(
        (ignoreTls) => process.env.NODE_ENV !== "production" || !ignoreTls,
        "Production cannot disable SMTP TLS certificate validation",
      ),
    SMTP_USER: z.string().default("dz23"),
    SMTP_PASSWORD: z.string().optional(),
    DZ23_POSTFIX_LOG_PATH: z.string().optional(),
    DZ23_POSTFIX_LOG_SOURCE: z.string().optional(),
    CONTACT_BOOK_ID: z.string().optional(),
    // Lets webhooks reach private, loopback, and link-local addresses. Blocked
    // by default in cloud; allowed by default when self-hosted so webhooks to
    // internal services (e.g. http://n8n:5678) keep working.
    WEBHOOK_ALLOW_PRIVATE_URLS: z
      .string()
      .default(process.env.NEXT_PUBLIC_IS_CLOUD === "true" ? "false" : "true")
      .transform((str) => str === "true"),
    EMAIL_CLEANUP_DAYS: z
      .string()
      .optional()
      .transform((str) => (str ? parseInt(str, 10) : undefined)),
  },

  /**
   * Specify your client-side environment variables schema here. This way you can ensure the app
   * isn't built with invalid env vars. To expose them to the client, prefix them with
   * `NEXT_PUBLIC_`.
   */
  client: {
    // NEXT_PUBLIC_CLIENTVAR: z.string(),
    NEXT_PUBLIC_IS_CLOUD: z
      .string()
      .default("false")
      .transform((str) => str === "true"),
    NEXT_PUBLIC_APP_VERSION: z.string().optional(),
    NEXT_PUBLIC_GIT_SHA: z.string().optional(),
  },

  /**
   * You can't destruct `process.env` as a regular object in the Next.js edge runtimes (e.g.
   * middlewares) or client-side so we need to destruct manually.
   */
  runtimeEnv: {
    DATABASE_URL: process.env.DATABASE_URL,
    NODE_ENV: process.env.NODE_ENV,
    NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
    NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    DZ23_WEBAUTHN_RP_ID: process.env.DZ23_WEBAUTHN_RP_ID,
    DZ23_WEBAUTHN_ORIGIN: process.env.DZ23_WEBAUTHN_ORIGIN,
    DZ23_WEBAUTHN_LOCAL_SIMULATOR: process.env.DZ23_WEBAUTHN_LOCAL_SIMULATOR,
    DZ23_SAAS_MODE: process.env.DZ23_SAAS_MODE,
    DZ23_MODULE_SEND_ENABLED: process.env.DZ23_MODULE_SEND_ENABLED,
    DZ23_MODULE_FORWARD_ENABLED: process.env.DZ23_MODULE_FORWARD_ENABLED,
    DZ23_MODULE_MAILBOX_ENABLED: process.env.DZ23_MODULE_MAILBOX_ENABLED,
    DZ23_ENABLE_MARKETING: process.env.DZ23_ENABLE_MARKETING,
    DZ23_DISABLE_STARTUP_JOBS: process.env.DZ23_DISABLE_STARTUP_JOBS,
    GITHUB_ID: process.env.GITHUB_ID,
    GITHUB_SECRET: process.env.GITHUB_SECRET,
    AWS_ACCESS_KEY_ID:
      process.env.AWS_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY,
    AWS_SECRET_ACCESS_KEY:
      process.env.AWS_SECRET_ACCESS_KEY || process.env.AWS_SECRET_KEY,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    OAUTH_ENABLED: process.env.OAUTH_ENABLED,
    AWS_DEFAULT_REGION: process.env.AWS_DEFAULT_REGION,
    AWS_SES_ENDPOINT: process.env.AWS_SES_ENDPOINT,
    AWS_SNS_ENDPOINT: process.env.AWS_SNS_ENDPOINT,
    SNS_SIGNATURE_VERIFICATION: process.env.SNS_SIGNATURE_VERIFICATION,
    API_RATE_LIMIT: process.env.API_RATE_LIMIT,
    AUTH_EMAIL_RATE_LIMIT: process.env.AUTH_EMAIL_RATE_LIMIT,
    DZ23_TRUSTED_PROXY_TOKEN: process.env.DZ23_TRUSTED_PROXY_TOKEN || undefined,
    SMTP_AUTH_RATE_LIMIT: process.env.SMTP_AUTH_RATE_LIMIT,
    SMTP_AUTH_SOURCE_RATE_LIMIT: process.env.SMTP_AUTH_SOURCE_RATE_LIMIT,
    SMTP_AUTH_LOCKOUT_SECONDS: process.env.SMTP_AUTH_LOCKOUT_SECONDS,
    EMAIL_RECIPIENT_RATE_LIMIT_PER_MINUTE:
      process.env.EMAIL_RECIPIENT_RATE_LIMIT_PER_MINUTE,
    EMAIL_RECIPIENT_BURST_LIMIT: process.env.EMAIL_RECIPIENT_BURST_LIMIT,
    NEXT_PUBLIC_IS_CLOUD: process.env.NEXT_PUBLIC_IS_CLOUD,
    NEXT_PUBLIC_APP_VERSION: process.env.NEXT_PUBLIC_APP_VERSION,
    NEXT_PUBLIC_GIT_SHA: process.env.NEXT_PUBLIC_GIT_SHA,
    ADMIN_EMAIL: process.env.ADMIN_EMAIL,
    ADMIN_MFA_REQUIRED: process.env.ADMIN_MFA_REQUIRED,
    ADMIN_MFA_RATE_LIMIT: process.env.ADMIN_MFA_RATE_LIMIT,
    FOUNDER_EMAIL: process.env.FOUNDER_EMAIL,
    DISCORD_WEBHOOK_URL: process.env.DISCORD_WEBHOOK_URL,
    ADMIN_API_TOKEN: process.env.ADMIN_API_TOKEN || undefined,
    DZ23_INBOUND_SYNC_TOKEN: process.env.DZ23_INBOUND_SYNC_TOKEN || undefined,
    DZ23_INBOUND_QUARANTINE_RESCAN_URL:
      process.env.DZ23_INBOUND_QUARANTINE_RESCAN_URL || undefined,
    DZ23_FORWARDING_ROUTE_SECRET:
      process.env.DZ23_FORWARDING_ROUTE_SECRET || undefined,
    DZ23_SMTP_AUTH_TOKEN: process.env.DZ23_SMTP_AUTH_TOKEN || undefined,
    DZ23_MCP_INTERNAL_SECRET: process.env.DZ23_MCP_INTERNAL_SECRET || undefined,
    DZ23_FORWARDING_DOMAIN: process.env.DZ23_FORWARDING_DOMAIN || undefined,
    DZ23_SRS_SECRET_ID: process.env.DZ23_SRS_SECRET_ID,
    DZ23_SRS_SECRET: process.env.DZ23_SRS_SECRET || undefined,
    DZ23_DKIM_MASTER_KEY: process.env.DZ23_DKIM_MASTER_KEY || undefined,
    DZ23_RSPAMD_DKIM_ROOT: process.env.DZ23_RSPAMD_DKIM_ROOT || undefined,
    DZ23_RSPAMD_CONTROLLER_URL:
      process.env.DZ23_RSPAMD_CONTROLLER_URL || undefined,
    DZ23_RSPAMD_CONTROLLER_PASSWORD:
      process.env.DZ23_RSPAMD_CONTROLLER_PASSWORD || undefined,
    SENDING_RULES_MODE: process.env.SENDING_RULES_MODE,
    REDIS_URL: process.env.REDIS_URL,
    REDIS_KEY_PREFIX: process.env.REDIS_KEY_PREFIX,
    FROM_EMAIL: process.env.FROM_EMAIL,
    S3_COMPATIBLE_ACCESS_KEY: process.env.S3_COMPATIBLE_ACCESS_KEY,
    S3_COMPATIBLE_SECRET_KEY: process.env.S3_COMPATIBLE_SECRET_KEY,
    S3_COMPATIBLE_API_URL: process.env.S3_COMPATIBLE_API_URL,
    S3_COMPATIBLE_PUBLIC_URL: process.env.S3_COMPATIBLE_PUBLIC_URL,
    S3_COMPATIBLE_BUCKET: process.env.S3_COMPATIBLE_BUCKET,
    MAILBOX_ATTACHMENTS_BUCKET: process.env.MAILBOX_ATTACHMENTS_BUCKET,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_BASIC_PRICE_ID: process.env.STRIPE_BASIC_PRICE_ID,
    STRIPE_BASIC_USAGE_PRICE_ID: process.env.STRIPE_BASIC_USAGE_PRICE_ID,
    STRIPE_LEGACY_BASIC_PRICE_ID: process.env.STRIPE_LEGACY_BASIC_PRICE_ID,
    STRIPE_SEND_PRICE_ID: process.env.STRIPE_SEND_PRICE_ID,
    STRIPE_FORWARD_PRICE_ID: process.env.STRIPE_FORWARD_PRICE_ID,
    STRIPE_MAILBOX_PRICE_ID: process.env.STRIPE_MAILBOX_PRICE_ID,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    DZ23_MAIL_TRANSPORT: process.env.DZ23_MAIL_TRANSPORT,
    DZ23_MAILBOX_STORE: process.env.DZ23_MAILBOX_STORE,
    STALWART_URL: process.env.STALWART_URL,
    STALWART_ADMIN_USER: process.env.STALWART_ADMIN_USER,
    STALWART_ADMIN_PASSWORD: process.env.STALWART_ADMIN_PASSWORD,
    STALWART_DEFAULT_DOMAIN: process.env.STALWART_DEFAULT_DOMAIN,
    STALWART_INSECURE_TLS: process.env.STALWART_INSECURE_TLS,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_SECURE: process.env.SMTP_SECURE,
    SMTP_IGNORE_TLS: process.env.SMTP_IGNORE_TLS,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASSWORD: process.env.SMTP_PASSWORD,
    DZ23_POSTFIX_LOG_PATH: process.env.DZ23_POSTFIX_LOG_PATH,
    DZ23_POSTFIX_LOG_SOURCE: process.env.DZ23_POSTFIX_LOG_SOURCE,
    CONTACT_BOOK_ID: process.env.CONTACT_BOOK_ID,
    WEBHOOK_ALLOW_PRIVATE_URLS: process.env.WEBHOOK_ALLOW_PRIVATE_URLS,
    EMAIL_CLEANUP_DAYS: process.env.EMAIL_CLEANUP_DAYS,
  },
  /**
   * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially
   * useful for Docker builds.
   */
  skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
  /**
   * Makes it so that empty strings are treated as undefined. `SOME_VAR: z.string()` and
   * `SOME_VAR=''` will throw an error.
   */
  emptyStringAsUndefined: true,
});

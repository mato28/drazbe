import { z } from 'zod';

type Env = Record<string, string | undefined>;

/** Config shared by every server-side process (web + worker). */
export const serverConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  APP_URL: z.url(),

  DATABASE_URL: z.url().refine((v) => /^postgres(ql)?:\/\//.test(v), {
    message: 'DATABASE_URL must be a postgres:// URL',
  }),

  BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters'),

  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z.stringbool().default(false),

  /**
   * How the worker sends email: `smtp` (Mailpit locally, or any SMTP server) or `resend`
   * (Resend HTTP API; the MAIL_FROM domain must be verified in Resend).
   */
  EMAIL_PROVIDER: z.enum(['smtp', 'resend']).default('smtp'),
  RESEND_API_KEY: z.string().min(1).optional(),
  /** Required when EMAIL_PROVIDER=smtp. */
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_SECURE: z.stringbool().default(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.string().min(1),
  /** Operator's inbox: trustee access requests are sent here. */
  OPERATOR_EMAIL: z.email().default('info@slobid.si'),

  /** EU DSS (signature validation) base URL; REST under /services/rest. */
  DSS_URL: z.url().default('http://localhost:8089'),
  /**
   * Accept only qualified electronic signatures (QES) on sale contracts. Set to false in
   * development only, so contracts signed with test certificates are accepted.
   */
  SIGNATURE_REQUIRE_QUALIFIED: z.stringbool().default(true),
  /**
   * How signatures on uploaded signed sale contracts are checked: `dss` (automatically, EU DSS
   * at DSS_URL) or `manual` (no DSS running: uploads are accepted, marked unchecked, and the
   * trustee checks the signatures by hand).
   */
  SIGNATURE_VALIDATION: z.enum(['dss', 'manual']).default('dss'),

  /**
   * Trusted time-stamping of bids (RFC 3161). `none` disables it (tests, offline dev).
   * Production needs a qualified TSA from the EU Trusted List (e.g. SI-TSA).
   */
  TSA_PROVIDER: z.enum(['none', 'rfc3161']).default('none'),
  /** RFC 3161 endpoint. Default: DigiCert's public TSA (not qualified; development/staging). */
  TSA_URL: z.url().default('http://timestamp.digicert.com'),
  /**
   * PEM file with the root certificate(s) of the TSA. Unset: built-in roots of DigiCert and
   * FreeTSA (development only). Used to verify tokens on receipt and in every verification.
   */
  TSA_CA_CERT_FILE: z.string().min(1).optional(),
  TSA_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(10_000),
});

export const workerConfigSchema = serverConfigSchema
  .extend({
    WORKER_HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(1000).default(5000),
    /** Fallback poll for the notifications outbox (LISTEN/NOTIFY is the primary trigger). */
    WORKER_OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().min(500).default(5000),
    /** Auction clock: how often due transitions (start, price steps, end) are checked. */
    WORKER_AUCTION_TICK_MS: z.coerce.number().int().min(200).max(5000).default(1000),
    /** Post-auction jobs (reports, deadline reminders). */
    WORKER_POST_AUCTION_INTERVAL_MS: z.coerce.number().int().min(1000).default(30_000),
    /** Fallback poll for bids without a time-stamp (new bids wake the job immediately). */
    WORKER_TIMESTAMP_INTERVAL_MS: z.coerce.number().int().min(1000).default(15_000),
    /** How long the auction report waits for missing bid time-stamps before it is sealed anyway. */
    TSA_REPORT_WAIT_SEC: z.coerce.number().int().min(0).max(86_400).default(900),
  })
  .refine((c) => c.NODE_ENV !== 'production' || c.TSA_PROVIDER !== 'none', {
    message: 'TSA_PROVIDER must be set in production: bids need trusted time-stamps',
    path: ['TSA_PROVIDER'],
  })
  .refine((c) => c.EMAIL_PROVIDER !== 'resend' || c.RESEND_API_KEY !== undefined, {
    message: 'RESEND_API_KEY is required when EMAIL_PROVIDER=resend',
    path: ['RESEND_API_KEY'],
  })
  .refine(
    (c) => c.EMAIL_PROVIDER !== 'smtp' || (c.SMTP_HOST !== undefined && c.SMTP_PORT !== undefined),
    {
      message: 'SMTP_HOST and SMTP_PORT are required when EMAIL_PROVIDER=smtp',
      path: ['SMTP_HOST'],
    },
  );

export type ServerConfig = z.infer<typeof serverConfigSchema>;
export type WorkerConfig = z.infer<typeof workerConfigSchema>;

function parse<T extends z.ZodType>(schema: T, env: Env): z.infer<T> {
  // Treat empty strings as unset so `FOO=` in .env falls back to defaults / fails validation.
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ''));
  const result = schema.safeParse(cleaned);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

export function loadServerConfig(env: Env = process.env): ServerConfig {
  return parse(serverConfigSchema, env);
}

export function loadWorkerConfig(env: Env = process.env): WorkerConfig {
  return parse(workerConfigSchema, env);
}
